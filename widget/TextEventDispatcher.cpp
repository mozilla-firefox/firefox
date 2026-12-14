/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "TextEventDispatcher.h"

#include "IMEData.h"
#include "MiscEvents.h"
#include "PuppetWidget.h"
#include "TextEvents.h"
#include "mozilla/StaticPrefs_dom.h"
#include "mozilla/StaticPrefs_intl.h"
#include "mozilla/Utf16.h"
#include "nsCharTraits.h"
#include "nsIFrame.h"
#include "nsIWidget.h"

namespace mozilla {
namespace widget {

/******************************************************************************
 * TextEventDispatcher
 *****************************************************************************/
TextEventDispatcher::TextEventDispatcher(nsIWidget* aWidget)
    : mWidget(aWidget),
      mInputTransactionType(eNoInputTransaction),
      mHasFocus(false) {
  MOZ_RELEASE_ASSERT(mWidget, "aWidget must not be nullptr");

  ClearNotificationRequests();
}

nsresult TextEventDispatcher::BeginInputTransaction(
    TextEventDispatcherListener* aListener) {
  return BeginInputTransactionInternal(aListener,
                                       eSameProcessSyncInputTransaction);
}

nsresult TextEventDispatcher::BeginTestInputTransaction(
    TextEventDispatcherListener* aListener, bool aIsAPZAware) {
  return BeginInputTransactionInternal(
      aListener, aIsAPZAware ? eAsyncTestInputTransaction
                             : eSameProcessSyncTestInputTransaction);
}

nsresult TextEventDispatcher::BeginNativeInputTransaction() {
  if (NS_WARN_IF(!mWidget)) {
    return NS_ERROR_FAILURE;
  }
  RefPtr<TextEventDispatcherListener> listener =
      mWidget->GetNativeTextEventDispatcherListener();
  if (NS_WARN_IF(!listener)) {
    return NS_ERROR_FAILURE;
  }
  return BeginInputTransactionInternal(listener, eNativeInputTransaction);
}

nsresult TextEventDispatcher::BeginInputTransactionInternal(
    TextEventDispatcherListener* aListener, InputTransactionType aType) {
  if (NS_WARN_IF(!aListener)) {
    return NS_ERROR_INVALID_ARG;
  }
  nsCOMPtr<TextEventDispatcherListener> listener = do_QueryReferent(mListener);
  if (listener) {
    if (listener == aListener && mInputTransactionType == aType) {
      UpdateNotificationRequests();
      return NS_OK;
    }
    // If this has composition or is dispatching an event, any other listener
    // can steal ownership.  Especially, if the latter case is allowed,
    // nobody cannot begin input transaction with this if a modal dialog is
    // opened during dispatching an event.
    if (IsComposing() || IsDispatchingEvent()) {
      return NS_ERROR_ALREADY_INITIALIZED;
    }
  }
  mListener = do_GetWeakReference(aListener);
  mInputTransactionType = aType;
  if (listener && listener != aListener) {
    listener->OnRemovedFrom(this);
  }
  UpdateNotificationRequests();
  return NS_OK;
}

nsresult TextEventDispatcher::BeginInputTransactionFor(
    const WidgetGUIEvent* aEvent, PuppetWidget* aPuppetWidget) {
  // If the event is dispatched by this instance, we need to do nothing.
  if (IsDispatching(*aEvent)) {
    return NS_OK;
  }

  // If we're the dispatcher for native text input, we shouldn't begin new
  // transaction nor manage composition state here unless we're dispatching a
  // synthesized event for tests because the owner must use the methods for the
  // parent process in the case.
  if (aPuppetWidget->HasExternalNativeTextEventDispatcherListener() &&
      !aEvent->mFlags.mIsSynthesizedForTests) {
    return NS_OK;
  }

  switch (aEvent->mMessage) {
    case eKeyDown:
    case eKeyPress:
    case eKeyUp:
      MOZ_ASSERT(aEvent->mClass == eKeyboardEventClass);
      break;
    case eCompositionStart:
    case eCompositionChange:
    case eCompositionCommit:
    case eCompositionCommitAsIs:
      MOZ_ASSERT(aEvent->mClass == eCompositionEventClass);
      break;
    default:
      return NS_ERROR_INVALID_ARG;
  }

  const nsresult rv = [&]() {
    // We don't dispatch events via TextEventDispatcher::DispatchEvent(), but
    // let's check it.
    if (IsDispatchingEvent()) [[unlikely]] {
      return NS_OK;
    }

    if (!aEvent->mFlags.mIsSynthesizedForTests) {
      nsresult rv = BeginNativeInputTransaction();
      NS_WARNING_ASSERTION(NS_SUCCEEDED(rv),
                           "BeginNativeInputTransaction() failed");
      return rv;
    }
    // If the event is for an automated test and this instance dispatched
    // an event to the parent process, we can assume that this is already
    // initialized properly.
    if (mInputTransactionType == eAsyncTestInputTransaction &&
        !aEvent->CameFromAnotherProcess()) {
      return NS_OK;
    }
    // Even if the event is a synthesized for tests and coming from the parent
    // process, this process should treat it as "sync" test here because it
    // won't be go back to the parent process.
    nsresult rv = BeginInputTransactionInternal(
        static_cast<TextEventDispatcherListener*>(aPuppetWidget),
        eSameProcessSyncTestInputTransaction);
    NS_WARNING_ASSERTION(NS_SUCCEEDED(rv),
                         "BeginInputTransactionInternal("
                         "eSameProcessSyncTestInputTransaction) failed");
    return rv;
  }();

  // Emulate modifying members which indicate the state of composition.
  // If we need to manage more states and/or more complexly, we should create
  // internal methods which are called by both here and each event dispatcher
  // method of this class.
  switch (aEvent->mMessage) {
    case eKeyDown:
    case eKeyPress:
    case eKeyUp:
      return rv;
    case eCompositionStart:
      MOZ_ASSERT(!IsComposing());
      mCompositionString = EmptyString();
      // The event will be dispatched immediately, so, let's treat as that the
      // content has the composition.
      mHandlingCompositionString = EmptyString();
      MOZ_ASSERT(IsComposing());
      MOZ_ASSERT(IsHandlingComposition());
      return rv;
    case eCompositionChange:
      MOZ_ASSERT(IsComposing());
      MOZ_ASSERT(IsHandlingComposition());
      MOZ_DIAGNOSTIC_ASSERT(aEvent->AsCompositionEvent());
      mCompositionString =
          static_cast<const WidgetCompositionEvent*>(aEvent)->mData;
      mCompositionString.SetIsVoid(false);
      mHandlingCompositionString =
          static_cast<const WidgetCompositionEvent*>(aEvent)->mData;
      mHandlingCompositionString.SetIsVoid(false);
      MOZ_ASSERT(IsComposing());
      MOZ_ASSERT(IsHandlingComposition());
      return rv;
    case eCompositionCommit:
    case eCompositionCommitAsIs:
      MOZ_ASSERT(IsComposing());
      MOZ_ASSERT(IsHandlingComposition());
      mCompositionString.SetIsVoid(true);
      // XXX It might be better to wait NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED.
      // But perhaps, this won't cause any issues actually because the
      // composition is in this process, i.e., anybody can check
      // `TextComposition` directly.
      mHandlingCompositionString.SetIsVoid(true);
      MOZ_ASSERT(!IsComposing());
      MOZ_ASSERT(!IsHandlingComposition());
      return rv;
    default:
      MOZ_ASSERT_UNREACHABLE("You forgot to handle the event");
      return NS_ERROR_UNEXPECTED;
  }
}
void TextEventDispatcher::EndInputTransaction(
    TextEventDispatcherListener* aListener) {
  if (NS_WARN_IF(IsComposing()) || NS_WARN_IF(IsDispatchingEvent())) {
    return;
  }

  mInputTransactionType = eNoInputTransaction;

  nsCOMPtr<TextEventDispatcherListener> listener = do_QueryReferent(mListener);
  if (NS_WARN_IF(!listener)) {
    return;
  }

  if (NS_WARN_IF(listener != aListener)) {
    return;
  }

  mListener = nullptr;
  listener->OnRemovedFrom(this);
  UpdateNotificationRequests();
}

void TextEventDispatcher::OnDestroyWidget() {
  mWidget = nullptr;
  mHasFocus = false;
  ClearNotificationRequests();
  mPendingComposition.Clear();
  nsCOMPtr<TextEventDispatcherListener> listener = do_QueryReferent(mListener);
  mListener = nullptr;
  mWritingMode.reset();
  mInputTransactionType = eNoInputTransaction;
  if (listener) {
    listener->OnRemovedFrom(this);
  }
}

nsresult TextEventDispatcher::GetState() const {
  nsCOMPtr<TextEventDispatcherListener> listener = do_QueryReferent(mListener);
  if (!listener) {
    return NS_ERROR_NOT_INITIALIZED;
  }
  if (!mWidget || mWidget->Destroyed()) {
    return NS_ERROR_NOT_AVAILABLE;
  }
  return NS_OK;
}

void TextEventDispatcher::InitEvent(WidgetGUIEvent& aEvent) const {
  aEvent.mRefPoint = LayoutDeviceIntPoint(0, 0);
  aEvent.mFlags.mIsSynthesizedForTests = IsForTests();
  if (aEvent.mClass != eCompositionEventClass) {
    return;
  }
  void* pseudoIMEContext = GetPseudoIMEContext();
  if (pseudoIMEContext) {
    aEvent.AsCompositionEvent()->mNativeIMEContext.InitWithRawNativeIMEContext(
        pseudoIMEContext);
  }
#ifdef DEBUG
  else {
    MOZ_ASSERT(!XRE_IsContentProcess(),
               "Why did the content process start native event transaction?");
    MOZ_ASSERT(aEvent.AsCompositionEvent()->mNativeIMEContext.IsValid(),
               "Native IME context shouldn't be invalid");
  }
#endif  // #ifdef DEBUG
}

Maybe<WritingMode> TextEventDispatcher::MaybeQueryWritingModeAtSelection()
    const {
  if (mHasFocus || mWritingMode.isSome()) {
    return mWritingMode;
  }

  if (NS_WARN_IF(!mWidget)) {
    return Nothing();
  }

  // If a remote content has focus and IME does not have focus, it's going to
  // fail eQuerySelectedText in ContentCacheParent.  For avoiding to waste
  // unnecessary runtime cost and to prevent unnecessary warnings, we should
  // not dispatch the event in the case.
  const InputContext inputContext = mWidget->GetInputContext();
  if (XRE_IsE10sParentProcess() && inputContext.IsOriginContentProcess() &&
      !inputContext.mIMEState.IsEditable()) {
    return Nothing();
  }

  WidgetQueryContentEvent querySelectedTextEvent(true, eQuerySelectedText,
                                                 mWidget);
  const_cast<TextEventDispatcher*>(this)->DispatchEvent(mWidget,
                                                        querySelectedTextEvent);
  if (!querySelectedTextEvent.FoundSelection()) {
    return Nothing();
  }

  return Some(querySelectedTextEvent.mReply->mWritingMode);
}

void TextEventDispatcher::DispatchSetSelectionEvent(
    WidgetSelectionEvent& aEvent) {
  MOZ_ASSERT(mWidget == aEvent.mWidget);
  aEvent.mDispatchedByTextEventDispatcher = true;
  DispatchEvent(mWidget, aEvent);
}

bool TextEventDispatcher::DispatchSetSelectionEvent(
    uint32_t aOffset, uint32_t aLength,
    ExpandToClusterBoundary aExpandToClusterBoundary,
    RangeDirection aRangeDirection,
    int16_t aReason /* = 0 (nsISelectionListener::NO_REASON) */) {
  static_assert(nsISelectionListener::NO_REASON == 0);
  WidgetSelectionEvent event(true, eSetSelection, mWidget);
  event.mOffset = aOffset;
  event.mLength = aLength;
  event.mExpandToClusterBoundary = aExpandToClusterBoundary;
  event.mDirection = aRangeDirection;
  event.mReason = aReason;
  DispatchSetSelectionEvent(event);
  return event.mSucceeded;
}

void TextEventDispatcher::DispatchContentCommandEvent(
    WidgetContentCommandEvent& aEvent) {
  MOZ_ASSERT(mWidget == aEvent.mWidget);
  aEvent.mDispatchedByTextEventDispatcher = true;
  DispatchEvent(mWidget, aEvent);
}

Result<bool, nsresult> TextEventDispatcher::DispatchContentCommandEvent(
    EventMessage aMessage,
    OnlyEnabledCheck aOnlyEnabledCheck /* = OnlyEnabledCheck::No */) {
  WidgetContentCommandEvent commandEvent(true, aMessage, mWidget,
                                         aOnlyEnabledCheck);
  DispatchContentCommandEvent(commandEvent);
  if (!commandEvent.mSucceeded) [[unlikely]] {
    return Err(NS_ERROR_FAILURE);
  }
  return commandEvent.mIsEnabled;
}

Result<bool, nsresult> TextEventDispatcher::DispatchInsertTextCommandEvent(
    const nsAString& aString,
    OnlyEnabledCheck aOnlyEnabledCheck /* = OnlyEnabledCheck::No */) {
  WidgetContentCommandEvent commandEvent(true, eContentCommandInsertText,
                                         mWidget, aOnlyEnabledCheck);
  commandEvent.mString.emplace(aString);
  DispatchContentCommandEvent(commandEvent);
  if (!commandEvent.mSucceeded) [[unlikely]] {
    return Err(NS_ERROR_FAILURE);
  }
  return commandEvent.mIsEnabled;
}

Result<bool, nsresult> TextEventDispatcher::DispatchReplaceTextCommandEvent(
    const nsAString& aString, const nsAString& aOriginalSelectedString,
    uint32_t aOffset, PreventSetSelection aPreventSetSelection,
    OnlyEnabledCheck aOnlyEnabledCheck /* = OnlyEnabledCheck::No */) {
  WidgetContentCommandEvent commandEvent(true, eContentCommandReplaceText,
                                         mWidget, aOnlyEnabledCheck);
  commandEvent.mString.emplace(aString);
  commandEvent.mSelection.mReplaceSrcString = aOriginalSelectedString;
  commandEvent.mSelection.mOffset = aOffset;
  commandEvent.mSelection.mPreventSetSelection = aPreventSetSelection;
  DispatchContentCommandEvent(commandEvent);
  if (!commandEvent.mSucceeded) [[unlikely]] {
    return Err(NS_ERROR_FAILURE);
  }
  return commandEvent.mIsEnabled;
}

Result<bool, nsresult>
TextEventDispatcher::DispatchPasteTransferableCommandEvent(
    nsITransferable* aTransferable,
    const TimeStamp& aTimeStamp /* = TimeStamp() */,
    OnlyEnabledCheck aOnlyEnabledCheck /* = OnlyEnabledCheck::No */) {
  WidgetContentCommandEvent commandEvent(true, eContentCommandPasteTransferable,
                                         mWidget, aOnlyEnabledCheck);
  commandEvent.mTransferable = aTransferable;
  if (!aTimeStamp.IsNull()) {
    commandEvent.mTimeStamp = aTimeStamp;
  }
  DispatchContentCommandEvent(commandEvent);
  if (!commandEvent.mSucceeded) [[unlikely]] {
    return Err(NS_ERROR_FAILURE);
  }
  return commandEvent.mIsEnabled;
}

nsEventStatus TextEventDispatcher::DispatchEvent(
    nsIWidget* aWidget, WidgetGUIEvent& aEvent,
    DispatchingPendingEvent
        aDispatchingPendingEvent /* = DispatchingPendingEvent::No */) {
  MOZ_ASSERT(!aEvent.AsInputEvent(), "Use DispatchInputEvent()");

  if (IsBatching() && aDispatchingPendingEvent == DispatchingPendingEvent::No) {
    switch (aEvent.mClass) {
      case eCompositionEventClass:
        MOZ_ASSERT(aEvent.AsCompositionEvent());
        mPendingEvents.AppendElement(std::make_unique<WidgetCompositionEvent>(
            static_cast<WidgetCompositionEvent&>(aEvent)));
        return nsEventStatus_eIgnore;
      case eSelectionEventClass:
        MOZ_ASSERT(aEvent.AsSelectionEvent());
        mPendingEvents.AppendElement(std::make_unique<WidgetSelectionEvent>(
            static_cast<WidgetSelectionEvent&>(aEvent)));
        return nsEventStatus_eIgnore;
      case eContentCommandEventClass: {
        MOZ_ASSERT(aEvent.AsContentCommandEvent());
        WidgetContentCommandEvent& contentCommandEvent =
            static_cast<WidgetContentCommandEvent&>(aEvent);
        // It's fine to check whether the command is enabled or disabled
        // even in the batching.
        if (contentCommandEvent.ShouldCheckEnabledOnly()) {
          break;
        }
        // If we don't need to handle the command, we don't need to include it
        // to the batch.
        if (!contentCommandEvent.ShouldBeDispatchedByTextEventDispatcher()) {
          break;
        }
        // Otherwise, we need to batch the command.
        mPendingEvents.AppendElement(
            std::make_unique<WidgetContentCommandEvent>(contentCommandEvent));
        // However, the caller may need to want to know whether the command is
        // enabled. Therefore, we need to dispatch the event with making it to
        // check only the enabled state.
        // XXX If the content command depends on whether selection range is
        // collapsed and there is a preceding pending eSetSelection event or
        // command command for deleting selected range, this may return
        // different result.
        contentCommandEvent.mOnlyEnabledCheck = OnlyEnabledCheck::Yes;
        break;
      }
      default:
        break;
    }
  }

  // Let's update mHandlingCompositionString when we dispatch the corresponding
  // event.
  // FYI: Don't assert current IsHandlingComposition() here because
  // NOTIFY_IME_OF_CONTENT_EVENT_HANDLED may have not been reached yet or
  // we're in a batch.
  switch (aEvent.mMessage) {
    case eCompositionStart:
      mHandlingCompositionString = EmptyString();
      MOZ_ASSERT(IsHandlingComposition());
      break;
    case eCompositionChange:
    case eCompositionCommit:
      MOZ_DIAGNOSTIC_ASSERT(aEvent.AsCompositionEvent());
      mHandlingCompositionString =
          static_cast<WidgetCompositionEvent&>(aEvent).mData;
      mHandlingCompositionString.SetIsVoid(false);
      // When the message is eCompositionCommit, we should have the handling
      // composition state until we receive
      // NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED.
      MOZ_ASSERT(IsHandlingComposition());
      break;
    case eCompositionCommitAsIs:
      // We should have the handling composition state until we receive
      // NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED.
      break;
    default:
      break;
  }

  nsCOMPtr<nsIWidget> widget(aWidget);
  AutoDispatchingEvent storeDispatchingEvent(*this, aEvent);
  auto status = widget->DispatchEvent(&aEvent);
  return status;
}

nsEventStatus TextEventDispatcher::DispatchInputEvent(
    nsIWidget* aWidget, WidgetInputEvent& aEvent,
    DispatchingPendingEvent
        aDispatchingPendingEvent /* = DispatchingPendingEvent::No */) {
  if (IsBatching() && aDispatchingPendingEvent == DispatchingPendingEvent::No &&
      aEvent.mClass == eKeyboardEventClass) {
    WidgetKeyboardEvent* const pendingKeyboardEvent =
        static_cast<WidgetKeyboardEvent*>(
            mPendingEvents
                .AppendElement(std::make_unique<WidgetKeyboardEvent>(
                    *aEvent.AsKeyboardEvent()))
                ->get());
    // The native key event may be deleted before the batch ends. E.g., when
    // 2 native key events are nested by a API call or something and the
    // nested one handler makes another batch. Then, the batch ends at the
    // first key handler ends.
    if (pendingKeyboardEvent->mNativeKeyEvent) {
      if (XRE_IsParentProcess() &&
          (aEvent.mMessage == eKeyDown || aEvent.mMessage == eKeyPress) &&
          !pendingKeyboardEvent->AreAllEditCommandsInitialized()) {
        pendingKeyboardEvent->InitAllEditCommands(mWritingMode);
      }
      pendingKeyboardEvent->mNativeKeyEvent = nullptr;
    }
    return nsEventStatus_eIgnore;
  }

  nsCOMPtr<nsIWidget> widget(aWidget);
  AutoDispatchingEvent storeDispatchingEvent(*this, aEvent);

  // If the event is dispatched via nsIWidget::DispatchInputEvent(), it
  // sends the event to the parent process first since APZ needs to handle it
  // first.  However, some callers (e.g., keyboard apps on B2G and tests
  // expecting synchronous dispatch) don't want this to do that.
  nsEventStatus status =
      ShouldSendInputEventToAPZ()
          ? widget->DispatchInputEvent(&aEvent).mContentStatus
          : widget->DispatchEvent(&aEvent);

  return status;
}

nsresult TextEventDispatcher::EndBatch() {
  MOZ_ASSERT(mBatching);
  mBatching--;
  if (mPendingEvents.IsEmpty() || IsBatching()) {
    return NS_OK;
  }
  const nsTArray<UniquePtr<WidgetGUIEvent>> pendingEvents =
      std::move(mPendingEvents);
  MOZ_ASSERT(mPendingEvents.IsEmpty());
  // Okay, start new batch temporarily. Then, the new events in nested event
  // loop will be dispatched after dispatching the pending events in the
  // previous batch.
  AutoTextEventDispatcherBatch ensureDispatchingPendingEventsFirst(*this);
  // XXX This method does not stop dispatching the event even if focus is
  // changed during flushing this batch because we didn't take care about that
  // and it should not happen in theory because only chrome content handles the
  // events synchronously. So, if we need to stop dispatching events in this
  // loop, it should be handled in EventStateManager or somewhere else maybe in
  // content process.
  for (uint32_t i = 0; i < pendingEvents.Length(); i++) {
    if (NS_WARN_IF(!mWidget) || NS_WARN_IF(mWidget->Destroyed())) [[unlikely]] {
      return NS_ERROR_FAILURE;
    }
    WidgetGUIEvent* const currentEvent = pendingEvents[i].get();
    // If the pending event is not a composition event, dispatch it as-is.
    if (currentEvent->mClass != eCompositionEventClass) {
      if (WidgetInputEvent* const inputEvent = currentEvent->AsInputEvent()) {
        DispatchInputEvent(mWidget, *inputEvent, DispatchingPendingEvent::Yes);
        continue;
      }
      DispatchEvent(mWidget, *currentEvent, DispatchingPendingEvent::Yes);
      continue;
    }
    MOZ_DIAGNOSTIC_ASSERT(currentEvent->AsCompositionEvent());
    WidgetCompositionEvent* currentCompositionEvent =
        static_cast<WidgetCompositionEvent*>(currentEvent);
    if (currentEvent->mMessage == eCompositionChange) {
      // If the composition change is followed by eCompositionChange and/or
      // eCompositionCommit(AsIs), we should skip redundant events to avoid the
      // content handles with unexpected composition string.
      // E.g., on Linux, compose key may cause a dead key composing with
      // composing accent character, but it cancels the composition and commits
      // the composed character without composing state. In this case, we want
      // to hide the canceling thing and treat the composition were commited
      // with the composed character.
      Maybe<WidgetCompositionEvent> alternativeCommitEvent;
      const Maybe<uint32_t> newIndex = GetFollowingConclusionCompositionEvent(
          i, pendingEvents, alternativeCommitEvent);
      if (newIndex) {
        i = *newIndex;
        WidgetGUIEvent& newEvent = *pendingEvents[*newIndex];
        if (alternativeCommitEvent) {
          MOZ_ASSERT(newEvent.mMessage == eCompositionCommitAsIs ||
                     newEvent.mMessage == eContentCommandInsertText);
          MOZ_ASSERT(alternativeCommitEvent->mMessage == eCompositionCommit);
          DispatchEvent(mWidget, *alternativeCommitEvent,
                        DispatchingPendingEvent::Yes);
          continue;
        }
        MOZ_ASSERT(newEvent.mMessage == eCompositionChange ||
                   newEvent.mMessage == eCompositionCommit);
        MOZ_DIAGNOSTIC_ASSERT(newEvent.AsCompositionEvent());
        currentCompositionEvent =
            static_cast<WidgetCompositionEvent*>(&newEvent);
      }
    } else if (currentEvent->mMessage == eCompositionCommit ||
               currentEvent->mMessage == eCompositionCommitAsIs) {
      // If the composition commit is canceling the composition and followed by
      // another commit without composing state, we should treat the preceding
      // composition were committed with the following commit string.
      Maybe<WidgetCompositionEvent> alternativeCommitEvent;
      const Maybe<uint32_t> newIndex =
          GetFollowingCommitEventIndexWithoutComposingState(
              i, pendingEvents, alternativeCommitEvent);
      if (newIndex) {
        i = *newIndex;
        WidgetGUIEvent& newEvent = *pendingEvents[*newIndex];
        if (alternativeCommitEvent) {
          MOZ_ASSERT(newEvent.mMessage == eCompositionCommitAsIs ||
                     newEvent.mMessage == eContentCommandInsertText);
          MOZ_ASSERT(alternativeCommitEvent->mMessage == eCompositionCommit);
          DispatchEvent(mWidget, *alternativeCommitEvent,
                        DispatchingPendingEvent::Yes);
          continue;
        }
        MOZ_ASSERT(newEvent.mMessage == eCompositionCommit);
        MOZ_DIAGNOSTIC_ASSERT(newEvent.AsCompositionEvent());
        currentCompositionEvent =
            static_cast<WidgetCompositionEvent*>(&newEvent);
      }
    }
    DispatchEvent(mWidget, *currentCompositionEvent,
                  DispatchingPendingEvent::Yes);
  }
  return NS_OK;
}

// static
bool TextEventDispatcher::EventCancelsComposition(
    uint32_t aIndex, const nsTArray<UniquePtr<WidgetGUIEvent>>& aPendingEvents,
    const nsAString& aCompositionString) {
  MOZ_ASSERT(aIndex < aPendingEvents.Length());
  WidgetGUIEvent& commitEvent = *aPendingEvents[aIndex];
  if (commitEvent.mMessage == eCompositionCommit) {
    MOZ_DIAGNOSTIC_ASSERT(commitEvent.AsCompositionEvent());
    return static_cast<WidgetCompositionEvent&>(commitEvent).mData.IsEmpty();
  }
  if (commitEvent.mMessage == eCompositionCommitAsIs) {
    return aCompositionString.IsEmpty();
  }
  return false;
}

Maybe<uint32_t>
TextEventDispatcher::GetFollowingCommitEventIndexWithoutComposingState(
    uint32_t aIndex, const nsTArray<UniquePtr<WidgetGUIEvent>>& aPendingEvents,
    Maybe<WidgetCompositionEvent>& aAlternativeCommitEvent) {
  MOZ_ASSERT(aAlternativeCommitEvent.isNothing());

  const uint32_t nextEventIndex = aIndex + 1;
  if (nextEventIndex >= aPendingEvents.Length()) {
    return Nothing{};
  }
  const WidgetGUIEvent& nextEvent = *aPendingEvents[nextEventIndex];
  if (nextEvent.mMessage == eContentCommandInsertText) {
    // eContentCommandInsertText is used for commit composition without
    // composing state only when this pref is disabled.
    if (StaticPrefs::intl_ime_use_composition_events_for_insert_text()) {
      return Nothing{};
    }
    MOZ_DIAGNOSTIC_ASSERT(nextEvent.AsContentCommandEvent());
    const WidgetContentCommandEvent& insertTextCommandEvent =
        static_cast<const WidgetContentCommandEvent&>(nextEvent);
    aAlternativeCommitEvent.emplace(
        insertTextCommandEvent.IsTrusted(), eCompositionCommit,
        insertTextCommandEvent.mWidget,
        static_cast<const WidgetEventTime*>(&insertTextCommandEvent));
    aAlternativeCommitEvent->mData =
        insertTextCommandEvent.mString.refOr(EmptyString());
    InitEvent(aAlternativeCommitEvent.ref());
    return Some(nextEventIndex);
  }
  if (nextEvent.mMessage == eCompositionStart) {
    const uint32_t compositionStartEventIndex = nextEventIndex;
    // A simple set of composition events may be used for commit composition
    // without composing state. Note that even if the pref is disabled, this may
    // be used by native IME. So, we need to accept multiple cases.
    uint32_t nonCompositionChangeEventIndex = compositionStartEventIndex + 1;
    for (; nonCompositionChangeEventIndex < aPendingEvents.Length();
         nonCompositionChangeEventIndex++) {
      if (aPendingEvents[nonCompositionChangeEventIndex]->mMessage !=
          eCompositionChange) {
        break;
      }
    }
    if (nonCompositionChangeEventIndex >= aPendingEvents.Length()) {
      return Nothing{};
    }
    const WidgetGUIEvent& firstNonCompositionChangeEvent =
        *aPendingEvents[nonCompositionChangeEventIndex];
    if (firstNonCompositionChangeEvent.mMessage == eCompositionCommit) {
      return Some(nonCompositionChangeEventIndex);
    }
    if (firstNonCompositionChangeEvent.mMessage == eCompositionCommitAsIs) {
      aAlternativeCommitEvent.emplace(
          firstNonCompositionChangeEvent.IsTrusted(), eCompositionCommit,
          firstNonCompositionChangeEvent.mWidget,
          static_cast<const WidgetEventTime*>(&firstNonCompositionChangeEvent));
      if (nonCompositionChangeEventIndex > compositionStartEventIndex + 1) {
        const uint32_t latestCompositionChangeEventIndex =
            nonCompositionChangeEventIndex - 1;
        MOZ_DIAGNOSTIC_ASSERT(aPendingEvents[latestCompositionChangeEventIndex]
                                  ->AsCompositionEvent());
        aAlternativeCommitEvent->mData =
            static_cast<const WidgetCompositionEvent&>(
                *aPendingEvents[latestCompositionChangeEventIndex])
                .mData;
      }
      InitEvent(aAlternativeCommitEvent.ref());
      return Some(nonCompositionChangeEventIndex);
    }
  }
  return Nothing{};
}

Maybe<uint32_t> TextEventDispatcher::GetFollowingConclusionCompositionEvent(
    uint32_t aIndex, const nsTArray<UniquePtr<WidgetGUIEvent>>& aPendingEvents,
    Maybe<WidgetCompositionEvent>& aAlternativeCommitEvent) {
  MOZ_ASSERT(aAlternativeCommitEvent.isNothing());

  const uint32_t nextEventIndex = aIndex + 1;
  if (nextEventIndex >= aPendingEvents.Length()) {
    return Nothing{};
  }
  uint32_t numberOfFollowingCompositionChanges = 0;
  for (const uint32_t index :
       IntegerRange(nextEventIndex, aPendingEvents.Length())) {
    if (aPendingEvents[index]->mMessage == eCompositionChange) {
      numberOfFollowingCompositionChanges++;
      continue;
    }
    break;
  }
  const uint32_t latestCompositionChangeIndex =
      aIndex + numberOfFollowingCompositionChanges;
  if (latestCompositionChangeIndex + 1 >= aPendingEvents.Length()) {
    // Let's skip the eCompositionChange events followed by another
    // eCompositionChange.
    return Some(latestCompositionChangeIndex);
  }
  const WidgetGUIEvent& nextEventOfLatestCompositionChange =
      *aPendingEvents[latestCompositionChangeIndex + 1];
  if (nextEventOfLatestCompositionChange.mMessage != eCompositionCommit &&
      nextEventOfLatestCompositionChange.mMessage != eCompositionCommitAsIs) {
    // Let's skip the eCompositionChange events followed by another
    // eCompositionChange.
    return Some(latestCompositionChangeIndex);
  }
  // The last eCompositionChange event is followed by a commit event. If so, we
  // can skip all eCompositionChange events.
  const uint32_t commitCompositionIndex = latestCompositionChangeIndex + 1;
  const WidgetCompositionEvent& latestCompositionChangeEvent =
      [&]() -> const WidgetCompositionEvent& {
    const WidgetGUIEvent& event = *aPendingEvents[latestCompositionChangeIndex];
    MOZ_ASSERT(event.mMessage == eCompositionChange);
    MOZ_DIAGNOSTIC_ASSERT(event.AsCompositionEvent());
    return static_cast<const WidgetCompositionEvent&>(event);
  }();
  // Additionally, if the event cancels the composition, it may be followed by
  // another commit event without composing state.
  if (TextEventDispatcher::EventCancelsComposition(
          commitCompositionIndex, aPendingEvents,
          latestCompositionChangeEvent.mData)) {
    Maybe<uint32_t> index = GetFollowingCommitEventIndexWithoutComposingState(
        commitCompositionIndex, aPendingEvents, aAlternativeCommitEvent);
    if (index) {
      return index;
    }
  }
  // The composition is commited. Let's skip all eCompositionChange events.
  if (nextEventOfLatestCompositionChange.mMessage == eCompositionCommit) {
    return Some(commitCompositionIndex);
  }
  // The composition is commited with the latest eCompositionChange event.
  // Let's skip the eCompositionCommitAsIs event and suggest alternative
  // eCompositionCommit event.
  aAlternativeCommitEvent.emplace(
      nextEventOfLatestCompositionChange.IsTrusted(), eCompositionCommit,
      nextEventOfLatestCompositionChange.mWidget,
      static_cast<const WidgetEventTime*>(&nextEventOfLatestCompositionChange));
  aAlternativeCommitEvent->mData = latestCompositionChangeEvent.mData;
  InitEvent(aAlternativeCommitEvent.ref());
  return Some(commitCompositionIndex);
}

nsresult TextEventDispatcher::StartComposition(
    nsEventStatus& aStatus, const WidgetEventTime* aEventTime) {
  aStatus = nsEventStatus_eIgnore;

  nsresult rv = GetState();
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }

  if (NS_WARN_IF(IsComposing())) {
    return NS_ERROR_FAILURE;
  }

  // When you change some members from here, you may need same change in
  // BeginInputTransactionFor().
  mCompositionString = EmptyString();
  MOZ_ASSERT(IsComposing());
  WidgetCompositionEvent compositionStartEvent(true, eCompositionStart,
                                               mWidget);
  InitEvent(compositionStartEvent);
  if (aEventTime) {
    compositionStartEvent.AssignEventTime(*aEventTime);
  }
  DispatchEvent(mWidget, compositionStartEvent);
  return NS_OK;
}

nsresult TextEventDispatcher::StartCompositionAutomaticallyIfNecessary(
    nsEventStatus& aStatus, const WidgetEventTime* aEventTime) {
  if (IsComposing()) {
    return NS_OK;
  }

  nsresult rv = StartComposition(aStatus, aEventTime);
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }

  // If started composition has already been committed, we shouldn't dispatch
  // the compositionchange event.
  if (!IsComposing()) {
    aStatus = nsEventStatus_eConsumeNoDefault;
    return NS_OK;
  }

  // Note that the widget might be destroyed during a call of
  // StartComposition().  In such case, we shouldn't keep dispatching next
  // event.
  rv = GetState();
  if (NS_FAILED(rv)) {
    MOZ_ASSERT(rv != NS_ERROR_NOT_INITIALIZED,
               "aDispatcher must still be initialized in this case");
    aStatus = nsEventStatus_eConsumeNoDefault;
    return NS_OK;  // Don't throw exception in this case
  }

