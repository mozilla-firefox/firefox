/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_IMEContentObserver_h
#define mozilla_IMEContentObserver_h

#include <utility>

#include "mozilla/Attributes.h"
#include "mozilla/EditorBase.h"
#include "mozilla/RangeBoundary.h"
#include "mozilla/Result.h"
#include "mozilla/dom/Element.h"
#include "mozilla/dom/Selection.h"
#include "mozilla/dom/Text.h"
#include "nsCOMPtr.h"
#include "nsCycleCollectionParticipant.h"
#include "nsIDocShell.h"  // XXX Why does only this need to be included here?
#include "nsIMutationObserver.h"
#include "nsIReflowObserver.h"
#include "nsIScrollObserver.h"
#include "nsIWidget.h"
#include "nsStubDocumentObserver.h"
#include "nsStubMutationObserver.h"
#include "nsThreadUtils.h"
#include "nsWeakReference.h"

class nsIContent;
class nsINode;
class nsPresContext;

namespace mozilla {

class EventStateManager;
class TextComposition;

namespace dom {
class Selection;
}  // namespace dom

// IMEContentObserver notifies widget of any text and selection changes
// in the currently focused editor
class IMEContentObserver final : public nsStubMutationObserver,
                                 public nsIReflowObserver,
                                 public nsIScrollObserver,
                                 public nsSupportsWeakReference {
 public:
  using SelectionChangeData = widget::IMENotification::SelectionChangeData;
  using TextChangeData = widget::IMENotification::TextChangeData;
  using IMENotificationRequest = widget::IMENotificationRequest;
  using IMENotificationRequests = widget::IMENotificationRequests;
  using IMEMessage = widget::IMEMessage;

  IMEContentObserver() = default;

  NS_DECL_CYCLE_COLLECTING_ISUPPORTS_FINAL
  NS_DECL_CYCLE_COLLECTION_CLASS_AMBIGUOUS(IMEContentObserver,
                                           nsIReflowObserver)
  NS_DECL_NSIMUTATIONOBSERVER_CHARACTERDATAWILLCHANGE
  NS_DECL_NSIMUTATIONOBSERVER_CHARACTERDATACHANGED
  NS_DECL_NSIMUTATIONOBSERVER_CONTENTAPPENDED
  NS_DECL_NSIMUTATIONOBSERVER_CONTENTINSERTED
  NS_DECL_NSIMUTATIONOBSERVER_CONTENTREMOVED
  NS_DECL_NSIMUTATIONOBSERVER_PARENTCHAINCHANGED
  NS_DECL_NSIREFLOWOBSERVER

  // nsIScrollObserver
  virtual void ScrollPositionChanged() override;

  /**
   * OnSelectionChange() is called when selection is changed in the editor.
   */
  void OnSelectionChange(dom::Selection& aSelection);

  void EditContextTextChanged(uint32_t aRangeStart, uint32_t aRangeEnd,
                              const nsAString& aText);
  void EditContextSelectionChanged();
  void EditContextPositionChanged();

  MOZ_CAN_RUN_SCRIPT bool OnMouseButtonEvent(nsPresContext& aPresContext,
                                             WidgetMouseEvent& aMouseEvent);

  MOZ_CAN_RUN_SCRIPT nsresult
  HandleQueryContentEvent(WidgetQueryContentEvent* aEvent);

  /**
   * Handle eSetSelection event if and only if aEvent changes selection offset
   * or length.  Doing nothing when selection range is same is important to
   * honer users' intention or web app's intention because ContentEventHandler
   * does not support to put range boundaries to arbitrary side of element
   * boundaries.  E.g., `<b>bold[]</b> normal` vs. `<b>bold</b>[] normal`.
   * Note that this compares given range with selection cache which has been
   * notified IME via widget.  Therefore, the caller needs to guarantee that
   * pending notifications should've been flushed.  If you test this, you need
   * to wait 2 animation frames before sending eSetSelection event.
   */
  MOZ_CAN_RUN_SCRIPT nsresult MaybeHandleSelectionEvent(
      nsPresContext* aPresContext, WidgetSelectionEvent* aEvent);

  /**
   * Init() initializes the instance, i.e., retrieving necessary objects and
   * starts to observe something.
   * Be aware, callers of this method need to guarantee that the instance
   * won't be released during calling this.
   *
   * @param aWidget         The widget which can access native IME.
   * @param aPresContext    The PresContext which has aContent.
   * @param aElement        An editable element or nullptr if this will observe
   *                        design mode document.
   * @param aEditorBase     The editor which is associated with aContent.
   */
  void Init(nsIWidget& aWidget, nsPresContext& aPresContext,
            dom::Element* aElement, EditorBase& aEditorBase);

  /**
   * Destroy() finalizes the instance, i.e., stops observing contents and
   * clearing the members.
   * Be aware, callers of this method need to guarantee that the instance
   * won't be released during calling this.
   */
  void Destroy();

  /**
   * Returns false if the instance refers some objects and observing them.
   * Otherwise, true.
   */
  bool Destroyed() const;

  /**
   * IMEContentObserver is stored by EventStateManager during observing.
   * DisconnectFromEventStateManager() is called when EventStateManager stops
   * storing the instance.
   */
  void DisconnectFromEventStateManager();

  /**
   * MaybeReinitialize() tries to restart to observe the editor's root node.
   * This is useful when the editor is reframed and all children are replaced
   * with new node instances.
   * Be aware, callers of this method need to guarantee that the instance
   * won't be released during calling this.
   *
   * @return            Returns true if the instance is managing the content.
   *                    Otherwise, false.
   */
  bool MaybeReinitialize(nsIWidget& aWidget, nsPresContext& aPresContext,
                         dom::Element* aElement, EditorBase& aEditorBase);

  /**
   * Return true if this is observing editable content and aElement has focus.
   * If aElement is a text control, check if this is observing its anonymous
   * subtree.  Otherwise, check if this is observing the children of aElement in
   * the DOM tree.  If aElement is nullptr, this returns true if entire the
   * document is editable, e.g., in the designMode.
   */
  [[nodiscard]] bool IsObserving(const nsPresContext& aPresContext,
                                 const dom::Element* aElement) const;

  [[nodiscard]] bool IsBeingInitializedFor(const nsPresContext& aPresContext,
                                           const dom::Element* aElement,
                                           const EditorBase& aEditorBase) const;
  bool IsObserving(const TextComposition& aTextComposition) const;
  bool WasInitializedWith(const EditorBase& aEditorBase) const {
    // If we switch between an EditContext editor and a non-EditContext editor,
    // we always need to recreate the IMEContentObserver, since we observe
    // DOM changes for contenteditable but not for EditContext.
    // (Recreating the IMEContentObserver also notifies IME of focus, which
    //  is needed since the text/selection may have changed without the
    //  focused element changing.)
    if (!!aEditorBase.ComputeEditContext() != mIsForEditContext) {
      return false;
    }

    return mEditorBase == &aEditorBase;
  }
  bool IsEditorHandlingEventForComposition() const;
  bool IsPreparingTextEditor() const;
  bool KeepAliveDuringDeactive() const {
    return mIMENotificationRequests &&
           mIMENotificationRequests->contains(
               IMENotificationRequest::NotifyDuringInactive);
  }
  [[nodiscard]] bool EditorIsTextEditor() const {
    return mEditorBase && mEditorBase->IsTextEditor();
  }
  nsIWidget* GetWidget() const { return mWidget; }
  void SuppressNotifyingIME();
  void UnsuppressNotifyingIME();
  nsPresContext* GetPresContext() const;
  nsresult GetSelectionAndRoot(dom::Selection** aSelection,
                               dom::Element** aRootElement) const;
  dom::Selection* GetSelection() const;

  /**
   * TryToFlushPendingNotifications() should be called when pending events
   * should be flushed.  This tries to run the queued IMENotificationSender.
   * Doesn't do anything in child processes where flushing happens
   * asynchronously unless aAllowAsync is false.
   */
  MOZ_CAN_RUN_SCRIPT_BOUNDARY void TryToFlushPendingNotifications(
      bool aAllowAsync);

  /**
   * MaybeNotifyCompositionEventHandled() posts composition event handled
   * notification into the pseudo queue.
   */
  void MaybeNotifyCompositionEventHandled(EventMessage);

  /**
   * Following methods are called when the editor:
   *   - an edit action handled.
   *   - before handling an edit action.
   *   - canceled handling an edit action after calling BeforeEditAction().
   */
  void OnEditActionHandled();
  void BeforeEditAction();
  void CancelEditAction();

  /**
   * Return true if this is initialized for design mode.
   */
  [[nodiscard]] bool IsForDesignMode() const {
    return mRootEditableNodeOrTextControlElement &&
           mRootEditableNodeOrTextControlElement->IsDocument();
  }

  /**
   * Return an Element if and only if this instance is observing the element.
   * The element is the anonymous <div> of a text control element if this is
   * initialized with a TextEditor.  Otherwise, the focused editing host.
   * If you want the text control if this is initialized with a TextEditor, use
   * GetObservingEditingHostOrTextControlElement() instead.
   */
  dom::Element* GetObservingElement() const {
    return mIsObserving ? mRootElement.get() : nullptr;
  }

  /**
   * Return an Element if and only if this instance is observing the element.
   * The element is a text control element if this is initalized with a
   * TextEditor.  Otherwise, the focused editing host.
   * If you want the anonymous <div> in the text control if this is initialized
   * with TextEditor, use GetObservingElement() instead.
   */
  dom::Element* GetObservingEditingHostOrTextControlElement() const {
    return mIsTextControl ? GetObservingTextControlElement()
                          : GetObservingElement();
  }

  /**
   * Return an element if and only if this instance is initialized with a
   * TextEditor and observing its anonymous <div>.
   */
  dom::Element* GetObservingTextControlElement() const {
    return mIsObserving && mIsTextControl
               ? dom::Element::FromNodeOrNull(
                     mRootEditableNodeOrTextControlElement)
               : nullptr;
  }

 private:
  ~IMEContentObserver() = default;

  enum State {
    eState_NotObserving,
    eState_Initializing,
    eState_StoppedObserving,
    eState_Observing
  };
  State GetState() const;
  bool InitWithEditor(nsPresContext& aPresContext, dom::Element* aElement,
                      EditorBase& aEditorBase);
  class IMENotificationSender;
  void OnIMEReceivedFocus(const IMENotificationSender&);
  void Clear();

  dom::Element* ComputeRootElement(PresShell* aPresShell) const;

  /**
   * Return true if aElement is observed by this instance.
   */
  [[nodiscard]] bool IsObservingElement(const nsPresContext& aPresContext,
                                        const dom::Element* aElement) const;

  [[nodiscard]] bool IsReflowLocked() const;
  [[nodiscard]] bool IsSafeToNotifyIME() const;
  [[nodiscard]] bool IsEditorComposing() const;

  // Following methods are called by DocumentObserver when
  // beginning to update the contents and ending updating the contents.
  void BeginDocumentUpdate();
  void EndDocumentUpdate();

  // Following methods manages added nodes during a document change.

  /**
   * IsInDocumentChange() returns true while the DOM tree is being modified
   * with mozAutoDocUpdate.  E.g., it's being modified by setting innerHTML or
   * insertAdjacentHTML().  This returns false when user types something in
   * the focused editor editor.
   */
  bool IsInDocumentChange() const {
    return mDocumentObserver && mDocumentObserver->IsUpdating();
  }

  [[nodiscard]] bool EditorIsHandlingEditSubAction() const;

  void PostFocusSetNotification();
  void MaybeNotifyIMEOfFocusSet();
  void ClearNotifyingIMEOfFocusSet() { mNeedsToNotifyIMEOfFocusSet = false; }
  void PostTextChangeNotification();
  void MaybeNotifyIMEOfTextChange(const TextChangeData&);
  void CancelNotifyingIMEOfTextChange();
  void ClearNotifyingIMEOfTextChange() {
    mTextChangeData.Clear();
    mPendingTextChange.Clear();
    mNeedsToNotifyIMEOfTextChange = false;
  }
  void PostSelectionChangeNotification();
  void MaybeNotifyIMEOfSelectionChange(bool aCausedByComposition,
                                       bool aCausedBySelectionEvent,
                                       bool aOccurredDuringComposition);
  void ClearNotifyingIMEOfSelectionChange() {
    mNeedsToNotifyIMEOfSelectionChange = false;
  }
  enum class Immediately : bool { No, Yes };
  void PostLayoutChangeNotification(Immediately aImmediately);
  void MaybeNotifyIMEOfLayoutChange(Immediately aImmediately);
  void CancelNotifyingIMEOfLayoutChange();
  void ClearNotifyingIMEOfLayoutChange() {
    mTicksUntilNotifyIMEOfLayoutChange = 0;
  }
  void PostCompositionEventHandledNotification();
  void ClearNotifyingIMEOfCompositionEventHandled() {
    mNeedsToNotifyIMEOfCompositionEventHandled = false;
  }

  [[nodiscard]] bool HasPendingContentChangeNotification() const {
    return mIMEHasFocus && (mNeedsToNotifyIMEOfTextChange ||
                            mNeedsToNotifyIMEOfSelectionChange ||
                            mTicksUntilNotifyIMEOfLayoutChange);
  }
  void ClearNotifyingIMEOfContentChange() {
    ClearNotifyingIMEOfTextChange();
    ClearNotifyingIMEOfSelectionChange();
    ClearNotifyingIMEOfLayoutChange();
  }

  void ContentAdded(nsINode* aContainer, nsIContent* aFirstContent,
                    nsIContent* aLastContent);

  enum class DOMChanged : bool { No, Yes };

  /**
   * Extend mPendingTextChange to contain the DOM range from aStart to aEnd,
   * add aDifference to its flattened text length difference and post a text
   * change notification.
   *
   * @param aStart, aEnd        A DOM range in the current DOM which contains
   *                            all text changed by the mutation.  aStart must
   *                            be the point where the mutation occurred, i.e.,
   *                            no boundary of mPendingTextChange is between
   *                            aStart and aEnd.
   * @param aDifference         New flattened text length minus old flattened
   *                            text length caused by the mutation.
   * @param aDOMChanged         Whether the DOM has already been changed by the
   *                            mutation.  This is used only by a debug check.
   */
  void AddPendingTextChange(const RawRangeBoundary& aStart,
                            const RawRangeBoundary& aEnd, int64_t aDifference,
                            DOMChanged aDOMChanged);

  /**
   * Compute the flattened text offsets of mPendingTextChange in the current
   * DOM and merge the result into mTextChangeData.  This walks the flattened
   * text from the start of mRootElement to the end of mPendingTextChange only
   * once however many mutations were merged into it.
   */
  void FlushPendingTextChange();

  /**
   * Merge aTextChangeData into mTextChangeData without posting a notification.
   */
  void MergeTextChangeData(const TextChangeData& aTextChangeData);

  void ObserveEditableNode();
  /**
   *  NotifyIMEOfBlur() notifies IME of blur.
   */
  void NotifyIMEOfBlur();
  /**
   *  UnregisterObservers() unregisters all listeners and observers.
   */
  void UnregisterObservers();
  void FlushMergeableNotifications();
  [[nodiscard]] bool NeedsTextChangeNotification() const {
    return mIMENotificationRequests && mIMENotificationRequests->contains(
                                           IMENotificationRequest::TextChange);
  }
  [[nodiscard]] bool NeedsLayoutChangeNotification() const {
    return mIMENotificationRequests &&
           mIMENotificationRequests->contains(
               IMENotificationRequest::LayoutChange);
  }
  void ClearPendingNotifications() {
    ClearNotifyingIMEOfFocusSet();
    ClearNotifyingIMEOfContentChange();
    ClearNotifyingIMEOfCompositionEventHandled();
  }
  [[nodiscard]] bool HasPendingNotifications() const {
    return mNeedsToNotifyIMEOfFocusSet ||
           HasPendingContentChangeNotification() ||
           (mIMEHasFocus && mNeedsToNotifyIMEOfCompositionEventHandled);
  }

  /**
   * UpdateSelectionCache() updates mSelectionData with the latest selection.
   */
  MOZ_CAN_RUN_SCRIPT_BOUNDARY bool UpdateSelectionCache();

  /**
   * Return the document node if aNode is in the design mode.  Return the
   * editing host of aNode if and only if it's editable.  Otherwise, nullptr.
   */
  [[nodiscard]] static nsINode* GetMostDistantInclusiveEditableAncestorNode(
      const nsPresContext& aPresContext, const dom::Element* aElement);

  nsCOMPtr<nsIWidget> mWidget;
  // mFocusedWidget has the editor observed by the instance.  E.g., if the
  // focused editor is in XUL panel, this should be the widget of the panel.
  // On the other hand, mWidget is its parent which handles IME.
  nsCOMPtr<nsIWidget> mFocusedWidget;
  // The anonymous <div> element if mEditorBase is a TextEditor or an editing
  // host if mEditorBase is an HTMLEditor.
  RefPtr<dom::Element> mRootElement;
  // If it's in the design mode, this is set to the document node.
  // If it's initialized with a TextEditor, this is the text control element.
  // Otherwise, this is an editing host element.
  nsCOMPtr<nsINode> mRootEditableNodeOrTextControlElement;
  nsCOMPtr<nsIDocShell> mDocShell;
  RefPtr<EditorBase> mEditorBase;

  /**
   * Helper classes to notify IME.
   */

  class AChangeEvent : public Runnable {
   protected:
    enum ChangeEventType {
      eChangeEventType_Focus,
      eChangeEventType_Content,
      eChangeEventType_ContentLayoutChangeOnly,
      eChangeEventType_CompositionEventHandled
    };
    friend auto format_as(ChangeEventType aType) {
      switch (aType) {
        case eChangeEventType_Focus:
          return "eChangeEventType_Focus";
        case eChangeEventType_Content:
          return "eChangeEventType_Content";
        case eChangeEventType_ContentLayoutChangeOnly:
          return "eChangeEventType_ContentLayoutChangeOnly";
        case eChangeEventType_CompositionEventHandled:
          return "eChangeEventType_CompositionEventHandled";
      }
      return "<illegal value>";
    }

    explicit AChangeEvent(const char* aName,
                          IMEContentObserver* aIMEContentObserver)
        : Runnable(aName),
          mIMEContentObserver(do_GetWeakReference(
              static_cast<nsIReflowObserver*>(aIMEContentObserver))) {
      MOZ_ASSERT(aIMEContentObserver);
    }

    already_AddRefed<IMEContentObserver> GetObserver() const {
      nsCOMPtr<nsIReflowObserver> observer =
          do_QueryReferent(mIMEContentObserver);
      return observer.forget().downcast<IMEContentObserver>();
    }

    nsWeakPtr mIMEContentObserver;

    /**
     * CanNotifyIME() checks if mIMEContentObserver can and should notify IME.
     */
    [[nodiscard]] bool CanNotifyIME(IMEContentObserver&,
                                    ChangeEventType aChangeEventType) const;

    /**
     * IsSafeToNotifyIME() checks if it's safe to notify IME.
     */
    [[nodiscard]] bool IsSafeToNotifyIME(IMEContentObserver&,
                                         ChangeEventType) const;

    enum class PreSendingNotificationState {
      // Cannot send the notification anymore
      Abort,
      // Send the notification later
      SendLater,
      // Can send the notification right now
      Send,
    };

    /**
     * Flush the pending notifications of the document.
     */
    [[nodiscard]] PreSendingNotificationState
    FlushPendingNotificationsOfDocument(IMEContentObserver&, ChangeEventType);
  };

  class IMENotificationSender : public AChangeEvent {
   public:
    explicit IMENotificationSender(IMEContentObserver* aIMEContentObserver)
        : AChangeEvent("IMENotificationSender", aIMEContentObserver) {}
    MOZ_CAN_RUN_SCRIPT_BOUNDARY NS_IMETHOD Run() override {
      return RunInternal(true);
    }

    void Dispatch(IMEContentObserver&);

    MOZ_CAN_RUN_SCRIPT void RunSync() { RunInternal(false); }

   private:
    MOZ_CAN_RUN_SCRIPT nsresult RunInternal(bool aCalledAsync);
    MOZ_CAN_RUN_SCRIPT void SendFocusSet(IMEContentObserver&);
    MOZ_CAN_RUN_SCRIPT void MaybeSendContentChange(IMEContentObserver&);
    void SendCompositionEventHandled(IMEContentObserver&);

    [[nodiscard]] static bool AllowToNotifyIMEOfLayoutChange(
        const IMEContentObserver&);

    enum class ContentChangeEventType {
      Text,
      Selection,
      Layout,
    };
    using ContentChangeEventTypes = EnumSet<ContentChangeEventType>;
    [[nodiscard]] static ContentChangeEventTypes ComputeContentChangeEventTypes(
        const IMEContentObserver&);

    bool mIsEnqueued = false;
    bool mIsRunning = false;
  };

  // mQueuedSender is, it was put into the event queue but not run yet.
  RefPtr<IMENotificationSender> mQueuedSender;

  /**
   * IMEContentObserver is a mutation observer of mRootContent.  However,
   * it needs to know the beginning of content changes and end of it too for
   * reducing redundant computation of text offset with ContentEventHandler.
   * Therefore, it needs helper class to listen only them since if
   * both mutations were observed by IMEContentObserver directly, each
   * methods need to check if the changing node is in mRootContent but it's
   * too expensive.
   */
  class DocumentObserver final : public nsStubDocumentObserver {
   public:
    DocumentObserver() = delete;
    explicit DocumentObserver(IMEContentObserver& aIMEContentObserver)
        : mIMEContentObserver(&aIMEContentObserver), mDocumentUpdating(0) {
      SetEnabledCallbacks(nsIMutationObserver::kBeginUpdate |
                          nsIMutationObserver::kEndUpdate);
    }

    NS_DECL_CYCLE_COLLECTION_CLASS(DocumentObserver)
    NS_DECL_CYCLE_COLLECTING_ISUPPORTS_FINAL
    NS_DECL_NSIDOCUMENTOBSERVER_BEGINUPDATE
    NS_DECL_NSIDOCUMENTOBSERVER_ENDUPDATE

    void Observe(dom::Document*);
    void StopObserving();
    void Destroy();

    bool Destroyed() const { return !mIMEContentObserver; }
    bool IsObserving() const { return mDocument != nullptr; }
    bool IsUpdating() const { return mDocumentUpdating != 0; }

   private:
    virtual ~DocumentObserver() { Destroy(); }

    RefPtr<IMEContentObserver> mIMEContentObserver;
    RefPtr<dom::Document> mDocument;
    uint32_t mDocumentUpdating;
  };
  RefPtr<DocumentObserver> mDocumentObserver;

  /**
   * PendingTextChange stores a DOM range which contains all text changed by
   * the DOM mutations since the last FlushPendingTextChange() call, and the
   * sum of the flattened text length differences caused by the mutations.
   * The flattened text outside the range is not changed.  Therefore, the text
   * change can be computed only with the flattened text offsets of the range
   * boundaries in the current DOM, i.e., the cost does not depend on the
   * number of the mutations.
   * Unlike dom::Range, this is not a mutation observer.  IMEContentObserver
   * updates the boundaries when a mutation changes their meaning.
   */
  struct PendingTextChange {
    /**
     * Point is a boundary of the range.  If mContainer is a Text, mOffset is
     * the offset in it.  Otherwise, the point is immediately after mRef or at
     * the start of mContainer if mRef is nullptr.
     */
    struct Point {
      [[nodiscard]] bool IsSet() const { return !!mContainer; }
      [[nodiscard]] RawRangeBoundary AsRaw() const;
      void Set(const RawRangeBoundary& aPoint);
      /**
       * Return -1 if aPoint is before this, 0 if they are same, or 1 if aPoint
       * is after this.  Return Nothing if they cannot be compared.
       */
      [[nodiscard]] Maybe<int32_t> Compare(
          const RawRangeBoundary& aPoint,
          const dom::Element& aRootElement) const;
      [[nodiscard]] bool IsValidIn(const dom::Element& aRootElement) const;

      /**
       * Move this to the point where aContent is if this is in aContent or
       * immediately after aContent.  This should be called before aContent is
       * removed.
       */
      void ContentWillBeRemoved(const nsIContent& aContent,
                                const dom::Element& aRootElement);

      /**
       * Update mOffset for replacing the data from aInfo.mChangeStart to
       * aInfo.mChangeEnd in aText.  If this is in the replaced data, set
       * mOffset to aOffsetIfReplaced.
       */
      void CharacterDataChanged(const dom::Text& aText,
                                const CharacterDataChangeInfo& aInfo,
                                uint32_t aOffsetIfReplaced);

      /**
       * Return the outermost non-container element like <br> which contains
       * this.
       */
      [[nodiscard]] nsIContent* GetOutermostNonContainerElement(
          const dom::Element& aRootElement) const;

      bool operator==(const Point& aOther) const {
        return mContainer == aOther.mContainer && mRef == aOther.mRef &&
               mOffset == aOther.mOffset;
      }
      bool operator!=(const Point& aOther) const { return !(*this == aOther); }
      void Clear() {
        mContainer = nullptr;
        mRef = nullptr;
        mOffset = 0;
      }

      nsCOMPtr<nsINode> mContainer;
      nsCOMPtr<nsIContent> mRef;
      uint32_t mOffset = 0;
    };

    [[nodiscard]] bool HasChange() const { return mStart.IsSet(); }
    void Clear() {
      mStart.Clear();
      mEnd.Clear();
      mDifference = 0;
      mCausedOnlyByComposition = true;
      mIncludingChangesDuringComposition = false;
      mIncludingChangesWithoutComposition = false;
#ifdef DEBUG
      mFlatTextLengthBeforeChange.reset();
#endif
    }

    /**
     * Make the range contain all children of aRootElement.
     */
    void SetToAllContentOf(dom::Element& aRootElement);

    /**
     * Update the boundaries for removing aContent from the DOM.  This should be
     * called before aContent is removed.
     */
    void ContentWillBeRemoved(const nsIContent& aContent,
                              const dom::Element& aRootElement);

    /**
     * Update the boundaries in aText for replacing the data from
     * aInfo.mChangeStart to aInfo.mChangeEnd with aInfo.mReplaceLength
     * characters.
     */
    void CharacterDataChanged(const dom::Text& aText,
                              const CharacterDataChangeInfo& aInfo);

    /**
     * ContentIterator does not treat the start of a non-container element like
     * <br> as after its open tag.  So, the line break caused by it is not
     * counted consistently if a boundary is in it.  Such element can have
     * children only when web apps add them with the DOM API.  In that case,
     * move the boundaries to outside the element.  This extends the range.
     */
    void MoveOutOfNonContainerElements(const dom::Element& aRootElement);

    /**
     * Return the flattened text offset of mStart and the flattened text length
     * between mStart and mEnd in the current DOM.
     */
    [[nodiscard]] Result<std::pair<uint32_t, uint32_t>, nsresult>
    ComputeStartOffsetAndLength(const dom::Element& aRootElement) const;

    /**
     * Merge the composition state of a mutation into the members below with
     * the same rules as TextChangeData::MergeWith().
     */
    void MergeCompositionState(bool aCausedByComposition,
                               bool aOccurredDuringComposition);

    Point mStart;
    Point mEnd;
    // New flattened text length minus old flattened text length.
    int64_t mDifference = 0;
    // The composition state of the merged changes.  See the members of
    // TextChangeData which have the same names.
    bool mCausedOnlyByComposition = true;
    bool mIncludingChangesDuringComposition = false;
    bool mIncludingChangesWithoutComposition = false;
#ifdef DEBUG
    // The flattened text length of the root element before the merged changes.
    // This is set only when test.ime_content_observer.assert_valid_cache is
    // enabled.
    Maybe<uint32_t> mFlatTextLengthBeforeChange;
#endif
  };
  PendingTextChange mPendingTextChange;

  TextChangeData mTextChangeData;

  // mSelectionData is the last selection data which was notified.  The
  // selection information is modified by UpdateSelectionCache().  The reason
  // of the selection change is modified by MaybeNotifyIMEOfSelectionChange().
  SelectionChangeData mSelectionData;

  EventStateManager* mESM = nullptr;

  const IMENotificationRequests* mIMENotificationRequests = nullptr;
  int64_t mPreCharacterDataChangeLength = -1;
  uint32_t mSuppressNotifications = 0;

  // If the observing editor is a text control's one, this is set to the value
  // length.
  uint32_t mTextControlValueLength = 0;

  // mSendingNotification is a notification which is now sending from
  // IMENotificationSender.  When the value is NOTIFY_IME_OF_NOTHING, it's
  // not sending any notification.
  IMEMessage mSendingNotification = widget::NOTIFY_IME_OF_NOTHING;

  // If this is set to non-zero, we need to notify IME of a position change when
  // it becomes 0.
  uint8_t mTicksUntilNotifyIMEOfLayoutChange = 0;

  bool mIsObserving = false;
  bool mIsTextControl = false;
  bool mIsForEditContext = false;
  bool mIMEHasFocus = false;
  bool mNeedsToNotifyIMEOfFocusSet = false;
  bool mNeedsToNotifyIMEOfTextChange = false;
  bool mNeedsToNotifyIMEOfSelectionChange = false;
  bool mNeedsToNotifyIMEOfCompositionEventHandled = false;
  // mIsHandlingQueryContentEvent is true when IMEContentObserver is handling
  // WidgetQueryContentEvent with ContentEventHandler.
  bool mIsHandlingQueryContentEvent = false;
};

}  // namespace mozilla

#endif  // mozilla_IMEContentObserver_h
