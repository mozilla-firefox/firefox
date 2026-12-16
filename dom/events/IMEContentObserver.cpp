/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "IMEContentObserver.h"

#include <algorithm>

#include "ContentEventHandler.h"
#include "WritingModes.h"
#include "mozilla/Assertions.h"
#include "mozilla/AsyncEventDispatcher.h"
#include "mozilla/AutoRestore.h"
#include "mozilla/ErrorResult.h"
#include "mozilla/EventStateManager.h"
#include "mozilla/IMEStateManager.h"
#include "mozilla/Logging.h"
#include "mozilla/MouseEvents.h"
#include "mozilla/PresShell.h"
#include "mozilla/StaticPrefs_intl.h"
#include "mozilla/StaticPrefs_test.h"
#include "mozilla/TextComposition.h"
#include "mozilla/TextControlElement.h"
#include "mozilla/TextControlState.h"
#include "mozilla/TextEvents.h"
#include "mozilla/dom/AncestorIterator.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/EditContext.h"
#include "mozilla/dom/Element.h"
#include "mozilla/dom/Range.h"
#include "mozilla/dom/Selection.h"
#include "nsAtom.h"
#include "nsContentUtils.h"
#include "nsDocShell.h"
#include "nsElementTable.h"
#include "nsIContent.h"
#include "nsIFrame.h"
#include "nsINode.h"
#include "nsISelectionController.h"
#include "nsISupports.h"
#include "nsIWeakReferenceUtils.h"
#include "nsIWidget.h"
#include "nsPresContext.h"
#include "nsRefreshDriver.h"
#include "nsString.h"

namespace mozilla {

using RawNodePosition = ContentEventHandler::RawNodePosition;

using namespace dom;
using namespace widget;

LazyLogModule sIMECOLog("IMEContentObserver");
LazyLogModule sCacheLog("IMEContentObserverCache");

static const char* ToChar(bool aBool) { return aBool ? "true" : "false"; }

/**
 * Return flattened text length of aContent.  I.e., the length includes a line
 * break caused by the open tag of aContent if it's an element node.
 */
static Result<uint32_t, nsresult> ComputeTextLengthOfContent(
    const nsIContent& aContent, const Element* aRootElement) {
  if (const Text* textNode = Text::FromNode(aContent)) {
    return ContentEventHandler::GetNativeTextLength(*textNode);
  }
  return ContentEventHandler::GetFlatTextLengthInRange(
      RawNodePosition::Before(aContent), RawNodePosition::After(aContent),
      aRootElement);
}

/******************************************************************************
 * mozilla::IMEContentObserver
 ******************************************************************************/

NS_IMPL_CYCLE_COLLECTION_CLASS(IMEContentObserver)

NS_IMPL_CYCLE_COLLECTION_UNLINK_BEGIN(IMEContentObserver)
  nsAutoScriptBlocker scriptBlocker;

  tmp->NotifyIMEOfBlur();
  tmp->UnregisterObservers();

  NS_IMPL_CYCLE_COLLECTION_UNLINK(mRootElement)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mRootEditableNodeOrTextControlElement)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mDocShell)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mEditorBase)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mDocumentObserver)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mPendingTextChange.mStart.mContainer)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mPendingTextChange.mStart.mRef)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mPendingTextChange.mEnd.mContainer)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mPendingTextChange.mEnd.mRef)
  NS_IMPL_CYCLE_COLLECTION_UNLINK_WEAK_REFERENCE

  tmp->mIMENotificationRequests = nullptr;
  tmp->mESM = nullptr;
NS_IMPL_CYCLE_COLLECTION_UNLINK_END

NS_IMPL_CYCLE_COLLECTION_TRAVERSE_BEGIN(IMEContentObserver)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mWidget)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mFocusedWidget)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mRootElement)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mRootEditableNodeOrTextControlElement)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mDocShell)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mEditorBase)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mDocumentObserver)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mPendingTextChange.mStart.mContainer)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mPendingTextChange.mStart.mRef)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mPendingTextChange.mEnd.mContainer)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mPendingTextChange.mEnd.mRef)
NS_IMPL_CYCLE_COLLECTION_TRAVERSE_END

NS_INTERFACE_MAP_BEGIN_CYCLE_COLLECTION(IMEContentObserver)
  NS_INTERFACE_MAP_ENTRY(nsIMutationObserver)
  NS_INTERFACE_MAP_ENTRY(nsIReflowObserver)
  NS_INTERFACE_MAP_ENTRY(nsIScrollObserver)
  NS_INTERFACE_MAP_ENTRY(nsISupportsWeakReference)
  NS_INTERFACE_MAP_ENTRY_AMBIGUOUS(nsISupports, nsIReflowObserver)
NS_INTERFACE_MAP_END

NS_IMPL_CYCLE_COLLECTING_ADDREF(IMEContentObserver)
NS_IMPL_CYCLE_COLLECTING_RELEASE(IMEContentObserver)

void IMEContentObserver::Init(nsIWidget& aWidget, nsPresContext& aPresContext,
                              Element* aElement, EditorBase& aEditorBase) {
  State state = GetState();
  if (NS_WARN_IF(state == eState_Observing)) {
    return;  // Nothing to do.
  }

  bool firstInitialization = state != eState_StoppedObserving;
  if (!firstInitialization) {
    // If this is now trying to initialize with new contents, all observers
    // should be registered again for simpler implementation.
    UnregisterObservers();
    Clear();
  }

  mESM = aPresContext.EventStateManager();
  mESM->OnStartToObserveContent(this);

  mWidget = &aWidget;
  mIMENotificationRequests = &mWidget->IMENotificationRequestsRef();

  if (!InitWithEditor(aPresContext, aElement, aEditorBase)) {
    MOZ_LOG(sIMECOLog, LogLevel::Error,
            ("0x%p   Init() FAILED, due to InitWithEditor() "
             "failure",
             this));
    Clear();
    return;
  }

  if (firstInitialization) {
    // Now, try to send NOTIFY_IME_OF_FOCUS to IME via the widget.
    MaybeNotifyIMEOfFocusSet();
    // When this is called first time, IME has not received NOTIFY_IME_OF_FOCUS
    // yet since NOTIFY_IME_OF_FOCUS will be sent to widget asynchronously.
    // So, we need to do nothing here.  After NOTIFY_IME_OF_FOCUS has been
    // sent, OnIMEReceivedFocus() will be called and content, selection and/or
    // position changes will be observed
    return;
  }

  // When this is called after editor reframing (i.e., the root editable node
  // is also recreated), IME has usually received NOTIFY_IME_OF_FOCUS.  In this
  // case, we need to restart to observe content, selection and/or position
  // changes in new root editable node.
  ObserveEditableNode();

  if (!HasPendingNotifications()) {
    return;
  }

  // Some change events may wait to notify IME because this was being
  // initialized.  It is the time to flush them.
  FlushMergeableNotifications();
}

void IMEContentObserver::OnIMEReceivedFocus(
    const IMENotificationSender& aSender) {
  MOZ_ASSERT(mQueuedSender);
  MOZ_ASSERT(mQueuedSender == &aSender);

  // While Init() notifies IME of focus, pending layout may be flushed
  // because the notification may cause querying content.  Then, recursive
  // call of Init() with the latest content may occur.  In such case, we
  // shouldn't keep first initialization which notified IME of focus.
  if (GetState() != eState_Initializing) {
    MOZ_LOG(sIMECOLog, LogLevel::Warning,
            ("0x%p   OnIMEReceivedFocus(), "
             "but the state is not \"initializing\", so does nothing",
             this));
    return;
  }

  // NOTIFY_IME_OF_FOCUS might cause recreating IMEContentObserver
  // instance via IMEStateManager::UpdateIMEState().  So, this
  // instance might already have been destroyed, check it.
  if (!mRootElement) {
    MOZ_LOG(sIMECOLog, LogLevel::Warning,
            ("0x%p   OnIMEReceivedFocus(), "
             "but mRootElement has already been cleared, so does nothing",
             this));
    return;
  }

  // Start to observe which is needed by IME when IME actually has focus.
  ObserveEditableNode();
}

dom::Selection* IMEContentObserver::GetSelection() const {
  if (NS_WARN_IF(!mEditorBase) ||
      NS_WARN_IF(!mRootEditableNodeOrTextControlElement)) {
    return nullptr;
  }
  nsCOMPtr<nsISelectionController> selCon;
  if (mRootEditableNodeOrTextControlElement->IsElement()) {
    selCon = mEditorBase->GetSelectionController();
  } else {
    MOZ_ASSERT(mRootEditableNodeOrTextControlElement->IsDocument());
    selCon =
        mRootEditableNodeOrTextControlElement->AsDocument()->GetPresShell();
  }
  if (NS_WARN_IF(!selCon)) {
    return nullptr;
  }
  return selCon->GetSelection(nsISelectionController::SELECTION_NORMAL);
}

bool IMEContentObserver::InitWithEditor(nsPresContext& aPresContext,
                                        Element* aElement,
                                        EditorBase& aEditorBase) {
  mRootEditableNodeOrTextControlElement =
      aEditorBase.IsTextEditor()
          ? aEditorBase.GetExposedRoot()
          : IMEContentObserver::GetMostDistantInclusiveEditableAncestorNode(
                aPresContext, aElement);
  if (NS_WARN_IF(!mRootEditableNodeOrTextControlElement)) {
    return false;
  }
  MOZ_ASSERT_IF(aEditorBase.IsHTMLEditor() &&
                    mRootEditableNodeOrTextControlElement->IsInDesignMode(),
                IsForDesignMode());
  MOZ_ASSERT_IF(aEditorBase.IsHTMLEditor() &&
                    !mRootEditableNodeOrTextControlElement->IsInDesignMode(),
                !IsForDesignMode());
  MOZ_ASSERT_IF(aEditorBase.IsTextEditor(), !IsForDesignMode());

  mEditorBase = &aEditorBase;

  RefPtr<PresShell> presShell = aPresContext.GetPresShell();

  if (EditContext* editContext = aEditorBase.ComputeEditContext()) {
    mIsForEditContext = true;
    // If there's an active EditContext, set mRootElement from it directly,
    // instead of using ComputeRootElement(), since that looks at the selection
    // (see bug 2055955).
    mRootElement = editContext->GetAssociatedElement();
    MOZ_ASSERT(mRootElement,
               "Active EditContext should always have an associated element.");
  } else {
    RefPtr selection = GetSelection();
    if (NS_WARN_IF(!selection)) {
      return false;
    }

    mRootElement = ComputeRootElement(presShell);
    // If we're in the design mode, but there are no contents, this document
    // is not editable. However, this is not illegal. Don't warn.
    if (!mRootElement && IsForDesignMode()) {
      return false;
    }
    // Otherwise, there must be a root editable element.
    if (NS_WARN_IF(!mRootElement)) {
      return false;
    }
  }

  if (mEditorBase->IsTextEditor()) {
    MOZ_ASSERT(mRootElement);
    MOZ_ASSERT(mRootElement->GetFirstChild());
    if (auto* text = Text::FromNodeOrNull(
            mRootElement ? mRootElement->GetFirstChild() : nullptr)) {
      mTextControlValueLength = ContentEventHandler::GetNativeTextLength(*text);
    }
    mIsTextControl = true;
  }

  mDocShell = aPresContext.GetDocShell();
  if (NS_WARN_IF(!mDocShell)) {
    return false;
  }

  mDocumentObserver = new DocumentObserver(*this);

  return true;
}

Element* IMEContentObserver::ComputeRootElement(PresShell* aPresShell) const {
  if (NS_WARN_IF(!aPresShell) ||
      NS_WARN_IF(!mRootEditableNodeOrTextControlElement)) {
    return nullptr;
  }
  Selection* const selection = GetSelection();
  if (NS_WARN_IF(!selection)) {
    return nullptr;
  }

  if (mEditorBase->IsTextEditor()) {
    return mEditorBase->GetRoot();  // The anonymous <div>
  }

  // If there is a selection range, we should compute our root element from the
  // first range.
  if (const dom::Range* selRange = selection->GetRangeAt(0)) {
    MOZ_ASSERT(!mIsTextControl);
    if (NS_WARN_IF(!selRange->GetStartContainer())) {
      return nullptr;
    }

    // If an editing host has focus, our root element should be it.
    // Otherwise, if we're in the design mode, the <body> should be the our root
    // element if there is and startContainer is not outside of the <body>.
    // Otherwise, the document element should be used instead.
    return Element::FromNodeOrNull(
        selRange->GetStartContainer()->GetSelectionRootContent(
            aPresShell, nsINode::IgnoreOwnIndependentSelection::Yes,
            nsINode::AllowCrossShadowBoundary::No));
  }

  // If there is no selection range in the design mode, we should use the <body>
  // if there is. Otherwise, the document element.
  if (mRootEditableNodeOrTextControlElement->IsInDesignMode()) {
    MOZ_ASSERT(mRootEditableNodeOrTextControlElement->IsDocument());
    Element* const bodyElement =
        mRootEditableNodeOrTextControlElement->AsDocument()->GetBody();
    if (bodyElement && bodyElement->IsEditable()) {
      return bodyElement;
    }
    return mRootEditableNodeOrTextControlElement->AsDocument()
        ->GetRootElement();
  }

  // If an editing host has focus, it should be the our root element.
  return Element::FromNodeOrNull(
      mRootEditableNodeOrTextControlElement->GetSelectionRootContent(
          aPresShell, nsINode::IgnoreOwnIndependentSelection::Yes,
          nsINode::AllowCrossShadowBoundary::No));
}

void IMEContentObserver::Clear() {
  mPendingTextChange.Clear();
  mEditorBase = nullptr;
  mRootEditableNodeOrTextControlElement = nullptr;
  mRootElement = nullptr;
  mDocShell = nullptr;
  // Should be safe to clear mDocumentObserver here even though it grabs
  // this instance in most cases because this is called by Init() or Destroy().
  // The callers of Init() grab this instance with local RefPtr.
  // The caller of Destroy() also grabs this instance with local RefPtr.
  // So, this won't cause refcount of this instance become 0.
  mDocumentObserver = nullptr;
}