  aStatus = nsEventStatus_eIgnore;
  return NS_OK;
}

nsresult TextEventDispatcher::CommitComposition(
    nsEventStatus& aStatus, const nsAString* aCommitString,
    const WidgetEventTime* aEventTime) {
  aStatus = nsEventStatus_eIgnore;

  nsresult rv = GetState();
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }

  // When there is no composition, caller shouldn't try to commit composition
  // with non-existing composition string nor commit composition with empty
  // string.
  if (NS_WARN_IF(!IsComposing() &&
                 (!aCommitString || aCommitString->IsEmpty()))) {
    return NS_ERROR_FAILURE;
  }

  nsCOMPtr<nsIWidget> widget(mWidget);
  rv = StartCompositionAutomaticallyIfNecessary(aStatus, aEventTime);
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }
  if (aStatus == nsEventStatus_eConsumeNoDefault) {
    return NS_OK;
  }

  // When you change some members from here, you may need same change in
  // BeginInputTransactionFor().

  // End current composition and make this free for other IMEs.
  mCompositionString.SetIsVoid(true);
  MOZ_ASSERT(!IsComposing());

  const EventMessage message =
      aCommitString ? eCompositionCommit : eCompositionCommitAsIs;
  WidgetCompositionEvent compositionCommitEvent(true, message, widget);
  InitEvent(compositionCommitEvent);
  if (aEventTime) {
    compositionCommitEvent.AssignEventTime(*aEventTime);
  }
  if (message == eCompositionCommit) {
    compositionCommitEvent.mData = *aCommitString;
    // If aCommitString comes from TextInputProcessor, it may be void, but
    // editor requires non-void string even when it's empty.
    compositionCommitEvent.mData.SetIsVoid(false);
    // Don't send CRLF nor CR, replace it with LF here.
    compositionCommitEvent.mData.ReplaceSubstring(u"\r\n"_ns, u"\n"_ns);
    compositionCommitEvent.mData.ReplaceSubstring(u"\r"_ns, u"\n"_ns);
  }
  aStatus = DispatchEvent(widget, compositionCommitEvent);
  return NS_OK;
}