void IMEContentObserver::ObserveEditableNode() {
  MOZ_RELEASE_ASSERT(mRootElement);
  MOZ_RELEASE_ASSERT(GetState() != eState_Observing);

  // If this is called before sending NOTIFY_IME_OF_FOCUS (it's possible when
  // the editor is reframed before sending NOTIFY_IME_OF_FOCUS asynchronously),
  // the notification requests of mWidget may be different from after the widget
  // receives NOTIFY_IME_OF_FOCUS.   So, this should be called again by
  // OnIMEReceivedFocus() which is called after sending NOTIFY_IME_OF_FOCUS.
  if (!mIMEHasFocus) {
    MOZ_ASSERT(!mWidget || mNeedsToNotifyIMEOfFocusSet ||
                   mSendingNotification == NOTIFY_IME_OF_FOCUS,
               "Wow, OnIMEReceivedFocus() won't be called?");
    return;
  }

  mIsObserving = true;
  if (mEditorBase) {
    mEditorBase->SetIMEContentObserver(this);
  }

  MOZ_LOG(sIMECOLog, LogLevel::Info,
          ("0x%p ObserveEditableNode(), starting to observe 0x%p (%s)", this,
           mRootElement.get(), ToString(*mRootElement).c_str()));

  // For EditContext, we shouldn't observe the element for mutations,
  // since updating the text is only done through the updateText() method
  // or text input.
  if (!mIsForEditContext) {
    mRootElement->AddMutationObserver(this);
    // If it's in a document (should be so), we can use document observer to
    // reduce redundant computation of text change offsets.
    Document* doc = mRootElement->GetComposedDoc();
    if (doc) {
      RefPtr<DocumentObserver> documentObserver = mDocumentObserver;
      documentObserver->Observe(doc);
    }
  }

  if (mDocShell) {
    // Add scroll position listener and reflow observer to detect position
    // and size changes
    mDocShell->AddWeakScrollObserver(this);
    mDocShell->AddWeakReflowObserver(this);
  }
}

void IMEContentObserver::NotifyIMEOfBlur() {
  // Prevent any notifications to be sent IME.
  nsCOMPtr<nsIWidget> widget;
  mWidget.swap(widget);
  mIMENotificationRequests = nullptr;

  // If we hasn't been set focus, we shouldn't send blur notification to IME.
  if (!mIMEHasFocus) {
    return;
  }

  // mWidget must have been non-nullptr if IME has focus.
  MOZ_RELEASE_ASSERT(widget);

  RefPtr<IMEContentObserver> kungFuDeathGrip(this);

  MOZ_LOG(sIMECOLog, LogLevel::Info,
          ("0x%p NotifyIMEOfBlur(), sending NOTIFY_IME_OF_BLUR", this));

  // For now, we need to send blur notification in any condition because
  // we don't have any simple ways to send blur notification asynchronously.
  // After this call, Destroy() or Unlink() will stop observing the content
  // and forget everything.  Therefore, if it's not safe to send notification
  // when script blocker is unlocked, we cannot send blur notification after
  // that and before next focus notification.
  // Anyway, as far as we know, IME doesn't try to query content when it loses
  // focus.  So, this may not cause any problem.
  mIMEHasFocus = false;
  // Before sending blur notifications, we should clear the pending
  // notifications because they should not be sent after the blur notification.
  ClearPendingNotifications();
  IMEStateManager::NotifyIME(IMENotification(NOTIFY_IME_OF_BLUR), widget);

  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p   NotifyIMEOfBlur(), sent NOTIFY_IME_OF_BLUR", this));
}

void IMEContentObserver::UnregisterObservers() {
  if (!mIsObserving) {
    return;
  }

  MOZ_LOG(sIMECOLog, LogLevel::Info,
          ("0x%p UnregisterObservers(), stop observing 0x%p (%s)", this,
           mRootElement.get(),
           mRootElement ? ToString(*mRootElement).c_str() : "nullptr"));

  // The pending change cannot be tracked without observing the mutations.
  // Keep it as mTextChangeData if IME still needs it, e.g., when this is being
  // reinitialized.
  if (NeedsTextChangeNotification()) {
    FlushPendingTextChange();
    if (mNeedsToNotifyIMEOfTextChange &&
        NS_WARN_IF(!mTextChangeData.IsValid())) {
      MOZ_LOG_FMT(sIMECOLog, LogLevel::Error,
                  "{}   UnregisterObservers(), FAILED, due to failing to "
                  "compute the pending text change, IME won't be notified of "
                  "it",
                  static_cast<void*>(this));
    }
  }
  mPendingTextChange.Clear();
  if (!mTextChangeData.IsValid()) {
    mNeedsToNotifyIMEOfTextChange = false;
  }

  mIsObserving = false;
  mSelectionData.Clear();
  mFocusedWidget = nullptr;

  if (mEditorBase) {
    mEditorBase->SetIMEContentObserver(nullptr);
  }

  if (mRootElement) {
    mRootElement->RemoveMutationObserver(this);
  }

  if (mDocumentObserver) {
    RefPtr<DocumentObserver> documentObserver = mDocumentObserver;
    documentObserver->StopObserving();
  }

  if (mDocShell) {
    mDocShell->RemoveWeakScrollObserver(this);
    mDocShell->RemoveWeakReflowObserver(this);
  }
}

nsPresContext* IMEContentObserver::GetPresContext() const {
  return mESM ? mESM->GetPresContext() : nullptr;
}

void IMEContentObserver::Destroy() {
  // WARNING: When you change this method, you have to check Unlink() too.

  // Note that don't send any notifications later from here.  I.e., notify
  // IMEStateManager of the blur synchronously because IMEStateManager needs to
  // stop notifying the main process if this is requested by the main process.
  NotifyIMEOfBlur();
  UnregisterObservers();
  Clear();

  mWidget = nullptr;
  mIMENotificationRequests = nullptr;

  if (mESM) {
    mESM->OnStopObservingContent(this);
    mESM = nullptr;
  }
}

bool IMEContentObserver::Destroyed() const { return !mWidget; }

void IMEContentObserver::DisconnectFromEventStateManager() { mESM = nullptr; }

bool IMEContentObserver::MaybeReinitialize(nsIWidget& aWidget,
                                           nsPresContext& aPresContext,
                                           Element* aElement,
                                           EditorBase& aEditorBase) {
  if (!IsObservingElement(aPresContext, aElement)) {
    return false;
  }

  if (GetState() == eState_StoppedObserving) {
    Init(aWidget, aPresContext, aElement, aEditorBase);
  }
  return IsObserving(aPresContext, aElement);
}

bool IMEContentObserver::IsObserving(const nsPresContext& aPresContext,
                                     const Element* aElement) const {
  if (GetState() != eState_Observing) {
    return false;
  }
  // If aElement is not a text control, aElement is an editing host or entire
  // the document is editable in the design mode.  Therefore, return false if
  // we're observing an anonymous subtree of a text control.
  const auto* const textControlElement =
      TextControlElement::FromNodeOrNull(aElement);
  if (!textControlElement ||
      !textControlElement->IsSingleLineTextControlOrTextArea()) {
    if (mIsTextControl) {
      return false;
    }
  }
  // If aElement is a text control, return true if we're observing the anonymous
  // subtree of aElement.  Therefore, return false if we're observing with
  // HTMLEditor.
  else if (!mIsTextControl) {
    return false;
  }
  const bool hasEditContext =
      aElement && aElement->HasFlag(ELEMENT_HAS_EDIT_CONTEXT);
  if (hasEditContext != mIsForEditContext) {
    // For EditContext, we don't observe DOM mutations. So we should
    // return false here if aElement has an EditContext and we don't,
    // or vice versa.
    return false;
  }
  return IsObservingElement(aPresContext, aElement);
}

bool IMEContentObserver::IsBeingInitializedFor(
    const nsPresContext& aPresContext, const Element* aElement,
    const EditorBase& aEditorBase) const {
  return GetState() == eState_Initializing && mEditorBase == &aEditorBase &&
         IsObservingElement(aPresContext, aElement);
}

bool IMEContentObserver::IsObserving(
    const TextComposition& aTextComposition) const {
  if (GetState() != eState_Observing) {
    return false;
  }
  nsPresContext* const presContext = aTextComposition.GetPresContext();
  if (NS_WARN_IF(!presContext)) {
    return false;
  }
  if (presContext != GetPresContext()) {
    return false;  // observing different document
  }
  auto* const elementHavingComposition =
      Element::FromNodeOrNull(aTextComposition.GetEventTargetNode());
  bool isObserving = IsObservingElement(*presContext, elementHavingComposition);
#ifdef DEBUG
  if (isObserving) {
    if (mIsTextControl) {
      MOZ_ASSERT(elementHavingComposition);
      MOZ_ASSERT(elementHavingComposition->IsTextControlElement(),
                 "Should've never started to observe non-text-control element");
      // XXX Our fake focus move has not been implemented properly. So, the
      // following assertions may fail, but I don't like to make the failures
      // cause crash even in debug builds because it may block developers to
      // debug web-compat issues.  On the other hand, it'd be nice if we can
      // detect the bug with automated tests.  Therefore, the following
      // assertions are NS_ASSERTION.
      NS_ASSERTION(static_cast<TextControlElement*>(elementHavingComposition)
                       ->IsSingleLineTextControlOrTextArea(),
                   "Should've stopped observing when the type is changed");
      NS_ASSERTION(!elementHavingComposition->IsInDesignMode(),
                   "Should've stopped observing when the design mode started");
    } else if (elementHavingComposition) {
      NS_ASSERTION(
          !elementHavingComposition->IsTextControlElement() ||
              !static_cast<TextControlElement*>(elementHavingComposition)
                   ->IsSingleLineTextControlOrTextArea(),
          "Should've never started to observe text-control element or "
          "stopped observing it when the type is changed");
    } else {
      MOZ_ASSERT(presContext->GetPresShell());
      MOZ_ASSERT(presContext->GetPresShell()->GetDocument());
      NS_ASSERTION(
          presContext->GetPresShell()->GetDocument()->IsInDesignMode(),
          "Should be observing entire the document only in the design mode");
    }
  }
#endif  // #ifdef DEBUG
  return isObserving;
}

IMEContentObserver::State IMEContentObserver::GetState() const {
  if (!mRootElement || !mRootEditableNodeOrTextControlElement) {
    return eState_NotObserving;  // failed to initialize or finalized.
  }
  if (!mRootElement->IsInComposedDoc()) {
    // the focused editor has already been reframed.
    return eState_StoppedObserving;
  }
  return mIsObserving ? eState_Observing : eState_Initializing;
}

bool IMEContentObserver::IsObservingElement(const nsPresContext& aPresContext,
                                            const Element* aElement) const {
  MOZ_ASSERT_IF(aElement,
                aElement->GetPresContext(
                    Element::PresContextFor::eForComposedDoc) == &aPresContext);

  if (GetPresContext() != &aPresContext) {
    return false;
  }
  // If this is initialized with a TextEditor,
  // mRootEditableNodeOrTextControlElement is a text control element. Therefore,
  // aElement should be aElement.
  if (mIsTextControl) {
    return !aElement->IsInDesignMode() &&
           aElement == mRootEditableNodeOrTextControlElement;
  }
  if (!mRootEditableNodeOrTextControlElement || !mRootElement) [[unlikely]] {
    return false;
  }
  // If mRootElement is not an inclusive descendant of the root editable node,
  // it means that mRootElement was a nested editing host in the focused editing
  // host, but now it's moved outside the editing host. In this case, we should
  // not reuse this instance because we need to observe the focused editing
  // host, but we have observed the nested editing host which is now not
  // focused.
  if (!mRootElement->IsInclusiveDescendantOf(
          mRootEditableNodeOrTextControlElement)) [[unlikely]] {
    return false;
  }
  // If design mode state has been changed, IMEContentObserver shouldn't be
  // reused because we handle differently between contenteditable and design
  // mode.
  if (IsForDesignMode()) {
    // If this was initialized for the design mode,
    // mRootEditableNodeOrTextControlElement is the document node. If the
    // document is not in the design mode, this instance shouldn't be reused for
    // contenteditable.
    if (!mRootEditableNodeOrTextControlElement->IsInDesignMode()) {
      return false;
    }
    // In the design mode, GetMostDistantInclusiveEditableAncestorNode() returns
    // the document so that we need to check whether mRootElement is the same.
    return mRootElement && (!aElement || aElement->IsInDesignMode()) &&
           mRootElement == ComputeRootElement(aPresContext.GetPresShell());
  }

  // If this is initialized with an HTMLEditor,
  // mRootEditableNodeOrTextControlElement is an editing host when this is
  // initialized.  However, its ancestor may become editable.  Therefore, we
  // need to check whether it's still an editing host.
  return mRootEditableNodeOrTextControlElement ==
         IMEContentObserver::GetMostDistantInclusiveEditableAncestorNode(
             aPresContext, aElement);
}

// static
nsINode* IMEContentObserver::GetMostDistantInclusiveEditableAncestorNode(
    const nsPresContext& aPresContext, const Element* aElement) {
  if (aElement) {
    // If the focused content is in design mode, return is composed document
    // because aElement may be in UA widget shadow tree.
    if (aElement->IsInDesignMode()) {
      return aElement->GetComposedDoc();
    }
    // Otherwise, return the editing host.
    return aElement->GetEditingHost();
  }

  return aPresContext.Document() && aPresContext.Document()->IsInDesignMode()
             ? aPresContext.Document()
             : nullptr;
}

bool IMEContentObserver::IsEditorHandlingEventForComposition() const {
  if (!mWidget) {
    return false;
  }
  RefPtr<TextComposition> composition =
      IMEStateManager::GetTextCompositionFor(mWidget);
  if (!composition) {
    return false;
  }
  return composition->EditorIsHandlingLatestChange();
}

bool IMEContentObserver::IsPreparingTextEditor() const {
  if (!mIsTextControl || !mRootEditableNodeOrTextControlElement) [[unlikely]] {
    return false;
  }
  const auto* textControl =
      TextControlElement::FromNode(mRootEditableNodeOrTextControlElement);
  MOZ_ASSERT(textControl);
  const auto* state = textControl->GetTextControlState();
  if (!state) [[unlikely]] {
    return false;
  }
  return state->IsPreparingEditor();
}

bool IMEContentObserver::IsEditorComposing() const {
  // Note that don't use TextComposition here. The important thing is,
  // whether the editor already started to handle composition because
  // web contents can change selection, text content and/or something from
  // compositionstart event listener which is run before EditorBase handles it.
  if (NS_WARN_IF(!mEditorBase)) {
    return false;
  }
  return mEditorBase->IsIMEComposing();
}

nsresult IMEContentObserver::GetSelectionAndRoot(Selection** aSelection,
                                                 Element** aRootElement) const {
  auto* selection = GetSelection();
  if (!selection || !mRootElement) {
    return NS_ERROR_NOT_AVAILABLE;
  }

  NS_ASSERTION(mRootElement, "uninitialized content observer");
  NS_ADDREF(*aSelection = selection);
  NS_ADDREF(*aRootElement = mRootElement);
  return NS_OK;
}

void IMEContentObserver::OnSelectionChange(Selection& aSelection) {
  if (!mIsObserving || !mWidget) {
    return;
  }
  if (mIsForEditContext) {
    // For EditContext, we notify the IME of selection change only when
    // EditContext.updateSelection() is called, since the DOM selection
    // should not be used by the IME.
    return;
  }

  bool duringComposition = IsEditorComposing();
  bool causedByComposition =
      IsEditorHandlingEventForComposition() ||
      // Treat the selection changes during initializing `TextEditor` because it
      // inherits the composition from the previous one.
      (mIsTextControl && duringComposition && IsPreparingTextEditor());
  bool causedBySelectionEvent = TextComposition::IsHandlingSelectionEvent();
  MaybeNotifyIMEOfSelectionChange(causedByComposition, causedBySelectionEvent,
                                  duringComposition);
}

void IMEContentObserver::ScrollPositionChanged() {
  if (!NeedsLayoutChangeNotification()) {
    return;
  }

  // This may occur continuously. So, let's wait for some things to query the
  // result because it'll require to flush the layout and compute the character
  // rects with the expensive paths.
  MaybeNotifyIMEOfLayoutChange(Immediately::No);
}

NS_IMETHODIMP
IMEContentObserver::Reflow(DOMHighResTimeStamp aStart,
                           DOMHighResTimeStamp aEnd) {
  if (!NeedsLayoutChangeNotification()) {
    return NS_OK;
  }

  MaybeNotifyIMEOfLayoutChange(Immediately::Yes);
  return NS_OK;
}

NS_IMETHODIMP
IMEContentObserver::ReflowInterruptible(DOMHighResTimeStamp aStart,
                                        DOMHighResTimeStamp aEnd) {
  if (!NeedsLayoutChangeNotification()) {
    return NS_OK;
  }

  MaybeNotifyIMEOfLayoutChange(Immediately::Yes);
  return NS_OK;
}

nsresult IMEContentObserver::HandleQueryContentEvent(
    WidgetQueryContentEvent* aEvent) {
  // If the instance has normal selection cache and the query event queries
  // normal selection's range, it should use the cached selection which was
  // sent to the widget.  However, if this instance has already received new
  // selection change notification but hasn't updated the cache yet (i.e.,
  // not sending selection change notification to IME, don't use the cached
  // value.  Note that don't update selection cache here since if you update
  // selection cache here, IMENotificationSender won't notify IME of selection
  // change because it looks like that the selection isn't actually changed.
  const bool isSelectionCacheAvailable =
      mSelectionData.IsInitialized() && !mNeedsToNotifyIMEOfSelectionChange;
  if (isSelectionCacheAvailable && aEvent->mMessage == eQuerySelectedText &&
      aEvent->mInput.mSelectionType == SelectionType::eNormal) {
    aEvent->EmplaceReply();
    if (mSelectionData.HasRange()) {
      aEvent->mReply->mOffsetAndData.emplace(mSelectionData.mOffset,
                                             mSelectionData.String(),
                                             OffsetAndDataFor::SelectedString);
      aEvent->mReply->mReversed = mSelectionData.mReversed;
    }
    aEvent->mReply->mContentsRoot = mRootElement;
    aEvent->mReply->mWritingMode = mSelectionData.GetWritingMode();
    // The selection cache in IMEContentObserver must always have been in
    // an editing host (or an editable anonymous <div> element).  Therefore,
    // we set mIsEditableContent to true here even though it's already been
    // blurred or changed its editable state but the selection cache has not
    // been invalidated yet.
    aEvent->mReply->mIsEditableContent = true;
    MOZ_LOG(sIMECOLog, LogLevel::Debug,
            ("0x%p HandleQueryContentEvent(aEvent={ "
             "mMessage=%s, mReply=%s })",
             this, ToChar(aEvent->mMessage), ToString(aEvent->mReply).c_str()));
    return NS_OK;
  }

  MOZ_LOG(sIMECOLog, LogLevel::Info,
          ("0x%p HandleQueryContentEvent(aEvent={ mMessage=%s })", this,
           ToChar(aEvent->mMessage)));

  // If we can make the event's input offset absolute with TextComposition or
  // mSelection, we should set it here for reducing the cost of computing
  // selection start offset.  If ContentEventHandler receives a
  // WidgetQueryContentEvent whose input offset is relative to insertion point,
  // it computes current selection start offset (this may be expensive) and
  // make the offset absolute value itself.
  // Note that calling MakeOffsetAbsolute() makes the event a query event with
  // absolute offset.  So, ContentEventHandler doesn't pay any additional cost
  // after calling MakeOffsetAbsolute() here.
  if (aEvent->mInput.mRelativeToInsertionPoint &&
      aEvent->mInput.IsValidEventMessage(aEvent->mMessage)) {
    RefPtr<TextComposition> composition =
        IMEStateManager::GetTextCompositionFor(aEvent->mWidget);
    if (composition) {
      uint32_t compositionStart = composition->NativeOffsetOfStartComposition();
      if (NS_WARN_IF(!aEvent->mInput.MakeOffsetAbsolute(compositionStart))) {
        return NS_ERROR_FAILURE;
      }
    } else if (isSelectionCacheAvailable && mSelectionData.HasRange()) {
      const uint32_t selectionStart = mSelectionData.mOffset;
      if (NS_WARN_IF(!aEvent->mInput.MakeOffsetAbsolute(selectionStart))) {
        return NS_ERROR_FAILURE;
      }
    }
  }

  AutoRestore<bool> handling(mIsHandlingQueryContentEvent);
  mIsHandlingQueryContentEvent = true;
  ContentEventHandler handler(GetPresContext());
  nsresult rv = handler.HandleQueryContentEvent(aEvent);
  if (NS_WARN_IF(Destroyed())) {
    // If this has already destroyed during querying the content, the query
    // is outdated even if it's succeeded.  So, make the query fail.
    aEvent->mReply.reset();
    MOZ_LOG(sIMECOLog, LogLevel::Warning,
            ("0x%p   HandleQueryContentEvent(), WARNING, "
             "IMEContentObserver has been destroyed during the query, "
             "making the query fail",
             this));
    return rv;
  }

  if (aEvent->Succeeded() &&
      NS_WARN_IF(aEvent->mReply->mContentsRoot != mRootElement)) {
    // Focus has changed unexpectedly, so make the query fail.
    aEvent->mReply.reset();
  }
  return rv;
}

nsresult IMEContentObserver::MaybeHandleSelectionEvent(
    nsPresContext* aPresContext, WidgetSelectionEvent* aEvent) {
  MOZ_ASSERT(aEvent);
  MOZ_ASSERT(aEvent->mMessage == eSetSelection);
  if (mIsForEditContext) {
    // It's possible for this to fail if the web app does not handle
    // EditContext characterboundsupdate events, since we suppress
    // IME notifications until updateCharacterBounds() is called.
    NS_WARNING_ASSERTION(!mNeedsToNotifyIMEOfSelectionChange,
                         "Selection cache has not been updated yet");
  } else {
    NS_ASSERTION(!mNeedsToNotifyIMEOfSelectionChange,
                 "Selection cache has not been updated yet");
  }

  MOZ_LOG_FMT(sIMECOLog, LogLevel::Debug,
              "{} MaybeHandleSelectionEvent(aEvent={{ "
              "mMessage={}, mOffset={}, mLength={}, mDirection={}, "
              "mExpandToClusterBoundary={} }}), "
              "mSelectionData={}",
              static_cast<void*>(this), ToChar(aEvent->mMessage),
              aEvent->mOffset, aEvent->mLength, aEvent->mDirection,
              aEvent->mExpandToClusterBoundary, ToString(mSelectionData));

  // When we have Selection cache, and the caller wants to set same selection
  // range, we shouldn't try to compute same range because it may be impossible
  // if the range boundary is around element boundaries which won't be
  // serialized with line breaks like close tags of inline elements.  In that
  // case, inserting new text at different point may be different from intention
  // of users or web apps which set current selection.
  if (!mNeedsToNotifyIMEOfSelectionChange && mSelectionData.IsInitialized() &&
      mSelectionData.HasRange() &&
      mSelectionData.StartOffset() == aEvent->mOffset &&
      mSelectionData.Length() == aEvent->mLength &&
      mSelectionData.mReversed == aEvent->IsReversed()) {
    if (RefPtr<Selection> selection = GetSelection()) {
      selection->ScrollIntoView(nsISelectionController::SELECTION_FOCUS_REGION);
    }
    aEvent->mSucceeded = true;
    return NS_OK;
  }

  ContentEventHandler handler(aPresContext);
  return handler.OnSelectionEvent(aEvent);
}

bool IMEContentObserver::OnMouseButtonEvent(nsPresContext& aPresContext,
                                            WidgetMouseEvent& aMouseEvent) {
  if (!mIMENotificationRequests ||
      !mIMENotificationRequests->contains(
          IMENotificationRequest::MouseEventOnChar)) {
    return false;
  }
  if (!aMouseEvent.IsTrusted() || aMouseEvent.DefaultPrevented() ||
      !aMouseEvent.mWidget) {
    return false;
  }
  // Now, we need to notify only mouse down and mouse up event.
  switch (aMouseEvent.mMessage) {
    case eMouseUp:
    case eMouseDown:
      break;
    default:
      return false;
  }
  if (NS_WARN_IF(!mWidget) || NS_WARN_IF(mWidget->Destroyed())) {
    return false;
  }

  WidgetQueryContentEvent queryCharAtPointEvent(true, eQueryCharacterAtPoint,
                                                aMouseEvent.mWidget);
  queryCharAtPointEvent.mRefPoint = aMouseEvent.mRefPoint;
  ContentEventHandler handler(&aPresContext);
  handler.OnQueryCharacterAtPoint(&queryCharAtPointEvent);
  if (NS_WARN_IF(queryCharAtPointEvent.Failed()) ||
      queryCharAtPointEvent.DidNotFindChar()) {
    return false;
  }

  // The widget might be destroyed during querying the content since it
  // causes flushing layout.
  if (!mWidget || NS_WARN_IF(mWidget->Destroyed())) {
    return false;
  }

  // The result character rect is relative to the top level widget.
  // We should notify it with offset in the widget.
  nsIWidget* topLevelWidget = mWidget->GetTopLevelWidget();
  if (topLevelWidget && topLevelWidget != mWidget) {
    queryCharAtPointEvent.mReply->mRect.MoveBy(
        topLevelWidget->WidgetToScreenOffset() -
        mWidget->WidgetToScreenOffset());
  }
  // The refPt is relative to its widget.
  // We should notify it with offset in the widget.
  if (aMouseEvent.mWidget != mWidget) {
    queryCharAtPointEvent.mRefPoint +=
        aMouseEvent.mWidget->WidgetToScreenOffset() -
        mWidget->WidgetToScreenOffset();
  }

  IMENotification notification(NOTIFY_IME_OF_MOUSE_BUTTON_EVENT);
  notification.mMouseButtonEventData.emplace(
      IMENotification::MouseButtonEventData{
          aMouseEvent.mMessage, queryCharAtPointEvent.mReply->StartOffset(),
          queryCharAtPointEvent.mRefPoint, queryCharAtPointEvent.mReply->mRect,
          aMouseEvent.mButton, aMouseEvent.mButtons, aMouseEvent.mModifiers});

  nsresult rv = IMEStateManager::NotifyIME(notification, mWidget);
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return false;
  }

  bool consumed = (rv == NS_SUCCESS_EVENT_CONSUMED);
  if (consumed) {
    aMouseEvent.PreventDefault();
  }
  return consumed;
}

void IMEContentObserver::CharacterDataWillChange(
    nsIContent* aContent, const CharacterDataChangeInfo& aInfo) {
  if (!NeedsTextChangeNotification() || !aContent->IsText() ||
      !nsContentUtils::IsInSameAnonymousTree(mRootElement, aContent)) {
    // Ignore if it's a comment node, a node in a shadow tree or so, or some
    // other invisible data node.
    return;
  }
  MOZ_ASSERT(mPreCharacterDataChangeLength < 0,
             "CharacterDataChanged() should've reset "
             "mPreCharacterDataChangeLength");

  mPreCharacterDataChangeLength = ContentEventHandler::GetNativeTextLength(
      *aContent->AsText(), aInfo.mChangeStart, aInfo.mChangeEnd);
  MOZ_ASSERT(
      mPreCharacterDataChangeLength >= aInfo.mChangeEnd - aInfo.mChangeStart,
      "The computed length must be same as or larger than XP length");
}