nsresult TextEventDispatcher::NotifyIME(
    const IMENotification& aIMENotification) {
  nsresult rv = NS_ERROR_NOT_IMPLEMENTED;

  switch (aIMENotification.mMessage) {
    case NOTIFY_IME_OF_FOCUS: {
      mWritingMode = MaybeQueryWritingModeAtSelection();
      break;
    }
    case NOTIFY_IME_OF_BLUR:
      mHasFocus = false;
      mWritingMode.reset();
      ClearNotificationRequests();
      break;
    case NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED:
      // If content handles composition events when native IME doesn't have
      // composition, that means that we completely finished handling
      // composition(s).  Note that when focused content is in a remote
      // process, this is sent when all dispatched composition events
      // have been handled in the remote process.
      if (!IsComposing()) {
        mHandlingCompositionString.SetIsVoid(true);
        MOZ_ASSERT(!IsHandlingComposition());
      }
      break;
    case NOTIFY_IME_OF_CONTENT_CHANGE:
      if (mHasFocus && aIMENotification.mSelectionChangeData.isSome() &&
          aIMENotification.mSelectionChangeData->HasRange()) {
        mWritingMode =
            Some(aIMENotification.mSelectionChangeData->GetWritingMode());
      }
      break;
    default:
      break;
  }

  // First, send the notification to current input transaction's listener.
  nsCOMPtr<TextEventDispatcherListener> listener = do_QueryReferent(mListener);
  if (listener) {
    rv = listener->NotifyIME(this, aIMENotification);
  }

  if (!mWidget) {
    return rv;
  }

  // If current input transaction isn't for native event handler, we should
  // send the notification to the native text event dispatcher listener
  // since native event handler may need to do something from
  // TextEventDispatcherListener::NotifyIME() even before there is no
  // input transaction yet.  For example, native IME handler may need to
  // create new context at receiving NOTIFY_IME_OF_FOCUS.  In this case,
  // mListener may not be initialized since input transaction should be
  // initialized immediately before dispatching every WidgetKeyboardEvent
  // and WidgetCompositionEvent (dispatching events always occurs after
  // focus move).
  nsCOMPtr<TextEventDispatcherListener> nativeListener =
      mWidget->GetNativeTextEventDispatcherListener();
  if (listener != nativeListener && nativeListener) {
    switch (aIMENotification.mMessage) {
      case REQUEST_TO_COMMIT_COMPOSITION:
      case REQUEST_TO_CANCEL_COMPOSITION:
        // It's not necessary to notify native IME of requests.
        break;
      default: {
        // Even if current input transaction's listener returns NS_OK or
        // something, we need to notify native IME of notifications because
        // when user typing after TIP does something, the changed information
        // is necessary for them.
        nsresult rv2 = nativeListener->NotifyIME(this, aIMENotification);
        // But return the result from current listener except when the
        // notification isn't handled.
        if (rv == NS_ERROR_NOT_IMPLEMENTED) {
          rv = rv2;
        }
        break;
      }
    }
  }

  if (aIMENotification.mMessage == NOTIFY_IME_OF_FOCUS) {
    mHasFocus = true;
    UpdateNotificationRequests();
  }

  return rv;
}