void IMEContentObserver::CharacterDataChanged(
    nsIContent* aContent, const CharacterDataChangeInfo& aInfo) {
  if (!aContent->IsText() ||
      !nsContentUtils::IsInSameAnonymousTree(mRootElement, aContent)) {
    // Ignore if it's a comment node, a node in a shadow tree or so, or some
    // other invisible data node.
    return;
  }

  // Let TextComposition have a change to update composition string range in
  // the text node if the change is caused by the web apps.
  if (mWidget && !IsEditorHandlingEventForComposition()) {
    if (RefPtr<TextComposition> composition =
            IMEStateManager::GetTextCompositionFor(mWidget)) {
      composition->OnCharacterDataChanged(*aContent->AsText(), aInfo);
    }
  }

  const Text& text = *aContent->AsText();
  mPendingTextChange.CharacterDataChanged(text, aInfo);

  if (!NeedsTextChangeNotification()) {
    return;
  }

  const int64_t removedLength = mPreCharacterDataChangeLength;
  mPreCharacterDataChangeLength = -1;

  MOZ_ASSERT(removedLength >= 0,
             "mPreCharacterDataChangeLength should've been set by "
             "CharacterDataWillChange()");
  if (NS_WARN_IF(removedLength < 0)) {
    return;
  }

  const uint32_t replacedEnd = aInfo.mChangeStart + aInfo.mReplaceLength;
  const uint32_t addedLength = ContentEventHandler::GetNativeTextLength(
      text, aInfo.mChangeStart, replacedEnd);
  if (!removedLength && !addedLength) {
    return;
  }

  AddPendingTextChange(
      RawRangeBoundary(aContent, aInfo.mChangeStart,
                       RangeBoundarySetBy::Offset),
      RawRangeBoundary(aContent, replacedEnd, RangeBoundarySetBy::Offset),
      static_cast<int64_t>(addedLength) - removedLength, DOMChanged::Yes);
}

void IMEContentObserver::EditContextTextChanged(uint32_t aRangeStart,
                                                uint32_t aRangeEnd,
                                                const nsAString& aText) {
  TextChangeData data(aRangeStart, aRangeEnd, aRangeStart + aText.Length(),
                      IsEditorHandlingEventForComposition(),
                      IsEditorComposing());
  MaybeNotifyIMEOfTextChange(data);
}

void IMEContentObserver::EditContextSelectionChanged() {
  bool causedByComposition = IsEditorHandlingEventForComposition();
  bool causedBySelectionEvent = TextComposition::IsHandlingSelectionEvent();
  bool duringComposition = IsEditorComposing();
  MaybeNotifyIMEOfSelectionChange(causedByComposition, causedBySelectionEvent,
                                  duringComposition);
}

void IMEContentObserver::EditContextPositionChanged() {
  MaybeNotifyIMEOfLayoutChange(Immediately::No);
}

void IMEContentObserver::ContentAdded(nsINode* aContainer,
                                      nsIContent* aFirstContent,
                                      nsIContent* aLastContent) {
  if (!NeedsTextChangeNotification() ||
      !nsContentUtils::IsInSameAnonymousTree(mRootElement, aFirstContent)) {
    return;
  }

  // We can skip everything when a padding <br> element is added since its text
  // length is 0.
  if (aFirstContent == aLastContent) {
    if (const auto* brElement = HTMLBRElement::FromNode(aFirstContent)) {
      if (MOZ_LIKELY(!brElement->HasChildNodes()) &&
          (brElement->IsPaddingForEmptyEditor() ||
           brElement->IsPaddingForEmptyLastLine())) {
        return;
      }
    }
  }

  MOZ_ASSERT_IF(aFirstContent, aFirstContent->GetParentNode() == aContainer);
  MOZ_ASSERT_IF(aLastContent, aLastContent->GetParentNode() == aContainer);

  const Result<uint32_t, nsresult> lengthOrError =
      aFirstContent == aLastContent
          ? ComputeTextLengthOfContent(*aFirstContent, mRootElement)
          : ContentEventHandler::GetFlatTextLengthInRange(
                RawNodePosition::Before(*aFirstContent),
                RawNodePosition::After(*aLastContent), mRootElement);
  if (NS_WARN_IF(lengthOrError.isErr()) || !lengthOrError.inspect()) {
    return;
  }

  AddPendingTextChange(
      RawRangeBoundary(aContainer, aFirstContent->GetPreviousSibling()),
      RawRangeBoundary(aContainer, aLastContent), lengthOrError.inspect(),
      DOMChanged::Yes);
}

void IMEContentObserver::ContentAppended(nsIContent* aFirstNewContent,
                                         const ContentAppendInfo&) {
  nsIContent* parent = aFirstNewContent->GetParent();
  MOZ_ASSERT(parent);
  ContentAdded(parent, aFirstNewContent, parent->GetLastChild());
}

void IMEContentObserver::ContentInserted(nsIContent* aChild,
                                         const ContentInsertInfo&) {
  MOZ_ASSERT(aChild);
  ContentAdded(aChild->GetParentNode(), aChild, aChild);
}

void IMEContentObserver::ContentWillBeRemoved(nsIContent* aChild,
                                              const ContentRemoveInfo&) {
  // mPendingTextChange may refer to aChild or its descendants, e.g., when
  // aChild has been inserted or the text in it has been changed since the last
  // flush. The early returns below do not notify IME of the removal, e.g., when
  // aChild is a padding <br> element or its text length is 0.  However, even in
  // such cases, mPendingTextChange needs to be updated to keep its boundaries
  // in the DOM.
  if (mRootElement) {
    mPendingTextChange.ContentWillBeRemoved(*aChild, *mRootElement);
  }

  if (!NeedsTextChangeNotification() ||
      !nsContentUtils::IsInSameAnonymousTree(mRootElement, aChild)) {
    return;
  }

  // We can skip everything when padding <br> element is removed since its text
  // length is 0.
  if (const auto* brElement = HTMLBRElement::FromNode(aChild)) {
    if (MOZ_LIKELY(!brElement->HasChildNodes()) &&
        (brElement->IsPaddingForEmptyEditor() ||
         brElement->IsPaddingForEmptyLastLine())) {
      return;
    }
  }

  const Result<uint32_t, nsresult> lengthOrError =
      ComputeTextLengthOfContent(*aChild, mRootElement);
  if (NS_WARN_IF(lengthOrError.isErr()) || !lengthOrError.inspect()) {
    return;
  }

  // The point is still valid after removing aChild.
  const RawRangeBoundary point(aChild->GetParentNode(),
                               aChild->GetPreviousSibling());
  AddPendingTextChange(point, point,
                       -static_cast<int64_t>(lengthOrError.inspect()),
                       DOMChanged::No);
}

void IMEContentObserver::AddPendingTextChange(
    const RawRangeBoundary& aStart, const RawRangeBoundary& aEnd,
    int64_t aDifference, [[maybe_unused]] DOMChanged aDOMChanged) {
  MOZ_ASSERT(mRootElement);
  MOZ_ASSERT(aStart.IsSet());
  MOZ_ASSERT(aEnd.IsSet());

#ifdef DEBUG
  if (!mPendingTextChange.HasChange() &&
      StaticPrefs::test_ime_content_observer_assert_valid_cache()) {
    const Result<uint32_t, nsresult> lengthOrError =
        ContentEventHandler::GetFlatTextLengthInRange(
            RawNodePosition::BeforeFirstContentOf(*mRootElement),
            RawNodePosition::AtEndOf(*mRootElement), mRootElement);
    MOZ_ASSERT(lengthOrError.isOk());
    if (lengthOrError.isOk()) {
      mPendingTextChange.mFlatTextLengthBeforeChange =
          Some(static_cast<uint32_t>(
              lengthOrError.inspect() -
              (aDOMChanged == DOMChanged::Yes ? aDifference : 0)));
    }
  }
#endif  // #ifdef DEBUG

  if (!mPendingTextChange.HasChange()) {
    mPendingTextChange.mStart.Set(aStart);
    mPendingTextChange.mEnd.Set(aEnd);
  } else {
    // No boundary of the pending change is between aStart and aEnd.  Therefore,
    // comparing only aStart is enough, and when web apps modify the DOM in the
    // tree order, the first comparison is enough.
    const Maybe<int32_t> orderToEnd =
        mPendingTextChange.mEnd.Compare(aStart, *mRootElement);
    if (orderToEnd.isSome() && *orderToEnd >= 0) {
      mPendingTextChange.mEnd.Set(aEnd);
    } else {
      const Maybe<int32_t> orderToStart =
          orderToEnd.isSome()
              ? mPendingTextChange.mStart.Compare(aStart, *mRootElement)
              : Nothing();
      if (orderToStart.isNothing()) [[unlikely]] {
        // Treat all content as changed if we fail to compare the points.
        MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                    "{}   AddPendingTextChange(), Warning, notifying IME of a "
                    "change of all content due to failing to compare aStart={} "
                    "with the pending text change",
                    static_cast<void*>(this), ToString(aStart));
        mPendingTextChange.SetToAllContentOf(*mRootElement);
      } else if (*orderToStart < 0) {
        mPendingTextChange.mStart.Set(aStart);
      }
    }
  }
  mPendingTextChange.mDifference += aDifference;
  mPendingTextChange.MergeCompositionState(
      IsEditorHandlingEventForComposition(), IsEditorComposing());

  MOZ_LOG_FMT(sCacheLog, LogLevel::Debug,
              "{} AddPendingTextChange(aStart={}, aEnd={}, aDifference={}), "
              "mPendingTextChange={{ mStart={}, mEnd={}, mDifference={} }}",
              static_cast<void*>(this), ToString(aStart), ToString(aEnd),
              aDifference, ToString(mPendingTextChange.mStart.AsRaw()),
              ToString(mPendingTextChange.mEnd.AsRaw()),
              mPendingTextChange.mDifference);

  PostTextChangeNotification();
  FlushMergeableNotifications();
}

void IMEContentObserver::FlushPendingTextChange() {
  if (!mPendingTextChange.HasChange()) {
    return;
  }

  PendingTextChange pendingTextChange = mPendingTextChange;
  mPendingTextChange.Clear();

  if (NS_WARN_IF(!mRootElement)) {
    return;
  }

  if (NS_WARN_IF(!pendingTextChange.mStart.IsValidIn(*mRootElement)) ||
      NS_WARN_IF(!pendingTextChange.mEnd.IsValidIn(*mRootElement))) {
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                "{}   FlushPendingTextChange(), Warning, notifying IME of a "
                "change of all content due to the pending text change having "
                "an invalid boundary",
                static_cast<void*>(this));
    pendingTextChange.SetToAllContentOf(*mRootElement);
  }
  pendingTextChange.MoveOutOfNonContainerElements(*mRootElement);

  Result<std::pair<uint32_t, uint32_t>, nsresult> startOffsetAndLengthOrError =
      pendingTextChange.ComputeStartOffsetAndLength(*mRootElement);
  if (startOffsetAndLengthOrError.isErr()) [[unlikely]] {
    // The boundaries are valid in mRootElement, so this fails only when the
    // range is inverted.  Even in that case, mDifference is correct.  So,
    // notifying IME of a change of all content is better than notifying
    // nothing.
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Error,
                "{}   FlushPendingTextChange(), FAILED, due to failing to "
                "compute the range of the pending text change {{ mStart={}, "
                "mEnd={}, mDifference={} }}, notifying IME of a change of all "
                "content",
                static_cast<void*>(this),
                ToString(pendingTextChange.mStart.AsRaw()),
                ToString(pendingTextChange.mEnd.AsRaw()),
                pendingTextChange.mDifference);
    MOZ_ASSERT_UNREACHABLE("Failed to compute the range of the pending change");
    pendingTextChange.SetToAllContentOf(*mRootElement);
    startOffsetAndLengthOrError =
        pendingTextChange.ComputeStartOffsetAndLength(*mRootElement);
    if (NS_WARN_IF(startOffsetAndLengthOrError.isErr())) {
      return;
    }
  }
  const auto [startOffset, addedLength] = startOffsetAndLengthOrError.inspect();
  const int64_t addedEndOffset =
      static_cast<int64_t>(startOffset) + addedLength;
  // The text after the range is not changed.  Therefore, the difference of the
  // end offsets in the old text and in the new text is the difference of the
  // text length.
  int64_t removedEndOffset = addedEndOffset - pendingTextChange.mDifference;

#ifdef DEBUG
  if (pendingTextChange.mFlatTextLengthBeforeChange.isSome()) {
    const Result<uint32_t, nsresult> lengthOrError =
        ContentEventHandler::GetFlatTextLengthInRange(
            RawNodePosition::BeforeFirstContentOf(*mRootElement),
            RawNodePosition::AtEndOf(*mRootElement), mRootElement);
    MOZ_ASSERT(lengthOrError.isOk());
    MOZ_ASSERT(static_cast<int64_t>(lengthOrError.inspect()) -
                       *pendingTextChange.mFlatTextLengthBeforeChange ==
                   pendingTextChange.mDifference,
               "The sum of the differences should be same as the difference of "
               "the flattened text length");
    const Result<uint32_t, nsresult> endOffsetOrError =
        ContentEventHandler::GetFlatTextLengthInRange(
            RawNodePosition::BeforeFirstContentOf(*mRootElement),
            RawNodePosition(pendingTextChange.mEnd.AsRaw()), mRootElement);
    MOZ_ASSERT(endOffsetOrError.isOk());
    MOZ_ASSERT(endOffsetOrError.inspect() == addedEndOffset,
               "The end offset should be same as the offset computed from the "
               "start of the root");
    MOZ_ASSERT(removedEndOffset >= startOffset);
  }
#endif  // #ifdef DEBUG

  if (NS_WARN_IF(removedEndOffset < startOffset)) {
    // Notifying IME of a narrower removed range is better than nothing.
    removedEndOffset = startOffset;
  }
  if (NS_WARN_IF(addedEndOffset > UINT32_MAX) ||
      NS_WARN_IF(removedEndOffset > UINT32_MAX)) {
    return;
  }

  TextChangeData data(startOffset, static_cast<uint32_t>(removedEndOffset),
                      static_cast<uint32_t>(addedEndOffset), false, false);
  data.mCausedOnlyByComposition = pendingTextChange.mCausedOnlyByComposition;
  data.mIncludingChangesDuringComposition =
      pendingTextChange.mIncludingChangesDuringComposition;
  data.mIncludingChangesWithoutComposition =
      pendingTextChange.mIncludingChangesWithoutComposition;
  MOZ_LOG_FMT(sCacheLog, LogLevel::Info, "{} FlushPendingTextChange(), data={}",
              static_cast<void*>(this), ToString(data));
  MergeTextChangeData(data);
}

MOZ_CAN_RUN_SCRIPT_BOUNDARY void IMEContentObserver::ParentChainChanged(
    nsIContent* aContent) {
  MOZ_ASSERT(aContent);
  // When the observing element itself is directly removed from the document
  // without a focus move, i.e., it's the root of the removed document fragment
  // and the editor was handling the design mode, we have already stopped
  // observing the element because IMEStateManager::OnRemoveContent() should
  // have already been called for it and the instance which was observing the
  // node has already been destroyed.  Therefore, this is called only when
  // this is observing the <body> in the design mode and it's disconnected from
  // the tree by an <html> element removal.  Even in this case, IMEStateManager
  // never gets a focus change notification, but we need to notify IME of focus
  // change because we cannot interact with IME anymore due to no editable
  // content.  Therefore, this method notifies IMEStateManager of the
  // disconnection of the observing node to emulate a blur from the editable
  // content.
  MOZ_ASSERT(mIsObserving);
  OwningNonNull<IMEContentObserver> observer(*this);
  IMEStateManager::OnParentChainChangedOfObservingElement(observer, *aContent);
}

void IMEContentObserver::BeginDocumentUpdate() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug, ("0x%p BeginDocumentUpdate()", this));
}

void IMEContentObserver::EndDocumentUpdate() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug, ("0x%p EndDocumentUpdate()", this));
}

void IMEContentObserver::SuppressNotifyingIME() {
  mSuppressNotifications++;

  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p SuppressNotifyingIME(), mSuppressNotifications=%u", this,
           mSuppressNotifications));
}

void IMEContentObserver::UnsuppressNotifyingIME() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p UnsuppressNotifyingIME(), mSuppressNotifications=%u", this,
           mSuppressNotifications));
  if (!mSuppressNotifications || --mSuppressNotifications) {
    return;
  }
  FlushMergeableNotifications();
}

void IMEContentObserver::OnEditActionHandled() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug, ("0x%p OnEditActionHandled()", this));
  FlushMergeableNotifications();
}

void IMEContentObserver::BeforeEditAction() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug, ("0x%p BeforeEditAction()", this));
}

void IMEContentObserver::CancelEditAction() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug, ("0x%p CancelEditAction()", this));
  FlushMergeableNotifications();
}

bool IMEContentObserver::EditorIsHandlingEditSubAction() const {
  return mEditorBase && mEditorBase->IsInEditSubAction();
}

void IMEContentObserver::PostFocusSetNotification() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p PostFocusSetNotification()", this));

  mNeedsToNotifyIMEOfFocusSet = true;
}

void IMEContentObserver::PostTextChangeNotification() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p PostTextChangeNotification(mTextChangeData=%s)", this,
           ToString(mTextChangeData).c_str()));

  MOZ_ASSERT(mTextChangeData.IsValid() || mPendingTextChange.HasChange(),
             "mTextChangeData or mPendingTextChange must have text change");
  mNeedsToNotifyIMEOfTextChange = true;
  // Even if the observer hasn't received selection change, selection in the
  // flat text may have already been changed.  For example, when previous `<p>`
  // element of another `<p>` element which contains caret is removed by a DOM
  // mutation, selection change event won't be fired, but selection start offset
  // should be decreased by the length of removed `<p>` element.
  // In such case, HandleQueryContentEvent shouldn't use the selection cache
  // anymore.  Therefore, we also need to post selection change notification
  // too.  eQuerySelectedText event may be dispatched at sending a text change
  // notification.
  mNeedsToNotifyIMEOfSelectionChange = true;
}

void IMEContentObserver::PostSelectionChangeNotification() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p PostSelectionChangeNotification(), mSelectionData={ "
           "mCausedByComposition=%s, mCausedBySelectionEvent=%s }",
           this, ToChar(mSelectionData.mCausedByComposition),
           ToChar(mSelectionData.mCausedBySelectionEvent)));

  mNeedsToNotifyIMEOfSelectionChange = true;
}

void IMEContentObserver::MaybeNotifyIMEOfFocusSet() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p MaybeNotifyIMEOfFocusSet()", this));

  PostFocusSetNotification();
  FlushMergeableNotifications();
}

void IMEContentObserver::MaybeNotifyIMEOfTextChange(
    const TextChangeData& aTextChangeData) {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p MaybeNotifyIMEOfTextChange(aTextChangeData=%s)", this,
           ToString(aTextChangeData).c_str()));

  MergeTextChangeData(aTextChangeData);
  PostTextChangeNotification();
  FlushMergeableNotifications();
}

void IMEContentObserver::MergeTextChangeData(
    const TextChangeData& aTextChangeData) {
  if (mEditorBase && mEditorBase->IsTextEditor()) {
    MOZ_DIAGNOSTIC_ASSERT(static_cast<int64_t>(mTextControlValueLength) +
                              aTextChangeData.Difference() >=
                          0);
    mTextControlValueLength += aTextChangeData.Difference();
  }
  mTextChangeData += aTextChangeData;
}

void IMEContentObserver::CancelNotifyingIMEOfTextChange() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p CancelNotifyingIMEOfTextChange()", this));
  ClearNotifyingIMEOfTextChange();
}

void IMEContentObserver::MaybeNotifyIMEOfSelectionChange(
    bool aCausedByComposition, bool aCausedBySelectionEvent,
    bool aOccurredDuringComposition) {
  MOZ_LOG_FMT(sIMECOLog, LogLevel::Info,
              "{} MaybeNotifyIMEOfSelectionChange(aCausedByComposition={}, "
              "aCausedBySelectionEvent={}, aOccurredDuringComposition={})",
              static_cast<void*>(this), TrueOrFalse(aCausedByComposition),
              TrueOrFalse(aCausedBySelectionEvent),
              TrueOrFalse(aOccurredDuringComposition));

  mSelectionData.AssignReason(aCausedByComposition, aCausedBySelectionEvent,
                              aOccurredDuringComposition);
  PostSelectionChangeNotification();
  FlushMergeableNotifications();
}

void IMEContentObserver::MaybeNotifyIMEOfLayoutChange(
    Immediately aImmediately) {
  MOZ_LOG(sIMECOLog, LogLevel::Verbose,
          ("0x%p MaybeNotifyIMEOfLayoutChange()", this));

  PostLayoutChangeNotification(aImmediately);
  FlushMergeableNotifications();
}

void IMEContentObserver::CancelNotifyingIMEOfLayoutChange() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p CancelNotifyIMEOfLayoutChange()", this));
  ClearNotifyingIMEOfLayoutChange();
}

void IMEContentObserver::MaybeNotifyCompositionEventHandled(
    EventMessage aEventMessage) {
  MOZ_LOG_FMT(sIMECOLog, LogLevel::Info,
              "{} MaybeNotifyCompositionEventHandled(aEventMessage={})",
              static_cast<void*>(this), ToChar(aEventMessage));

  PostCompositionEventHandledNotification();
  FlushMergeableNotifications();
}

bool IMEContentObserver::UpdateSelectionCache() {
  mSelectionData.ClearSelectionData();

  // XXX Cannot we cache some information for reducing the cost to compute
  //     selection offset and writing mode?
  WidgetQueryContentEvent querySelectedTextEvent(true, eQuerySelectedText,
                                                 mWidget);
  QueryContentOptions options;
  options.mNeedsToFlushLayout = false;
  querySelectedTextEvent.InitForQuerySelectedText(SelectionType::eNormal,
                                                  options);
  ContentEventHandler handler(GetPresContext());
  handler.OnQuerySelectedText(&querySelectedTextEvent);
  if (NS_WARN_IF(querySelectedTextEvent.Failed()) ||
      NS_WARN_IF(querySelectedTextEvent.mReply->mContentsRoot !=
                 mRootElement)) {
    return false;
  }

  mFocusedWidget = querySelectedTextEvent.mReply->mFocusedWidget;
  mSelectionData.Assign(querySelectedTextEvent);

  // WARNING: Don't set the reason of selection change here because it should be
  //          set the reason at sending the notification.

  MOZ_LOG_FMT(sIMECOLog, LogLevel::Debug,
              "{} UpdateSelectionCache(), mSelectionData={}",
              static_cast<void*>(this), mSelectionData);

  return true;
}

void IMEContentObserver::PostLayoutChangeNotification(
    Immediately aImmediately) {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p PostPositionChangeNotification(aImmediately=%s)", this,
           YesOrNo(static_cast<bool>(aImmediately))));

  // If we need to send the notification immediately, we should do it in the
  // next tick.
  if (aImmediately == Immediately::Yes) {
    mTicksUntilNotifyIMEOfLayoutChange = 1u;
    return;
  }

  // Otherwise, we should send the notification after some ticks. To avoid
  // delaying IME UI updates too much, apply the delay only when there is no
  // pending position change notification.
  if (!mTicksUntilNotifyIMEOfLayoutChange) {
    mTicksUntilNotifyIMEOfLayoutChange = static_cast<
        uint8_t>(std::min<uint32_t>(
        StaticPrefs::
            intl_ime_content_observer_notifications_position_change_ticks_after_scrolling(),
        UINT8_MAX));
  }
}

void IMEContentObserver::PostCompositionEventHandledNotification() {
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p PostCompositionEventHandledNotification()", this));

  mNeedsToNotifyIMEOfCompositionEventHandled = true;
}

bool IMEContentObserver::IsReflowLocked() const {
  nsPresContext* presContext = GetPresContext();
  if (NS_WARN_IF(!presContext)) {
    return false;
  }
  PresShell* presShell = presContext->GetPresShell();
  if (NS_WARN_IF(!presShell)) {
    return false;
  }
  // During reflow, we shouldn't notify IME because IME may query content
  // synchronously.  Then, it causes ContentEventHandler will try to flush
  // pending notifications during reflow.
  return presShell->IsReflowLocked();
}

bool IMEContentObserver::IsSafeToNotifyIME() const {
  // If this is already detached from the widget, this doesn't need to notify
  // anything.
  if (!mWidget) {
    MOZ_LOG(sIMECOLog, LogLevel::Debug,
            ("0x%p   IsSafeToNotifyIME(), it's not safe because of no widget",
             this));
    return false;
  }

  // Don't notify IME of anything if it's not good time to do it.
  if (mSuppressNotifications) {
    MOZ_LOG(sIMECOLog, LogLevel::Debug,
            ("0x%p   IsSafeToNotifyIME(), it's not safe because of no widget",
             this));
    return false;
  }

  if (!mESM || NS_WARN_IF(!GetPresContext())) {
    MOZ_LOG(sIMECOLog, LogLevel::Debug,
            ("0x%p   IsSafeToNotifyIME(), it's not safe because of no "
             "EventStateManager and/or PresContext",
             this));
    return false;
  }

  // If it's in reflow, we should wait to finish the reflow.
  // FYI: This should be called again from Reflow() or ReflowInterruptible().
  if (IsReflowLocked()) {
    MOZ_LOG(
        sIMECOLog, LogLevel::Debug,
        ("0x%p   IsSafeToNotifyIME(), it's not safe because of reflow locked",
         this));
    return false;
  }

  // If we're in handling an edit action, this method will be called later.
  if (EditorIsHandlingEditSubAction()) {
    MOZ_LOG(sIMECOLog, LogLevel::Debug,
            ("0x%p   IsSafeToNotifyIME(), it's not safe because of focused "
             "editor handling somethings",
             this));
    return false;
  }

  return true;
}

void IMEContentObserver::FlushMergeableNotifications() {
  if (!IsSafeToNotifyIME()) {
    // So, if this is already called, this should do nothing.
    MOZ_LOG(sIMECOLog, LogLevel::Warning,
            ("0x%p   FlushMergeableNotifications(), Warning, do nothing due to "
             "unsafe to notify IME",
             this));
    return;
  }

  // Notifying something may cause nested call of this method.  For example,
  // when somebody notified one of the notifications may dispatch query content
  // event. Then, it causes flushing layout which may cause another layout
  // change notification.

  if (mQueuedSender) {
    // So, if this is already called, this should do nothing.
    MOZ_LOG(sIMECOLog, LogLevel::Warning,
            ("0x%p   FlushMergeableNotifications(), Warning, do nothing due to "
             "already flushing pending notifications",
             this));
    return;
  }

  // If text change notification and/or position change notification becomes
  // unnecessary, let's cancel them.
  if (mNeedsToNotifyIMEOfTextChange && !NeedsTextChangeNotification()) {
    CancelNotifyingIMEOfTextChange();
  }
  if (mTicksUntilNotifyIMEOfLayoutChange && !NeedsLayoutChangeNotification()) {
    CancelNotifyingIMEOfLayoutChange();
  }

  if (!HasPendingNotifications()) {
    MOZ_LOG(sIMECOLog, LogLevel::Warning,
            ("0x%p   FlushMergeableNotifications(), Warning, due to no pending "
             "notifications",
             this));
    return;
  }

  // NOTE: Reset each pending flag because sending notification may cause
  //       another change.

  MOZ_LOG(
      sIMECOLog, LogLevel::Info,
      ("0x%p FlushMergeableNotifications(), creating IMENotificationSender...",
       this));

  // If contents in selection range is modified, the selection range still
  // has removed node from the tree.  In such case, ContentIterator won't
  // work well.  Therefore, we shouldn't use AddScriptRunner() here since
  // it may kick runnable event immediately after DOM tree is changed but
  // the selection range isn't modified yet.
  mQueuedSender = new IMENotificationSender(this);
  mQueuedSender->Dispatch(*this);
  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p   FlushMergeableNotifications(), finished", this));
}