void TextEventDispatcher::ClearNotificationRequests() {
  mIMENotificationRequests = IMENotificationRequests();
}

void TextEventDispatcher::UpdateNotificationRequests() {
  ClearNotificationRequests();

  // If it doesn't has focus, no notifications are available.
  if (!mHasFocus || !mWidget) {
    return;
  }

  // If there is a listener, its requests are necessary.
  nsCOMPtr<TextEventDispatcherListener> listener = do_QueryReferent(mListener);
  if (listener) {
    mIMENotificationRequests = listener->GetIMENotificationRequests();
  }

  // Even if this is in non-native input transaction, native IME needs
  // requests.  So, add native IME requests too.
  if (!IsInNativeInputTransaction()) {
    nsCOMPtr<TextEventDispatcherListener> nativeListener =
        mWidget->GetNativeTextEventDispatcherListener();
    if (nativeListener) {
      mIMENotificationRequests += nativeListener->GetIMENotificationRequests();
    }
  }
}

bool TextEventDispatcher::DispatchKeyboardEvent(
    EventMessage aMessage, const WidgetKeyboardEvent& aKeyboardEvent,
    nsEventStatus& aStatus, void* aData) {
  return DispatchKeyboardEventInternal(aMessage, aKeyboardEvent, aStatus,
                                       aData);
}