void IMEContentObserver::TryToFlushPendingNotifications(bool aAllowAsync) {
  // If a sender instance is sending notifications, we shouldn't try to create
  // a new sender again because the sender will recreate by itself if there are
  // new pending notifications.
  if (mSendingNotification != NOTIFY_IME_OF_NOTHING) {
    return;
  }

  // When the caller allows to put off notifying IME, we can wait the next
  // call of this method or to run the queued sender.
  if (mQueuedSender && XRE_IsContentProcess() && aAllowAsync) {
    return;
  }

  if (!mQueuedSender) {
    // If it was not safe to dispatch notifications when the pending
    // notifications are posted, this may not have IMENotificationSender
    // instance because it couldn't dispatch it, e.g., when an edit sub-action
    // is being handled in the editor, we shouldn't do it even if it's safe to
    // run script.  Therefore, we need to create the sender instance here in the
    // case.
    if (!HasPendingNotifications()) {
      return;
    }
    mQueuedSender = new IMENotificationSender(this);
  }

  MOZ_LOG(sIMECOLog, LogLevel::Debug,
          ("0x%p TryToFlushPendingNotifications(), performing queued "
           "IMENotificationSender forcibly",
           this));
  RefPtr<IMENotificationSender> queuedSender = mQueuedSender;
  queuedSender->RunSync();
}

/******************************************************************************
 * mozilla::IMEContentObserver::AChangeEvent
 ******************************************************************************/

bool IMEContentObserver::AChangeEvent::CanNotifyIME(
    IMEContentObserver& aObserver, ChangeEventType aChangeEventType) const {
  const LogLevel debugOrVerbose =
      aChangeEventType ==
              ChangeEventType::eChangeEventType_ContentLayoutChangeOnly
          ? LogLevel::Verbose
          : LogLevel::Debug;

  if (aChangeEventType == eChangeEventType_CompositionEventHandled) {
    if (aObserver.mWidget) [[likely]] {
      return true;
    }
    MOZ_LOG_FMT(sIMECOLog, debugOrVerbose,
                "{}   AChangeEvent::CanNotifyIME(), Cannot notify IME of "
                "composition event handled because of no widget",
                static_cast<const void*>(this));
    return false;
  }
  // If it's not initialized, we should do nothing.
  if (aObserver.GetState() == eState_NotObserving) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, debugOrVerbose,
                "{}   AChangeEvent::CanNotifyIME(), Cannot notify IME because "
                "of not observing",
                static_cast<const void*>(this));
    return false;
  }
  // If setting focus, just check the state.
  if (aChangeEventType == eChangeEventType_Focus) {
    if (!aObserver.mIMEHasFocus) [[likely]] {
      return true;
    }
    MOZ_LOG_FMT(sIMECOLog, debugOrVerbose,
                "{}   AChangeEvent::CanNotifyIME(), Cannot notify IME of focus "
                "change because of already focused",
                static_cast<const void*>(this));
    NS_WARNING("IME already has focus");
    return false;
  }
  // If we've not notified IME of focus yet, we shouldn't notify anything.
  if (!aObserver.mIMEHasFocus) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, debugOrVerbose,
                "{}   AChangeEvent::CanNotifyIME(), Cannot notify IME because "
                "of not focused",
                static_cast<const void*>(this));
    return false;
  }

  // If IME has focus, IMEContentObserver must hold the widget.
  MOZ_ASSERT(aObserver.mWidget);

  return true;
}

bool IMEContentObserver::AChangeEvent::IsSafeToNotifyIME(
    IMEContentObserver& aObserver, ChangeEventType aChangeEventType) const {
  const LogLevel warningOrVerbose =
      aChangeEventType ==
              ChangeEventType::eChangeEventType_ContentLayoutChangeOnly
          ? LogLevel::Verbose
          : LogLevel::Warning;

  if (NS_WARN_IF(!nsContentUtils::IsSafeToRunScript())) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, warningOrVerbose,
                "{}   AChangeEvent::IsSafeToNotifyIME(), Warning, Cannot "
                "notify IME because of not safe to run script",
                static_cast<const void*>(this));
    return false;
  }

  // While we're sending a notification, we shouldn't send another notification
  // recursively.
  if (aObserver.mSendingNotification != NOTIFY_IME_OF_NOTHING) [[unlikely]] {
    MOZ_LOG_FMT(
        sIMECOLog, warningOrVerbose,
        "{}   AChangeEvent::IsSafeToNotifyIME(), Warning, Cannot notify IME "
        "because of the observer sending another notification",
        static_cast<const void*>(this));
    return false;
  }
  const State state = aObserver.GetState();
  if (aChangeEventType == eChangeEventType_Focus) {
    if (NS_WARN_IF(state != eState_Initializing && state != eState_Observing))
        [[unlikely]] {
      MOZ_LOG_FMT(sIMECOLog, warningOrVerbose,
                  "{}   AChangeEvent::IsSafeToNotifyIME(), Warning, Cannot "
                  "notify IME of focus because of not observing",
                  static_cast<const void*>(this));
      return false;
    }
  } else if (aChangeEventType == eChangeEventType_CompositionEventHandled) {
    // It doesn't need to check the observing status.
  } else if (state != eState_Observing) [[unlikely]] {
    MOZ_LOG_FMT(
        sIMECOLog, warningOrVerbose,
        "{}   AChangeEvent::IsSafeToNotifyIME(), Warning, Cannot notify "
        "IME because of not observing",
        static_cast<const void*>(this));
    return false;
  }
  return aObserver.IsSafeToNotifyIME();
}

auto IMEContentObserver::AChangeEvent::FlushPendingNotificationsOfDocument(
    IMEContentObserver& aObserver, ChangeEventType aChangeEventType)
    -> PreSendingNotificationState {
  MOZ_ASSERT(CanNotifyIME(aObserver, aChangeEventType));
  MOZ_ASSERT(IsSafeToNotifyIME(aObserver, aChangeEventType));

  const LogLevel warningOrVerbose =
      aChangeEventType ==
              ChangeEventType::eChangeEventType_ContentLayoutChangeOnly
          ? LogLevel::Verbose
          : LogLevel::Warning;

  const RefPtr<Document> document =
      aObserver.mRootEditableNodeOrTextControlElement
          ? aObserver.mRootEditableNodeOrTextControlElement->OwnerDoc()
          : nullptr;
  if (!document) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, warningOrVerbose,
                "{}   AChangeEvent::FlushPendingNotificationsOfDocument("
                "aChangeEventType={}), failed to flush pending notifications "
                "due to no document",
                static_cast<void*>(this), aChangeEventType);
    return PreSendingNotificationState::Abort;
  }

  document->FlushPendingNotifications(FlushType::Layout);

  if (!CanNotifyIME(aObserver, aChangeEventType)) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, warningOrVerbose,
                "{}   AChangeEvent::FlushPendingNotificationsOfDocument("
                "aChangeEventType={}), flushing pending notifications caused "
                "IMEContentObserver not available",
                static_cast<void*>(this), aChangeEventType);
    return PreSendingNotificationState::Abort;
  }
  if (!IsSafeToNotifyIME(aObserver, aChangeEventType)) {
    MOZ_LOG_FMT(sIMECOLog, warningOrVerbose,
                "{}   AChangeEvent::FlushPendingNotificationsOfDocument("
                "aChangeEventType={}), flushing pending notifications caused "
                "not safe to send notifications",
                static_cast<void*>(this), aChangeEventType);
    return PreSendingNotificationState::SendLater;
  }
  return PreSendingNotificationState::Send;
}

/******************************************************************************
 * mozilla::IMEContentObserver::IMENotificationSender
 ******************************************************************************/

void IMEContentObserver::IMENotificationSender::Dispatch(
    IMEContentObserver& aObserver) {
  // IMENotificationSender shouldn't be enqueued twice nor more.
  MOZ_ASSERT(!mIsEnqueued);
  if (mIsEnqueued) [[unlikely]] {
    return;
  }
  if (XRE_IsContentProcess() && aObserver.mDocShell) {
    if (const RefPtr<nsPresContext> presContext =
            aObserver.mDocShell->GetPresContext()) {
      if (nsRefreshDriver* const refreshDriver = presContext->RefreshDriver()) {
        refreshDriver->AddEarlyRunner(this);
        mIsEnqueued = true;
        return;
      }
    }
  }
  mIsEnqueued = NS_SUCCEEDED(NS_DispatchToCurrentThread(this));
}

// static
bool IMEContentObserver::IMENotificationSender::AllowToNotifyIMEOfLayoutChange(
    const IMEContentObserver& aObserver) {
  return aObserver.mNeedsToNotifyIMEOfTextChange ||
         aObserver.mNeedsToNotifyIMEOfSelectionChange ||
         aObserver.mNeedsToNotifyIMEOfCompositionEventHandled ||
         aObserver.mTicksUntilNotifyIMEOfLayoutChange == 1;
}

// static
auto IMEContentObserver::IMENotificationSender::ComputeContentChangeEventTypes(
    const IMEContentObserver& aObserver) -> ContentChangeEventTypes {
  ContentChangeEventTypes types;
  if (aObserver.mNeedsToNotifyIMEOfTextChange) {
    types += ContentChangeEventType::Text;
  }
  if (aObserver.mNeedsToNotifyIMEOfSelectionChange) {
    types += ContentChangeEventType::Selection;
  }
  // If text or selection is changed, IME may need to the latest layout
  // information immediately. Thus, we need to send a layout change
  // notification right now.  Otherwise, we should put it off to stop
  // notifying too many position change notifications during a scroll or a
  // layout change caused by the web app.
  if (aObserver.mTicksUntilNotifyIMEOfLayoutChange &&
      AllowToNotifyIMEOfLayoutChange(aObserver)) {
    types += ContentChangeEventType::Layout;
  }
  return types;
}

nsresult IMEContentObserver::IMENotificationSender::RunInternal(
    bool aCalledAsync) {
  if (aCalledAsync) {
    MOZ_ASSERT(mIsEnqueued);
    mIsEnqueued = false;
  }

  if (NS_WARN_IF(mIsRunning)) {
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Error,
                "{} IMENotificationSender::RunInternal(aCalledAsync={}), "
                "FAILED, due to called recursively",
                static_cast<void*>(this), aCalledAsync);
    return NS_OK;
  }

  RefPtr<IMEContentObserver> observer = GetObserver();
  if (!observer) {
    return NS_OK;
  }

  // This instance was already performed forcibly.
  if (observer->mQueuedSender != this) {
    return NS_OK;
  }

  mIsRunning = true;
  const auto ensureCleanedUp = MakeScopeExit([&]() {
    mIsRunning = false;
    if (!observer->HasPendingNotifications()) [[likely]] {
      if (observer->mQueuedSender == this) [[likely]] {
        observer->mQueuedSender = nullptr;
      }
      return;
    }
    if (observer->GetState() == eState_StoppedObserving) {
      MOZ_LOG_FMT(
          sIMECOLog, LogLevel::Debug,
          "{} IMENotificationSender::RunInternal(aCalledAsync={}), waiting "
          "IMENotificationSender to be reinitialized",
          static_cast<void*>(this), aCalledAsync);
      if (observer->mQueuedSender == this) [[likely]] {
        observer->mQueuedSender = nullptr;
      }
      return;
    }
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Debug,
                "{} IMENotificationSender::RunInternal(aCalledAsync={}), "
                "retrying to send notifications with {} "
                "IMENotificationSender later, aObserver={{ mQueuedSender={}, "
                "mNeedsToNotifyIMEOfTextChange={}, "
                "mNeedsToNotifyIMEOfSelectionChange={}, "
                "mTicksUntilNotifyIMEOfLayoutChange={}, "
                "mNeedsToNotifyIMEOfCompositionEventHandled={} }}",
                static_cast<void*>(this), aCalledAsync,
                observer->mQueuedSender == this ? "this" : "another",
                static_cast<void*>(observer->mQueuedSender),
                observer->mNeedsToNotifyIMEOfTextChange,
                observer->mNeedsToNotifyIMEOfSelectionChange,
                observer->mTicksUntilNotifyIMEOfLayoutChange,
                observer->mNeedsToNotifyIMEOfCompositionEventHandled);
    if (observer->mQueuedSender != this) [[unlikely]] {
      observer->mQueuedSender = new IMENotificationSender(observer);
    }
    if (!observer->mQueuedSender->mIsEnqueued) {
      observer->mQueuedSender->Dispatch(*observer);
    }
  });

  // NOTE: Reset each pending flag because sending notification may cause
  //       another change.

  if (observer->mNeedsToNotifyIMEOfFocusSet) {
    SendFocusSet(*observer);
    return NS_OK;
  }

  const bool allowToNotifyIMEOfPositionChange =
      AllowToNotifyIMEOfLayoutChange(*observer);

  MaybeSendContentChange(*observer);
  if (observer->mQueuedSender != this) {
    return NS_OK;
  }

  // If we need to notify IME of a layout change later, we should enqueue
  // this again to save the cost of creating new sender and notify IME of
  // the other things at that time.
  if (!allowToNotifyIMEOfPositionChange &&
      observer->NeedsLayoutChangeNotification()) {
    observer->mTicksUntilNotifyIMEOfLayoutChange--;
    return NS_OK;
  }

  // Composition event handled notification should be sent after all the
  // other notifications because this notifies widget of finishing all pending
  // events are handled completely.
  if (observer->mNeedsToNotifyIMEOfCompositionEventHandled &&
      !observer->HasPendingContentChangeNotification()) {
    SendCompositionEventHandled(*observer);
    if (observer->mQueuedSender != this) {
      return NS_OK;
    }
  }

  return NS_OK;
}

void IMEContentObserver::IMENotificationSender::SendFocusSet(
    IMEContentObserver& aObserver) {
  MOZ_ASSERT(aObserver.mNeedsToNotifyIMEOfFocusSet);

  if (!CanNotifyIME(aObserver, eChangeEventType_Focus)) [[unlikely]] {
    // If IMEContentObserver has already gone, we don't need to notify IME of
    // focus.
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                "{}   IMENotificationSender::SendFocusSet(), Warning, does not "
                "send notification due to impossible to notify IME of focus",
                static_cast<void*>(this));
    // FIXME: CanNotifyIME returns false if the observer temporarily stopped
    // observing the mutations. Then, Init() won't retry to notify focus. I
    // think we should make IMEContentObserver::Init() handles this correctly.
    aObserver.ClearNotifyingIMEOfFocusSet();
    return;
  }

  if (!IsSafeToNotifyIME(aObserver, eChangeEventType_Focus)) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                "{}   IMENotificationSender::SendFocusSet(), Warning, does not "
                "send notification due to unsafe",
                static_cast<void*>(this));
    // If it's not safe to notify IME of focus, we will try to send
    // NOTIFY_IME_OF_FOCUS again. So, don't clear the focus notification
    // request.
    return;
  }

  // This may be handled synchronously when the editor gets focus.  In that
  // case, some frames may be dirty and they may be required to get caret frame
  // in ContentEventHandler::Init() to get the nearest widget from the
  // selection. Therefore, we need to flush pending notifications before
  // updating selection cache.
  switch (
      FlushPendingNotificationsOfDocument(aObserver, eChangeEventType_Focus)) {
    case PreSendingNotificationState::Abort:
      MOZ_LOG_FMT(
          sIMECOLog, LogLevel::Warning,
          "{}   IMENotificationSender::SendFocusSet(), Warning, flushing "
          "pending notifications of the document caused that it's "
          "impossible to notify IME of focus anymore",
          static_cast<void*>(this));
      aObserver.ClearNotifyingIMEOfFocusSet();
      return;
    case PreSendingNotificationState::SendLater:
      MOZ_LOG_FMT(
          sIMECOLog, LogLevel::Warning,
          "{}   IMENotificationSender::SendFocusSet(), Warning, flushing "
          "pending notifications of the document caused that it's not safe to "
          "notify IME of focus right now",
          static_cast<void*>(this));
      return;
    case PreSendingNotificationState::Send:
      break;
  }

  aObserver.UpdateSelectionCache();

  MOZ_LOG_FMT(sIMECOLog, LogLevel::Info,
              "{} IMENotificationSender::SendFocusSet(), sending "
              "NOTIFY_IME_OF_FOCUS...",
              static_cast<void*>(this));

  if (!aObserver.mNeedsToNotifyIMEOfFocusSet) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                "{} IMENotificationSender::SendFocusSet(), Warning, the "
                "observer canceled notifying IME of focus change, aObserver={{ "
                "mQueuedSender={}, mNeedsToNotifyIMEOfTextChange={}, "
                "mNeedsToNotifyIMEOfSelectionChange={}, "
                "mTicksUntilNotifyIMEOfLayoutChange={}, "
                "mNeedsToNotifyIMEOfCompositionEventHandled={} }}",
                static_cast<void*>(this),
                static_cast<void*>(aObserver.mQueuedSender),
                aObserver.mNeedsToNotifyIMEOfTextChange,
                aObserver.mNeedsToNotifyIMEOfSelectionChange,
                aObserver.mTicksUntilNotifyIMEOfLayoutChange,
                aObserver.mNeedsToNotifyIMEOfCompositionEventHandled);
    return;
  }

  // Let's clear all pending notifications from the observer before sending
  // NOTIFY_IME_OF_FOCUS because this is the first notification to IME and IME
  // can access current layout data at least. Therefore, we don't need to notify
  // content change notification unless it'd occur while we're sending
  // NOTIFY_IME_OF_FOCUS.
  aObserver.ClearPendingNotifications();
  // And now, we can say IME has focus.
  aObserver.mIMEHasFocus = true;

  MOZ_RELEASE_ASSERT(aObserver.mSendingNotification == NOTIFY_IME_OF_NOTHING);
  aObserver.mSendingNotification = NOTIFY_IME_OF_FOCUS;
  IMEStateManager::NotifyIME(IMENotification(NOTIFY_IME_OF_FOCUS),
                             aObserver.mWidget);
  aObserver.mSendingNotification = NOTIFY_IME_OF_NOTHING;

  // IMENotificationRequests referred by ObserveEditableNode() may be different
  // before or after widget receives NOTIFY_IME_OF_FOCUS.  Therefore, we need
  // to guarantee to call ObserveEditableNode() after sending
  // NOTIFY_IME_OF_FOCUS.
  aObserver.OnIMEReceivedFocus(*this);

  MOZ_LOG_FMT(
      sIMECOLog, LogLevel::Debug,
      "{}   IMENotificationSender::SendFocusSet(), sent NOTIFY_IME_OF_FOCUS, "
      "aObserver={{ mQueuedSender={}, mNeedsToNotifyIMEOfTextChange={}, "
      "mNeedsToNotifyIMEOfSelectionChange={}, "
      "mTicksUntilNotifyIMEOfLayoutChange={}, "
      "mNeedsToNotifyIMEOfCompositionEventHandled={} }}",
      static_cast<void*>(this), static_cast<void*>(aObserver.mQueuedSender),
      aObserver.mNeedsToNotifyIMEOfTextChange,
      aObserver.mNeedsToNotifyIMEOfSelectionChange,
      aObserver.mTicksUntilNotifyIMEOfLayoutChange,
      aObserver.mNeedsToNotifyIMEOfCompositionEventHandled);
}

void IMEContentObserver::IMENotificationSender::MaybeSendContentChange(
    IMEContentObserver& aObserver) {
  ContentChangeEventTypes contentChangedTypes =
      ComputeContentChangeEventTypes(aObserver);
  if (contentChangedTypes.isEmpty()) {
    return;
  }

  const auto GetChangeEventType =
      [&](ContentChangeEventTypes& aContentChangeEventTypes) {
        return aContentChangeEventTypes.size() == 1 &&
                       aContentChangeEventTypes.contains(
                           ContentChangeEventType::Layout)
                   ? eChangeEventType_ContentLayoutChangeOnly
                   : eChangeEventType_Content;
      };

  ChangeEventType changeEventType = GetChangeEventType(contentChangedTypes);
  if (!CanNotifyIME(aObserver, changeEventType)) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                "{}   IMENotificationSender::MaybeSendContentChange(), "
                "Warning, does not send notification due to impossible to "
                "notify IME of content change",
                static_cast<void*>(this));
    aObserver.ClearNotifyingIMEOfContentChange();
    return;
  }

  if (!IsSafeToNotifyIME(aObserver, changeEventType)) [[unlikely]] {
    MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                "{}   IMENotificationSender::MaybeSendContentChange(), "
                "Warning, does not send notification due to unsafe",
                static_cast<void*>(this));
    // If it's not safe to notify IME of content change, we will try to send
    // NOTIFY_IME_OF_CONTENT_CHANGE again. So, don't clear the content-change
    // notification request.
    return;
  }

  switch (FlushPendingNotificationsOfDocument(aObserver, changeEventType)) {
    case PreSendingNotificationState::Abort:
      MOZ_LOG_FMT(
          sIMECOLog, LogLevel::Warning,
          "{}   IMENotificationSender::MaybeSendContentChange(), Warning, "
          "flushing pending notifications of the document caused that it's "
          "impossible to notify IME of content-change anymore",
          static_cast<void*>(this));
      aObserver.ClearNotifyingIMEOfContentChange();
      return;
    case PreSendingNotificationState::SendLater:
      MOZ_LOG_FMT(
          sIMECOLog, LogLevel::Warning,
          "{}   IMENotificationSender::MaybeSendContentChange(), Warning, "
          "flushing pending notifications of the document caused that it's not "
          "safe to notify IME of content-change right now",
          static_cast<void*>(this));
      return;
    case PreSendingNotificationState::Send:
      break;
  }

  if (!aObserver.HasPendingContentChangeNotification()) {
    MOZ_LOG_FMT(
        sIMECOLog, LogLevel::Warning,
        "{} IMENotificationSender::MaybeSendContentChange(), Warning, the "
        "observer canceled notifying IME of content change, aObserver={{ "
        "mQueuedSender={}, mNeedsToNotifyIMEOfTextChange={}, "
        "mNeedsToNotifyIMEOfSelectionChange={}, "
        "mTicksUntilNotifyIMEOfLayoutChange={}, "
        "mNeedsToNotifyIMEOfCompositionEventHandled={} }}",
        static_cast<void*>(this), static_cast<void*>(aObserver.mQueuedSender),
        aObserver.mNeedsToNotifyIMEOfTextChange,
        aObserver.mNeedsToNotifyIMEOfSelectionChange,
        aObserver.mTicksUntilNotifyIMEOfLayoutChange,
        aObserver.mNeedsToNotifyIMEOfCompositionEventHandled);
    return;
  }
  // FlushPendingNotificationsOfDocument above may have caused anther reflow.
  // Therefore, we need to re-compute the pending notifications. However, if we
  // already considered to send a layout change, we should keep doing it because
  // we may stop sending the layout notification too long if the tick count is
  // increased.
  if (contentChangedTypes.contains(ContentChangeEventType::Layout)) {
    contentChangedTypes = {ContentChangeEventType::Layout};
  } else {
    contentChangedTypes.clear();
  }
  contentChangedTypes += ComputeContentChangeEventTypes(aObserver);
  changeEventType = GetChangeEventType(contentChangedTypes);

  IMENotification notification(NOTIFY_IME_OF_CONTENT_CHANGE);
  if (contentChangedTypes.contains(ContentChangeEventType::Selection)) {
    SelectionChangeData lastSelChangeData(aObserver.mSelectionData);
    if (NS_WARN_IF(!aObserver.UpdateSelectionCache())) [[unlikely]] {
      MOZ_LOG_FMT(sIMECOLog, LogLevel::Error,
                  "{}   IMENotificationSender::MaybeSendContentChange(), "
                  "FAILED, due to UpdateSelectionCache() failure",
                  static_cast<void*>(this));
      aObserver.ClearNotifyingIMEOfSelectionChange();
      return;
    }

    // If the selection isn't changed actually, we shouldn't notify IME of
    // selection change.
    const SelectionChangeData& newSelChangeData = aObserver.mSelectionData;
    if (lastSelChangeData.IsInitialized() &&
        lastSelChangeData.EqualsRangeAndDirectionAndWritingMode(
            newSelChangeData)) {
      if (contentChangedTypes.size() == 1) {
        MOZ_LOG_FMT(
            sIMECOLog, LogLevel::Debug,
            "{} IMENotificationSender::MaybeSendContentChange(), not notifying "
            "IME of NOTIFY_IME_OF_CONTENT_CHANGE due to not changed actually",
            static_cast<void*>(this));
        aObserver.ClearNotifyingIMEOfSelectionChange();
        return;
      }
    } else {
      notification.mSelectionChangeData = Some(aObserver.mSelectionData);
    }
  }

  if (contentChangedTypes.contains(ContentChangeEventType::Text)) {
    aObserver.FlushPendingTextChange();
    if (NS_WARN_IF(!aObserver.mTextChangeData.IsValid())) [[unlikely]] {
      MOZ_LOG_FMT(sIMECOLog, LogLevel::Warning,
                  "{}   IMENotificationSender::MaybeSendContentChange(), "
                  "Warning, due to failing to compute the pending text change, "
                  "canceling sending a text change notification",
                  static_cast<void*>(this));
      aObserver.ClearNotifyingIMEOfTextChange();
      if (contentChangedTypes.size() == 1) {
        return;
      }
    } else {
      notification.mTextChangeData = Some(aObserver.mTextChangeData);
    }
  }

  notification.mLayoutChanged =
      contentChangedTypes.contains(ContentChangeEventType::Layout);

  aObserver.ClearNotifyingIMEOfContentChange();

  if (notification.mTextChangeData.isNothing() &&
      notification.mSelectionChangeData.isNothing() &&
      !notification.mLayoutChanged) [[unlikely]] {
    MOZ_LOG_FMT(
        sIMECOLog, LogLevel::Debug,
        "{}   IMENotificationSender::MaybeSendContentChange(), stopped "
        "notifying IME of NOTIFY_IME_OF_CONTENT_CHANGE due to no change data",
        static_cast<void*>(this));
    return;
  }

  MOZ_LOG_FMT(
      sIMECOLog, LogLevel::Info,
      "{} IMENotificationSender::MaybeSendContentChange(), sending "
      "NOTIFY_IME_OF_CONTENT_CHANGE... notification={{ mTextChangeData={}, "
      "mSelectionChangeData={}, mLayoutChanged={} }}",
      static_cast<void*>(this), notification.mTextChangeData,
      notification.mSelectionChangeData, notification.mLayoutChanged);

  MOZ_RELEASE_ASSERT(aObserver.mSendingNotification == NOTIFY_IME_OF_NOTHING);
  aObserver.mSendingNotification = NOTIFY_IME_OF_CONTENT_CHANGE;
  IMEStateManager::NotifyIME(notification, aObserver.mWidget);
  aObserver.mSendingNotification = NOTIFY_IME_OF_NOTHING;

  MOZ_LOG_FMT(sIMECOLog, LogLevel::Debug,
              "{}   IMENotificationSender::MaybeSendContentChange(), sent "
              "NOTIFY_IME_OF_CONTENT_CHANGE, aObserver={{ mQueuedSender={}, "
              "mNeedsToNotifyIMEOfTextChange={}, "
              "mNeedsToNotifyIMEOfSelectionChange={}, "
              "mTicksUntilNotifyIMEOfLayoutChange={}, "
              "mNeedsToNotifyIMEOfCompositionEventHandled={} }}",
              static_cast<void*>(this),
              static_cast<void*>(aObserver.mQueuedSender),
              aObserver.mNeedsToNotifyIMEOfTextChange,
              aObserver.mNeedsToNotifyIMEOfSelectionChange,
              aObserver.mTicksUntilNotifyIMEOfLayoutChange,
              aObserver.mNeedsToNotifyIMEOfCompositionEventHandled);
}