bool TextEventDispatcher::DispatchKeyboardEventInternal(
    EventMessage aMessage, const WidgetKeyboardEvent& aKeyboardEvent,
    nsEventStatus& aStatus, void* aData, uint32_t aIndexOfKeypress,
    bool aNeedsCallback) {
  // Note that this method is also used for dispatching key events on a plugin
  // because key events on a plugin should be dispatched same as normal key
  // events.  Then, only some handlers which need to intercept key events
  // before the focused plugin (e.g., reserved shortcut key handlers) can
  // consume the events.
  MOZ_ASSERT(
      aMessage == eKeyDown || aMessage == eKeyUp || aMessage == eKeyPress,
      "Invalid aMessage value");
  nsresult rv = GetState();
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return false;
  }

  // If the key shouldn't cause keypress events, don't this patch them.
  if (aMessage == eKeyPress && !aKeyboardEvent.ShouldCauseKeypressEvents()) {
    return false;
  }

  // While we have an IME composition, `keydown` and `keyup` events should be
  // fired as "Process" key events. However, `keypress` events should not be
  // fired. https://w3c.github.io/uievents/#events-composition-key-events
  if (IsComposing() && aMessage == eKeyPress) {
    return false;
  }

  WidgetKeyboardEvent keyEvent(true, aMessage, mWidget);
  InitEvent(keyEvent);
  keyEvent.AssignKeyEventData(aKeyboardEvent, false);
  // Command arrays are not duplicated by AssignKeyEventData() due to
  // both performance and footprint reasons.  So, when TextInputProcessor
  // emulates real text input or synthesizing keyboard events for tests,
  // the arrays may be initialized all commands already.  If so, we need to
  // duplicate the arrays here, but we should do this only when we're
  // dispatching eKeyPress and eKeyDown events because
  // BrowserParent::SendRealKeyEvent() does this only for eKeyPress and eKeyDown
  // event.  Note that this is not required if we're in the main process because
  // in the parent process, the edit commands will be initialized by
  // `ExecuteEditCommands()` (when the event is handled by editor event
  // listener) or `InitAllEditCommands()` (when the event is set to a content
  // process).  We should test whether these pathes work or not too.
  if (XRE_IsContentProcess() && keyEvent.mIsSynthesizedByTIP) {
    if (aMessage == eKeyPress || aMessage == eKeyDown) {
      keyEvent.AssignCommands(aKeyboardEvent);
    } else {
      // Prevent retriving native edit commands if we're in a content process
      // because only `eKeyPress` and `eKeyDown` events coming from the main
      // process have edit commands (See `BrowserParent::SendRealKeyEvent`). And
      // also retriving edit commands from a content process requires synchonous
      // IPC and that makes running tests slower.  Therefore, we should mark the
      // other events as no longer needing to retrieve edit commands.
      keyEvent.PreventNativeKeyBindings();
    }
  }

  if (aStatus == nsEventStatus_eConsumeNoDefault) {
    // If the key event should be dispatched as consumed event, marking it here.
    // This is useful to prevent double action.  This is intended to the system
    // has already consumed the event but we need to dispatch the event for
    // compatibility with older version and other browsers.  So, we should not
    // stop cross process forwarding of them.
    keyEvent.PreventDefaultBeforeDispatch(CrossProcessForwarding::eAllow);
  }

  // If the widget wants to reply to OS asynchronously, the given event is
  // marked as "waiting reply from remote process".  Then, we need to mark the
  // dispatching event as so. NOTE: This is currently used by Android widget. On
  // desktop, marking it will run GlobalKeyListener to scan all shortcut keys
  // which match with the dispatching keyboard event.  So, if you need to use
  // this path on desktop, we should add a flag to skip the check at receiving
  // the reply event.
  if (XRE_IsParentProcess() &&
      aKeyboardEvent.IsWaitingReplyFromRemoteProcess()) {
    keyEvent.MarkAsWaitingReplyFromRemoteProcess();
  }

  // Corrects each member for the specific key event type.
  if (keyEvent.mKeyNameIndex != KEY_NAME_INDEX_USE_STRING) {
    MOZ_ASSERT(!aIndexOfKeypress,
               "aIndexOfKeypress must be 0 for non-printable key");
    // If the keyboard event isn't caused by printable key, its charCode should
    // be 0.
    keyEvent.SetCharCode(0);
  } else {
    MOZ_DIAGNOSTIC_ASSERT_IF(aMessage == eKeyDown || aMessage == eKeyUp,
                             !aIndexOfKeypress);
    MOZ_DIAGNOSTIC_ASSERT_IF(
        aMessage == eKeyPress,
        aIndexOfKeypress < std::max<size_t>(keyEvent.mKeyValue.Length(), 1));
    char16_t ch =
        keyEvent.mKeyValue.IsEmpty() ? 0 : keyEvent.mKeyValue[aIndexOfKeypress];
    keyEvent.SetCharCode(static_cast<uint32_t>(ch));
    if (aMessage == eKeyPress) {
      // keyCode of eKeyPress events of printable keys should be always 0.
      // Keep it only for the first eKeyPress event of the key press.
      keyEvent.mPseudoKeyCode = aIndexOfKeypress ? 0 : keyEvent.mKeyCode;
      keyEvent.mKeyCode = 0;
      // eKeyPress events are dispatched for every character.
      // So, each key value of eKeyPress events should be a character.
      if (ch) {
        if (!IsSurrogate(ch)) {
          keyEvent.mKeyValue.Assign(ch);
        } else {
          const bool isHighSurrogateFollowedByLowSurrogate =
              aIndexOfKeypress + 1 < keyEvent.mKeyValue.Length() &&
              IsHighSurrogate(ch) &&
              IsLowSurrogate(keyEvent.mKeyValue[aIndexOfKeypress + 1]);
          const bool isLowSurrogateFollowingHighSurrogate =
              !isHighSurrogateFollowedByLowSurrogate && aIndexOfKeypress > 0 &&
              IsLowSurrogate(ch) &&
              IsHighSurrogate(keyEvent.mKeyValue[aIndexOfKeypress - 1]);
          NS_WARNING_ASSERTION(isHighSurrogateFollowedByLowSurrogate ||
                                   isLowSurrogateFollowingHighSurrogate,
                               "Lone surrogate input should not happen");
          if (StaticPrefs::
                  dom_event_keypress_dispatch_once_per_surrogate_pair()) {
            if (isHighSurrogateFollowedByLowSurrogate) {
              keyEvent.mKeyValue.Assign(
                  keyEvent.mKeyValue.BeginReading() + aIndexOfKeypress, 2);
              keyEvent.SetCharCode(SurrogateToUCS4(ch, keyEvent.mKeyValue[1]));
            } else if (isLowSurrogateFollowingHighSurrogate) {
              // Although not dispatching eKeyPress event (because it's already
              // dispatched for the low surrogate above), the caller should
              // treat that this dispatched eKeyPress event normally so that
              // return true here.
              return true;
            }
            // Do not expose ill-formed UTF-16 string because it's a
            // problematic for Rust-running-as-wasm for example.
            else {
              keyEvent.mKeyValue.Truncate();
            }
          } else if (!StaticPrefs::
                         dom_event_keypress_key_allow_lone_surrogate()) {
            // If it's a high surrogate followed by a low surrogate, we should
            // expose the surrogate pair with .key value.
            if (isHighSurrogateFollowedByLowSurrogate) {
              keyEvent.mKeyValue.Assign(
                  keyEvent.mKeyValue.BeginReading() + aIndexOfKeypress, 2);
            }
            // Do not expose low surrogate which should be handled by the
            // preceding keypress event.  And also do not expose ill-formed
            // UTF-16 because it's a problematic for Rust-running-as-wasm for
            // example.
            else {
              keyEvent.mKeyValue.Truncate();
            }
          } else {
            // Here is a path for traditional behavior. We set `.key` to
            // high-surrogate and low-surrogate separately.
            keyEvent.mKeyValue.Assign(ch);
          }
        }
      } else {
        keyEvent.mKeyValue.Truncate();
      }
    }
  }
  if (aMessage == eKeyUp) {
    // mIsRepeat of keyup event must be false.
    keyEvent.mIsRepeat = false;
  }
  // mIsComposing should be initialized later.
  keyEvent.mIsComposing = false;
  if (mInputTransactionType == eNativeInputTransaction) {
    // Copy mNativeKeyEvent here because for safety for other users of
    // AssignKeyEventData(), it doesn't copy this.
    keyEvent.mNativeKeyEvent = aKeyboardEvent.mNativeKeyEvent;
  } else {
    // If it's not a keyboard event for native key event, we should ensure that
    // mNativeKeyEvent is null.
    keyEvent.mNativeKeyEvent = nullptr;
  }
  // TODO: Manage mUniqueId here.

  // Request the alternative char codes for the key event.
  // eKeyDown also needs alternative char codes because nsXBLWindowKeyHandler
  // needs to check if a following keypress event is reserved by chrome for
  // stopping propagation of its preceding keydown event.
  keyEvent.mAlternativeCharCodes.Clear();
  if ((aMessage == eKeyDown || aMessage == eKeyPress) &&
      (aNeedsCallback || keyEvent.IsControl() || keyEvent.IsAlt() ||
       keyEvent.IsMeta())) {
    nsCOMPtr<TextEventDispatcherListener> listener =
        do_QueryReferent(mListener);
    if (listener) {
      DebugOnly<WidgetKeyboardEvent> original(keyEvent);
      listener->WillDispatchKeyboardEvent(this, keyEvent, aIndexOfKeypress,
                                          aData);
      MOZ_ASSERT(keyEvent.mMessage ==
                 static_cast<WidgetKeyboardEvent&>(original).mMessage);
      MOZ_ASSERT(keyEvent.mKeyCode ==
                 static_cast<WidgetKeyboardEvent&>(original).mKeyCode);
      MOZ_ASSERT(keyEvent.mLocation ==
                 static_cast<WidgetKeyboardEvent&>(original).mLocation);
      MOZ_ASSERT(keyEvent.mIsRepeat ==
                 static_cast<WidgetKeyboardEvent&>(original).mIsRepeat);
      MOZ_ASSERT(keyEvent.mIsComposing ==
                 static_cast<WidgetKeyboardEvent&>(original).mIsComposing);
      MOZ_ASSERT(keyEvent.mKeyNameIndex ==
                 static_cast<WidgetKeyboardEvent&>(original).mKeyNameIndex);
      MOZ_ASSERT(keyEvent.mCodeNameIndex ==
                 static_cast<WidgetKeyboardEvent&>(original).mCodeNameIndex);
      MOZ_ASSERT(keyEvent.mKeyValue ==
                 static_cast<WidgetKeyboardEvent&>(original).mKeyValue);
      MOZ_ASSERT(keyEvent.mCodeValue ==
                 static_cast<WidgetKeyboardEvent&>(original).mCodeValue);
    }
  }

  if (StaticPrefs::
          dom_keyboardevent_keypress_dispatch_non_printable_keys_only_system_group_in_content() &&
      keyEvent.mMessage == eKeyPress &&
      !keyEvent.ShouldKeyPressEventBeFiredOnContent()) {
    // Note that even if we set it to true, this may be overwritten by
    // PresShell::DispatchEventToDOM().
    keyEvent.mFlags.mOnlySystemGroupDispatchInContent = true;
  }

  // If an editable element has focus and we're in the parent process, we should
  // retrieve native key bindings right now because even if it matches with a
  // reserved shortcut key, it should be handled by the editor.
  if (XRE_IsParentProcess() && mHasFocus &&
      (aMessage == eKeyDown || aMessage == eKeyPress)) {
    keyEvent.InitAllEditCommands(mWritingMode);
  }

  aStatus = DispatchInputEvent(mWidget, keyEvent);
  return true;
}

bool TextEventDispatcher::MaybeDispatchKeypressEvents(
    const WidgetKeyboardEvent& aKeyboardEvent, nsEventStatus& aStatus,
    void* aData, bool aNeedsCallback) {
  // If the key event was consumed, keypress event shouldn't be fired.
  if (aStatus == nsEventStatus_eConsumeNoDefault) {
    return false;
  }

  // If the key shouldn't cause keypress events, don't fire them.
  if (!aKeyboardEvent.ShouldCauseKeypressEvents()) {
    return false;
  }

  // If the key isn't a printable key or just inputting one character or
  // no character, we should dispatch only one keypress.  Otherwise, i.e.,
  // if the key is a printable key and inputs multiple characters, keypress
  // event should be dispatched the count of inputting characters times.
  size_t keypressCount =
      aKeyboardEvent.mKeyNameIndex != KEY_NAME_INDEX_USE_STRING
          ? 1
          : std::max(static_cast<nsAString::size_type>(1),
                     aKeyboardEvent.mKeyValue.Length());
  bool isDispatched = false;
  bool consumed = false;
  for (size_t i = 0; i < keypressCount; i++) {
    aStatus = nsEventStatus_eIgnore;
    if (!DispatchKeyboardEventInternal(eKeyPress, aKeyboardEvent, aStatus,
                                       aData, i, aNeedsCallback)) {
      // The widget must have been gone.
      break;
    }
    isDispatched = true;
    if (!consumed) {
      consumed = (aStatus == nsEventStatus_eConsumeNoDefault);
    }
  }

  // If one of the keypress event was consumed, return ConsumeNoDefault.
  if (consumed) {
    aStatus = nsEventStatus_eConsumeNoDefault;
  }

  return isDispatched;
}

Maybe<QueryContentResult> TextEventDispatcher::QueryTextContent(
    uint32_t aOffset, uint32_t aLength) const {
  return QueryTextContent(static_cast<int64_t>(aOffset), aLength,
                          QueryContentOptions());
}

Maybe<QueryContentResult> TextEventDispatcher::QueryTextContent(
    int64_t aOffset, uint32_t aLength,
    const QueryContentOptions& aOptions) const {
  if (NS_WARN_IF(!mWidget) ||
      NS_WARN_IF(aOffset < 0 && !aOptions.mRelativeToInsertionPoint))
      [[unlikely]] {
    return Nothing{};
  }
  WidgetQueryContentEvent queryEvent(true, eQueryTextContent, mWidget);
  queryEvent.InitForQueryTextContent(aOffset, aLength, aOptions);
  // FYI: mWidget is grabbed by queryEvent so that it's safe to call
  // DispatchEvent without a local strong pointer.
  mWidget->DispatchEvent(&queryEvent);
  if (queryEvent.Failed()) [[unlikely]] {
    return Nothing{};
  }
  return std::move(queryEvent.mReply);
}

Maybe<QueryContentResult> TextEventDispatcher::QueryNormalSelection() const {
  return QuerySelection(SelectionType::eNormal);
}

Maybe<QueryContentResult> TextEventDispatcher::QueryNormalSelection(
    const QueryContentOptions& aOptions) const {
  return QuerySelection(SelectionType::eNormal, aOptions);
}

Maybe<QueryContentResult> TextEventDispatcher::QuerySelection(
    SelectionType aSelectionType) const {
  return QuerySelection(aSelectionType, QueryContentOptions());
}

Maybe<QueryContentResult> TextEventDispatcher::QuerySelection(
    SelectionType aSelectionType, const QueryContentOptions& aOptions) const {
  MOZ_ASSERT(aSelectionType != SelectionType::eNone);
  if (NS_WARN_IF(!mWidget)) [[unlikely]] {
    return Nothing{};
  }
  WidgetQueryContentEvent queryEvent(true, eQuerySelectedText, mWidget);
  queryEvent.InitForQuerySelectedText(aSelectionType, aOptions);
  // FYI: mWidget is grabbed by queryEvent so that it's safe to call
  // DispatchEvent without a local strong pointer.
  mWidget->DispatchEvent(&queryEvent);
  if (queryEvent.Failed()) [[unlikely]] {
    return Nothing{};
  }
  return std::move(queryEvent.mReply);
}

Maybe<QueryContentResult> TextEventDispatcher::QueryCaretRect(
    uint32_t aOffset) const {
  return QueryCaretRect(aOffset, QueryContentOptions());
}

Maybe<QueryContentResult> TextEventDispatcher::QueryCaretRect(
    int64_t aOffset, const QueryContentOptions& aOptions) const {
  if (NS_WARN_IF(!mWidget) ||
      NS_WARN_IF(aOffset < 0 && !aOptions.mRelativeToInsertionPoint))
      [[unlikely]] {
    return Nothing{};
  }
  WidgetQueryContentEvent queryEvent(true, eQueryCaretRect, mWidget);
  queryEvent.InitForQueryCaretRect(aOffset, aOptions);
  // FYI: mWidget is grabbed by queryEvent so that it's safe to call
  // DispatchEvent without a local strong pointer.
  mWidget->DispatchEvent(&queryEvent);
  if (queryEvent.Failed()) [[unlikely]] {
    return Nothing{};
  }
  return std::move(queryEvent.mReply);
}

Maybe<QueryContentResult> TextEventDispatcher::QueryTextRect(
    uint32_t aOffset, uint32_t aLength) const {
  return QueryTextRect(aOffset, aLength, QueryContentOptions());
}

Maybe<QueryContentResult> TextEventDispatcher::QueryTextRect(
    int64_t aOffset, uint32_t aLength,
    const QueryContentOptions& aOptions) const {
  if (NS_WARN_IF(!mWidget) ||
      NS_WARN_IF(aOffset < 0 && !aOptions.mRelativeToInsertionPoint))
      [[unlikely]] {
    return Nothing{};
  }
  WidgetQueryContentEvent queryEvent(true, eQueryTextRect, mWidget);
  queryEvent.InitForQueryTextRect(aOffset, aLength, aOptions);
  // FYI: mWidget is grabbed by queryEvent so that it's safe to call
  // DispatchEvent without a local strong pointer.
  mWidget->DispatchEvent(&queryEvent);
  if (queryEvent.Failed()) [[unlikely]] {
    return Nothing{};
  }
  return std::move(queryEvent.mReply);
}

Maybe<QueryContentResult> TextEventDispatcher::QueryTextRectArray(
    uint32_t aOffset, uint32_t aLength) const {
  return QueryTextRectArray(aOffset, aLength, QueryContentOptions());
}