void IMEContentObserver::IMENotificationSender::SendCompositionEventHandled(
    IMEContentObserver& aObserver) {
  MOZ_ASSERT(aObserver.mNeedsToNotifyIMEOfCompositionEventHandled);

  if (!CanNotifyIME(aObserver, eChangeEventType_CompositionEventHandled))
      [[unlikely]] {
    MOZ_LOG_FMT(
        sIMECOLog, LogLevel::Warning,
        "{}   IMENotificationSender::SendCompositionEventHandled(), "
        "Warning, does not send notification due to impossible to notify "
        "IME of composition event handled",
        static_cast<void*>(this));
    aObserver.ClearNotifyingIMEOfCompositionEventHandled();
    return;
  }

  if (!IsSafeToNotifyIME(aObserver, eChangeEventType_CompositionEventHandled))
      [[unlikely]] {
    MOZ_LOG_FMT(
        sIMECOLog, LogLevel::Warning,
        "{}   IMENotificationSender::SendCompositionEventHandled(), "
        "Warning, does not send notification due to unsafe, retrying to "
        "send NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED...",
        static_cast<void*>(this));
    // If it's not safe to notify IME of end of a composition event handling, we
    // will try to send NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED again. So, don't
    // clear the composition-event-handled notification request.
    return;
  }

  // We don't need to flush pending notifications for
  // NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED because we should've already done
  // it when we send a NOTIFY_IME_OF_CONTENT_CHANGE for the latest layout
  // change. Otherwise, we may commit composition unexpectedly if the focused
  // text control is temporarily hidden.

  MOZ_LOG_FMT(
      sIMECOLog, LogLevel::Info,
      "{} IMENotificationSender::SendCompositionEventHandled(), sending "
      "NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED...",
      static_cast<void*>(this));

  aObserver.ClearNotifyingIMEOfCompositionEventHandled();

  MOZ_RELEASE_ASSERT(aObserver.mSendingNotification == NOTIFY_IME_OF_NOTHING);
  aObserver.mSendingNotification = NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED;
  IMEStateManager::NotifyIME(
      IMENotification(NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED),
      aObserver.mWidget);
  aObserver.mSendingNotification = NOTIFY_IME_OF_NOTHING;

  MOZ_LOG_FMT(sIMECOLog, LogLevel::Debug,
              "{}   IMENotificationSender::SendCompositionEventHandled(), sent "
              "NOTIFY_IME_OF_COMPOSITION_EVENT_HANDLED, aObserver={{ "
              "mQueuedSender={}, mNeedsToNotifyIMEOfTextChange={}, "
              "mNeedsToNotifyIMEOfSelectionChange={}, "
              "mTicksUntilNotifyIMEOfLayoutChange={}, "
              "mNeedsToNotifyIMEOfCompositionEventHandled={} }}",
              static_cast<void*>(this),
              static_cast<void*>(aObserver.mQueuedSender),
              aObserver.mNeedsToNotifyIMEOfTextChange,
              aObserver.mNeedsToNotifyIMEOfSelectionChange,
              aObserver.mTicksUntilNotifyIMEOfLayoutChange,
              aObserver.mNeedsToNotifyIMEOfCompositionEventHandled);
}

/******************************************************************************
 * mozilla::IMEContentObserver::DocumentObservingHelper
 ******************************************************************************/

NS_IMPL_CYCLE_COLLECTION_CLASS(IMEContentObserver::DocumentObserver)

NS_IMPL_CYCLE_COLLECTION_UNLINK_BEGIN(IMEContentObserver::DocumentObserver)
  // StopObserving() releases mIMEContentObserver and mDocument.
  tmp->StopObserving();
NS_IMPL_CYCLE_COLLECTION_UNLINK_END

NS_IMPL_CYCLE_COLLECTION_TRAVERSE_BEGIN(IMEContentObserver::DocumentObserver)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mIMEContentObserver)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mDocument)
NS_IMPL_CYCLE_COLLECTION_TRAVERSE_END

NS_INTERFACE_MAP_BEGIN_CYCLE_COLLECTION(IMEContentObserver::DocumentObserver)
  NS_INTERFACE_MAP_ENTRY(nsIDocumentObserver)
  NS_INTERFACE_MAP_ENTRY(nsIMutationObserver)
  NS_INTERFACE_MAP_ENTRY(nsISupports)
NS_INTERFACE_MAP_END

NS_IMPL_CYCLE_COLLECTING_ADDREF(IMEContentObserver::DocumentObserver)
NS_IMPL_CYCLE_COLLECTING_RELEASE(IMEContentObserver::DocumentObserver)

void IMEContentObserver::DocumentObserver::Observe(Document* aDocument) {
  MOZ_ASSERT(aDocument);

  // Guarantee that aDocument won't be destroyed during a call of
  // StopObserving().
  RefPtr<Document> newDocument = aDocument;

  StopObserving();

  mDocument = std::move(newDocument);
  mDocument->AddObserver(this);
}

void IMEContentObserver::DocumentObserver::StopObserving() {
  if (!IsObserving()) {
    return;
  }

  // Grab IMEContentObserver which could be destroyed during method calls.
  RefPtr<IMEContentObserver> observer = std::move(mIMEContentObserver);

  // Stop observing the document first.
  RefPtr<Document> document = std::move(mDocument);
  document->RemoveObserver(this);

  // Notify IMEContentObserver of ending of document updates if this already
  // notified it of beginning of document updates.
  for (; IsUpdating(); --mDocumentUpdating) {
    // FYI: IsUpdating() returns true until mDocumentUpdating becomes 0.
    //      However, IsObserving() returns false now because mDocument was
    //      already cleared above.  Therefore, this method won't be called
    //      recursively.
    observer->EndDocumentUpdate();
  }
}

void IMEContentObserver::DocumentObserver::Destroy() {
  StopObserving();
  mIMEContentObserver = nullptr;
}

void IMEContentObserver::DocumentObserver::BeginUpdate(Document* aDocument) {
  if (NS_WARN_IF(Destroyed()) || NS_WARN_IF(!IsObserving())) {
    return;
  }
  mIMEContentObserver->BeginDocumentUpdate();
  mDocumentUpdating++;
}

void IMEContentObserver::DocumentObserver::EndUpdate(Document* aDocument) {
  if (NS_WARN_IF(Destroyed()) || NS_WARN_IF(!IsObserving()) ||
      NS_WARN_IF(!IsUpdating())) {
    return;
  }
  mDocumentUpdating--;
  mIMEContentObserver->EndDocumentUpdate();
}

/******************************************************************************
 * mozilla::IMEContentObserver::PendingTextChange
 ******************************************************************************/

RawRangeBoundary IMEContentObserver::PendingTextChange::Point::AsRaw() const {
  MOZ_ASSERT(IsSet());
  if (mContainer->IsText()) {
    return RawRangeBoundary(mContainer.get(), mOffset,
                            RangeBoundarySetBy::Offset);
  }
  return RawRangeBoundary(mContainer.get(), mRef.get());
}

void IMEContentObserver::PendingTextChange::Point::Set(
    const RawRangeBoundary& aPoint) {
  MOZ_ASSERT(aPoint.IsSet());
  mContainer = aPoint.GetContainer();
  if (mContainer->IsText()) {
    mRef = nullptr;
    mOffset = aPoint.ValidOrInvalidOffset();
    return;
  }
  mRef = aPoint.Ref();
  mOffset = 0;
}

Maybe<int32_t> IMEContentObserver::PendingTextChange::Point::Compare(
    const RawRangeBoundary& aPoint, const Element& aRootElement) const {
  MOZ_ASSERT(IsSet());
  MOZ_ASSERT(aPoint.IsSet());
  // Web apps usually modify the same node or adjacent nodes sequentially.
  // Avoid walking the ancestors in such cases.
  if (aPoint.GetContainer() == mContainer) {
    if (mContainer->IsText()) {
      const uint32_t offset = aPoint.ValidOrInvalidOffset();
      return Some(offset < mOffset ? -1 : (offset > mOffset ? 1 : 0));
    }
    if (aPoint.Ref() == mRef) {
      return Some(0);
    }
  }
  return nsContentUtils::ComparePoints<TreeKind::DOM>(aPoint, AsRaw(), nullptr,
                                                      &aRootElement);
}

bool IMEContentObserver::PendingTextChange::Point::IsValidIn(
    const Element& aRootElement) const {
  if (!mContainer || !mContainer->IsInclusiveDescendantOf(&aRootElement)) {
    return false;
  }
  if (const Text* const text = Text::FromNode(mContainer.get())) {
    return mOffset <= text->TextDataLength();
  }
  return !mRef || mRef->GetParentNode() == mContainer;
}

void IMEContentObserver::PendingTextChange::SetToAllContentOf(
    Element& aRootElement) {
  mStart.Set(
      RawRangeBoundary(&aRootElement, static_cast<nsIContent*>(nullptr)));
  mEnd.Set(RawRangeBoundary(&aRootElement, aRootElement.GetLastChild()));
}

void IMEContentObserver::PendingTextChange::Point::ContentWillBeRemoved(
    const nsIContent& aContent, const Element& aRootElement) {
  if (mRef == &aContent) {
    mRef = aContent.GetPreviousSibling();
    return;
  }
  if (mContainer != &aContent && !aContent.HasChildren()) {
    return;
  }
  for (const nsINode* node = mContainer; node && node != &aRootElement;
       node = node->GetParentNode()) {
    if (node == &aContent) {
      mContainer = aContent.GetParentNode();
      mRef = aContent.GetPreviousSibling();
      mOffset = 0;
      return;
    }
  }
}

void IMEContentObserver::PendingTextChange::Point::CharacterDataChanged(
    const Text& aText, const CharacterDataChangeInfo& aInfo,
    uint32_t aOffsetIfReplaced) {
  if (mContainer != &aText || mOffset <= aInfo.mChangeStart) {
    return;
  }
  if (mOffset >= aInfo.mChangeEnd) {
    mOffset =
        mOffset - aInfo.mChangeEnd + aInfo.mChangeStart + aInfo.mReplaceLength;
    return;
  }
  mOffset = aOffsetIfReplaced;
}

nsIContent*
IMEContentObserver::PendingTextChange::Point::GetOutermostNonContainerElement(
    const Element& aRootElement) const {
  nsIContent* outermostNonContainerElement = nullptr;
  for (nsINode* node = mContainer; node && node != &aRootElement;
       node = node->GetParentNode()) {
    if (nsHTMLElement::IsNonContainer(*node)) {
      outermostNonContainerElement = node->AsContent();
    }
  }
  return outermostNonContainerElement;
}

void IMEContentObserver::PendingTextChange::ContentWillBeRemoved(
    const nsIContent& aContent, const Element& aRootElement) {
  if (!HasChange()) {
    return;
  }
  mStart.ContentWillBeRemoved(aContent, aRootElement);
  mEnd.ContentWillBeRemoved(aContent, aRootElement);
}

void IMEContentObserver::PendingTextChange::CharacterDataChanged(
    const Text& aText, const CharacterDataChangeInfo& aInfo) {
  if (!HasChange()) {
    return;
  }
  mStart.CharacterDataChanged(aText, aInfo, aInfo.mChangeStart);
  mEnd.CharacterDataChanged(aText, aInfo,
                            aInfo.mChangeStart + aInfo.mReplaceLength);
}

void IMEContentObserver::PendingTextChange::MoveOutOfNonContainerElements(
    const Element& aRootElement) {
  if (nsIContent* const element =
          mStart.GetOutermostNonContainerElement(aRootElement)) {
    mStart.Set(RawRangeBoundary(element->GetParentNode(),
                                element->GetPreviousSibling()));
  }
  if (nsIContent* const element =
          mEnd.GetOutermostNonContainerElement(aRootElement)) {
    mEnd.Set(RawRangeBoundary(element->GetParentNode(), element));
  }
}

Result<std::pair<uint32_t, uint32_t>, nsresult>
IMEContentObserver::PendingTextChange::ComputeStartOffsetAndLength(
    const Element& aRootElement) const {
  const Result<uint32_t, nsresult> startOffsetOrError =
      ContentEventHandler::GetFlatTextLengthInRange(
          RawNodePosition::BeforeFirstContentOf(aRootElement),
          RawNodePosition(mStart.AsRaw()), &aRootElement);
  if (NS_WARN_IF(startOffsetOrError.isErr())) {
    return Err(startOffsetOrError.inspectErr());
  }
  if (mStart == mEnd) {
    return std::make_pair(startOffsetOrError.inspect(), 0u);
  }
  // Compute the length only in the range instead of computing the end offset
  // from the start of the root again.
  const Result<uint32_t, nsresult> lengthOrError =
      ContentEventHandler::GetFlatTextLengthInRange(
          RawNodePosition(mStart.AsRaw()), RawNodePosition(mEnd.AsRaw()),
          &aRootElement);
  if (NS_WARN_IF(lengthOrError.isErr())) {
    return Err(lengthOrError.inspectErr());
  }
  uint32_t length = lengthOrError.inspect();
  // If the range starts in a text node, ContentEventHandler computes the
  // length from the start of the text node.
  if (const Text* const startText = Text::FromNode(mStart.mContainer.get())) {
    const uint32_t lengthBeforeStart =
        ContentEventHandler::GetNativeTextLength(*startText, mStart.mOffset);
    MOZ_ASSERT(length >= lengthBeforeStart);
    length -= std::min(length, lengthBeforeStart);
  }
  return std::make_pair(startOffsetOrError.inspect(), length);
}

void IMEContentObserver::PendingTextChange::MergeCompositionState(
    bool aCausedByComposition, bool aOccurredDuringComposition) {
  mCausedOnlyByComposition = mCausedOnlyByComposition && aCausedByComposition;
  if (aCausedByComposition) {
    return;
  }
  if (aOccurredDuringComposition) {
    mIncludingChangesDuringComposition = true;
    return;
  }
  mIncludingChangesWithoutComposition = true;
  // IME does not want the preceding changes as changes during the latest
  // composition.
  mIncludingChangesDuringComposition = false;
}

}  // namespace mozilla