Maybe<QueryContentResult> TextEventDispatcher::QueryTextRectArray(
    int64_t aOffset, uint32_t aLength,
    const QueryContentOptions& aOptions) const {
  if (NS_WARN_IF(!mWidget) || NS_WARN_IF(aOffset > UINT32_MAX) ||
      // FIXME: ContentEventHandler::OnQueryTextRectArray() should support
      // relative offset input (ContentCacheInParent::HandleQueryContentEvent()
      // supports it).
      NS_WARN_IF(aOptions.mRelativeToInsertionPoint) ||
      // FIXME: So, negative offset is always an error for now.
      NS_WARN_IF(aOffset < 0)) [[unlikely]] {
    return Nothing{};
  }
  WidgetQueryContentEvent queryEvent(true, eQueryTextRectArray, mWidget);
  queryEvent.InitForQueryTextRectArray(aOffset, aLength, aOptions);
  // FYI: mWidget is grabbed by queryEvent so that it's safe to call
  // DispatchEvent without a local strong pointer.
  mWidget->DispatchEvent(&queryEvent);
  if (queryEvent.Failed()) [[unlikely]] {
    return Nothing{};
  }
  return std::move(queryEvent.mReply);
}

/******************************************************************************
 * TextEventDispatcher::PendingComposition
 *****************************************************************************/

TextEventDispatcher::PendingComposition::PendingComposition() { Clear(); }

void TextEventDispatcher::PendingComposition::Clear() {
  mString.Truncate();
  mClauses = nullptr;
  mCaret.mRangeType = TextRangeType::eUninitialized;
  mReplacedNativeLineBreakers = false;
}

void TextEventDispatcher::PendingComposition::EnsureClauseArray() {
  if (mClauses) {
    return;
  }
  mClauses = new TextRangeArray();
}

nsresult TextEventDispatcher::PendingComposition::SetString(
    const nsAString& aString) {
  MOZ_ASSERT(!mReplacedNativeLineBreakers);
  mString = aString;
  return NS_OK;
}

nsresult TextEventDispatcher::PendingComposition::AppendClause(
    uint32_t aLength, TextRangeType aTextRangeType) {
  MOZ_ASSERT(!mReplacedNativeLineBreakers);

  if (NS_WARN_IF(!aLength)) {
    return NS_ERROR_INVALID_ARG;
  }

  switch (aTextRangeType) {
    case TextRangeType::eRawClause:
    case TextRangeType::eSelectedRawClause:
    case TextRangeType::eConvertedClause:
    case TextRangeType::eSelectedClause: {
      EnsureClauseArray();
      TextRange textRange;
      textRange.mStartOffset =
          mClauses->IsEmpty() ? 0 : mClauses->LastElement().mEndOffset;
      textRange.mEndOffset = textRange.mStartOffset + aLength;
      textRange.mRangeType = aTextRangeType;
      mClauses->AppendElement(textRange);
      return NS_OK;
    }
    default:
      return NS_ERROR_INVALID_ARG;
  }
}

nsresult TextEventDispatcher::PendingComposition::SetCaret(uint32_t aOffset,
                                                           uint32_t aLength) {
  MOZ_ASSERT(!mReplacedNativeLineBreakers);

  mCaret.mStartOffset = aOffset;
  mCaret.mEndOffset = mCaret.mStartOffset + aLength;
  mCaret.mRangeType = TextRangeType::eCaret;
  return NS_OK;
}

nsresult TextEventDispatcher::PendingComposition::Set(
    const nsAString& aString, const TextRangeArray* aRanges) {
  Clear();

  nsresult rv = SetString(aString);
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }

  if (!aRanges || aRanges->IsEmpty()) {
    // Create dummy range if mString isn't empty.
    if (!mString.IsEmpty()) {
      rv = AppendClause(mString.Length(), TextRangeType::eRawClause);
      if (NS_WARN_IF(NS_FAILED(rv))) {
        return rv;
      }
      ReplaceNativeLineBreakers();
    }
    return NS_OK;
  }

  // Adjust offsets in the ranges for XP linefeed character (only \n).
  for (uint32_t i = 0; i < aRanges->Length(); ++i) {
    TextRange range = aRanges->ElementAt(i);
    if (range.mRangeType == TextRangeType::eCaret) {
      mCaret = range;
    } else {
      EnsureClauseArray();
      mClauses->AppendElement(range);
    }
  }
  ReplaceNativeLineBreakers();
  return NS_OK;
}

void TextEventDispatcher::PendingComposition::ReplaceNativeLineBreakers() {
  mReplacedNativeLineBreakers = true;

  // If the composition string is empty, we don't need to do anything.
  if (mString.IsEmpty()) {
    return;
  }

  nsAutoString nativeString(mString);
  // Don't expose CRLF nor CR to web contents, instead, use LF.
  mString.ReplaceSubstring(u"\r\n"_ns, u"\n"_ns);
  mString.ReplaceSubstring(u"\r"_ns, u"\n"_ns);

  // If the length isn't changed, we don't need to adjust any offset and length
  // of mClauses nor mCaret.
  if (nativeString.Length() == mString.Length()) {
    return;
  }

  if (mClauses) {
    for (TextRange& clause : *mClauses) {
      AdjustRange(clause, nativeString);
    }
  }
  if (mCaret.mRangeType == TextRangeType::eCaret) {
    AdjustRange(mCaret, nativeString);
  }
}

// static
void TextEventDispatcher::PendingComposition::AdjustRange(
    TextRange& aRange, const nsAString& aNativeString) {
  TextRange nativeRange = aRange;
  // XXX Following code wastes runtime cost because this causes computing
  //     mStartOffset for each clause from the start of composition string.
  //     If we'd make TextRange have only its length, we don't need to do
  //     this.  However, this must not be so serious problem because
  //     composition string is usually short and separated as a few clauses.
  if (nativeRange.mStartOffset > 0) {
    nsAutoString preText(Substring(aNativeString, 0, nativeRange.mStartOffset));
    preText.ReplaceSubstring(u"\r\n"_ns, u"\n"_ns);
    aRange.mStartOffset = preText.Length();
  }
  if (nativeRange.Length() == 0) {
    aRange.mEndOffset = aRange.mStartOffset;
  } else {
    nsAutoString clause(Substring(aNativeString, nativeRange.mStartOffset,
                                  nativeRange.Length()));
    clause.ReplaceSubstring(u"\r\n"_ns, u"\n"_ns);
    aRange.mEndOffset = aRange.mStartOffset + clause.Length();
  }
}

nsresult TextEventDispatcher::PendingComposition::Flush(
    TextEventDispatcher* aDispatcher, nsEventStatus& aStatus,
    const WidgetEventTime* aEventTime) {
  aStatus = nsEventStatus_eIgnore;

  nsresult rv = aDispatcher->GetState();
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }

  if (mClauses && !mClauses->IsEmpty() &&
      mClauses->LastElement().mEndOffset != mString.Length()) {
    NS_WARNING(
        "Sum of length of the all clauses must be same as the string "
        "length");
    Clear();
    return NS_ERROR_ILLEGAL_VALUE;
  }
  if (mCaret.mRangeType == TextRangeType::eCaret) {
    if (mCaret.mEndOffset > mString.Length()) {
      NS_WARNING("Caret position is out of the composition string");
      Clear();
      return NS_ERROR_ILLEGAL_VALUE;
    }
    EnsureClauseArray();
    mClauses->AppendElement(mCaret);
  }

  // If the composition string is set without Set(), we need to replace native
  // line breakers in the composition string with XP line breaker.
  if (!mReplacedNativeLineBreakers) {
    ReplaceNativeLineBreakers();
  }

  RefPtr<TextEventDispatcher> kungFuDeathGrip(aDispatcher);
  nsCOMPtr<nsIWidget> widget(aDispatcher->mWidget);
  WidgetCompositionEvent compChangeEvent(true, eCompositionChange, widget);
  aDispatcher->InitEvent(compChangeEvent);
  if (aEventTime) {
    compChangeEvent.AssignEventTime(*aEventTime);
  }
  compChangeEvent.mData = mString;
  // If mString comes from TextInputProcessor, it may be void, but editor
  // requires non-void string even when it's empty.
  compChangeEvent.mData.SetIsVoid(false);
  if (mClauses) {
    MOZ_ASSERT(!mClauses->IsEmpty(),
               "mClauses must be non-empty array when it's not nullptr");
    compChangeEvent.mRanges = mClauses;
  }

  // While this method dispatches a composition event, some other event handler
  // cause more clauses to be added.  So, we should clear pending composition
  // before dispatching the event.
  Clear();

  rv = aDispatcher->StartCompositionAutomaticallyIfNecessary(aStatus,
                                                             aEventTime);
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }
  if (aStatus == nsEventStatus_eConsumeNoDefault) {
    return NS_OK;
  }
  aStatus = aDispatcher->DispatchEvent(widget, compChangeEvent);
  return NS_OK;
}

}  // namespace widget
}  // namespace mozilla
