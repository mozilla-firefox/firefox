/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/*
 * Base class for all element classes; this provides an implementation
 * of DOM Core's Element, implements nsIContent, provides
 * utility methods for subclasses, and so forth.
 */

#include "Element.h"

#include <inttypes.h>

#include <cstddef>
#include <memory>
#include <utility>

#include "DOMMatrix.h"
#include "ExpandedPrincipal.h"
#include "PresShellInlines.h"
#include "PseudoStyleType.h"
#include "jsapi.h"
#include "mozAutoDocUpdate.h"
#include "mozilla/AnimationComparator.h"
#include "mozilla/AnimationTarget.h"
#include "mozilla/AnimationUtils.h"
#include "mozilla/AsyncEventDispatcher.h"
#include "mozilla/CORSMode.h"
#include "mozilla/Components.h"
#include "mozilla/ComputedStyle.h"
#include "mozilla/ContentEvents.h"
#include "mozilla/DebugOnly.h"
#include "mozilla/DeclarationBlock.h"
#include "mozilla/EditorBase.h"
#include "mozilla/EffectCompositor.h"
#include "mozilla/EffectSet.h"
#include "mozilla/ElementAnimationData.h"
#include "mozilla/ErrorResult.h"
#include "mozilla/EventDispatcher.h"
#include "mozilla/EventListenerManager.h"
#include "mozilla/EventStateManager.h"
#include "mozilla/FloatingPoint.h"
#include "mozilla/FullscreenChange.h"
#include "mozilla/HTMLEditor.h"
#include "mozilla/Likely.h"
#include "mozilla/LinkedList.h"
#include "mozilla/LookAndFeel.h"
#include "mozilla/MappedDeclarationsBuilder.h"
#include "mozilla/Maybe.h"
#include "mozilla/MouseEvents.h"
#include "mozilla/PointerLockManager.h"
#include "mozilla/PresShell.h"
#include "mozilla/PresShellForwards.h"
#include "mozilla/RefPtr.h"
#include "mozilla/ReflowOutput.h"
#include "mozilla/RelativeTo.h"
#include "mozilla/RestyleManager.h"
#include "mozilla/ScrollContainerFrame.h"
#include "mozilla/ScrollState.h"
#include "mozilla/ScrollTypes.h"
#include "mozilla/ServoStyleConsts.h"
#include "mozilla/ServoStyleConstsInlines.h"
#include "mozilla/SizeOfState.h"
#include "mozilla/SourceLocation.h"
#include "mozilla/StaticAnalysisFunctions.h"
#include "mozilla/StaticPrefs_dom.h"
#include "mozilla/StaticPrefs_full_screen_api.h"
#include "mozilla/StaticPrefs_mathml.h"
#include "mozilla/StaticString.h"
#include "mozilla/TextControlElement.h"
#include "mozilla/TextEditor.h"
#include "mozilla/TextEvents.h"
#include "mozilla/Try.h"
#include "mozilla/UseCounter.h"
#include "mozilla/dom/AnimatableBinding.h"
#include "mozilla/dom/Animation.h"
#include "mozilla/dom/Attr.h"
#include "mozilla/dom/BindContext.h"
#include "mozilla/dom/BindingDeclarations.h"
#include "mozilla/dom/CSPViolationData.h"
#include "mozilla/dom/ChildIterator.h"
#include "mozilla/dom/CloseWatcher.h"
#include "mozilla/dom/ContentList.h"
#include "mozilla/dom/CustomElementRegistry.h"
#include "mozilla/dom/DOMIntersectionObserver.h"
#include "mozilla/dom/DOMRect.h"
#include "mozilla/dom/DirectionalityUtils.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/DocumentFragment.h"
#include "mozilla/dom/DocumentInlines.h"
#include "mozilla/dom/DocumentTimeline.h"
#include "mozilla/dom/EditContext.h"
#include "mozilla/dom/ElementBinding.h"
#include "mozilla/dom/ElementInlines.h"
#include "mozilla/dom/Flex.h"
#include "mozilla/dom/FragmentOrElement.h"
#include "mozilla/dom/FromParser.h"
#include "mozilla/dom/Grid.h"
#include "mozilla/dom/HTMLDivElement.h"
#include "mozilla/dom/HTMLElement.h"
#include "mozilla/dom/HTMLParagraphElement.h"
#include "mozilla/dom/HTMLPreElement.h"
#include "mozilla/dom/HTMLSpanElement.h"
#include "mozilla/dom/HTMLTableCellElement.h"
#include "mozilla/dom/HTMLTemplateElement.h"
#include "mozilla/dom/KeyframeAnimationOptionsBinding.h"
#include "mozilla/dom/KeyframeEffect.h"
#include "mozilla/dom/LifecycleCallbackArgs.h"
#include "mozilla/dom/MouseEvent.h"
#include "mozilla/dom/MouseEventBinding.h"
#include "mozilla/dom/MutationObservers.h"
#include "mozilla/dom/NodeInfo.h"
#include "mozilla/dom/PerformanceContainerTiming.h"
#include "mozilla/dom/PointerEventHandler.h"
#include "mozilla/dom/PolicyContainer.h"
#include "mozilla/dom/ProcessingInstruction.h"
#include "mozilla/dom/Promise.h"
#include "mozilla/dom/SVGElement.h"
#include "mozilla/dom/Sanitizer.h"
#include "mozilla/dom/ScriptLoader.h"
#include "mozilla/dom/ShadowRoot.h"
#include "mozilla/dom/SpeculationRules.h"
#include "mozilla/dom/StylePropertyMapReadOnly.h"
#include "mozilla/dom/Text.h"
#include "mozilla/dom/TreeIterator.h"
#include "mozilla/dom/TrustedHTML.h"
#include "mozilla/dom/TrustedTypeUtils.h"
#include "mozilla/dom/TrustedTypesConstants.h"
#include "mozilla/dom/UnbindContext.h"
#include "mozilla/dom/ViewTransition.h"
#include "mozilla/dom/WindowBinding.h"
#include "mozilla/dom/XULCommandEvent.h"
#include "mozilla/dom/nsCSPContext.h"
#include "mozilla/dom/nsCSPUtils.h"
#include "mozilla/gfx/BasePoint.h"
#include "mozilla/gfx/BaseRect.h"
#include "mozilla/gfx/BaseSize.h"
#include "mozilla/gfx/Matrix.h"
#include "mozilla/widget/Screen.h"
#include "nsAtom.h"
#include "nsAttrName.h"
#include "nsAttrValueInlines.h"
#include "nsAttrValueOrString.h"
#include "nsBaseHashtable.h"
#include "nsBlockFrame.h"
#include "nsCOMPtr.h"
#include "nsCompatibility.h"
#include "nsComputedDOMStyle.h"
#include "nsContainerFrame.h"
#include "nsContentListDeclarations.h"
#include "nsContentUtils.h"
#include "nsCoord.h"
#include "nsDOMAttributeMap.h"
#include "nsDOMCSSAttrDeclaration.h"
#include "nsDOMMutationObserver.h"
#include "nsDOMString.h"
#include "nsDOMStringMap.h"
#include "nsDOMTokenList.h"
#include "nsDocShell.h"
#include "nsError.h"
#include "nsFlexContainerFrame.h"
#include "nsFocusManager.h"
#include "nsFrameState.h"
#include "nsGenericHTMLElement.h"
#include "nsGkAtoms.h"
#include "nsGridContainerFrame.h"
#include "nsIAutoCompletePopup.h"
#include "nsIBrowser.h"
#include "nsIContentInlines.h"
#include "nsIContentSecurityPolicy.h"
#include "nsIDOMXULButtonElement.h"
#include "nsIDOMXULContainerElement.h"
#include "nsIDOMXULControlElement.h"
#include "nsIDOMXULMenuListElement.h"
#include "nsIDOMXULMultSelectCntrlEl.h"
#include "nsIDOMXULRadioGroupElement.h"
#include "nsIDOMXULSelectCntrlEl.h"
#include "nsIDOMXULSelectCntrlItemEl.h"
#include "nsIDocShell.h"
#include "nsIFocusManager.h"
#include "nsIFrame.h"
#include "nsIFrameInlines.h"
#include "nsIGlobalObject.h"
#include "nsIIOService.h"
#include "nsIInterfaceRequestor.h"
#include "nsIMemoryReporter.h"
#include "nsIMutationObserver.h"
#include "nsIPrincipal.h"
#include "nsIScriptError.h"
#include "nsISpeculativeConnect.h"
#include "nsISupports.h"
#include "nsISupportsUtils.h"
#include "nsIURI.h"
#include "nsLayoutUtils.h"
#include "nsLineBox.h"
#include "nsLiteralString.h"
#include "nsNameSpaceManager.h"
#include "nsNodeInfoManager.h"
#include "nsPIDOMWindow.h"
#include "nsPoint.h"
#include "nsPresContext.h"
#include "nsQueryFrame.h"
#include "nsRefPtrHashtable.h"
#include "nsSize.h"
#include "nsString.h"
#include "nsStyleConsts.h"
#include "nsStyleStruct.h"
#include "nsStyledElement.h"
#include "nsTArray.h"
#include "nsTextNode.h"
#include "nsThreadUtils.h"
#include "nsWindowSizes.h"
#include "nsXULElement.h"

#ifdef DEBUG
#  include "mozilla/dom/Range.h"
#endif

#ifdef ACCESSIBILITY
#  include "nsAccessibilityService.h"
#endif

using mozilla::gfx::Matrix4x4;

namespace mozilla::dom {

// Verify sizes of nodes. We use a template rather than a direct static
// assert so that the error message actually displays the sizes.
// On 32 bit systems the actual allocated size varies a bit between
// OSes/compilers.
//
// We need different numbers on certain build types to deal with the owning
// thread pointer that comes with the non-threadsafe refcount on
// nsIContent.
#ifdef MOZ_THREAD_SAFETY_OWNERSHIP_CHECKS_SUPPORTED
#  define EXTRA_DOM_NODE_BYTES 8
#else
#  define EXTRA_DOM_NODE_BYTES 0
#endif

#define ASSERT_NODE_SIZE(type, opt_size_64, opt_size_32)              \
  template <int a, int sizeOn64, int sizeOn32>                        \
  struct Check##type##Size {                                          \
    static_assert((sizeof(void*) == 8 && a == sizeOn64) ||            \
                      (sizeof(void*) == 4 && a <= sizeOn32),          \
                  "DOM size changed");                                \
  };                                                                  \
  Check##type##Size<sizeof(type), opt_size_64 + EXTRA_DOM_NODE_BYTES, \
                    opt_size_32 + EXTRA_DOM_NODE_BYTES>               \
      g##type##CES;

// Note that mozjemalloc uses a 16 byte quantum, so 64, 80 and 128 are
// bucket sizes.
ASSERT_NODE_SIZE(Element, 136, 84);
ASSERT_NODE_SIZE(HTMLDivElement, 136, 84);
ASSERT_NODE_SIZE(HTMLElement, 136, 84);
ASSERT_NODE_SIZE(HTMLParagraphElement, 136, 84);
ASSERT_NODE_SIZE(HTMLPreElement, 136, 84);
ASSERT_NODE_SIZE(HTMLSpanElement, 136, 84);
ASSERT_NODE_SIZE(HTMLTableCellElement, 136, 84);
ASSERT_NODE_SIZE(Text, 128, 84);

#undef ASSERT_NODE_SIZE
#undef EXTRA_DOM_NODE_BYTES

}  // namespace mozilla::dom

nsAtom* nsIContent::DoGetID() const {
  MOZ_ASSERT(HasID(), "Unexpected call");
  MOZ_ASSERT(IsElement(), "Only elements can have IDs");

  return AsElement()->GetParsedAttr(nsGkAtoms::id)->GetAtomValue();
}

nsIFrame* nsIContent::GetPrimaryFrame(mozilla::FlushType aType) {
  Document* doc = GetComposedDoc();
  if (!doc) {
    return nullptr;
  }

  // Cause a flush, so we get up-to-date frame information.
  if (aType != mozilla::FlushType::None) {
    doc->FlushPendingNotifications(aType);
  }

  auto* frame = GetPrimaryFrame();
  if (!frame) {
    return nullptr;
  }

  RefPtr<mozilla::PresShell> presShell = frame->PresShell();
  if (aType == mozilla::FlushType::Layout) {
    presShell->EnsureReflowIfFrameHasHiddenContent(frame);
    frame = GetPrimaryFrame();
  }

  return frame;
}

bool nsIContent::IsSelectable() const {
  if (!IsInComposedDoc() ||
      // Generated content is not selectable.
      IsGeneratedContentContainerForBefore() ||
      IsGeneratedContentContainerForAfter() ||
      // Fully invisible nodes like `Comment` should not be selectable.
      (!IsElement() && !IsText() && !IsShadowRoot())) {
    return false;
  }
  // If this is editable, this should be selectable even if `user-select` is set
  // to `none`.
  if (IsEditable()) {
    return true;
  }
  // ...and same if this is a text control.
  if (const auto* const textControlElement =
          mozilla::TextControlElement::FromNode(this)) {
    if (textControlElement->IsSingleLineTextControlOrTextArea()) {
      return true;
    }
  }
  // Otherwise, check `user-select` style with the layout if there is.
  for (const nsIContent* content = this; content;
       content = content->GetFlattenedTreeParent()) {
    // First, ask the primary frame.
    if (nsIFrame* const frame = content->GetPrimaryFrame()) {
      // FYI: This does the same checks which were done before this loop so that
      // return true for editable content or text control.
      return frame->IsSelectable();
    }
    if (!content->IsElement()) {
      // Okay, we're a `Text` or `ShadowRoot` in a `display:none` element. Let's
      // check the frame or style of the ancestors in the flattened tree.
      continue;
    }
    // Okay, we're an element whose `display` is `contents` or `none` or which
    // is in a `display:none` ancestors, we should check whether this element is
    // directly specified the `user-select` style and if it's not `auto`,
    // consider whether this is selectable not unselectable.
    const RefPtr<const mozilla::ComputedStyle> elementStyle =
        nsComputedDOMStyle::GetComputedStyleNoFlush(content->AsElement());
    if (elementStyle &&
        elementStyle->UserSelect() != mozilla::StyleUserSelect::Auto) {
      return elementStyle->UserSelect() != mozilla::StyleUserSelect::None;
    }
    // Finally, if `user-select:auto`, let's check the parent.
  }
  return false;
}

namespace mozilla::dom {

const DOMTokenListSupportedToken Element::sSupportedBlockingValues[] = {
    "render", nullptr};

nsDOMAttributeMap* Element::Attributes() {
  nsDOMSlots* slots = DOMSlots();
  if (!slots->mAttributeMap) {
    slots->mAttributeMap = new nsDOMAttributeMap(this);
  }

  return slots->mAttributeMap;
}

void Element::SetPointerCapture(int32_t aPointerId, ErrorResult& aError) {
  const PointerInfo* pointerInfo =
      PointerEventHandler::GetPointerInfo(aPointerId);
  if (!pointerInfo) {
    aError.ThrowNotFoundError("Invalid pointer id");
    return;
  }
  if (!IsInComposedDoc()) {
    aError.Throw(NS_ERROR_DOM_INVALID_STATE_ERR);
    return;
  }
  if (OwnerDoc()->GetPointerLockElement()) {
    // Throw an exception 'InvalidStateError' while the page has a locked
    // element.
    aError.Throw(NS_ERROR_DOM_INVALID_STATE_ERR);
    return;
  }
  // XXX If pointerInfo->mIsSynthesizedForTests does not match the last
  // WidgetPointerEvent's mFlags.mIsSynthesizedForTests, should we treat it
  // as unknown pointerId?
  if (!pointerInfo->mIsActive || pointerInfo->mActiveDocument != OwnerDoc()) {
    return;
  }
  PointerEventHandler::RequestPointerCaptureById(aPointerId, this);
}

void Element::ReleasePointerCapture(int32_t aPointerId, ErrorResult& aError) {
  if (!PointerEventHandler::GetPointerInfo(aPointerId)) {
    aError.ThrowNotFoundError("Invalid pointer id");
    return;
  }
  if (HasPointerCapture(aPointerId)) {
    PointerEventHandler::ReleasePointerCaptureById(aPointerId);
  }
}

bool Element::HasPointerCapture(long aPointerId) {
  PointerCaptureInfo* pointerCaptureInfo =
      PointerEventHandler::GetPointerCaptureInfo(aPointerId);
  if (pointerCaptureInfo && pointerCaptureInfo->mPendingElement == this) {
    return true;
  }
  return false;
}

const nsAttrValue* Element::GetSVGAnimatedClass() const {
  MOZ_ASSERT(MayHaveClass() && IsSVGElement(), "Unexpected call");
  return static_cast<const SVGElement*>(this)->GetAnimatedClassName();
}

NS_IMETHODIMP
Element::QueryInterface(REFNSIID aIID, void** aInstancePtr) {
  if (aIID.Equals(NS_GET_IID(Element))) {
    NS_ADDREF_THIS();
    *aInstancePtr = this;
    return NS_OK;
  }

  NS_ASSERTION(aInstancePtr, "QueryInterface requires a non-NULL destination!");
  nsresult rv = FragmentOrElement::QueryInterface(aIID, aInstancePtr);
  if (NS_SUCCEEDED(rv)) {
    return NS_OK;
  }

  return NS_NOINTERFACE;
}

void Element::NotifyStateChange(ElementState aStates) {
  MOZ_ASSERT(!aStates.IsEmpty());
  if (Document* doc = GetComposedDoc()) {
    nsAutoScriptBlocker scriptBlocker;
    doc->ElementStateChanged(this, aStates);
  }
}

}  // namespace mozilla::dom

void nsIContent::UpdateEditableState(bool aNotify) {
  if (IsInNativeAnonymousSubtree()) {
    // Don't propagate the editable flag into native anonymous subtrees.
    if (IsRootOfNativeAnonymousSubtree()) {
      return;
    }

    // We allow setting the flag on NAC (explicitly, see
    // nsTextControlFrame::CreateAnonymousContent for example), but not
    // unsetting it.
    //
    // Otherwise, just the act of binding the NAC subtree into our non-anonymous
    // parent would clear the flag, which is not good. As we shouldn't move NAC
    // around, this is fine.
    if (HasFlag(NODE_IS_EDITABLE)) {
      return;
    }
  }

  nsINode* parent = GetParentNode();
  SetEditableFlag(parent && parent->HasFlag(NODE_IS_EDITABLE));
}

namespace mozilla::dom {

void Element::UpdateEditableState(bool aNotify) {
  nsIContent::UpdateEditableState(aNotify);
  UpdateReadOnlyState(aNotify);
}

bool Element::IsReadOnlyInternal() const { return !IsEditable(); }

void Element::UpdateReadOnlyState(bool aNotify) {
  auto oldState = State();
  if (IsReadOnlyInternal()) {
    RemoveStatesSilently(ElementState::READWRITE);
    AddStatesSilently(ElementState::READONLY);
  } else {
    RemoveStatesSilently(ElementState::READONLY);
    AddStatesSilently(ElementState::READWRITE);
  }
  if (!aNotify) {
    return;
  }
  const auto newState = State();
  if (newState != oldState) {
    NotifyStateChange(newState ^ oldState);
  }
}

Maybe<int32_t> Element::GetTabIndexAttrValue() {
  const nsAttrValue* attrVal = GetParsedAttr(nsGkAtoms::tabindex);
  if (attrVal && attrVal->Type() == nsAttrValue::eInteger) {
    return Some(attrVal->GetIntegerValue());
  }

  return Nothing();
}

int32_t Element::TabIndex() {
  Maybe<int32_t> attrVal = GetTabIndexAttrValue();
  if (attrVal.isSome()) {
    return attrVal.value();
  }

  return TabIndexDefault();
}

/* static */
void Element::TraverseCustomElementRegistry(
    Element* aElement, nsCycleCollectionTraversalCallback& aCb) {
  if (aElement->GetCustomElementRegistryState() ==
      CustomElementRegistryState::Scoped) {
    RefPtr<CustomElementRegistry> registry =
        CustomElementRegistry::GetScopedRegistry(*aElement);
    if (registry) {
      NS_CYCLE_COLLECTION_NOTE_EDGE_NAME(aCb, "scoped CustomElementRegistry");
      aCb.NoteXPCOMChild(registry.get());
    }
  }
}

void Element::Focus(const FocusOptions& aOptions, CallerType aCallerType,
                    ErrorResult& aError) {
  const RefPtr<nsFocusManager> fm = nsFocusManager::GetFocusManager();
  if (MOZ_UNLIKELY(!fm)) {
    return;
  }
  const OwningNonNull<Element> kungFuDeathGrip(*this);
  // Also other browsers seem to have the hack to not re-focus (and flush) when
  // the element is already focused.
  // Until https://github.com/whatwg/html/issues/4512 is clarified, we'll
  // maintain interoperatibility by not re-focusing, independent of aOptions.
  // I.e., `focus({ preventScroll: true})` followed by `focus( { preventScroll:
  // false })` won't re-focus.
  if (fm->CanSkipFocus(this)) {
    fm->NotifyOfReFocus(kungFuDeathGrip);
    fm->NeedsFlushBeforeEventHandling(this);
    return;
  }
  uint32_t fmFlags = nsFocusManager::ProgrammaticFocusFlags(aOptions);
  if (aCallerType == CallerType::NonSystem) {
    fmFlags |= nsIFocusManager::FLAG_NONSYSTEMCALLER;
  }
  aError = fm->SetFocus(kungFuDeathGrip, fmFlags);
}

void Element::SetTabIndex(int32_t aTabIndex, mozilla::ErrorResult& aError) {
  nsAutoString value;
  value.AppendInt(aTabIndex);

  SetAttr(nsGkAtoms::tabindex, value, aError);
}

void Element::SetShadowRoot(ShadowRoot* aShadowRoot) {
  nsExtendedDOMSlots* slots = ExtendedDOMSlots();
  MOZ_ASSERT(!aShadowRoot || !slots->mShadowRoot,
             "We shouldn't clear the shadow root without unbind first");
  slots->mShadowRoot = aShadowRoot;
}

void Element::SetCustomElementRegistry(
    CustomElementRegistry* aCustomElementRegistry) {
  MOZ_ASSERT(StaticPrefs::dom_scoped_custom_element_registries_enabled());
  MOZ_ASSERT(!!aCustomElementRegistry,
             "We shouldn't be setting a null custom element registry");
  MOZ_ASSERT(
      GetCustomElementRegistryState() != CustomElementRegistryState::Scoped,
      "We shouldn't override an already assigned scoped registry");

  if (aCustomElementRegistry->IsScoped()) {
    CustomElementRegistry::SetScopedRegistry(*this, *aCustomElementRegistry);
    // https://html.spec.whatwg.org/#scoped-document-set
    // Append element's node document to the registry's scoped document set.
    aCustomElementRegistry->AddToScopedDocumentSet(OwnerDoc());
  } else {
    SetCustomElementRegistryState(CustomElementRegistryState::Global);
  }
}

void Element::SetNullCustomElementRegistry() {
  MOZ_ASSERT(StaticPrefs::dom_scoped_custom_element_registries_enabled());
  MOZ_ASSERT(!HasCustomElementRegistry(),
             "We shouldn't set a custom element registry without clearing "
             "first");
  SetCustomElementRegistryState(CustomElementRegistryState::Null);
}

/* https://dom.spec.whatwg.org/#element-custom-element-registry */
CustomElementRegistry* Element::GetCustomElementRegistry() {
  switch (GetCustomElementRegistryState()) {
    case CustomElementRegistryState::Global:
      return OwnerDoc()->GetCustomElementRegistry();
    case CustomElementRegistryState::Null:
      return nullptr;
    case CustomElementRegistryState::Scoped: {
      RefPtr<CustomElementRegistry> registry =
          CustomElementRegistry::GetScopedRegistry(*this);
      return registry;
    }
  }
  MOZ_ASSERT_UNREACHABLE("Invalid CustomElementRegistryState");
  return nullptr;
}

void Element::SetLastRememberedBSize(float aBSize) {
  ExtendedDOMSlots()->mLastRememberedBSize = Some(aBSize);
}

void Element::SetLastRememberedISize(float aISize) {
  ExtendedDOMSlots()->mLastRememberedISize = Some(aISize);
}

void Element::RemoveLastRememberedBSize() {
  if (nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    slots->mLastRememberedBSize.reset();
  }
}

void Element::RemoveLastRememberedISize() {
  if (nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    slots->mLastRememberedISize.reset();
  }
}

void Element::Blur(mozilla::ErrorResult& aError) {
  if (!ShouldBlur(this)) {
    return;
  }

  Document* doc = GetComposedDoc();
  if (!doc) {
    return;
  }

  if (nsCOMPtr<nsPIDOMWindowOuter> win = doc->GetWindow()) {
    if (RefPtr<nsFocusManager> fm = nsFocusManager::GetFocusManager()) {
      aError = fm->ClearFocus(win);
    }
  }
}

ElementState Element::StyleStateFromLocks() const {
  StyleStateLocks locksAndValues = LockedStyleStates();
  ElementState locks = locksAndValues.mLocks;
  ElementState values = locksAndValues.mValues;
  ElementState state = (mState & ~locks) | (locks & values);

  if (state.HasState(ElementState::VISITED)) {
    return state & ~ElementState::UNVISITED;
  }
  if (state.HasState(ElementState::UNVISITED)) {
    return state & ~ElementState::VISITED;
  }

  return state;
}

Element::StyleStateLocks Element::LockedStyleStates() const {
  StyleStateLocks* locks =
      static_cast<StyleStateLocks*>(GetProperty(nsGkAtoms::lockedStyleStates));
  if (locks) {
    return *locks;
  }
  return StyleStateLocks();
}

void Element::NotifyStyleStateChange(ElementState aStates) {
  if (RefPtr<Document> doc = GetComposedDoc()) {
    if (RefPtr<PresShell> presShell = doc->GetPresShell()) {
      nsAutoScriptBlocker scriptBlocker;
      presShell->ElementStateChanged(doc, this, aStates);
    }
  }
}

void Element::LockStyleStates(ElementState aStates, bool aEnabled) {
  StyleStateLocks* locks = new StyleStateLocks(LockedStyleStates());

  locks->mLocks |= aStates;
  if (aEnabled) {
    locks->mValues |= aStates;
  } else {
    locks->mValues &= ~aStates;
  }

  if (aStates.HasState(ElementState::VISITED)) {
    locks->mLocks &= ~ElementState::UNVISITED;
  }
  if (aStates.HasState(ElementState::UNVISITED)) {
    locks->mLocks &= ~ElementState::VISITED;
  }

  SetProperty(nsGkAtoms::lockedStyleStates, locks,
              nsINode::DeleteProperty<StyleStateLocks>);
  SetHasLockedStyleStates();

  NotifyStyleStateChange(aStates);
}

void Element::UnlockStyleStates(ElementState aStates) {
  StyleStateLocks* locks = new StyleStateLocks(LockedStyleStates());

  locks->mLocks &= ~aStates;

  if (locks->mLocks.IsEmpty()) {
    RemoveProperty(nsGkAtoms::lockedStyleStates);
    ClearHasLockedStyleStates();
    delete locks;
  } else {
    SetProperty(nsGkAtoms::lockedStyleStates, locks,
                nsINode::DeleteProperty<StyleStateLocks>);
  }

  NotifyStyleStateChange(aStates);
}

void Element::ClearStyleStateLocks() {
  StyleStateLocks locks = LockedStyleStates();

  RemoveProperty(nsGkAtoms::lockedStyleStates);
  ClearHasLockedStyleStates();

  NotifyStyleStateChange(locks.mLocks);
}

/* virtual */
nsINode* Element::GetScopeChainParent() const { return OwnerDoc(); }

JSObject* Element::WrapNode(JSContext* aCx, JS::Handle<JSObject*> aGivenProto) {
  return Element_Binding::Wrap(aCx, this, aGivenProto);
}

nsDOMTokenList* Element::ClassList() {
  nsDOMSlots* slots = DOMSlots();
  if (!slots->mClassList) {
    slots->mClassList = new nsDOMTokenList(this, nsGkAtoms::_class);
  }
  return slots->mClassList;
}

nsDOMTokenList* Element::Part() {
  nsExtendedDOMSlots* slots = ExtendedDOMSlots();
  if (!slots->mPart) {
    slots->mPart = new nsDOMTokenList(this, nsGkAtoms::part);
  }
  return slots->mPart;
}

void Element::RecompileScriptEventListeners() {
  for (uint32_t i = 0, count = mAttrs.AttrCount(); i < count; ++i) {
    BorrowedAttrInfo attrInfo = mAttrs.AttrInfoAt(i);

    // Eventlistenener-attributes are always in the null namespace
    if (!attrInfo.mName->IsAtom()) {
      continue;
    }

    nsAtom* attr = attrInfo.mName->Atom();
    if (!IsEventAttributeName(attr)) {
      continue;
    }

    nsAutoString value;
    attrInfo.mValue->ToString(value);
    SetEventHandler(GetEventNameForAttr(attr), value);
  }
}

void Element::GetAttributeNames(nsTArray<nsString>& aResult) {
  uint32_t count = mAttrs.AttrCount();
  for (uint32_t i = 0; i < count; ++i) {
    const nsAttrName* name = mAttrs.AttrNameAt(i);
    name->GetQualifiedName(*aResult.AppendElement());
  }
}

already_AddRefed<HTMLCollection> Element::GetElementsByTagName(
    const nsAString& aLocalName) {
  return NS_GetContentList(this, kNameSpaceID_Unknown, aLocalName);
}

ScrollContainerFrame* Element::GetScrollContainerFrame(nsIFrame** aFrame,
                                                       FlushType aFlushType) {
  nsIFrame* frame = GetPrimaryFrame(aFlushType);
  if (aFrame) {
    *aFrame = frame;
  }
  if (frame) {
    if (frame->HasAnyStateBits(NS_FRAME_SVG_LAYOUT)) {
      // It's unclear what to return for SVG frames, so just return null.
      return nullptr;
    }

    if (ScrollContainerFrame* scrollContainerFrame =
            frame->GetScrollTargetFrame()) {
      MOZ_ASSERT(!OwnerDoc()->IsScrollingElement(this),
                 "How can we have a scroll container frame if we're the "
                 "scrollingElement for our document?");
      return scrollContainerFrame;
    }
  }

  Document* doc = OwnerDoc();
  // Note: This IsScrollingElement() call can flush frames, if we're the body of
  // a quirks mode document.
  const bool isScrollingElement = doc->IsScrollingElement(this);
  if (isScrollingElement) {
    // Our scroll info should map to the root scroll container frame if there is
    // one.
    if (PresShell* presShell = doc->GetPresShell()) {
      if (ScrollContainerFrame* rootScrollContainerFrame =
              presShell->GetRootScrollContainerFrame()) {
        if (aFrame) {
          *aFrame = rootScrollContainerFrame;
        }
        return rootScrollContainerFrame;
      }
    }
  }
  if (aFrame) {
    // Re-get *aFrame if the caller asked for it, because that frame flush can
    // kill it.
    *aFrame = GetPrimaryFrame(FlushType::None);
  }
  return nullptr;
}

bool Element::CheckVisibility(const CheckVisibilityOptions& aOptions) {
  nsIFrame* f =
      GetPrimaryFrame(aOptions.mFlush ? FlushType::Frames : FlushType::None);
  if (!f) {
    // 1. If this does not have an associated box, return false.
    return false;
  }

  EnumSet includeContentVisibility = {
      nsIFrame::IncludeContentVisibility::Hidden};
  if (aOptions.mContentVisibilityAuto) {
    includeContentVisibility += nsIFrame::IncludeContentVisibility::Auto;
  }
  // Steps 2 and 5
  if (f->IsHiddenByContentVisibilityOnAnyAncestor(includeContentVisibility)) {
    // 2. If a shadow-including ancestor of this has content-visibility: hidden,
    // return false.
    // 5. If a shadow-including ancestor of this skips its content due to
    // has content-visibility: auto, return false.
    return false;
  }

  if ((aOptions.mOpacityProperty || aOptions.mCheckOpacity) &&
      f->Style()->IsInOpacityZeroSubtree()) {
    // 3. If the checkOpacity dictionary member of options is true, and this, or
    // a shadow-including ancestor of this, has a computed opacity value of 0,
    // return false.
    return false;
  }

  if ((aOptions.mVisibilityProperty || aOptions.mCheckVisibilityCSS) &&
      !f->StyleVisibility()->IsVisible()) {
    // 4. If the checkVisibilityCSS dictionary member of options is true, and
    // this is invisible, return false.
    return false;
  }

  // 6. Return true
  return true;
}

void Element::ScrollIntoView(const BooleanOrScrollIntoViewOptions& aObject) {
  if (aObject.IsScrollIntoViewOptions()) {
    return ScrollIntoView(aObject.GetAsScrollIntoViewOptions());
  }

  MOZ_DIAGNOSTIC_ASSERT(aObject.IsBoolean());

  ScrollIntoViewOptions options;
  if (aObject.GetAsBoolean()) {
    options.mBlock = ScrollLogicalPosition::Start;
    options.mInline = ScrollLogicalPosition::Nearest;
  } else {
    options.mBlock = ScrollLogicalPosition::End;
    options.mInline = ScrollLogicalPosition::Nearest;
  }
  return ScrollIntoView(options);
}

void Element::ScrollIntoView(const ScrollIntoViewOptions& aOptions) {
  Document* document = GetComposedDoc();
  if (!document) {
    return;
  }

  // Get the presentation shell
  RefPtr<PresShell> presShell = document->GetPresShell();
  if (!presShell) {
    return;
  }

  const auto ToWhereToScroll =
      [](ScrollLogicalPosition aPosition) -> WhereToScroll {
    switch (aPosition) {
      case ScrollLogicalPosition::Start:
        return WhereToScroll::Start;
      case ScrollLogicalPosition::Center:
        return WhereToScroll::Center;
      case ScrollLogicalPosition::End:
        return WhereToScroll::End;
      case ScrollLogicalPosition::Auto:
        return WhereToScroll::Auto;
      case ScrollLogicalPosition::Nearest:
        break;
    }
    return WhereToScroll::Nearest;
  };

  const auto block = ToWhereToScroll(aOptions.mBlock);
  const auto inline_ = ToWhereToScroll(aOptions.mInline);

  ScrollFlags scrollFlags = ScrollFlags::ScrollOverflowHidden |
                            ScrollFlags::TriggeredByScript |
                            ScrollFlags::AxesAreLogical;
  if (aOptions.mBehavior == ScrollBehavior::Smooth) {
    scrollFlags |= ScrollFlags::ScrollSmooth;
  } else if (aOptions.mBehavior == ScrollBehavior::Auto) {
    scrollFlags |= ScrollFlags::ScrollSmoothAuto;
  }

  presShell->ScrollContentIntoView(
      this, AxisScrollParams(block, WhenToScroll::Always),
      AxisScrollParams(inline_, WhenToScroll::Always), scrollFlags);
}

void Element::ScrollTo(double aXScroll, double aYScroll) {
  ScrollToOptions options;
  options.mLeft.Construct(aXScroll);
  options.mTop.Construct(aYScroll);
  ScrollTo(options);
}

void Element::ScrollTo(const ScrollToOptions& aOptions) {
  // When the scroll top is 0, we don't need to flush layout to scroll to that
  // point; we know 0 is always in range.  At least we think so...  But we do
  // need to flush frames so we ensure we find the right scrollable frame if
  // there is one. If it's nonzero, we need to flush layout because we need to
  // figure out what our real scrollTopMax is.
  //
  // If we have a left value, we can't assume things based on it's value,
  // depending on our direction and layout 0 may or may not be in our scroll
  // range.  So we need to flush layout no matter what then.
  const bool needsLayoutFlush =
      aOptions.mLeft.WasPassed() ||
      (aOptions.mTop.WasPassed() && aOptions.mTop.Value() != 0.0);

  nsIFrame* frame;
  ScrollContainerFrame* sf = GetScrollContainerFrame(
      &frame, needsLayoutFlush ? FlushType::Layout : FlushType::Frames);
  if (!sf) {
    return;
  }

  CSSPoint scrollPos = sf->GetScrollPositionCSSPixels();
  if (aOptions.mLeft.WasPassed()) {
    scrollPos.x = ToZeroIfNonfinite(
        frame->Style()->EffectiveZoom().Zoom(aOptions.mLeft.Value()));
  }
  if (aOptions.mTop.WasPassed()) {
    scrollPos.y = ToZeroIfNonfinite(
        frame->Style()->EffectiveZoom().Zoom(aOptions.mTop.Value()));
  }
  ScrollMode scrollMode = sf->ScrollModeForScrollBehavior(aOptions.mBehavior);
  sf->ScrollToCSSPixels(scrollPos, scrollMode);
}

void Element::ScrollBy(double aXScrollDif, double aYScrollDif) {
  ScrollToOptions options;
  options.mLeft.Construct(aXScrollDif);
  options.mTop.Construct(aYScrollDif);
  ScrollBy(options);
}

void Element::ScrollBy(const ScrollToOptions& aOptions) {
  nsIFrame* frame;
  ScrollContainerFrame* sf = GetScrollContainerFrame(&frame);
  if (!sf) {
    return;
  }

  CSSPoint scrollDelta;
  if (aOptions.mLeft.WasPassed()) {
    scrollDelta.x = ToZeroIfNonfinite(
        frame->Style()->EffectiveZoom().Zoom(aOptions.mLeft.Value()));
  }

  if (aOptions.mTop.WasPassed()) {
    scrollDelta.y = ToZeroIfNonfinite(
        frame->Style()->EffectiveZoom().Zoom(aOptions.mTop.Value()));
  }

  auto scrollMode = sf->ScrollModeForScrollBehavior(aOptions.mBehavior);
  sf->ScrollByCSSPixels(scrollDelta, scrollMode);
}

double Element::ScrollTop() {
  return CSSPixel::FromAppUnits(GetScrollOrigin().y);
}

void Element::SetScrollTop(double aScrollTop) {
  ScrollToOptions options;
  options.mTop.Construct(aScrollTop);
  ScrollTo(options);
}

double Element::ScrollLeft() {
  return CSSPixel::FromAppUnits(GetScrollOrigin().x);
}

void Element::SetScrollLeft(double aScrollLeft) {
  ScrollToOptions options;
  options.mLeft.Construct(aScrollLeft);
  ScrollTo(options);
}

void Element::MozScrollSnap() {
  if (ScrollContainerFrame* sf =
          GetScrollContainerFrame(nullptr, FlushType::None)) {
    sf->ScrollSnap();
  }
}

nsRect Element::GetScrollRange() {
  nsIFrame* frame;
  ScrollContainerFrame* sf = GetScrollContainerFrame(&frame);
  if (!sf) {
    return nsRect();
  }
  return frame->Style()->EffectiveZoom().Unzoom(sf->GetScrollRange());
}

double Element::ScrollTopMin() {
  return CSSPixel::FromAppUnits(GetScrollRange().Y());
}

double Element::ScrollTopMax() {
  return CSSPixel::FromAppUnits(GetScrollRange().YMost());
}

double Element::ScrollLeftMin() {
  return CSSPixel::FromAppUnits(GetScrollRange().X());
}

double Element::ScrollLeftMax() {
  return CSSPixel::FromAppUnits(GetScrollRange().XMost());
}

static nsSize GetScrollRectSizeForOverflowVisibleFrame(nsIFrame* aFrame) {
  if (!aFrame || aFrame->HasAnyStateBits(NS_FRAME_SVG_LAYOUT)) {
    return nsSize();
  }

  // This matches WebKit and Blink, which in turn (apparently, according to
  // their source) matched old IE.
  const nsRect paddingRect = aFrame->GetPaddingRectRelativeToSelf();
  const nsRect overflowRect = [&] {
    OverflowAreas overflowAreas(paddingRect, paddingRect);
    // Add the scrollable overflow areas of children (if any) to the
    // paddingRect, as if aFrame was a scrolled frame. It's important to start
    // with the paddingRect, otherwise if there are no children the overflow
    // rect will be 0,0,0,0 which will force the point 0,0 to be included in the
    // final rect.
    aFrame->UnionChildOverflow(overflowAreas, /* aAsIfScrolled = */ true);
    // Make sure that an empty padding-rect's edges are included, by adding
    // the padding-rect in again with UnionEdges.
    return overflowAreas.ScrollableOverflow().UnionEdges(paddingRect);
  }();

  auto directions =
      ScrollContainerFrame::ComputePerAxisScrollDirections(aFrame);
  const nscoord height = directions.mToBottom
                             ? overflowRect.YMost() - paddingRect.Y()
                             : paddingRect.YMost() - overflowRect.Y();
  const nscoord width = directions.mToRight
                            ? overflowRect.XMost() - paddingRect.X()
                            : paddingRect.XMost() - overflowRect.X();
  return nsSize(width, height);
}

nsSize Element::GetScrollSize() {
  nsIFrame* frame;
  nsSize size;
  if (ScrollContainerFrame* sf = GetScrollContainerFrame(&frame)) {
    size = sf->GetScrollRange().Size() + sf->GetScrollPortRect().Size();
  } else {
    size = GetScrollRectSizeForOverflowVisibleFrame(frame);
  }
  if (!frame) {
    return size;
  }
  return frame->Style()->EffectiveZoom().Unzoom(size);
}

nsPoint Element::GetScrollOrigin() {
  nsIFrame* frame;
  ScrollContainerFrame* sf = GetScrollContainerFrame(&frame);
  if (!sf) {
    return nsPoint();
  }
  return frame->Style()->EffectiveZoom().Unzoom(sf->GetScrollPosition());
}

int32_t Element::ScrollHeight() {
  return nsPresContext::AppUnitsToIntCSSPixels(GetScrollSize().height);
}

int32_t Element::ScrollWidth() {
  return nsPresContext::AppUnitsToIntCSSPixels(GetScrollSize().width);
}

nsRect Element::GetClientAreaRect() {
  Document* doc = OwnerDoc();
  nsPresContext* presContext = doc->GetPresContext();

  // We can avoid a layout flush if this is the scrolling element of the
  // document, we have overlay scrollbars, and we aren't embedded in another
  // document
  if (presContext && presContext->UseOverlayScrollbars() &&
      !doc->StyleOrLayoutObservablyDependsOnParentDocumentLayout() &&
      doc->IsScrollingElement(this)) {
    if (RefPtr ps = doc->GetPresShell()) {
      return nsRect(nsPoint(), ps->MaybePendingLayoutViewportSize());
    }
  }

  nsIFrame* frame;
  if (ScrollContainerFrame* sf = GetScrollContainerFrame(&frame)) {
    nsRect scrollPort = sf->GetScrollPortRect();

    if (!sf->IsRootScrollFrameOfDocument()) {
      MOZ_ASSERT(frame);
      // We want the offset to be relative to `frame`, not `sf`... Except for
      // the root scroll frame, which is an ancestor of frame rather than a
      // descendant and thus this wouldn't particularly make sense.
      if (frame != sf) {
        scrollPort.MoveBy(sf->GetOffsetTo(frame));
      }
    }

    // The scroll port value might be expanded to the minimum scale size, we
    // should limit the size to the ICB in such cases.
    scrollPort.SizeTo(sf->GetLayoutSize());
    return frame->Style()->EffectiveZoom().Unzoom(scrollPort);
  }

  if (frame &&
      // The display check is OK even though we're not looking at the style
      // frame, because the style frame only differs from "frame" for tables,
      // and table wrappers have the same display as the table itself.
      (!frame->StyleDisplay()->IsInlineFlow() || frame->IsReplaced())) {
    // Special case code to make client area work even when there isn't
    // a scroll view, see bug 180552, bug 227567.
    return frame->Style()->EffectiveZoom().Unzoom(
        frame->GetPaddingRect() - frame->GetPositionIgnoringScrolling());
  }

  // SVG nodes reach here and just return 0
  return nsRect();
}

int32_t Element::ScreenX() {
  nsIFrame* frame = GetPrimaryFrame(FlushType::Layout);
  return frame ? frame->GetScreenRect().x : 0;
}

int32_t Element::ScreenY() {
  nsIFrame* frame = GetPrimaryFrame(FlushType::Layout);
  return frame ? frame->GetScreenRect().y : 0;
}

already_AddRefed<nsIScreen> Element::GetScreen() {
  // Flush layout to guarantee that frames are created if needed, and preserve
  // behavior.
  (void)GetPrimaryFrame(FlushType::Frames);
  if (nsIWidget* widget = nsContentUtils::WidgetForContent(this)) {
    return widget->GetWidgetScreen();
  }
  return nullptr;
}

double Element::CurrentCSSZoom() {
  nsIFrame* f = GetPrimaryFrame(FlushType::Frames);
  if (!f) {
    return 1.0;
  }
  return f->Style()->EffectiveZoom().ToFloat();
}

already_AddRefed<DOMRect> Element::GetBoundingClientRect() {
  RefPtr<DOMRect> rect = new DOMRect(ToSupports(OwnerDoc()));

  nsIFrame* frame = GetPrimaryFrame(FlushType::Layout);
  if (!frame || frame->HasAnyStateBits(NS_FRAME_IS_NONDISPLAY)) {
    // display:none, perhaps? Return the empty rect
    return rect.forget();
  }

  rect->SetLayoutRect(frame->GetBoundingClientRect());
  return rect.forget();
}

already_AddRefed<DOMRectList> Element::GetClientRects() {
  RefPtr<DOMRectList> rectList = new DOMRectList(this);

  nsIFrame* frame = GetPrimaryFrame(FlushType::Layout);
  if (!frame || frame->HasAnyStateBits(NS_FRAME_IS_NONDISPLAY)) {
    // display:none, perhaps? Return an empty list
    return rectList.forget();
  }

  nsLayoutUtils::RectListBuilder builder(rectList);
  nsLayoutUtils::GetAllInFlowRects(
      frame, nsLayoutUtils::GetContainingBlockForClientRect(frame), &builder,
      nsLayoutUtils::GetAllInFlowRectsFlag::AccountForTransforms);
  return rectList.forget();
}

const DOMTokenListSupportedToken Element::sAnchorAndFormRelValues[] = {
    "noreferrer", "noopener", "opener", nullptr};

// https://html.spec.whatwg.org/multipage/urls-and-fetching.html#lazy-loading-attribute
static constexpr nsAttrValue::EnumTableEntry kLoadingTable[] = {
    {"eager", Element::Loading::Eager},
    {"lazy", Element::Loading::Lazy},
};

void Element::GetLoading(nsAString& aValue) const {
  GetEnumAttr(nsGkAtoms::loading, kLoadingTable[0].tag, aValue);
}

bool Element::ParseLoadingAttribute(const nsAString& aValue,
                                    nsAttrValue& aResult) {
  return aResult.ParseEnumValue(aValue, kLoadingTable,
                                /* aCaseSensitive = */ false,
                                &kLoadingTable[0]);
}

Element::Loading Element::LoadingState() const {
  const nsAttrValue* val = mAttrs.GetAttr(nsGkAtoms::loading);
  if (!val) {
    return Loading::Eager;
  }
  return static_cast<Loading>(val->GetEnumValue());
}

MOZ_ALWAYS_INLINE void AssertNotObservedByLazyLoadObserver(Element& aElement) {
  MOZ_ASSERT_IF(
      aElement.OwnerDoc()->GetLazyLoadObserver(),
      !aElement.OwnerDoc()->GetLazyLoadObserver()->Observes(aElement));
}

bool Element::MaybeStartLazyLoading() {
  // https://html.spec.whatwg.org/#will-lazy-load-element-steps:
  //
  //   If scripting is disabled for element, then return false.
  //
  // We do the same for printing docs since they are also static.
  auto* doc = OwnerDoc();
  if (!doc->IsScriptEnabled() || doc->IsStaticDocument()) {
    AssertNotObservedByLazyLoadObserver(*this);
    return false;
  }
  if (IsInComposedDoc()) {
    doc->EnsureLazyLoadObserver().Observe(*this);
  }
  return true;
}

void Element::StopLazyLoading() {
  if (!IsInComposedDoc()) {
    AssertNotObservedByLazyLoadObserver(*this);
    return;
  }
  auto* observer = OwnerDoc()->GetLazyLoadObserver();
  if (!observer) [[unlikely]] {
    MOZ_ASSERT_UNREACHABLE("Forgot to call LazyLoadingElementBindToTree?");
    return;
  }
  observer->Unobserve(*this);
}

void Element::LazyLoadingElementBindToTree(BindContext& aContext) {
  if (!aContext.InComposedDoc()) {
    AssertNotObservedByLazyLoadObserver(*this);
    return;
  }
  aContext.OwnerDoc().EnsureLazyLoadObserver().Observe(*this);
}

void Element::LazyLoadingElementUnbindFromTree(UnbindContext& aContext) {
  if (!aContext.WasInComposedDoc()) {
    AssertNotObservedByLazyLoadObserver(*this);
    return;
  }
  auto* observer = aContext.OwnerDoc().GetLazyLoadObserver();
  if (!observer) [[unlikely]] {
    MOZ_ASSERT_UNREACHABLE("Forgot to call LazyLoadingElementBindToTree?");
    return;
  }
  observer->Unobserve(*this);
}

void Element::RenderBlockingElementUnbindFromTree(UnbindContext& aContext) {
  if (!StaticPrefs::dom_element_blocking_enabled() ||
      !aContext.WasInComposedDoc() || aContext.IsMove()) {
    return;
  }
  aContext.OwnerDoc().UnblockRendering(*this);
}

namespace {
// <https://html.spec.whatwg.org/multipage/urls-and-fetching.html#fetch-priority-attributes>.
static constexpr nsAttrValue::EnumTableEntry kFetchPriorityEnumTable[] = {
    {kFetchPriorityAttributeValueHigh, FetchPriority::High},
    {kFetchPriorityAttributeValueLow, FetchPriority::Low},
    {kFetchPriorityAttributeValueAuto, FetchPriority::Auto}};

// <https://html.spec.whatwg.org/multipage/urls-and-fetching.html#fetch-priority-attributes>.
static constexpr const nsAttrValue::EnumTableEntry*
    kFetchPriorityEnumTableInvalidValueDefault = &kFetchPriorityEnumTable[2];
}  // namespace

void Element::ParseFetchPriority(const nsAString& aValue,
                                 nsAttrValue& aResult) {
  aResult.ParseEnumValue(aValue, kFetchPriorityEnumTable,
                         false /* aCaseSensitive */,
                         kFetchPriorityEnumTableInvalidValueDefault);
}

FetchPriority Element::GetFetchPriority() const {
  const nsAttrValue* fetchpriorityAttribute =
      GetParsedAttr(nsGkAtoms::fetchpriority);
  if (fetchpriorityAttribute) {
    MOZ_ASSERT(fetchpriorityAttribute->Type() == nsAttrValue::eEnum);
    return FetchPriority(fetchpriorityAttribute->GetEnumValue());
  }

  return FetchPriority::Auto;
}

//----------------------------------------------------------------------

void Element::AddToIdTable(nsAtom* aId) {
  NS_ASSERTION(HasID(), "Node doesn't have an ID?");
  if (IsInShadowTree()) {
    ShadowRoot* containingShadow = GetContainingShadow();
    if (nsContentUtils::IsInSameAnonymousTree(this, containingShadow)) {
      containingShadow->AddToIdTable(this, aId);
    }
  } else {
    Document* doc = GetUncomposedDoc();
    if (doc && !IsInNativeAnonymousSubtree()) {
      doc->AddToIdTable(this, aId);
    }
  }
}

void Element::RemoveFromIdTable() {
  if (!HasID()) {
    return;
  }

  nsAtom* id = DoGetID();
  if (IsInShadowTree()) {
    ShadowRoot* containingShadow = GetContainingShadow();
    // Check for containingShadow because it may have been deleted during
    // unlinking. We can't use the stricter IsInSameAnonymousTree because our
    // ancestors may have already been unbound.
    if (containingShadow &&
        IsInNativeAnonymousSubtree() ==
            containingShadow->IsInNativeAnonymousSubtree()) {
      containingShadow->RemoveFromIdTable(this, id);
    }
  } else {
    Document* doc = GetUncomposedDoc();
    if (doc && !IsInNativeAnonymousSubtree()) {
      doc->RemoveFromIdTable(this, id);
    }
  }
}

void Element::SetSlot(const nsAString& aName, ErrorResult& aError) {
  aError = SetAttr(kNameSpaceID_None, nsGkAtoms::slot, aName, true,
                   IsKnownNewAttr::No);
}

void Element::GetSlot(nsAString& aName) { GetAttr(nsGkAtoms::slot, aName); }

// https://dom.spec.whatwg.org/#dom-element-shadowroot
ShadowRoot* Element::GetShadowRootForBindings() const {
  /**
   * 1. Let shadow be context object's shadow root.
   * 2. If shadow is null or its mode is "closed", then return null.
   */
  ShadowRoot* shadowRoot = GetShadowRoot();
  if (!shadowRoot || shadowRoot->IsClosed()) {
    return nullptr;
  }

  /**
   * 3. Return shadow.
   */
  return shadowRoot;
}

ShadowRoot* Element::GetOpenOrClosedShadowRoot(nsIPrincipal& aSubject) const {
  ShadowRoot* shadowRoot = GetShadowRoot();
  if (!shadowRoot) {
    return nullptr;
  }
  if (!aSubject.IsSystemPrincipal() && shadowRoot->IsUAWidget()) {
    return nullptr;
  }
  return shadowRoot;
}

bool Element::CanAttachShadowDOM() const {
  /**
   * If context object's namespace is not the HTML namespace,
   * return false.
   *
   * Deviate from the spec here to allow shadow dom attachement to
   * XUL elements.
   */
  if (!IsHTMLElement() &&
      !(IsXULElement() &&
        nsContentUtils::AllowXULXBLForPrincipal(NodePrincipal()))) {
    return false;
  }

  /**
   * 2. If element’s local name is not a valid shadow host name, then return
   *    false. */
  nsAtom* nameAtom = NodeInfo()->NameAtom();
  uint32_t namespaceID = NodeInfo()->NamespaceID();
  if (!nsContentUtils::IsValidShadowHostName(nameAtom, namespaceID)) {
    return false;
  }

  /**
   * 3. If context object’s local name is a valid custom element name, or
   *    context object’s is value is not null, then:
   *    If definition is not null and definition’s disable shadow is true, then
   *    return false.
   */
  // It will always have CustomElementData when the element is a valid custom
  // element or has is value.
  if (CustomElementData* ceData = GetCustomElementData()) {
    CustomElementDefinition* definition = ceData->GetCustomElementDefinition();
    // If the definition is null, the element possible hasn't yet upgraded.
    // Fallback to use LookupCustomElementDefinition to find its definition.
    if (!definition) {
      definition = nsContentUtils::LookupCustomElementDefinition(
          NodeInfo()->GetDocument(), nameAtom, namespaceID,
          ceData->GetCustomElementType());
    }

    if (definition && definition->mDisableShadow) {
      return false;
    }
  }

  return true;
}

/* https://dom.spec.whatwg.org/#dom-element-attachshadow */
already_AddRefed<ShadowRoot> Element::AttachShadow(const ShadowRootInit& aInit,
                                                   ErrorResult& aError) {
  // 1. Let registry be this's node document's custom element registry.
  // 2. If init["customElementRegistry"] exists, then set registry to it.
  // 3. If registry is non-null, registry's is scoped is false, and registry is
  //    not this's node document's custom element registry, then throw.
  Maybe<RefPtr<CustomElementRegistry>> registry;
  if (StaticPrefs::dom_scoped_custom_element_registries_enabled()) {
    CustomElementRegistry* docRegistry = OwnerDoc()->GetCustomElementRegistry();
    if (aInit.mCustomElementRegistry.WasPassed()) {
      CustomElementRegistry* passedRegistry =
          aInit.mCustomElementRegistry.Value();
      if (passedRegistry && !passedRegistry->IsScoped() &&
          passedRegistry != docRegistry) {
        aError.ThrowNotSupportedError(
            "Must use a scoped CustomElementRegistry or the document's "
            "registry");
        return nullptr;
      }
      registry = Some(passedRegistry);
    } else {
      registry = Some(docRegistry);
    }
  }

  // 4. Run attach a shadow root...
  //    XXX: Steps 1-3 performed by CanAttachShadowDOM:
  if (!CanAttachShadowDOM()) {
    aError.ThrowNotSupportedError("Unable to attach ShadowDOM");
    return nullptr;
  }

  //    Step 4. If element is a shadow host, then:
  if (RefPtr<ShadowRoot> root = GetShadowRoot()) {
    // 4.1. Let currentShadowRoot be element's shadow root.
    // 4.2. If any of the following are true:
    //      - currentShadowRoot's declarative is false; or
    //      - currentShadowRoot's mode is not mode,
    //      then throw a "NotSupportedError" DOMException.
    if (!root->IsDeclarative() || root->Mode() != aInit.mMode) {
      aError.ThrowNotSupportedError(
          "Unable to re-attach to existing ShadowDOM");
      return nullptr;
    }
    // 4.3. Otherwise:
    // 4.3.1. Remove all of currentShadowRoot's children, in tree order.
    root->ReplaceChildren(nullptr, aError);
    // 4.3.2. Set currentShadowRoot's declarative to false.
    root->SetIsDeclarative(ShadowRootDeclarative::No);
    // 4.3.3. Return.
    return root.forget();
  }

  if (StaticPrefs::dom_webcomponents_shadowdom_report_usage()) {
    OwnerDoc()->ReportShadowDOMUsage();
  }

  //    XXX: Steps 5-13 performed by AttachShadowWithoutNameChecks:
  // 5. Return this's shadow root.
  return AttachShadowWithoutNameChecks(aInit, registry, CustomSlotDispatch::No,
                                       true);
}

/* https://dom.spec.whatwg.org/#concept-attach-a-shadow-root */
already_AddRefed<ShadowRoot> Element::AttachShadowWithoutNameChecks(
    const ShadowRootInit& aInit,
    const Maybe<RefPtr<CustomElementRegistry>>& aRegistry,
    CustomSlotDispatch aCustomSlotDispatch, bool aNotify) {
  nsAutoScriptBlocker scriptBlocker;

  auto* nim = NodeInfoManager();
  RefPtr<mozilla::dom::NodeInfo> nodeInfo = nim->GetDocumentFragmentNodeInfo();

  if (aNotify) {
    if (Document* doc = GetComposedDoc()) {
      if (PresShell* presShell = doc->GetPresShell()) {
        presShell->ShadowRootWillBeAttached(*this);
      }
    }
  }

  // 5. Let shadow be a new shadow root whose node document is element's node
  //    document, host is element, and mode is mode.
  // 6. Set shadow's delegates focus to delegatesFocus.
  // 8. Set shadow's slot assignment to slotAssignment.
  // 9. Set shadow's declarative to false.
  // 10. Set shadow's clonable to clonable.
  // 11. Set shadow's serializable to serializable.
  // 12. Set shadow's custom element registry to registry.
  RefPtr<ShadowRoot> shadowRoot = new (nim) ShadowRoot(
      this, aInit.mMode, DelegatesFocus(aInit.mDelegatesFocus),
      aInit.mSlotAssignment, ShadowRootClonable(aInit.mClonable),
      ShadowRootSerializable(aInit.mSerializable), ShadowRootDeclarative::No,
      aCustomSlotDispatch, aRegistry, nodeInfo.forget());
  if (aInit.mReferenceTarget.WasPassed()) {
    shadowRoot->SetReferenceTarget(aInit.mReferenceTarget.Value());
  }

  if (NodeOrAncestorHasDirAuto()) {
    shadowRoot->SetAncestorHasDirAuto();
  }

  // 7. If element's custom element state is "precustomized" or "custom", then
  //    set shadow's available to element internals to true.
  CustomElementData* ceData = GetCustomElementData();
  if (ceData && (ceData->mState == CustomElementData::State::ePrecustomized ||
                 ceData->mState == CustomElementData::State::eCustom)) {
    shadowRoot->SetAvailableToElementInternals();
  }

  // 13. Set element's shadow root to shadow.
  SetShadowRoot(shadowRoot);

  // Dispatch a "shadowrootattached" event for devtools if needed.
  if (MOZ_UNLIKELY(
          nim->GetDocument()->DevToolsAnonymousAndShadowEventsEnabled())) {
    AsyncEventDispatcher* dispatcher = new AsyncEventDispatcher(
        this, u"shadowrootattached"_ns, CanBubble::eYes,
        ChromeOnlyDispatch::eYes, Composed::eYes);
    dispatcher->PostDOMEvent();
  }

  const ClosestCommonInclusiveAncestorSelectionData* data =
      GetExistingClosestCommonInclusiveAncestorSelectionData();
  if (data) {
    for (const AbstractRange* range : data->mRanges) {
      if (range->MayCrossShadowBoundary()) {
        MOZ_ASSERT(range->IsRange());
        CrossShadowBoundaryRange* crossBoundaryRange =
            range->AsRange()->GetCrossShadowBoundaryRange();
        MOZ_ASSERT(crossBoundaryRange);
        // We may have previously selected this node before it
        // becomes a shadow host, so we need to reset the values
        // in RangeBoundaries to accommodate the change.
        crossBoundaryRange->NotifyNodeBecomesShadowHost(this);
      }
    }
  }
  return shadowRoot.forget();
}

void Element::AttachAndSetUAShadowRoot(
    NotifyUAWidget aNotifyUAWidget, DelegatesFocus aDelegatesFocus /* = No */,
    CustomSlotDispatch aCustomSlotDispatch /* = No */,
    bool aNotify /* = true*/) {
  MOZ_DIAGNOSTIC_ASSERT(!CanAttachShadowDOM(),
                        "Cannot be used to attach UA shadow DOM");
  if (OwnerDoc()->IsStaticDocument()) {
    return;
  }

  if (!GetShadowRoot()) {
    ShadowRootInit init;
    init.mMode = ShadowRootMode::Closed;
    init.mDelegatesFocus = aDelegatesFocus == DelegatesFocus::Yes;
    RefPtr<ShadowRoot> shadowRoot = AttachShadowWithoutNameChecks(
        init, Nothing(), aCustomSlotDispatch, aNotify);
    shadowRoot->SetIsUAWidget();
  }

  MOZ_ASSERT(GetShadowRoot()->IsUAWidget());
  if (aNotifyUAWidget == NotifyUAWidget::No) {
    return;
  }

  // Note that this method may be called during a BindToTree() or
  // UnbindFromTree() calls. Then, we shouldn't run script synchronously.
  // Therefore, we want to make this dispatch the chrome event asynchronously to
  // avoid to mark this method, BindToTree() and UnbindFromTree() as
  // MOZ_CAN_RUN_SCRIPT.
  MOZ_ASSERT(!nsContentUtils::IsSafeToRunScript(),
             "Block running script before calling "
             "Element::AttachAndSetUAShadowRoot!");

  AddScriptRunnerToNotifyUAWidgetSetupOrChange();
}

void Element::AddScriptRunnerToNotifyUAWidgetSetupOrChange() {
  MOZ_ASSERT(IsInComposedDoc());

  // Note that this method may be called during a BindToTree() or
  // UnbindFromTree() calls. Then, we shouldn't run script synchronously.
  // Therefore, we want to make this dispatch the chrome event asynchronously to
  // avoid to mark this method, BindToTree() and UnbindFromTree() as
  // MOZ_CAN_RUN_SCRIPT.
  MOZ_ASSERT(!nsContentUtils::IsSafeToRunScript(),
             "Block running script before calling "
             "Element::AddScriptRunnerToNotifyUAWidgetSetupOrChange!");

  Document* doc = OwnerDoc();
  if (doc->IsStaticDocument()) {
    return;
  }

  // Schedule a runnable, ensure the event dispatches before
  // returning to content script.
  // This event cause UA Widget to construct or cause onchange callback
  // of existing UA Widget to run; dispatching this event twice should not cause
  // UA Widget to re-init.
  nsContentUtils::AddScriptRunner(NS_NewRunnableFunction(
      "Element::NotifyUAWidgetSetupOrChange::UAWidgetSetupOrChange",
      [self = RefPtr<Element>(this)]() MOZ_CAN_RUN_SCRIPT_BOUNDARY_LAMBDA {
        nsContentUtils::DispatchChromeEvent(self, u"UAWidgetSetupOrChange"_ns,
                                            CanBubble::eYes, Cancelable::eNo);
      }));
}

void Element::TeardownUAShadowRoot(
    NotifyUAWidget aNotifyUAWidget,
    UnattachShadowRoot aUnattachShadowRoot /* = Yes */) {
  MOZ_ASSERT(IsInComposedDoc());
  if (!GetShadowRoot()) {
    return;
  }
  MOZ_ASSERT(GetShadowRoot()->IsUAWidget());
  if (aUnattachShadowRoot == UnattachShadowRoot::Yes) {
    UnattachShadow();
  }

  if (aNotifyUAWidget == NotifyUAWidget::No) {
    return;
  }

  // Note that this method may be called during a BindToTree() or
  // UnbindFromTree() calls. Then, we shouldn't run script synchronously.
  // Therefore, we want to make this dispatch the chrome event asynchronously to
  // avoid to mark this method, BindToTree() and UnbindFromTree() as
  // MOZ_CAN_RUN_SCRIPT.
  MOZ_ASSERT(!nsContentUtils::IsSafeToRunScript(),
             "Block running script before calling "
             "Element::TeardownUAShadowRoot!");

  Document* doc = OwnerDoc();
  if (doc->IsStaticDocument()) {
    return;
  }

  // The runnable will dispatch an event to tear down UA Widget.
  nsContentUtils::AddScriptRunner(NS_NewRunnableFunction(
      "Element::NotifyUAWidgetTeardownAndUnattachShadow::UAWidgetTeardown",
      [self = RefPtr<Element>(this), doc = RefPtr<Document>(doc)]()
          MOZ_CAN_RUN_SCRIPT_BOUNDARY_LAMBDA {
            // Bail out if the element is being collected by CC
            bool hasHadScriptObject = true;
            nsIScriptGlobalObject* scriptObject =
                doc->GetScriptHandlingObject(hasHadScriptObject);
            if (!scriptObject && hasHadScriptObject) {
              return;
            }

            (void)nsContentUtils::DispatchChromeEvent(
                doc, self, u"UAWidgetTeardown"_ns, CanBubble::eYes,
                Cancelable::eNo);
          }));
}

void Element::UnattachShadow() {
  RefPtr<ShadowRoot> shadowRoot = GetShadowRoot();
  if (!shadowRoot) {
    return;
  }

  nsAutoScriptBlocker scriptBlocker;

  if (RefPtr<Document> doc = GetComposedDoc()) {
    if (PresShell* presShell = doc->GetPresShell()) {
      presShell->DestroyFramesForAndRestyle(this);
#ifdef ACCESSIBILITY
      // We need to notify the accessibility service here explicitly because,
      // even though we're going to reconstruct the _host_, the shadow root and
      // its children are never really going to come back. We could plumb that
      // further down to DestroyFramesForAndRestyle and add a new flag to
      // nsCSSFrameConstructor::ContentRemoved or such, but this seems simpler
      // instead.
      if (nsAccessibilityService* accService = GetAccService()) {
        accService->ContentRemoved(presShell, shadowRoot);
      }
#endif
    }
    // ContentRemoved doesn't really run script in the cases we care about (it
    // can only call ClearFocus when removing iframes and so on...)
    [&]() MOZ_CAN_RUN_SCRIPT_BOUNDARY {
      if (RefPtr<nsFocusManager> fm = nsFocusManager::GetFocusManager()) {
        fm->ContentRemoved(doc, shadowRoot, {});
      }
    }();
  }
  MOZ_ASSERT(!GetPrimaryFrame());

  shadowRoot->Unattach();
  SetShadowRoot(nullptr);
}

void Element::UnlinkShadowRoot(ShadowRoot& aRoot) {
  MOZ_ASSERT(&aRoot == GetShadowRoot());
  MOZ_ASSERT(aRoot.GetHost() == this);
  nsAutoScriptBlocker scriptBlocker;
  aRoot.Unbind();
  aRoot.SetHost(nullptr);
  SetShadowRoot(nullptr);
}

Element* Element::ResolveReferenceTarget() const {
  if (!StaticPrefs::dom_shadowdom_referenceTarget_enabled()) {
    return const_cast<Element*>(this);
  }

  const Element* element = this;
  ShadowRoot* shadow = GetShadowRoot();

  while (shadow && shadow->HasReferenceTarget()) {
    element = shadow->GetReferenceTargetElement();
    shadow = element ? element->GetShadowRoot() : nullptr;
  }
  return const_cast<Element*>(element);
}

Element* Element::RetargetReferenceTargetForBindings(Element* aElement) const {
  if (!StaticPrefs::dom_shadowdom_referenceTarget_enabled()) {
    return aElement;
  }

  return Element::FromNodeOrNull(nsContentUtils::Retarget(aElement, this));
}

void Element::GetAttribute(const nsAString& aName, DOMString& aReturn) {
  const nsAttrValue* val = mAttrs.GetAttr(
      aName,
      IsHTMLElement() && IsInHTMLDocument() ? eIgnoreCase : eCaseMatters);
  if (val) {
    val->ToString(aReturn);
  } else {
    aReturn.SetNull();
  }
}

bool Element::ToggleAttribute(const nsAString& aName,
                              const Optional<bool>& aForce,
                              nsIPrincipal* aTriggeringPrincipal,
                              ErrorResult& aError) {
  // https://dom.spec.whatwg.org/#dom-element-toggleattribute
  if (!nsContentUtils::IsValidAttributeLocalName(aName)) {
    aError.ThrowInvalidCharacterError("Invalid attribute name");
    return false;
  }

  nsAutoString nameToUse;
  const nsAttrName* name = InternalGetAttrNameFromQName(aName, &nameToUse);
  if (!name) {
    if (aForce.WasPassed() && !aForce.Value()) {
      return false;
    }
    RefPtr<nsAtom> nameAtom = NS_AtomizeMainThread(nameToUse);
    if (!nameAtom) {
      aError.Throw(NS_ERROR_OUT_OF_MEMORY);
      return false;
    }
    aError = SetAttr(kNameSpaceID_None, nameAtom, u""_ns, aTriggeringPrincipal,
                     true, IsKnownNewAttr::No);
    return true;
  }
  if (aForce.WasPassed() && aForce.Value()) {
    return true;
  }
  // Hold a strong reference here so that the atom or nodeinfo doesn't go
  // away during UnsetAttr. If it did UnsetAttr would be left with a
  // dangling pointer as argument without knowing it.
  nsAttrName tmp(*name);

  aError = UnsetAttr(name->NamespaceID(), name->LocalName(), true);
  return false;
}

void Element::SetAttribute(const nsAString& aName, const nsAString& aValue,
                           nsIPrincipal* aTriggeringPrincipal,
                           ErrorResult& aError) {
  // https://dom.spec.whatwg.org/#dom-element-setattribute
  if (!nsContentUtils::IsValidAttributeLocalName(aName)) {
    aError.ThrowInvalidCharacterError("Invalid attribute name");
    return;
  }

  nsAutoString nameToUse;
  RefPtr<nsAtom> nameAtom;
  const nsAttrName* name =
      InternalGetAttrNameFromQName(aName, &nameToUse, &nameAtom);
  if (!name) {
    if (!nameAtom) {
      nameAtom = NS_AtomizeMainThread(nameToUse);
    }
    aError = SetAttr(kNameSpaceID_None, nameAtom, nullptr, aValue,
                     aTriggeringPrincipal, true, IsKnownNewAttr::Yes);
    return;
  }

  aError = SetAttr(name->NamespaceID(), name->LocalName(), name->GetPrefix(),
                   aValue, aTriggeringPrincipal, true, IsKnownNewAttr::No);
}

void Element::RemoveAttribute(const nsAString& aName, ErrorResult& aError) {
  const nsAttrName* name = InternalGetAttrNameFromQName(aName);

  if (!name) {
    // If there is no canonical nsAttrName for this attribute name, then the
    // attribute does not exist and we can't get its namespace ID and
    // local name below, so we return early.
    return;
  }

  // Hold a strong reference here so that the atom or nodeinfo doesn't go
  // away during UnsetAttr. If it did UnsetAttr would be left with a
  // dangling pointer as argument without knowing it.
  nsAttrName tmp(*name);

  aError = UnsetAttr(name->NamespaceID(), name->LocalName(), true);
}

Attr* Element::GetAttributeNode(const nsAString& aName) {
  return Attributes()->GetNamedItem(aName);
}

already_AddRefed<Attr> Element::SetAttributeNode(
    Attr& aNewAttr, nsIPrincipal* aSubjectPrincipal, ErrorResult& aError) {
  RefPtr<nsDOMAttributeMap> attrMap = Attributes();
  return attrMap->SetNamedItemNS(aNewAttr, aSubjectPrincipal, aError);
}

already_AddRefed<Attr> Element::RemoveAttributeNode(Attr& aAttribute,
                                                    ErrorResult& aError) {
  Element* elem = aAttribute.GetElement();
  if (elem != this) {
    aError.Throw(NS_ERROR_DOM_NOT_FOUND_ERR);
    return nullptr;
  }

  return Attributes()->RemoveNamedItem(aAttribute.NodeInfo(), aError);
}

void Element::GetAttributeNS(const nsAString& aNamespaceURI,
                             const nsAString& aLocalName, nsAString& aReturn) {
  int32_t nsid = nsNameSpaceManager::GetInstance()->GetNameSpaceID(
      aNamespaceURI, nsContentUtils::IsChromeDoc(OwnerDoc()));

  if (nsid == kNameSpaceID_Unknown) {
    // Unknown namespace means no attribute.
    SetDOMStringToNull(aReturn);
    return;
  }

  RefPtr<nsAtom> name = NS_AtomizeMainThread(aLocalName);
  bool hasAttr = GetAttr(nsid, name, aReturn);
  if (!hasAttr) {
    SetDOMStringToNull(aReturn);
  }
}

void Element::SetAttributeNS(const nsAString& aNamespaceURI,
                             const nsAString& aQualifiedName,
                             const nsAString& aValue,
                             nsIPrincipal* aTriggeringPrincipal,
                             ErrorResult& aError) {
  RefPtr<mozilla::dom::NodeInfo> ni;
  aError = nsContentUtils::GetNodeInfoFromQName(
      aNamespaceURI, aQualifiedName, NodeInfoManager(), ATTRIBUTE_NODE,
      getter_AddRefs(ni));
  if (aError.Failed()) {
    return;
  }

  aError = SetAttr(ni->NamespaceID(), ni->NameAtom(), ni->GetPrefixAtom(),
                   aValue, aTriggeringPrincipal, true, IsKnownNewAttr::No);
}

already_AddRefed<nsIPrincipal> Element::CreateDevtoolsPrincipal() {
  // Return an ExpandedPrincipal that subsumes this Element's Principal,
  // and expands this Element's CSP to allow the actions that devtools
  // needs to perform.
  AutoTArray<nsCOMPtr<nsIPrincipal>, 1> allowList = {NodePrincipal()};
  RefPtr<ExpandedPrincipal> dtPrincipal = ExpandedPrincipal::Create(
      allowList, NodePrincipal()->OriginAttributesRef());

  if (nsIPolicyContainer* policyContainer = GetPolicyContainer()) {
    if (nsIContentSecurityPolicy* csp =
            PolicyContainer::Cast(policyContainer)->GetCSP()) {
      RefPtr<nsCSPContext> dtCsp = new nsCSPContext();
      dtCsp->InitFromOther(static_cast<nsCSPContext*>(csp));
      dtCsp->SetSkipAllowInlineStyleCheck(true);

      dtPrincipal->SetCsp(dtCsp);
    }
  }

  return dtPrincipal.forget();
}

void Element::SetAttribute(
    const nsAString& aName,
    const TrustedHTMLOrTrustedScriptOrTrustedScriptURLOrString& aValue,
    nsIPrincipal* aTriggeringPrincipal, ErrorResult& aError) {
  // https://dom.spec.whatwg.org/#dom-element-setattribute
  if (!nsContentUtils::IsValidAttributeLocalName(aName)) {
    aError.ThrowInvalidCharacterError("Invalid attribute name");
    return;
  }

  nsAutoString nameToUse;
  RefPtr<nsAtom> nameAtom;
  const nsAttrName* name =
      InternalGetAttrNameFromQName(aName, &nameToUse, &nameAtom);
  if (!name) {
    if (!nameAtom) {
      nameAtom = NS_AtomizeMainThread(nameToUse);
    }
    Maybe<nsAutoString> compliantStringHolder;
    nsMutationGuard guard;
    const nsAString* compliantString =
        TrustedTypeUtils::GetTrustedTypesCompliantAttributeValue(
            *this, nameAtom, kNameSpaceID_None, aValue, aTriggeringPrincipal,
            compliantStringHolder, aError);
    if (aError.Failed()) {
      return;
    }
    // The fast path is only safe if nothing script-runnable above mutated
    // mAttrs out from under us.
    const IsKnownNewAttr isKnownNew =
        guard.Mutated(0) ? IsKnownNewAttr::No : IsKnownNewAttr::Yes;
    aError = SetAttr(kNameSpaceID_None, nameAtom, nullptr, *compliantString,
                     aTriggeringPrincipal, true, isKnownNew);
    return;
  }

  Maybe<nsAutoString> compliantStringHolder;
  RefPtr<nsAtom> attributeName = name->LocalName();
  nsMutationGuard guard;
  const nsAString* compliantString =
      TrustedTypeUtils::GetTrustedTypesCompliantAttributeValue(
          *this, attributeName, name->NamespaceID(), aValue,
          aTriggeringPrincipal, compliantStringHolder, aError);
  if (aError.Failed()) {
    return;
  }
  if (!guard.Mutated(0)) {
    aError = SetAttr(name->NamespaceID(), name->LocalName(), name->GetPrefix(),
                     *compliantString, aTriggeringPrincipal, true,
                     IsKnownNewAttr::No);
    return;
  }

  // GetTrustedTypesCompliantAttributeValue may have modified mAttrs and made
  // the result of InternalGetAttrNameFromQName above invalid. It may now return
  // a different value, perhaps a nullptr. To be safe, just call the version of
  // Element::SetAttribute accepting a string value.
  SetAttribute(aName, *compliantString, aTriggeringPrincipal, aError);
}

void Element::SetAttributeNS(
    const nsAString& aNamespaceURI, const nsAString& aQualifiedName,
    const TrustedHTMLOrTrustedScriptOrTrustedScriptURLOrString& aValue,
    nsIPrincipal* aTriggeringPrincipal, ErrorResult& aError) {
  RefPtr<mozilla::dom::NodeInfo> ni;
  aError = nsContentUtils::GetNodeInfoFromQName(
      aNamespaceURI, aQualifiedName, NodeInfoManager(), ATTRIBUTE_NODE,
      getter_AddRefs(ni));
  if (aError.Failed()) {
    return;
  }

  Maybe<nsAutoString> compliantStringHolder;
  RefPtr<nsAtom> attributeName = ni->NameAtom();
  const nsAString* compliantString =
      TrustedTypeUtils::GetTrustedTypesCompliantAttributeValue(
          *this, attributeName, ni->NamespaceID(), aValue, aTriggeringPrincipal,
          compliantStringHolder, aError);
  if (aError.Failed()) {
    return;
  }
  aError =
      SetAttr(ni->NamespaceID(), ni->NameAtom(), ni->GetPrefixAtom(),
              *compliantString, aTriggeringPrincipal, true, IsKnownNewAttr::No);
}

void Element::SetAttributeDevtools(const nsAString& aName,
                                   const nsAString& aValue,
                                   ErrorResult& aError) {
  // Run this through SetAttribute with a devtools-ready principal.
  RefPtr<nsIPrincipal> dtPrincipal = CreateDevtoolsPrincipal();
  SetAttribute(aName, aValue, dtPrincipal, aError);
}

void Element::SetAttributeDevtoolsNS(const nsAString& aNamespaceURI,
                                     const nsAString& aLocalName,
                                     const nsAString& aValue,
                                     ErrorResult& aError) {
  // Run this through SetAttributeNS with a devtools-ready principal.
  RefPtr<nsIPrincipal> dtPrincipal = CreateDevtoolsPrincipal();
  SetAttributeNS(aNamespaceURI, aLocalName, aValue, dtPrincipal, aError);
}

void Element::RemoveAttributeNS(const nsAString& aNamespaceURI,
                                const nsAString& aLocalName,
                                ErrorResult& aError) {
  int32_t nsid = nsNameSpaceManager::GetInstance()->GetNameSpaceID(
      aNamespaceURI, nsContentUtils::IsChromeDoc(OwnerDoc()));

  if (nsid == kNameSpaceID_Unknown) {
    // If the namespace ID is unknown, it means there can't possibly be an
    // existing attribute. We would need a known namespace ID to pass into
    // UnsetAttr, so we return early if we don't have one.
    return;
  }

  RefPtr<nsAtom> name = NS_AtomizeMainThread(aLocalName);
  aError = UnsetAttr(nsid, name, true);
}

Attr* Element::GetAttributeNodeNS(const nsAString& aNamespaceURI,
                                  const nsAString& aLocalName) {
  return GetAttributeNodeNSInternal(aNamespaceURI, aLocalName);
}

Attr* Element::GetAttributeNodeNSInternal(const nsAString& aNamespaceURI,
                                          const nsAString& aLocalName) {
  return Attributes()->GetNamedItemNS(aNamespaceURI, aLocalName);
}

already_AddRefed<Attr> Element::SetAttributeNodeNS(
    Attr& aNewAttr, nsIPrincipal* aSubjectPrincipal, ErrorResult& aError) {
  RefPtr<nsDOMAttributeMap> attrMap = Attributes();
  return attrMap->SetNamedItemNS(aNewAttr, aSubjectPrincipal, aError);
}

already_AddRefed<HTMLCollection> Element::GetElementsByTagNameNS(
    const nsAString& aNamespaceURI, const nsAString& aLocalName,
    ErrorResult& aError) {
  int32_t nameSpaceId = kNameSpaceID_Wildcard;

  if (!aNamespaceURI.EqualsLiteral("*")) {
    aError = nsNameSpaceManager::GetInstance()->RegisterNameSpace(aNamespaceURI,
                                                                  nameSpaceId);
    if (aError.Failed()) {
      return nullptr;
    }
  }

  NS_ASSERTION(nameSpaceId != kNameSpaceID_Unknown, "Unexpected namespace ID!");

  return NS_GetContentList(this, nameSpaceId, aLocalName);
}

bool Element::HasAttributeNS(const nsAString& aNamespaceURI,
                             const nsAString& aLocalName) const {
  int32_t nsid = nsNameSpaceManager::GetInstance()->GetNameSpaceID(
      aNamespaceURI, nsContentUtils::IsChromeDoc(OwnerDoc()));

  if (nsid == kNameSpaceID_Unknown) {
    // Unknown namespace means no attr...
    return false;
  }

  RefPtr<nsAtom> name = NS_AtomizeMainThread(aLocalName);
  return HasAttr(nsid, name);
}

already_AddRefed<HTMLCollection> Element::GetElementsByClassName(
    const nsAString& aClassNames) {
  return nsContentUtils::GetElementsByClassName(this, aClassNames);
}

bool Element::HasSharedRoot(const Element* aElement) const {
  nsINode* root = SubtreeRoot();
  nsINode* attrSubtreeRoot = aElement->SubtreeRoot();
  do {
    if (root == attrSubtreeRoot) {
      return true;
    }
    auto* shadow = ShadowRoot::FromNode(root);
    if (!shadow || !shadow->GetHost()) {
      break;
    }
    root = shadow->GetHost()->SubtreeRoot();
  } while (true);
  return false;
}

Element* Element::GetElementByIdInDocOrSubtree(nsAtom* aID) const {
  if (auto* docOrShadowRoot = GetContainingDocumentOrShadowRoot()) {
    return docOrShadowRoot->GetElementById(aID);
  }

  return nsContentUtils::MatchElementId(SubtreeRoot()->AsContent(), aID);
}

Element* Element::GetAttrAssociatedElementInternal(nsAtom* aAttr,
                                                   bool aForBindings) const {
  Element* attrEl = nullptr;
  bool hasExplicitEl = false;

  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    nsWeakPtr weakExplicitEl = slots->mExplicitlySetAttrElementMap.Get(aAttr);
    if (nsCOMPtr<Element> explicitEl = do_QueryReferent(weakExplicitEl)) {
      hasExplicitEl = true;

      // If reflectedTarget's explicitly set attr-element |explicitEl| is
      // a descendant of any of element's shadow-including ancestors, then
      // return |explicitEl|.
      if (HasSharedRoot(explicitEl)) {
        attrEl = explicitEl;
      }
    }
  }

  if (!hasExplicitEl) {
    const nsAttrValue* value = GetParsedAttr(aAttr);
    if (!value) {
      return nullptr;
    }

    MOZ_ASSERT(value->Type() == nsAttrValue::eAtom,
               "Attribute used for attr associated element must be parsed");

    attrEl = GetElementByIdInDocOrSubtree(value->GetAtomValue());
  }

  if (!attrEl) {
    return nullptr;
  }

  if (aForBindings) {
    // <https://whatpr.org/html/10995/common-dom-interfaces.html#reflecting-content-attributes-in-idl-attributes:get-the-unresolved-attribute-target-element>
    // The getter steps are to return the result of running this's get the
    // unresolved attribute target element.
    return attrEl;
  }

  return attrEl->ResolveReferenceTarget();
}

Element* Element::GetAttrAssociatedElementForBindings(nsAtom* aAttr) const {
  return GetAttrAssociatedElementInternal(aAttr, true);
}

Maybe<nsTArray<RefPtr<Element>>> Element::GetAttrAssociatedElementsInternal(
    nsAtom* aAttr, bool aForBindings) {
  if (aForBindings || !StaticPrefs::dom_shadowdom_referenceTarget_enabled()) {
    return GetUnresolvedAttributeTargetElements(aAttr);
  } else {
    return GetResolvedAttributeTargetElements(aAttr);
  }
}

Maybe<nsTArray<RefPtr<Element>>> Element::GetUnresolvedAttributeTargetElements(
    nsAtom* aAttr) {
  // https://whatpr.org/html/10995/common-microsyntaxes.html#unresolved-attribute-target-elements
  // note that step 1 is handled further below.
  // 2. Let unresolvedTargets be « ».
  nsTArray<RefPtr<Element>> elements;
  auto& [explicitlySetAttrElements, _] =
      ExtendedDOMSlots()->mAttrElementsMap.LookupOrInsert(aAttr);

  if (explicitlySetAttrElements) {
    // 3. If element has an explicitly set attr-elements:
    for (const nsWeakPtr& weakEl : *explicitlySetAttrElements) {
      // 3.1. For each attrElement of element's explicitly set attr-elements:
      if (RefPtr<Element> attrEl = do_QueryReferent(weakEl)) {
        // 3.1.1. If attrElement is not a descendant of any of element's
        // shadow-including ancestors, then continue.
        if (!HasSharedRoot(attrEl)) {
          continue;
        }
        // 3.1.2. Append attrElement to unresolvedTargets.
        elements.AppendElement(std::move(attrEl));
      }
    }
  } else {
    // 4. Let value be the attribute value.
    const nsAttrValue* value = GetParsedAttr(aAttr);
    // 1. If the attribute is not specified on element, return null.
    if (!value) {
      return Nothing();
    }

    // nsAttrValue::ParseAtomArray represents empty and whitespace-only values
    // as nsAttrValue::eString.
    MOZ_ASSERT(value->Type() == nsAttrValue::eAtomArray ||
                   value->Type() == nsAttrValue::eAtom ||
                   value->Type() == nsAttrValue::eString,
               "Attribute used for accessible relations must be parsed or an "
               "empty/whitespace-only string.");
    // 5. Let tokens be value, split on ASCII whitespace.
    // 6. For each id of tokens:
    for (uint32_t i = 0; i < value->GetAtomCount(); i++) {
      // 6.1. Let unresolvedTarget be the first element, in tree order, that
      // meets the following criteria:
      // - unresolvedTarget's root is the same as element's root; and
      // - unresolvedTarget's ID is id.
      if (auto* candidate = GetElementByIdInDocOrSubtree(
              value->AtomAt(static_cast<int32_t>(i)))) {
        // 6.2. Append unresolvedTarget to unresolvedTargets.
        elements.AppendElement(candidate);
      }
    }
  }
  // 7. Return unresolvedTargets.
  return Some(std::move(elements));
}

Maybe<nsTArray<RefPtr<Element>>> Element::GetResolvedAttributeTargetElements(
    nsAtom* aAttr) {
  // https://whatpr.org/html/10995/common-microsyntaxes.html#resolved-attribute-target-elements
  // 1. Let unresolvedTargets be the unresolved attribute target elements for
  // attribute and element.
  Maybe<nsTArray<RefPtr<Element>>> maybeUnresolvedTargets =
      GetUnresolvedAttributeTargetElements(aAttr);
  if (maybeUnresolvedTargets.isNothing()) {
    return Nothing();
  }
  nsTArray<RefPtr<Element>> unresolvedTargets =
      maybeUnresolvedTargets.extract();
  // 2. Let resolvedTargets be « ».
  nsTArray<RefPtr<Element>> resolvedElements;
  // 3. For each unresolvedTarget of unresolvedTargets:
  for (const RefPtr<Element>& element : unresolvedTargets) {
    // 3.1. Let resolvedTarget be the result of resolving the reference target
    // on unresolvedTarget.
    if (Element* resolvedCandidate = element->ResolveReferenceTarget()) {
      // 3.2. If resolvedTarget is not null, then append resolvedTarget to
      // resolvedTargets.
      resolvedElements.AppendElement(resolvedCandidate);
    }
  }
  // 4. Return resolvedTargets.
  return Some(std::move(resolvedElements));
}

void Element::GetAttrAssociatedElementsForBindings(
    nsAtom* aAttr, bool* aUseCachedValue,
    Nullable<nsTArray<RefPtr<Element>>>& aElements) {
  MOZ_ASSERT(aElements.IsNull());

  // getter steps:
  // 1. Let elements be the result of running this's get the attr-associated
  // elements.
  Maybe<nsTArray<RefPtr<Element>>> elements =
      GetAttrAssociatedElementsInternal(aAttr, true);

  auto& [_, cachedAttrElements] =
      ExtendedDOMSlots()->mAttrElementsMap.LookupOrInsert(aAttr);
  // aUseCachedValue is null when the binding has no cached attr-associated
  // elements object for this JS world yet, even if another world filled
  // cachedAttrElements. In that case we must return the freshly computed
  // elements below rather than signalling a cache hit.
  if (aUseCachedValue && elements && elements == cachedAttrElements) {
    // 2. If the contents of elements is equal to the contents of this's cached
    // attr-associated elements, then return this's cached attr-associated
    // elements object.
    MOZ_ASSERT(!*aUseCachedValue);
    *aUseCachedValue = true;
    return;
  }

  // 3. Let elementsAsFrozenArray be elements, converted to a FrozenArray<T>?.
  //    (the binding code takes aElements and returns it as a FrozenArray)
  // 5. Set this's cached attr-associated elements object to
  //    elementsAsFrozenArray.
  //    (the binding code stores the attr-associated elements object in a slot)
  // 6. Return elementsAsFrozenArray.
  if (elements) {
    aElements.SetValue(elements->Clone());
  }

  // 4. Set this's cached attr-associated elements to elements.
  cachedAttrElements = std::move(elements);
}

void Element::ClearExplicitlySetAttrElement(nsAtom* aAttr) {
  if (auto* slots = GetExistingExtendedDOMSlots()) {
    slots->mExplicitlySetAttrElementMap.Remove(aAttr);
  }
}

void Element::ClearExplicitlySetAttrElements(nsAtom* aAttr) {
  if (auto* slots = GetExistingExtendedDOMSlots()) {
    slots->mAttrElementsMap.Remove(aAttr);
  }
}

void Element::ExplicitlySetAttrElement(nsAtom* aAttr, Element* aElement) {
#ifdef ACCESSIBILITY
  nsAccessibilityService* accService = GetAccService();
#endif
  // Accessibility requires that no other attribute changes occur between
  // AttrElementWillChange and AttrElementChanged. Scripts could cause
  // this, so don't let them run here. We do this even if accessibility isn't
  // running so that the JS behavior is consistent regardless of accessibility.
  // Otherwise, JS might be able to use this difference to determine whether
  // accessibility is running, which would be a privacy concern.
  nsAutoScriptBlocker scriptBlocker;
  if (aElement) {
#ifdef ACCESSIBILITY
    if (accService) {
      accService->NotifyAttrElementWillChange(this, aAttr);
    }
#endif
    SetAttr(aAttr, EmptyString(), IgnoreErrors());
    nsExtendedDOMSlots* slots = ExtendedDOMSlots();
    slots->mExplicitlySetAttrElementMap.InsertOrUpdate(
        aAttr, do_GetWeakReference(aElement));
#ifdef ACCESSIBILITY
    if (accService) {
      accService->NotifyAttrElementChanged(this, aAttr);
    }
#endif
    return;
  }

#ifdef ACCESSIBILITY
  if (accService) {
    accService->NotifyAttrElementWillChange(this, aAttr);
  }
#endif
  ClearExplicitlySetAttrElement(aAttr);
  UnsetAttr(aAttr, IgnoreErrors());
#ifdef ACCESSIBILITY
  if (accService) {
    accService->NotifyAttrElementChanged(this, aAttr);
  }
#endif
}

void Element::ExplicitlySetAttrElements(
    nsAtom* aAttr,
    const Nullable<Sequence<OwningNonNull<Element>>>& aElements) {
#ifdef ACCESSIBILITY
  nsAccessibilityService* accService = GetAccService();
#endif
  // Accessibility requires that no other attribute changes occur between
  // AttrElementWillChange and AttrElementChanged. Scripts could cause
  // this, so don't let them run here. We do this even if accessibility isn't
  // running so that the JS behavior is consistent regardless of accessibility.
  // Otherwise, JS might be able to use this difference to determine whether
  // accessibility is running, which would be a privacy concern.
  nsAutoScriptBlocker scriptBlocker;

#ifdef ACCESSIBILITY
  if (accService) {
    accService->NotifyAttrElementWillChange(this, aAttr);
  }
#endif

  if (aElements.IsNull()) {
    ClearExplicitlySetAttrElements(aAttr);
    UnsetAttr(aAttr, IgnoreErrors());
  } else {
    SetAttr(aAttr, EmptyString(), IgnoreErrors());
    auto& entry = ExtendedDOMSlots()->mAttrElementsMap.LookupOrInsert(aAttr);
    entry.first.emplace(nsTArray<nsWeakPtr>());
    for (Element* el : aElements.Value()) {
      entry.first->AppendElement(do_GetWeakReference(el));
    }
  }

#ifdef ACCESSIBILITY
  if (accService) {
    accService->NotifyAttrElementChanged(this, aAttr);
  }
#endif
}

Element* Element::GetExplicitlySetAttrElement(nsAtom* aAttr) const {
  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    nsWeakPtr weakAttrEl = slots->mExplicitlySetAttrElementMap.Get(aAttr);
    if (nsCOMPtr<Element> attrEl = do_QueryReferent(weakAttrEl)) {
      return attrEl;
    }
  }
  return nullptr;
}

Maybe<nsTArray<RefPtr<dom::Element>>> Element::GetExplicitlySetAttrElements(
    nsAtom* aAttr) const {
  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    if (auto attrElementsMaybeEntry = slots->mAttrElementsMap.Lookup(aAttr)) {
      auto& [attrElements, cachedAttrElements] = attrElementsMaybeEntry.Data();
      if (attrElements) {
        nsTArray<RefPtr<dom::Element>> elements;
        for (const nsWeakPtr& weakEl : *attrElements) {
          if (nsCOMPtr<Element> attrEl = do_QueryReferent(weakEl)) {
            elements.AppendElement(attrEl);
          }
        }
        return Some(std::move(elements));
      }
    }
  }
  return Nothing();
}

bool ReferenceTargetChangedAttrAssociatedElementCallback(void* aData) {
  using AttrElementObserverCallbackData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverCallbackData;

  AttrElementObserverCallbackData* data =
      static_cast<AttrElementObserverCallbackData*>(aData);
  nsWeakPtr weakElement = data->mElement;

  if (nsCOMPtr<Element> element = do_QueryReferent(weakElement)) {
    return element->AttrAssociatedElementUpdated(data->mAttr);
  }

  return false;
}

bool IDTargetChangedAttrAssociatedElementCallback(Element* aOldElement,
                                                  Element* aNewElement,
                                                  void* aData) {
  using AttrElementObserverCallbackData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverCallbackData;

  AttrElementObserverCallbackData* data =
      static_cast<AttrElementObserverCallbackData*>(aData);

  nsWeakPtr weakElement = data->mElement;
  if (nsCOMPtr<Element> element = do_QueryReferent(weakElement)) {
    if (aOldElement) {
      aOldElement->RemoveReferenceTargetChangeObserver(
          ReferenceTargetChangedAttrAssociatedElementCallback, aData);
    }
    if (aNewElement) {
      aNewElement->AddReferenceTargetChangeObserver(
          ReferenceTargetChangedAttrAssociatedElementCallback, aData);
    }

    return element->AttrAssociatedElementUpdated(data->mAttr);
  }

  return false;
}

Element* Element::AddAttrAssociatedElementObserver(
    nsAtom* aAttr, AttrTargetObserver aObserver) {
  using AttrElementObserverData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData;
  using AttrElementObserverCallbackData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverCallbackData;

  AttrElementObserverData& observerData =
      ExtendedDOMSlots()->mAttrElementObserverMap.LookupOrInsert(aAttr);

  // TODO (bug 1997286): Observe explicitly set attr-element binding/unbinding.

  if (!observerData.mCallbackData) {
    observerData.mCallbackData =
        std::make_unique<AttrElementObserverCallbackData>();
    observerData.mCallbackData->mAttr = aAttr;
    observerData.mCallbackData->mElement = do_GetWeakReference(this);

    const nsAttrValue* value = GetParsedAttr(aAttr);
    MOZ_ASSERT(value);
    if (!value->IsEmptyString()) {
      RefPtr<nsAtom> idValue = value->GetAsAtom();
      observerData.mLastKnownAttrValue = idValue;
    }

    DocumentOrShadowRoot* docOrShadow = GetUncomposedDocOrConnectedShadowRoot();
    if (docOrShadow) {
      AddDocOrShadowObserversForAttrAssociatedElement(*docOrShadow, aAttr);
    }
  }

  Element* lastAttrElement;
  if (nsCOMPtr<Element> element =
          do_QueryReferent(observerData.mLastKnownAttrElement)) {
    lastAttrElement = element.get();
  } else {
    lastAttrElement = GetAttrAssociatedElementInternal(aAttr);
    observerData.mLastKnownAttrElement = do_GetWeakReference(lastAttrElement);
  }

  observerData.mObservers.Insert(aObserver);

  return lastAttrElement;
}

void Element::RemoveAttrAssociatedElementObserver(
    nsAtom* aAttr, AttrTargetObserver aObserver) {
  using AttrElementObserverData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData;

  AttrElementObserverData* observerData = GetAttrElementObserverData(aAttr);
  if (!observerData) {
    return;
  }

  DocumentOrShadowRoot* docOrShadow = GetUncomposedDocOrConnectedShadowRoot();
  if (docOrShadow) {
    RemoveDocOrShadowObserversForAttrAssociatedElement(*docOrShadow, aAttr);
  }
  observerData->mObservers.Remove(aObserver);

  if (observerData->mObservers.IsEmpty()) {
    DeleteAttrAssociatedElementObserverData(aAttr);
  }
}

bool Element::AttrAssociatedElementUpdated(nsAtom* aAttr) {
  using AttrElementObserverData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData;

  AttrElementObserverData* observerData = GetAttrElementObserverData(aAttr);
  if (!observerData) {
    return false;
  }

  Element* newAttrElement = GetAttrAssociatedElementInternal(aAttr);

  nsCOMPtr<Element> oldAttrElement =
      do_QueryReferent(observerData->mLastKnownAttrElement);

  for (auto iter = observerData->mObservers.begin();
       iter != observerData->mObservers.end(); ++iter) {
    AttrTargetObserver observer = *iter;
    bool keep = observer(oldAttrElement.get(), newAttrElement, this);
    if (!keep) {
      observerData->mObservers.Remove(iter);
    }
  }

  if (observerData->mObservers.IsEmpty()) {
    DeleteAttrAssociatedElementObserverData(aAttr);
    return false;
  }

  return true;
}

void Element::IDREFAttributeValueChanged(nsAtom* aAttr,
                                         const nsAttrValue* aValue) {
  using AttrElementObserverData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData;
  using AttrElementObserverCallbackData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverCallbackData;

  if (!AttrAssociatedElementUpdated(aAttr)) {
    return;
  }

  DocumentOrShadowRoot* docOrShadow = GetUncomposedDocOrConnectedShadowRoot();
  if (!docOrShadow) {
    return;
  }

  AttrElementObserverData* observerData = GetAttrElementObserverData(aAttr);
  if (!observerData) {
    return;
  }

  AttrElementObserverCallbackData* callbackData =
      observerData->mCallbackData.get();
  if (observerData->mLastKnownAttrValue) {
    docOrShadow->RemoveIDTargetObserver(
        observerData->mLastKnownAttrValue,
        IDTargetChangedAttrAssociatedElementCallback, callbackData, false);
    Element* oldIdTarget =
        docOrShadow->GetElementById(observerData->mLastKnownAttrValue);
    if (oldIdTarget) {
      oldIdTarget->RemoveReferenceTargetChangeObserver(
          ReferenceTargetChangedAttrAssociatedElementCallback, callbackData);
    }
  }

  if (!aValue || aValue->GetAtomValue()->IsEmpty()) {
    observerData->mLastKnownAttrValue = nullptr;
    return;
  }

  RefPtr<nsAtom> idValue = aValue->GetAsAtom();
  observerData->mLastKnownAttrValue = idValue;
  docOrShadow->AddIDTargetObserver(idValue,
                                   IDTargetChangedAttrAssociatedElementCallback,
                                   callbackData, false);

  Element* newIdTarget = docOrShadow->GetElementById(idValue);
  if (newIdTarget) {
    newIdTarget->AddReferenceTargetChangeObserver(
        ReferenceTargetChangedAttrAssociatedElementCallback, callbackData);
  }
}

FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData*
Element::GetAttrElementObserverData(nsAtom* aAttr) {
  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    if (auto entry = slots->mAttrElementObserverMap.Lookup(aAttr)) {
      return &entry.Data();
    }
  }
  return nullptr;
}

void Element::DeleteAttrAssociatedElementObserverData(nsAtom* aAttr) {
  DocumentOrShadowRoot* docOrShadow = GetUncomposedDocOrConnectedShadowRoot();
  if (docOrShadow) {
    RemoveDocOrShadowObserversForAttrAssociatedElement(*docOrShadow, aAttr);
  }

  ExtendedDOMSlots()->mAttrElementObserverMap.Remove(aAttr);
}

void Element::AddDocOrShadowObserversForAttrAssociatedElement(
    DocumentOrShadowRoot& aContainingDocOrShadow, nsAtom* aAttr) {
  using AttrElementObserverData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData;
  using AttrElementObserverCallbackData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverCallbackData;

  AttrElementObserverData* observerData = GetAttrElementObserverData(aAttr);
  if (!observerData) {
    return;
  }

  Element* explicitlySetAttrElement = GetExplicitlySetAttrElement(aAttr);
  AttrElementObserverCallbackData* callbackData =
      observerData->mCallbackData.get();

  if (explicitlySetAttrElement) {
    explicitlySetAttrElement->AddReferenceTargetChangeObserver(
        ReferenceTargetChangedAttrAssociatedElementCallback, callbackData);
  } else {
    MOZ_ASSERT(observerData->mLastKnownAttrValue);
    Element* idTarget = aContainingDocOrShadow.AddIDTargetObserver(
        observerData->mLastKnownAttrValue,
        IDTargetChangedAttrAssociatedElementCallback, callbackData, false);

    if (idTarget) {
      if (nsCOMPtr<Element> element =
              do_QueryReferent(observerData->mLastKnownAttrElement)) {
        Element* lastAttrElement = element.get();
        if (idTarget != lastAttrElement) {
          IDTargetChangedAttrAssociatedElementCallback(lastAttrElement,
                                                       idTarget, callbackData);
        }
      }
      idTarget->AddReferenceTargetChangeObserver(
          ReferenceTargetChangedAttrAssociatedElementCallback, callbackData);
    }
  }
}

void Element::RemoveDocOrShadowObserversForAttrAssociatedElement(
    DocumentOrShadowRoot& aContainingDocOrShadow, nsAtom* aAttr) {
  using AttrElementObserverData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverData;
  using AttrElementObserverCallbackData =
      FragmentOrElement::nsExtendedDOMSlots::AttrElementObserverCallbackData;

  AttrElementObserverData* observerData = GetAttrElementObserverData(aAttr);
  if (!observerData) {
    return;
  }

  Element* explicitlySetAttrElement = GetExplicitlySetAttrElement(aAttr);
  AttrElementObserverCallbackData* callbackData =
      observerData->mCallbackData.get();

  if (explicitlySetAttrElement) {
    explicitlySetAttrElement->RemoveReferenceTargetChangeObserver(
        ReferenceTargetChangedAttrAssociatedElementCallback, callbackData);
  } else if (observerData->mLastKnownAttrValue) {
    aContainingDocOrShadow.RemoveIDTargetObserver(
        observerData->mLastKnownAttrValue,
        IDTargetChangedAttrAssociatedElementCallback,
        observerData->mCallbackData.get(), false);

    Element* idTarget = aContainingDocOrShadow.GetElementById(
        observerData->mLastKnownAttrValue);
    if (idTarget) {
      idTarget->RemoveReferenceTargetChangeObserver(
          ReferenceTargetChangedAttrAssociatedElementCallback, callbackData);
    }
  }
}

void Element::BindAttrAssociatedElementObservers(
    DocumentOrShadowRoot& aContainingDocOrShadow) {
  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    for (const RefPtr<nsAtom>& attr : slots->mAttrElementObserverMap.Keys()) {
      AddDocOrShadowObserversForAttrAssociatedElement(aContainingDocOrShadow,
                                                      attr);
    }
  }
}

void Element::UnbindAttrAssociatedElementObservers(
    DocumentOrShadowRoot& aContainingDocOrShadow) {
  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    for (const RefPtr<nsAtom>& attr : slots->mAttrElementObserverMap.Keys()) {
      RemoveDocOrShadowObserversForAttrAssociatedElement(aContainingDocOrShadow,
                                                         attr);
    }
  }
}

void Element::AddReferenceTargetChangeObserver(
    ReferenceTargetChangeObserver aObserver, void* aData) {
  if (!StaticPrefs::dom_shadowdom_referenceTarget_enabled()) {
    return;
  }
  ExtendedDOMSlots()->mReferenceTargetObservers.Insert({aObserver, aData});
}

void Element::RemoveReferenceTargetChangeObserver(
    ReferenceTargetChangeObserver aObserver, void* aData) {
  if (!StaticPrefs::dom_shadowdom_referenceTarget_enabled()) {
    return;
  }
  nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots();
  if (!slots) {
    return;
  }
  slots->mReferenceTargetObservers.Remove({aObserver, aData});
}

void Element::NotifyReferenceTargetChanged() {
  if (auto* root = GetShadowRoot()) {
    MutationObservers::NotifyResolvedReferenceTargetChanged(root);
  }

  using ReferenceTargetChangeCallback =
      FragmentOrElement::nsExtendedDOMSlots::ReferenceTargetChangeCallback;

  nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots();
  if (!slots) {
    return;
  }

  // TODO (bug 1983819): Adjust initial N for the increased number of callbacks
  // once accessibility code is listening for reference target changes.
  // At time of writing, 2 accounts for:
  // - (Rarely) observer in ShadowRoot for nested shadow roots, and
  //   - Observer added via AddAttrAssociatedElementObserver() call in
  //     nsGenericHTMLFormElement for form-associated elements using the form
  //     content attribute, to ensure the form's .elements list is updated.
  AutoTArray<ReferenceTargetChangeCallback, 2> callbacks;
  callbacks.SetCapacity(slots->mReferenceTargetObservers.Count());
  for (auto iter = slots->mReferenceTargetObservers.begin();
       iter != slots->mReferenceTargetObservers.end(); ++iter) {
    const ReferenceTargetChangeCallback& from = *iter;
    ReferenceTargetChangeCallback callback({from.mObserver, from.mData});
    callbacks.AppendElement(callback);
  }

  for (const ReferenceTargetChangeCallback& callback : callbacks) {
    if (!slots->mReferenceTargetObservers.Contains(callback)) {
      continue;
    }
    bool keep = callback.mObserver(callback.mData);
    if (!keep) {
      slots->mReferenceTargetObservers.Remove(callback);
    }
  }
}

void Element::GetElementsWithGrid(nsTArray<RefPtr<Element>>& aElements) {
  dom::TreeIterator<dom::StyleChildrenIterator> iter(*this);
  while (nsIContent* cur = iter.GetCurrent()) {
    if (cur->IsElement()) {
      Element* elem = cur->AsElement();
      if (elem->GetPrimaryFrame()) {
        // See if this has a GridContainerFrame. Use the same method that
        // nsGridContainerFrame uses, which deals with some edge cases.
        if (nsGridContainerFrame::GetGridContainerFrame(
                elem->GetPrimaryFrame())) {
          aElements.AppendElement(elem);
        }
      }

      // Only allow the traversal to go through the children if the element
      // does have a display.
      if (elem->HasServoData()) {
        iter.GetNext();
        continue;
      }
    }

    // Either this isn't an element, or it has `display: none`.
    // Continue with the traversal but ignore all the children.
    iter.GetNextSkippingChildren();
  }
}

bool Element::HasVisibleScrollbars() {
  ScrollContainerFrame* scrollFrame = GetScrollContainerFrame();
  return scrollFrame && !scrollFrame->GetScrollbarVisibility().isEmpty();
}

// Propagates this element's bloom filter up the tree by OR-ing it with
// all ancestor element bloom filters, stopping early if no new bits are added.
void Element::PropagateBloomFilterToParents() {
  Element* parent = GetParentElement();
  if (!parent) {
    return;
  }
  uint64_t childBloom = mAttrs.GetSubtreeBloomFilter();

  do {
    uint64_t parentBloom = parent->mAttrs.GetSubtreeBloomFilter();

    // Check if parent already contains all child bits
    if ((parentBloom & childBloom) == childBloom) {
      break;
    }
    childBloom |= parentBloom;
    parent->mAttrs.SetSubtreeBloomFilter(childBloom);
    parent = parent->GetParentElement();
  } while (parent);
}

// Hashes all class names in a class attribute value for the bloom filter.
// Handles both single class (eAtom) and multiple classes (eAtomArray).
static uint64_t HashClassesForBloom(const nsAttrValue* aValue) {
  uint64_t filter = 1ULL;  // Start with tag bit
  if (!aValue) {
    return filter;
  }

  if (aValue->Type() == nsAttrValue::eAtomArray) {
    const mozilla::AttrAtomArray* array = aValue->GetAtomArrayValue();
    MOZ_ASSERT(array);
    for (const RefPtr<nsAtom>& className : array->Array()) {
      filter |= AttrArray::HashForBloomFilter(className);
    }
  } else if (aValue->Type() == nsAttrValue::eAtom) {
    filter |= AttrArray::HashForBloomFilter(aValue->GetAtomValue());
  }
#ifdef DEBUG
  else {
    // Assert that only empty strings make it here.
    nsAutoString value;
    aValue->ToString(value);
    bool isOnlyWhitespace = true;
    for (uint32_t i = 0; i < value.Length(); i++) {
      if (!nsContentUtils::IsHTMLWhitespace(value[i])) {
        isOnlyWhitespace = false;
        break;
      }
    }
    MOZ_ASSERT(isOnlyWhitespace, "Expecting only empty strings here.");
  }
#endif

  return filter;
}

#ifdef DEBUG
// Asserts that the bloom filter contains all expected bits from
// current attributes, classes, and descendant bloom filters.
void Element::VerifySubtreeBloomFilter() const {
  uint64_t expectedBloom = 1ULL;

  // Hash all attribute names in kNameSpaceID_None namespace
  uint32_t attrCount = GetAttrCount();
  for (uint32_t i = 0; i < attrCount; i++) {
    const nsAttrName* attrName = GetAttrNameAt(i);
    MOZ_ASSERT(attrName, "Attribute name should not be null");
    if (attrName->NamespaceEquals(kNameSpaceID_None)) {
      nsAtom* localName = attrName->LocalName();
      expectedBloom |= AttrArray::HashForBloomFilter(localName);

      if (!localName->IsAsciiLowercase()) {
        Document* doc = OwnerDoc();
        if (!IsHTMLElement() && doc->IsHTMLDocument()) {
          RefPtr<nsAtom> lowercaseAttr(localName);
          ToLowerCaseASCII(lowercaseAttr);
          expectedBloom |= AttrArray::HashForBloomFilter(lowercaseAttr);
        }
      }
    }
  }

  // Hash class names
  expectedBloom |= HashClassesForBloom(GetClasses());

  // Hash our local name
  uint64_t localNameHash = NodeInfo()->NameBloomFilterHash();
  MOZ_ASSERT(localNameHash ==
             AttrArray::HashForBloomFilter(NodeInfo()->NameAtom()));
  expectedBloom |= localNameHash;

  // Include children's bloom filters
  for (Element* child = GetFirstElementChild(); child;
       child = child->GetNextElementSibling()) {
    expectedBloom |= child->mAttrs.GetSubtreeBloomFilter();
  }

  uint64_t actualBloom = mAttrs.GetSubtreeBloomFilter();
  // Bloom filters are append-only: bits can be set but never cleared.
  // So actualBloom may contain extra bits from removed attributes.
  // We only check that all expected bits are present.
  MOZ_ASSERT((actualBloom & expectedBloom) == expectedBloom,
             "Bloom filter missing required bits");
}
#endif

void Element::UpdateSubtreeBloomFilterForClass(const nsAttrValue* aClassValue) {
  if (!aClassValue) {
    return;
  }
  mAttrs.UpdateSubtreeBloomFilter(HashClassesForBloom(aClassValue));
}

void Element::UpdateSubtreeBloomFilterForAttribute(nsAtom* aAttribute) {
  MOZ_ASSERT(aAttribute, "Attribute should not be null");
  mAttrs.UpdateSubtreeBloomFilter(AttrArray::HashForBloomFilter(aAttribute));

  // For non-HTML elements, also add the lowercase hash.
  // This ensures querySelector can find these attributes with case-insensitive
  // matching in HTML documents, even if the element is moved to an HTML
  // document after attributes are set.
  if (!aAttribute->IsAsciiLowercase() && !IsHTMLElement()) {
    RefPtr<nsAtom> lowercaseAttr(aAttribute);
    ToLowerCaseASCII(lowercaseAttr);
    mAttrs.UpdateSubtreeBloomFilter(
        AttrArray::HashForBloomFilter(lowercaseAttr));
  }
}

nsresult Element::BindToTree(BindContext& aContext, nsINode& aParent) {
  MOZ_ASSERT(aParent.IsContent() || aParent.IsDocument(),
             "Must have content or document parent!");
  MOZ_ASSERT(aParent.OwnerDoc() == OwnerDoc(),
             "Must have the same owner document");
  MOZ_ASSERT(OwnerDoc() == &aContext.OwnerDoc(), "These should match too");
  MOZ_ASSERT(!IsInUncomposedDoc(), "Already have a document.  Unbind first!");
  MOZ_ASSERT(!IsInComposedDoc(), "Already have a document.  Unbind first!");
  // Note that as we recurse into the kids, they'll have a non-null parent.  So
  // only assert if our parent is _changing_ while we have a parent.
  MOZ_DIAGNOSTIC_ASSERT(!GetParentNode() || &aParent == GetParentNode(),
                        "Already have a different parent.  Unbind first!");

  const bool hadParent = !!GetParentNode();

  if (aParent.IsInNativeAnonymousSubtree()) {
    SetFlags(NODE_IS_IN_NATIVE_ANONYMOUS_SUBTREE);
  }
  if (IsRootOfNativeAnonymousSubtree()) {
    aParent.SetMayHaveAnonymousChildren();
  } else if (aParent.HasFlag(NODE_HAS_BEEN_IN_UA_WIDGET)) {
    SetFlags(NODE_HAS_BEEN_IN_UA_WIDGET);
  }
  if (aParent.HasFlag(ELEMENT_IS_DATALIST_OR_HAS_DATALIST_ANCESTOR)) {
    SetFlags(ELEMENT_IS_DATALIST_OR_HAS_DATALIST_ANCESTOR);
  }
  aParent.SetFlags(NODE_MAY_HAVE_ELEMENT_CHILDREN);

  // Now set the parent.
  mParent = &aParent;
  if (!hadParent && aParent.IsContent()) {
    SetParentIsContent(true);
    NS_ADDREF(mParent);
  }
  MOZ_ASSERT(!!GetParent() == aParent.IsContent());

  MOZ_ASSERT_IF(!aContext.IsMove(),
                !HasAnyOfStyleFlags(Element::kAllServoDescendantBits));

  SetSubtreeRootPointer(aParent.SubtreeRoot());
  const bool connected = aParent.IsInComposedDoc();
  SetIsConnected(connected);
  if (connected) {
    // Clear the lazy frame construction bits.
    // XXX Why here?
    UnsetStyleFlags(NodeStyleFlags::NeedsFrame |
                    NodeStyleFlags::DescendantsNeedFrames);
  }
  if (aParent.IsInUncomposedDoc()) {
    SetIsInDocument();
  } else if (aParent.IsInShadowTree()) {
    SetFlags(NODE_IS_IN_SHADOW_TREE);
  }

  if (connected) {
    if (IsPendingMappedAttributeEvaluation()) {
      aContext.OwnerDoc().ScheduleForPresAttrEvaluation(this);
    }
    // Connected callback must be enqueued whenever a custom element becomes
    // connected.
    if (CustomElementData* data = GetCustomElementData()) {
      if (data->mState == CustomElementData::State::eCustom) {
        nsContentUtils::EnqueueLifecycleCallback(
            aContext.IsMove() ? ElementCallbackType::eConnectedMove
                              : ElementCallbackType::eConnected,
            this, {});
      } else {
        // Step 7.7.2.2 https://dom.spec.whatwg.org/#concept-node-insert
        nsContentUtils::TryToUpgradeElement(this);
      }
    }
  }

  // This has to be here, rather than in nsGenericHTMLElement::BindToTree,
  //  because it has to happen after updating the parent pointer, but before
  //  recursively binding the kids.
  SetDirOnBind(this, nsIContent::FromNode(aParent));

  UpdateEditableState(false);

  // Call BindToTree on shadow root children.
  nsresult rv;
  if (ShadowRoot* shadowRoot = GetShadowRoot()) {
    rv = shadowRoot->Bind();
    NS_ENSURE_SUCCESS(rv, rv);
  }

  // Cache our container-timing root from our (already-bound) parent before
  // recursing into kids, so each can read it from us. Only document-tree
  // content contributes to container timing.
  if (aContext.OwnerDoc().MayHaveContainerTimingAttributes() &&
      aContext.InUncomposedDoc() && !IsInNativeAnonymousSubtree()) {
    UpdateContainerTimingRootFromParent(&aParent);
  }

  // Now recurse into our kids. Ensure this happens after binding the shadow
  // root so that directionality of slots is updated.
  {
    for (nsIContent* child = GetFirstChild(); child;
         child = child->GetNextSibling()) {
      rv = child->BindToTree(aContext, *this);
      NS_ENSURE_SUCCESS(rv, rv);
    }
  }

  MutationObservers::NotifyParentChainChanged(this);

  // Ensure we only run this once, in the case we move the ShadowRoot around.
  if (aContext.SubtreeRootChanges()) {
    if (HasPartAttribute()) {
      if (ShadowRoot* shadow = GetContainingShadow()) {
        shadow->PartAdded(*this);
      }
    }
    if (HasID()) {
      AddToIdTable(DoGetID());
    }
    HandleShadowDOMRelatedInsertionSteps(hadParent, aContext.IsMove());
  }

  // https://html.spec.whatwg.org/#dom-trees
  // An inserted element that is not on the parser's stack of open elements can
  // be the target of a rel=expect link.
  if ((HasID() || HasName()) && !HasFlag(ELEMENT_ON_PARSER_STACK) &&
      !aContext.IsMove() && aContext.InUncomposedDoc() &&
      StaticPrefs::dom_element_blocking_enabled()) {
    aContext.OwnerDoc().MaybeProcessInternalResourceLinksForElement(*this);
  }

  if (MayHaveStyle()) {
    // If MayHaveStyle() is true, we must be an nsStyledElement.
    static_cast<nsStyledElement*>(this)->ReparseStyleAttribute(
        /* aForceInDataDoc = */ false);
  }

  DocumentOrShadowRoot* containingDocOrShadow =
      GetUncomposedDocOrConnectedShadowRoot();
  if (containingDocOrShadow) {
    BindAttrAssociatedElementObservers(*containingDocOrShadow);
  }

  // XXXbz script execution during binding can trigger some of these
  // postcondition asserts....  But we do want that, since things will
  // generally be quite broken when that happens.
  MOZ_ASSERT(OwnerDoc() == aParent.OwnerDoc(), "Bound to wrong document");
  MOZ_ASSERT(IsInComposedDoc() == aContext.InComposedDoc());
  MOZ_ASSERT(IsInUncomposedDoc() == aContext.InUncomposedDoc());
  MOZ_ASSERT(&aParent == GetParentNode(), "Bound to wrong parent node");
  MOZ_ASSERT(aParent.IsInUncomposedDoc() == IsInUncomposedDoc());
  MOZ_ASSERT(aParent.IsInComposedDoc() == IsInComposedDoc());
  MOZ_ASSERT(aParent.IsInShadowTree() == IsInShadowTree());
  MOZ_ASSERT(aParent.SubtreeRoot() == SubtreeRoot());

#ifdef DEBUG
  VerifySubtreeBloomFilter();
#endif

  // When binding to tree, propagate this element's bloom to parents.
  PropagateBloomFilterToParents();
  return NS_OK;
}

Element* Element::GetContainerTimingRoot() const {
  return static_cast<Element*>(GetProperty(nsGkAtoms::containerTimingRoot));
}

void Element::UpdateContainerTimingRootFromParent(nsINode* aParent) {
  // This element is tracked by the nearest strict-ancestor element carrying a
  // `containertiming` attribute, unless it carries `containertimingignore`,
  // which stops upward propagation. Because the parent's root is already
  // cached, this is O(1) per element and the whole subtree is populated
  // top-down (during BindToTree or a subtree recompute).
  //
  // Only an HTMLElement can be a container root or an ignored subtree root.
  // `containertiming` and `containertimingignore` are rare, so the subtree
  // bloom filter lets us skip the HasAttr scans.
  static const uint64_t containerTimingBits =
      AttrArray::HashForBloomFilter(nsGkAtoms::containertiming);
  static const uint64_t ignoreBits =
      AttrArray::HashForBloomFilter(nsGkAtoms::containerTimingIgnore);

  const bool rootsIgnoredSubtree = IsHTMLElement() &&
                                   mAttrs.BloomMayHave(ignoreBits) &&
                                   HasAttr(nsGkAtoms::containerTimingIgnore);

  Element* root = nullptr;
  Element* parent = Element::FromNodeOrNull(aParent);
  if (parent && !rootsIgnoredSubtree) {
    if (parent->IsHTMLElement() &&
        parent->mAttrs.BloomMayHave(containerTimingBits) &&
        parent->HasAttr(nsGkAtoms::containertiming)) {
      root = parent;
    } else {
      // The parent is not itself a container root, so inherit its cached root.
      // This is deliberately namespace-agnostic: a non-HTML parent can never be
      // a root, but it does relay one to the HTML content below it.
      root = parent->GetContainerTimingRoot();
    }
  }

  if (root) {
    // The stored Element* is raw and non-owning. This is safe because `root` is
    // a strict ancestor, it cannot be destroyed while this element remains
    // connected, the property is cleared in UnbindFromTree. So it can never
    // dangle.
    SetProperty(nsGkAtoms::containerTimingRoot, root);
  } else if (HasProperties()) {
    RemoveProperty(nsGkAtoms::containerTimingRoot);
  }
}

void Element::RecomputeContainerTimingRootForSubtree() {
  UpdateContainerTimingRootFromParent(GetParentNode());
  for (nsIContent* node = GetNextNode(this); node;
       node = node->GetNextNode(this)) {
    if (Element* element = Element::FromNode(node)) {
      element->UpdateContainerTimingRootFromParent(element->GetParentNode());
    }
  }
}

static bool WillDetachFromShadowOnUnbind(const Element& aElement,
                                         bool aNullParent) {
  // If our parent still is in a shadow tree by now, and we're not removing
  // ourselves from it, then we're still going to be in a shadow tree after
  // this.
  return aElement.IsInShadowTree() &&
         (aNullParent || !aElement.GetParent()->IsInShadowTree());
}

void Element::NodeInfoChanged(Document* aOldDoc) {
  FragmentOrElement::NodeInfoChanged(aOldDoc);
  // https://dom.spec.whatwg.org/#concept-node-adopt
  // 3.3.1. Set the node document of each attribute in inclusiveDescendant's
  //        attribute list to document.
  mAttrs.NodeInfoChanged(NodeInfoManager());
  if (nsDOMAttributeMap* attributeMap = GetAttributeMap()) {
    attributeMap->AdoptCachedAttributes(NodeInfoManager());
  }
}

void Element::UnbindFromTree(UnbindContext& aContext) {
  const bool nullParent = aContext.IsUnbindRoot(this);

  DocumentOrShadowRoot* containingDocOrShadow =
      GetUncomposedDocOrConnectedShadowRoot();
  if (containingDocOrShadow) {
    UnbindAttrAssociatedElementObservers(*containingDocOrShadow);
  }

  HandleShadowDOMRelatedRemovalSteps(nullParent);

  if (HasFlag(ELEMENT_IN_CONTENT_IDENTIFIER_FOR_LCP)) {
    OwnerDoc()->ContentIdentifiersForLCP().Remove(this);
    UnsetFlags(ELEMENT_IN_CONTENT_IDENTIFIER_FOR_LCP);
  }

  if (HasFlag(ELEMENT_IS_DATALIST_OR_HAS_DATALIST_ANCESTOR) &&
      !IsHTMLElement(nsGkAtoms::datalist)) {
    if (nullParent) {
      UnsetFlags(ELEMENT_IS_DATALIST_OR_HAS_DATALIST_ANCESTOR);
    } else {
      nsIContent* parent = GetParent();
      MOZ_ASSERT(parent);
      if (!parent->HasFlag(ELEMENT_IS_DATALIST_OR_HAS_DATALIST_ANCESTOR)) {
        UnsetFlags(ELEMENT_IS_DATALIST_OR_HAS_DATALIST_ANCESTOR);
      }
    }
  }

  if (aContext.OwnerDoc().MayHaveContainerTimingAttributes()) {
    // Drop the cached container-timing root so it can never dangle: an ancestor
    // root may be destroyed once we are no longer in its subtree.
    if (HasProperties()) {
      RemoveProperty(nsGkAtoms::containerTimingRoot);
    }

    static const uint64_t containerTimingBits =
        AttrArray::HashForBloomFilter(nsGkAtoms::containertiming);

    // A full disconnect should ensure a new connection creates a fresh painted
    // region.
    if (!aContext.IsMove() && IsHTMLElement() &&
        mAttrs.BloomMayHave(containerTimingBits) &&
        HasAttr(nsGkAtoms::containertiming)) {
      ContainerTimingHelpers::DropRecordForContainerRoot(this);
    }
  }

  const bool detachingFromShadow =
      WillDetachFromShadowOnUnbind(*this, nullParent);
  // Make sure to only remove from the ID table if our subtree root is actually
  // changing.
  if (IsInUncomposedDoc() || detachingFromShadow) {
    RemoveFromIdTable();
  }

  if (detachingFromShadow && HasPartAttribute()) {
    if (ShadowRoot* shadow = GetContainingShadow()) {
      shadow->PartRemoved(*this);
    }
  }

  if (HasPointerLock()) {
    PointerLockManager::Unlock("Element::UnbindFromTree");
  }

  // Make sure to unbind this node before doing the kids
  Document* document = GetComposedDoc();
  MOZ_ASSERT_IF(HasServoData(), document);
  MOZ_ASSERT_IF(HasServoData() && !aContext.IsMove(),
                IsInNativeAnonymousSubtree());

  if (!aContext.IsMove()) {
    if (mState.HasState(ElementState::FULLSCREEN)) {
      // The element being removed is an ancestor of the fullscreen element,
      // exit fullscreen state.
      nsContentUtils::ReportToConsole(nsIScriptError::warningFlag, "DOM"_ns,
                                      OwnerDoc(), FluentResourceFile::DOM,
                                      "dom-fullscreen-element-removed"_ns);
      // Fully exit fullscreen.
      Document::ExitFullscreenInDocTree(OwnerDoc());
    }
    if (document) {
      ClearServoData(document);
    }
    if (auto* data = GetAnimationData()) {
      // Ensure that CSS transitions don't continue on an element at a
      // different place in the tree (even if reinserted before next
      // animation refresh).
      //
      // We need to delete the properties while we're still in document
      // (if we were in document) so that they can look up the
      // PendingAnimationTracker on the document and remove their animations,
      // and so they can find their pres context for dispatching cancel events.
      //
      // FIXME(bug 522599): Need a test for this.
      // FIXME(emilio): Why not clearing the effect set as well?
      data->ClearAllAnimationCollections();
    }
    if (auto* slots = GetExistingExtendedDOMSlots()) {
      slots->mSavedScrollState = nullptr;
    }
  }

  if (nullParent) {
    if (GetParent()) {
      RefPtr<nsINode> p;
      p.swap(mParent);
    } else {
      mParent = nullptr;
    }
    SetParentIsContent(false);
  }

#ifdef DEBUG
  // If we can get access to the PresContext, then we sanity-check that
  // we're not leaving behind a pointer to ourselves as the PresContext's
  // cached provider of the viewport's scrollbar styles.
  if (document) {
    nsPresContext* presContext = document->GetPresContext();
    if (presContext) {
      MOZ_ASSERT(this != presContext->GetViewportScrollStylesOverrideElement(),
                 "Leaving behind a raw pointer to this element (as having "
                 "propagated scrollbar styles) - that's dangerous...");
    }
  }

#  ifdef ACCESSIBILITY
  MOZ_ASSERT(!GetAccService() || !GetAccService()->HasAccessible(this),
             "An accessible for this element still exists!");
#  endif
#endif

  ClearInDocument();
  SetIsConnected(false);
  ClearElementTranslatedFromPrototype();

  if (nullParent || !mParent->IsInShadowTree()) {
    UnsetFlags(NODE_IS_IN_SHADOW_TREE);
  }

  SetSubtreeRootPointer(nullParent ? this : mParent->SubtreeRoot());

  if (document) {
    // Disconnected must be enqueued whenever a connected custom element becomes
    // disconnected.
    if (CustomElementData* data = GetCustomElementData()) {
      if (data->mState == CustomElementData::State::eCustom) {
        if (!aContext.IsMove()) {
          nsContentUtils::EnqueueLifecycleCallback(
              ElementCallbackType::eDisconnected, this, {});
        }
      } else {
        // Remove an unresolved custom element that is a candidate for upgrade
        // when a custom element is disconnected.
        nsContentUtils::UnregisterUnresolvedElement(this);
      }
    }

    if (IsPendingMappedAttributeEvaluation()) {
      document->UnscheduleForPresAttrEvaluation(this);
    }

    if (HasLastRememberedBSize() || HasLastRememberedISize()) {
      // Make sure the element is observed so that remembered sizes are kept
      // until the next time "ResizeObserver events are determined and
      // delivered". See "Disconnected element" tests from
      // css/css-sizing/contain-intrinsic-size/auto-006.html
      document->ObserveForLastRememberedSize(*this);
    }
  }

  // This has to be here, rather than in nsGenericHTMLElement::UnbindFromTree,
  //  because it has to happen after unsetting the parent pointer, but before
  //  recursively unbinding the kids.
  ResetDir(this);

  for (nsIContent* child = GetFirstChild(); child;
       child = child->GetNextSibling()) {
    child->UnbindFromTree(aContext);
  }

  MutationObservers::NotifyParentChainChanged(this);

  // Unbind children of shadow root.
  if (ShadowRoot* shadowRoot = GetShadowRoot()) {
    shadowRoot->Unbind();
  }

  MOZ_ASSERT_IF(!aContext.IsMove(),
                !HasAnyOfStyleFlags(kAllServoDescendantBits));
  MOZ_ASSERT_IF(!aContext.IsMove(),
                !document || document->GetServoRestyleRoot() != this);
  MOZ_DIAGNOSTIC_ASSERT(!mPrimaryFrame);
}

UniquePtr<SMILAttr> Element::GetAnimatedAttr(int32_t aNamespaceID,
                                             nsAtom* aName) {
  return nullptr;
}

nsDOMCSSAttributeDeclaration* Element::SMILOverrideStyle() {
  Element::nsExtendedDOMSlots* slots = ExtendedDOMSlots();

  if (!slots->mSMILOverrideStyle) {
    slots->mSMILOverrideStyle = new nsDOMCSSAttributeDeclaration(this, true);
  }

  return slots->mSMILOverrideStyle;
}

StyleLockedDeclarationBlock* Element::GetSMILOverrideStyleDeclaration() {
  Element::nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots();
  return slots ? slots->mSMILOverrideStyleDeclaration.get() : nullptr;
}

void Element::SetSMILOverrideStyleDeclaration(
    StyleLockedDeclarationBlock& aDeclaration) {
  ExtendedDOMSlots()->mSMILOverrideStyleDeclaration = &aDeclaration;

  // Only need to request a restyle if we're in a document.  (We might not
  // be in a document, if we're clearing animation effects on a target node
  // that's been detached since the previous animation sample.)
  if (Document* doc = GetComposedDoc()) {
    if (PresShell* presShell = doc->GetPresShell()) {
      presShell->RestyleForAnimation(this, RestyleHint::RESTYLE_SMIL);
    }
  }
}

bool Element::IsLabelable() const { return false; }

bool Element::IsInteractiveHTMLContent() const { return false; }

StyleLockedDeclarationBlock* Element::GetInlineStyleDeclaration() const {
  if (!MayHaveStyle()) {
    return nullptr;
  }
  const nsAttrValue* attrVal = mAttrs.GetAttr(nsGkAtoms::style);
  if (!attrVal || attrVal->Type() != nsAttrValue::eCSSDeclaration) {
    return nullptr;
  }
  return attrVal->GetCSSDeclarationValue()->Raw();
}

void Element::InlineStyleDeclarationWillChange(MutationClosureData& aData) {
  MOZ_ASSERT_UNREACHABLE("Element::InlineStyleDeclarationWillChange");
}

nsresult Element::SetInlineStyleDeclaration(StyleLockedDeclarationBlock&,
                                            MutationClosureData& aData) {
  MOZ_ASSERT_UNREACHABLE("Element::SetInlineStyleDeclaration");
  return NS_ERROR_NOT_IMPLEMENTED;
}

bool Element::IsNoNamespaceAttrMapped(const nsAtom* aAttribute) const {
  return false;
}

nsMapRuleToAttributesFunc Element::GetAttributeMappingFunction() const {
  return &MapXmlLangAttrInto;
}

void Element::MapXmlLangAttrInto(mozilla::MappedDeclarationsBuilder& aBuilder) {
  const auto* value = aBuilder.GetAttr(kNameSpaceID_XML, nsGkAtoms::lang);
  if (!value) {
    return;
  }
  MOZ_ASSERT(value->Type() == nsAttrValue::eAtom);
  // We set it unconditionally, if xml:lang and lang are both specified, this
  // one wins, and is the caller's responsibility to call this last.
  aBuilder.SetIdentAtomValue(eCSSProperty__x_lang, value->GetAtomValue());
}

nsChangeHint Element::GetAttributeChangeHint(const nsAtom* aAttribute,
                                             AttrModType) const {
  return nsChangeHint(0);
}

void Element::DoScheduleForPresAttrEvaluation() {
  MOZ_ASSERT(IsPendingMappedAttributeEvaluation());
  MOZ_ASSERT(IsInComposedDoc());
  OwnerDoc()->ScheduleForPresAttrEvaluation(this);
}

void Element::SetMappedDeclarationBlock(
    already_AddRefed<StyleLockedDeclarationBlock> aDeclarations) {
  MOZ_ASSERT(IsPendingMappedAttributeEvaluation());
  mAttrs.SetMappedDeclarationBlock(std::move(aDeclarations));
  MOZ_ASSERT(!IsPendingMappedAttributeEvaluation());
}

bool Element::FindAttributeDependence(const nsAtom* aAttribute,
                                      const MappedAttributeEntry* const aMaps[],
                                      uint32_t aMapCount) {
  MOZ_ASSERT(aAttribute);
  if (!aAttribute->IsStatic()) {
    return false;
  }
  for (uint32_t mapindex = 0; mapindex < aMapCount; ++mapindex) {
    for (const MappedAttributeEntry* map = aMaps[mapindex]; map->attribute;
         ++map) {
      if (aAttribute == map->attribute) {
        return true;
      }
    }
  }

  return false;
}

already_AddRefed<mozilla::dom::NodeInfo> Element::GetExistingAttrNameFromQName(
    const nsAString& aStr) const {
  const nsAttrName* name = InternalGetAttrNameFromQName(aStr);
  if (!name) {
    return nullptr;
  }

  RefPtr<mozilla::dom::NodeInfo> nodeInfo;
  if (name->IsAtom()) {
    nodeInfo = NodeInfoManager()->GetNodeInfo(
        name->Atom(), nullptr, kNameSpaceID_None, ATTRIBUTE_NODE);
  } else {
    nodeInfo = name->NodeInfo();
  }

  return nodeInfo.forget();
}

// static
bool Element::ShouldBlur(nsIContent* aContent) {
  // Determine if the current element is focused, if it is not focused
  // then we should not try to blur
  Document* document = aContent->GetComposedDoc();
  if (!document) return false;

  nsCOMPtr<nsPIDOMWindowOuter> window = document->GetWindow();
  if (!window) return false;

  nsCOMPtr<nsPIDOMWindowOuter> focusedFrame;
  nsIContent* contentToBlur = nsFocusManager::GetFocusedDescendant(
      window, nsFocusManager::eOnlyCurrentWindow, getter_AddRefs(focusedFrame));

  if (!contentToBlur) {
    return false;
  }

  if (contentToBlur == aContent) {
    return true;
  }

  ShadowRoot* root = aContent->GetShadowRoot();
  if (root && root->DelegatesFocus() &&
      contentToBlur->IsShadowIncludingInclusiveDescendantOf(root)) {
    return true;
  }
  return false;
}

/* static */
nsresult Element::DispatchEvent(nsPresContext* aPresContext,
                                WidgetEvent* aEvent, nsIContent* aTarget,
                                bool aFullDispatch, nsEventStatus* aStatus) {
  MOZ_ASSERT(aTarget, "Must have target");
  MOZ_ASSERT(aEvent, "Must have source event");
  MOZ_ASSERT(aStatus, "Null out param?");

  if (!aPresContext) {
    return NS_OK;
  }

  RefPtr<PresShell> presShell = aPresContext->GetPresShell();
  if (!presShell) {
    return NS_OK;
  }

  if (aFullDispatch) {
    return presShell->HandleEventWithTarget(aEvent, nullptr, aTarget, aStatus);
  }

  return presShell->HandleDOMEventWithTarget(aTarget, aEvent, aStatus);
}

/* static */
nsresult Element::DispatchClickEvent(nsPresContext* aPresContext,
                                     WidgetInputEvent* aSourceEvent,
                                     nsIContent* aTarget, bool aFullDispatch,
                                     const EventFlags* aExtraEventFlags,
                                     nsEventStatus* aStatus) {
  MOZ_ASSERT(aTarget, "Must have target");
  MOZ_ASSERT(aSourceEvent, "Must have source event");
  MOZ_ASSERT(aStatus, "Null out param?");

  WidgetPointerEvent event(aSourceEvent->IsTrusted(), ePointerClick,
                           aSourceEvent->mWidget);
  event.mRefPoint = aSourceEvent->mRefPoint;
  uint32_t clickCount = 1;
  float pressure = 0;
  uint32_t pointerId = 0;  // Use the default value here.
  uint16_t inputSource = 0;
  WidgetMouseEvent* sourceMouseEvent = aSourceEvent->AsMouseEvent();
  if (sourceMouseEvent) {
    clickCount = sourceMouseEvent->mClickCount;
    pressure = sourceMouseEvent->mPressure;
    pointerId = sourceMouseEvent->pointerId;
    inputSource = sourceMouseEvent->mInputSource;
  } else if (aSourceEvent->mClass == eKeyboardEventClass) {
    event.mFlags.mIsPositionless = true;
    inputSource = MouseEvent_Binding::MOZ_SOURCE_KEYBOARD;
    // pointerId definition in Pointer Events:
    // > The pointerId value of -1 MUST be reserved and used to indicate events
    // > that were generated by something other than a pointing device.
    pointerId = -1;
  }
  event.mPressure = pressure;
  event.mClickCount = clickCount;
  event.pointerId = pointerId;
  event.mInputSource = inputSource;
  event.mModifiers = aSourceEvent->mModifiers;
  if (aExtraEventFlags) {
    // Be careful not to overwrite existing flags!
    event.mFlags.Union(*aExtraEventFlags);
  }

  return DispatchEvent(aPresContext, &event, aTarget, aFullDispatch, aStatus);
}

//----------------------------------------------------------------------
nsresult Element::LeaveLink(nsPresContext* aPresContext) {
  if (!aPresContext || !aPresContext->Document()->LinkHandlingEnabled()) {
    return NS_OK;
  }
  nsIDocShell* shell = aPresContext->Document()->GetDocShell();
  if (!shell) {
    return NS_OK;
  }
  aPresContext->EventStateManager()->SetLinkOverFrame(nullptr);
  return nsDocShell::Cast(shell)->OnLeaveLink();
}

void Element::SetEventHandler(nsAtom* aEventName, const nsAString& aValue) {
  Document* ownerDoc = OwnerDoc();
  if (ownerDoc->IsLoadedAsData()) {
    // Make this a no-op rather than throwing an error to avoid
    // the error causing problems setting the attribute.
    return;
  }

  MOZ_ASSERT(aEventName, "Must have event name!");
  EventListenerManager* manager = GetEventListenerManagerForAttr(aEventName);
  if (!manager) {
    return;
  }

  manager->SetEventHandler(aEventName, aValue,
                           !nsContentUtils::IsChromeDoc(ownerDoc), this);
}

//----------------------------------------------------------------------

const nsAttrName* Element::InternalGetAttrNameFromQName(
    const nsAString& aStr, nsAutoString* aNameToUse,
    RefPtr<nsAtom>* aOutAtom) const {
  MOZ_ASSERT(!aNameToUse || aNameToUse->IsEmpty());
  const nsAttrName* val = nullptr;
  if (IsHTMLElement() && IsInHTMLDocument()) {
    nsAutoString lower;
    nsAutoString& outStr = aNameToUse ? *aNameToUse : lower;
    nsContentUtils::ASCIIToLower(aStr, outStr);
    val = mAttrs.GetExistingAttrNameFromQName(outStr, aOutAtom);
    if (val) {
      outStr.Truncate();
    }
  } else {
    val = mAttrs.GetExistingAttrNameFromQName(aStr, aOutAtom);
    if (!val && aNameToUse) {
      *aNameToUse = aStr;
    }
  }

  return val;
}

bool Element::MaybeCheckSameAttrVal(int32_t aNamespaceID, const nsAtom* aName,
                                    const nsAtom* aPrefix,
                                    const nsAttrValueOrString& aValue,
                                    bool aNotify, nsAttrValue& aOldValue,
                                    AttrModType* aModType, bool* aOldValueSet) {
  bool modification = false;
  *aOldValueSet = false;

  // If we have no listeners and aNotify is false, we are almost certainly
  // coming from the content sink and will almost certainly have no previous
  // value.  Even if we do, setting the value is cheap when we don't plan to
  // notify.  The check for aNotify here is an optimization.
  if (aNotify) {
    BorrowedAttrInfo info(GetAttrInfo(aNamespaceID, aName));
    if (info.mValue) {
      bool valueMatches = aValue.EqualsAsStrings(*info.mValue);
      if (valueMatches && aPrefix == info.mName->GetPrefix()) {
        return true;
      }
      // Only custom elements need an old-value snapshot for attribute
      // callbacks.
      if (GetCustomElementData()) {
        // Need to store the old value.
        //
        // If the current attribute value contains a pointer to some other data
        // structure that gets updated in the process of setting the attribute
        // we'll no longer have the old value of the attribute. Therefore, we
        // should serialize the attribute value now to keep a snapshot.
        aOldValue.SetToSerialized(*info.mValue);
        *aOldValueSet = true;
      }
      modification = true;
    }
  }
  *aModType = modification ? AttrModType::Modification : AttrModType::Addition;
  return false;
}

bool Element::OnlyNotifySameValueSet(int32_t aNamespaceID, nsAtom* aName,
                                     nsAtom* aPrefix,
                                     const nsAttrValueOrString& aValue,
                                     bool aNotify, nsAttrValue& aOldValue,
                                     AttrModType* aModType,
                                     bool* aOldValueSet) {
  if (!MaybeCheckSameAttrVal(aNamespaceID, aName, aPrefix, aValue, aNotify,
                             aOldValue, aModType, aOldValueSet)) {
    return false;
  }

  nsAutoScriptBlocker scriptBlocker;
  OnAttrSetButNotChanged(aNamespaceID, aName, aValue, aNotify);
  MutationObservers::NotifyAttributeSetToCurrentValue(this, aNamespaceID,
                                                      aName);
  return true;
}

nsresult Element::SetClassAttrFromParser(nsAtom* aValue) {
  // Keep this in sync with SetAttr and SetParsedAttr below.

  nsAttrValue value;
  value.ParseAtomArray(aValue);

  mozAutoDocUpdate updateBatch(GetComposedDoc(), false);

  // In principle, BeforeSetAttr should be called here if a node type
  // existed that wanted to do something special for class, but there
  // is no such node type, so calling SetMayHaveClass() directly.
  SetMayHaveClass();

  return SetAttrAndNotify(kNameSpaceID_None, nsGkAtoms::_class,
                          nullptr,  // prefix
                          nullptr,  // old value
                          value, nullptr, AttrModType::Addition,
                          false,  // notify
                          kCallAfterSetAttr, updateBatch, IsKnownNewAttr::Yes);
}

nsresult Element::SetAttr(int32_t aNamespaceID, nsAtom* aName, nsAtom* aPrefix,
                          const nsAString& aValue,
                          nsIPrincipal* aSubjectPrincipal, bool aNotify,
                          IsKnownNewAttr aIsKnownNew) {
  // Keep this in sync with SetParsedAttr below and SetSingleClassFromParser
  // above.
  const nsAttrValueOrString valueForComparison(aValue);
  return SetAttrInternal(
      aNamespaceID, aName, aPrefix, valueForComparison, aSubjectPrincipal,
      aNotify,
      [&](nsAttrValue& attrValue) {
        if (!aName->IsStatic() ||
            !ParseAttribute(aNamespaceID, aName, aValue, aSubjectPrincipal,
                            attrValue)) {
          attrValue.SetTo(aValue);
        }
      },
      aIsKnownNew);
}

nsresult Element::SetAndSwapAttr(nsAtom* aLocalName, nsAttrValue& aValue,
                                 bool* aHadValue, IsKnownNewAttr aIsKnownNew) {
  MOZ_TRY(mAttrs.SetAndSwapAttr(aLocalName, aValue, aHadValue, aIsKnownNew));

  if (*aHadValue && aLocalName != nsGkAtoms::_class) {
    return NS_OK;
  }
  const uint64_t oldBloom = mAttrs.GetSubtreeBloomFilter();
  if (aLocalName == nsGkAtoms::_class) {
    UpdateSubtreeBloomFilterForClass(GetClasses());
  }
  if (!*aHadValue) {
    UpdateSubtreeBloomFilterForAttribute(aLocalName);
  }
  if (oldBloom != mAttrs.GetSubtreeBloomFilter()) {
    PropagateBloomFilterToParents();
  }

  return NS_OK;
}

nsresult Element::SetAndSwapAttr(mozilla::dom::NodeInfo* aName,
                                 nsAttrValue& aValue, bool* aHadValue,
                                 IsKnownNewAttr aIsKnownNew) {
  // Only update bloom filter for null-namespace attributes, since the
  // querySelector bloom filter optimization only applies to those.
  if (aName->NamespaceEquals(kNameSpaceID_None)) {
    return SetAndSwapAttr(aName->NameAtom(), aValue, aHadValue, aIsKnownNew);
  }
  return mAttrs.SetAndSwapAttr(aName, aValue, aHadValue, aIsKnownNew);
}

nsresult Element::SetAttr(int32_t aNamespaceID, nsAtom* aName, nsAtom* aPrefix,
                          nsAtom* aValue, nsIPrincipal* aSubjectPrincipal,
                          bool aNotify, IsKnownNewAttr aIsKnownNew) {
  // Keep this in sync with SetParsedAttr below and SetSingleClassFromParser
  // above.
  const nsDependentAtomString valueString(aValue);
  const nsAttrValueOrString valueForComparison(valueString);
  return SetAttrInternal(
      aNamespaceID, aName, aPrefix, valueForComparison, aSubjectPrincipal,
      aNotify,
      [&](nsAttrValue& attrValue) {
        if (!aName->IsStatic() ||
            !ParseAttribute(aNamespaceID, aName, valueString, aSubjectPrincipal,
                            attrValue)) {
          attrValue.SetTo(aValue);
        }
      },
      aIsKnownNew);
}

template <typename ParseFunc>
nsresult Element::SetAttrInternal(int32_t aNamespaceID, nsAtom* aName,
                                  nsAtom* aPrefix,
                                  const nsAttrValueOrString& aValue,
                                  nsIPrincipal* aSubjectPrincipal, bool aNotify,
                                  ParseFunc&& aParseFn,
                                  IsKnownNewAttr aIsKnownNew) {
  NS_ENSURE_ARG_POINTER(aName);
  NS_ASSERTION(aNamespaceID != kNameSpaceID_Unknown,
               "Don't call SetAttr with unknown namespace");

  AttrModType modType{0};  // NOTE: Initialized with invalid value.
  nsAttrValue oldValue;
  bool oldValueSet = false;

  if (aIsKnownNew == IsKnownNewAttr::Yes) {
    MOZ_ASSERT(mAttrs.IndexOfAttr(aName, aNamespaceID) == -1,
               "Caller asserted attribute is new but it already exists");
    modType = AttrModType::Addition;
  } else if (OnlyNotifySameValueSet(aNamespaceID, aName, aPrefix, aValue,
                                    aNotify, oldValue, &modType,
                                    &oldValueSet)) {
    return NS_OK;
  }

  // Hold a script blocker while calling ParseAttribute since that can call out
  // to id-observers
  mozAutoDocUpdate updateBatch(GetComposedDoc(), aNotify);

  if (aNotify) {
    MutationObservers::NotifyAttributeWillChange(this, aNamespaceID, aName,
                                                 modType);
  }

  nsAttrValue attrValue;
  aParseFn(attrValue);

  if (aName->IsStatic()) {
    BeforeSetAttr(aNamespaceID, aName, &attrValue, aNotify);
  }

  return SetAttrAndNotify(aNamespaceID, aName, aPrefix,
                          oldValueSet ? &oldValue : nullptr, attrValue,
                          aSubjectPrincipal, modType, aNotify,
                          kCallAfterSetAttr, updateBatch, aIsKnownNew);
}

nsresult Element::SetParsedAttr(int32_t aNamespaceID, nsAtom* aName,
                                nsAtom* aPrefix, nsAttrValue& aParsedValue,
                                bool aNotify, IsKnownNewAttr aIsKnownNew) {
  // Keep this in sync with SetAttr and SetSingleClassFromParser above

  NS_ENSURE_ARG_POINTER(aName);
  NS_ASSERTION(aNamespaceID != kNameSpaceID_Unknown,
               "Don't call SetAttr with unknown namespace");

  AttrModType modType{0};  // NOTE: Initialized with invalid value.
  nsAttrValue oldValue;
  bool oldValueSet = false;

  if (aIsKnownNew == IsKnownNewAttr::Yes) {
    MOZ_ASSERT(mAttrs.IndexOfAttr(aName, aNamespaceID) == -1,
               "Caller asserted attribute is new but it already exists");
    modType = AttrModType::Addition;
  } else {
    const nsAttrValueOrString value(aParsedValue);
    if (OnlyNotifySameValueSet(aNamespaceID, aName, aPrefix, value, aNotify,
                               oldValue, &modType, &oldValueSet)) {
      return NS_OK;
    }
  }

  mozAutoDocUpdate updateBatch(GetComposedDoc(), aNotify);

  if (aNotify) {
    MutationObservers::NotifyAttributeWillChange(this, aNamespaceID, aName,
                                                 modType);
  }

  if (aName->IsStatic()) {
    BeforeSetAttr(aNamespaceID, aName, &aParsedValue, aNotify);
  }

  return SetAttrAndNotify(aNamespaceID, aName, aPrefix,
                          oldValueSet ? &oldValue : nullptr, aParsedValue,
                          nullptr, modType, aNotify, kCallAfterSetAttr,
                          updateBatch, aIsKnownNew);
}

static MOZ_ALWAYS_INLINE void SetLifecycleCallbackNamespaceURI(
    LifecycleCallbackArgs& aArgs, int32_t aNamespaceID) {
  if (aNamespaceID == kNameSpaceID_None) {
    aArgs.mNamespaceURI = VoidString();
    return;
  }
  nsNameSpaceManager::GetInstance()->GetNameSpaceURI(aNamespaceID,
                                                     aArgs.mNamespaceURI);
  if (aArgs.mNamespaceURI.IsEmpty()) {
    aArgs.mNamespaceURI.SetIsVoid(true);
  }
}

nsresult Element::SetNoNameSpaceAttrOnNewlyCreatedElement(
    already_AddRefed<nsAtom> aName, nsHtml5String& aValue,
    bool& aIsPendingMappedAttributeEvaluation,
    const nsAutoScriptBlocker& aGuard) {
  MOZ_ASSERT(aValue);
  MOZ_ASSERT(IsHTMLElement());
  MOZ_ASSERT(!GetParentNode());
  RefPtr<nsAtom> nameRef = aName;
  MOZ_ASSERT(nameRef);
  // This method is guaranteed not to cause a deletion of the atom that
  // `aName` refers to, but we need the pointer after we make `nameRef`
  // forget its pointee.
  nsAtom* namePtr = nameRef.get();
  // Update batch for `id` not necessary, since we aren't in the tree, yet.
  // `PreIdMaybeChange` unnecessary, since we can't be removing a pre-existing
  // id. No mutation guard, since we're not in the tree, yet. No check for
  // custom element data, since this method is valid only for non-custom
  // elements. No actual bookkeeping for old value, since we are only setting
  // new, non-duplicate attributes.
  nsAttrValue value;

  // The HTML parser knows (by the Java to C++ translation looking at
  // AtomAttributes.h) which attributes (by attribute name; not by
  // element-attribute combination) on HTML elements are represented in
  // nsAttrValue as either plain atom or atom array. This code trusts
  // that `aValue.IsAtom()` is true for such attributes when they have
  // a non-empty value. `nsHtml5String` represents the empty string
  // distinctly from either atom-typed non-empty value or
  // StringBuffer-typed non-empty value, so if both the non-empty value
  // and the empty value require special handling, such as in the case
  // of `contenteditable`, we need to handle the attribute separately
  // in the non-empty-value atom case and in the empty-value case.
  // In other cases, such as the `id` attribute, this code makes use
  // of the empty vs. non-empty split, since the `id` attribute needs
  // a flag to be set only in the non-empty case.
  //
  // While all atom and atom array attribute values arrive as atoms
  // here, the reverse is not true for all attribute values that
  // primarily expect `StringBuffer`: Single-ASCII-digit values
  // arrive as atoms regardless of attribute name. Also, when an
  // atom-typed attribute is not applicable to all elements, it
  // still arrives as an atom for elements for which it's a random
  // unknown attribute. In practice, our attribute code is tolerant
  // of storing an atom for attributes whose value type isn't more
  // specific than a generic string, so this works out.
  //
  // Other attribute types, enum, integer, etc. need to be parsed
  // using `ParseAttribute()` regardless of which `nsHtml5String`
  // representation the value arrives as.
  //
  // Transferring enum attributes as atoms from the HTML parser
  // to this method is left as a follow-up optimization. See
  // https://bugzilla.mozilla.org/show_bug.cgi?id=2043161 .

  if (aValue.IsAtom()) {
    if (NS_IS_ATOM_ARRAY_ATTRIBUTE(namePtr) ||
        NS_IS_ATOM_ARRAY_ATTRIBUTE_HTML(namePtr) ||
        (namePtr == nsGkAtoms::_for && IsHTMLElement(nsGkAtoms::output))) {
      value.ParseAtomArray(aValue.AsAtom());
      if (namePtr == nsGkAtoms::_class) {
        SetMayHaveClass();
        UpdateSubtreeBloomFilterForClass(&value);
      }
    } else {
      RefPtr<nsAtom> valueAtom = aValue.ForgetAtom();
      if (namePtr == nsGkAtoms::contenteditable) {
        // See below for the empty-value case.
        // Splitting this like this is a micro optimization to avoid the check
        // for non-parsed string attributes.
        SetMayHaveContentEditableAttr();
      } else {
        // Single ASCII digits arrive as atoms but may need
        // to be parsed. (In the non-parsed case, it seems
        // fine to store an atom into a generally string-typed
        // attribute.)
        if (valueAtom->GetLength() == 1) {
          // Transporting single ASCII digits as atoms was originally
          // motivated by the data-priority attribute in Speedometer 3.1.
          // Since data-priority is a data-* attribute, we know that
          // `ParseAttribute` is not going to do anything interesting.
          if (namePtr != nsGkAtoms::data_priority) {
            // Assign pointer to intermediate to work around 32-bit Windows.
            const char16_t* strPtr = valueAtom->GetUTF16String();
            char16_t c = *strPtr;
            if (c >= u'0' && c <= u'9') {
              // See https://bugzilla.mozilla.org/show_bug.cgi?id=2043161 about
              // possibly introducing a `ParseAttribute` overload for taking
              // value as atom.
              if (namePtr->IsStatic() &&
                  ParseAttribute(kNameSpaceID_None, namePtr,
                                 nsDependentAtomString(valueAtom), nullptr,
                                 value)) {
                valueAtom = nullptr;
              } else if (namePtr == nsGkAtoms::selected &&
                         IsHTMLElement(nsGkAtoms::option)) {
                // This handles the case where the attribute value is
                // transferred as an atom. See also below!
                // This split is a micro optimization to avoid the check for
                // other atom attributes. Keep in sync with
                // HTMLOptionElement::BeforeSetAttr!
                SetStates(ElementState::CHECKED, true, false);
              }
            }
          }
        } else {
          MOZ_ASSERT(NS_IS_ATOM_ATTRIBUTE(namePtr) ||
                     NS_IS_ATOM_ATTRIBUTE_HTML(namePtr));
        }
      }
      if (valueAtom) {
        value.SetToAssumeUnset(valueAtom.forget());
      }  // else `ParseAttribute` already set `value` above.
    }
  } else {
    if (namePtr == nsGkAtoms::style) {
      SetMayHaveStyle();
      // TODO: Should we try to call the right overload
      // directly instead of going through a bunch of useless dispatch
      // below?
      // Note that a single-digit value isn't a useful style,
      // so we don't bother mirroring this check for the case where
      // single ASCII digit travels as an atom.
    }
    nsString str;          // Deliberately not Auto
    aValue.ToString(str);  // Deliberately not move
    if (!namePtr->IsStatic() ||
        !ParseAttribute(kNameSpaceID_None, namePtr, str, nullptr, value)) {
      if (aValue.IsStringBuffer()) {
        MOZ_ASSERT(!(NS_IS_ATOM_ARRAY_ATTRIBUTE(namePtr) ||
                     NS_IS_ATOM_ARRAY_ATTRIBUTE_HTML(namePtr) ||
                     NS_IS_ATOM_ATTRIBUTE(namePtr) ||
                     NS_IS_ATOM_ATTRIBUTE_HTML(namePtr)));
        value.SetToAssumeUnset(aValue.ForgetStringBuffer());
      }  // else empty string for string-typed attribute
      if (namePtr == nsGkAtoms::selected && IsHTMLElement(nsGkAtoms::option)) {
        // This handles the non-atom case. See above for the atom case for
        // single digits! This split is a micro optimization to avoid the check
        // for other atom attributes in the general case. Keep in sync with
        // HTMLOptionElement::BeforeSetAttr!
        SetStates(ElementState::CHECKED, true, false);
      }
    } else if (namePtr == nsGkAtoms::contenteditable) {
      // The empty-value case for contenteditable. See above for the atom case.
      // Splitting this like this is a micro optimization to avoid the check
      // for non-parsed string attributes.
      SetMayHaveContentEditableAttr();
    }
  }

  // No call to `BeforeSetAttr`, since it deals with attribute _changes_,
  // except for setting the flags for `contenteditable`, `style`, and `selected`
  // on `option`.

  const nsAttrValue* valuePtr =
      mAttrs.AddNewAttributeAssumeAvailableSlot(nameRef, value);
  UpdateSubtreeBloomFilterForAttribute(namePtr);
  if (!aIsPendingMappedAttributeEvaluation &&
      IsNoNamespaceAttrMapped(namePtr)) {
    aIsPendingMappedAttributeEvaluation = true;
    mAttrs.InfallibleMarkAsPendingPresAttributeEvaluation();
    // Not calling `Document::ScheduleForPresAttrEvaluation` since not in doc.
  }

  // No `dir` handling, because the element has neither ancestors nor
  // descendants, yet. Except we might need to invalidate DefinitelyLTR.
  if (namePtr == nsGkAtoms::dir) {
    MaybeSetDocNeedsDirHandling(this, valuePtr);
  }

  // No check for `HasElementCreatedFromPrototypeAndHasUnmodifiedL10n()`, since
  // we only call this from the HTML parser and not from the prototype content
  // sink.

  if (namePtr->IsStatic()) {
    AfterSetAttr(kNameSpaceID_None, namePtr, valuePtr, nullptr, nullptr, false);
  }

  // No `dir` handling; see above.
  // No notification.
  return NS_OK;
}

nsresult Element::SetAttrAndNotify(
    int32_t aNamespaceID, nsAtom* aName, nsAtom* aPrefix,
    const nsAttrValue* aOldValue, nsAttrValue& aParsedValue,
    nsIPrincipal* aSubjectPrincipal, AttrModType aModType, bool aNotify,
    bool aCallAfterSetAttr, const mozAutoDocUpdate& aGuard,
    IsKnownNewAttr aIsKnownNew) {
  // NOTE: Please keep changes to this method in sync with
  // `SetNoNameSpaceAttrOnNewlyCreatedElement`!
  nsMutationGuard::DidMutate();

  // Copy aParsedValue for later use since it will be lost when we call
  // SetAndSwapAttr below
  const bool callAfterSetAttr = aCallAfterSetAttr && aName->IsStatic();
  nsAttrValue valueForAfterSetAttr;
  if (callAfterSetAttr || GetCustomElementData()) {
    valueForAfterSetAttr.SetTo(aParsedValue);
  }

  bool hadValidDir = false;
  bool hadDirAuto = false;
  bool oldValueSet;

  if (aNamespaceID == kNameSpaceID_None) {
    if (aName == nsGkAtoms::dir) {
      hadValidDir = HasValidDir() || IsHTMLElement(nsGkAtoms::bdi);
      hadDirAuto = HasDirAuto();  // already takes bdi into account
    }
    MOZ_TRY(SetAndSwapAttr(aName, aParsedValue, &oldValueSet, aIsKnownNew));
  } else {
    RefPtr<mozilla::dom::NodeInfo> ni = NodeInfoManager()->GetNodeInfo(
        aName, aPrefix, aNamespaceID, ATTRIBUTE_NODE);
    MOZ_TRY(SetAndSwapAttr(ni, aParsedValue, &oldValueSet, aIsKnownNew));
  }

  if (IsAttrMapped(aNamespaceID, aName)) {
    ScheduleForPresAttrEvaluationIfNeeded();
  }

  // If the old value owns its own data, we know it is OK to keep using it.
  // oldValue will be null if there was no previously set value
  const nsAttrValue* oldValue;
  if (aParsedValue.StoresOwnData()) {
    if (oldValueSet) {
      oldValue = &aParsedValue;
    } else {
      oldValue = nullptr;
    }
  } else {
    // No need to conditionally assign null here. If there was no previously
    // set value for the attribute, aOldValue will already be null.
    oldValue = aOldValue;
  }

  const CustomElementData* data = GetCustomElementData();
  if (data && data->mState == CustomElementData::State::eCustom) {
    CustomElementDefinition* definition = data->GetCustomElementDefinition();
    MOZ_ASSERT(definition, "Should have a valid CustomElementDefinition");

    if (definition->IsInObservedAttributeList(aName)) {
      LifecycleCallbackArgs args;
      args.mName = aName;
      if (aModType == AttrModType::Addition) {
        args.mOldValue = VoidString();
      } else {
        if (oldValue) {
          oldValue->ToString(args.mOldValue);
        } else {
          // If there is no old value, get the value of the uninitialized
          // attribute that was swapped with aParsedValue.
          aParsedValue.ToString(args.mOldValue);
        }
      }
      valueForAfterSetAttr.ToString(args.mNewValue);
      SetLifecycleCallbackNamespaceURI(args, aNamespaceID);

      nsContentUtils::EnqueueLifecycleCallback(
          ElementCallbackType::eAttributeChanged, this, args, definition);
    }
  }

  if (callAfterSetAttr) {
    AfterSetAttr(aNamespaceID, aName, &valueForAfterSetAttr, oldValue,
                 aSubjectPrincipal, aNotify);

    if (aNamespaceID == kNameSpaceID_None && aName == nsGkAtoms::dir) {
      OnSetDirAttr(this, &valueForAfterSetAttr, hadValidDir, hadDirAuto,
                   aNotify);
    }
  }

  if (aNotify) {
    // Don't pass aOldValue to AttributeChanged since it may not be reliable.
    // Callers only compute aOldValue under certain conditions which may not
    // be triggered by all nsIMutationObservers.
    MutationObservers::NotifyAttributeChanged(
        this, aNamespaceID, aName, aModType,
        aParsedValue.StoresOwnData() ? &aParsedValue : nullptr);
  }

  return NS_OK;
}

void Element::ReserveAttributeCount(uint32_t aAttributeCount) {
  if (!mAttrs.GrowTo(aAttributeCount)) {
    MOZ_CRASH("Could not allocate memory for attributes.");
  }
}

bool Element::ParseAttribute(int32_t aNamespaceID, nsAtom* aAttribute,
                             const nsAString& aValue,
                             nsIPrincipal* aMaybeScriptedPrincipal,
                             nsAttrValue& aResult) {
  MOZ_ASSERT(aAttribute->IsStatic());
  if (aAttribute == nsGkAtoms::lang) {
    aResult.ParseAtom(aValue);
    return true;
  }

  if (aNamespaceID == kNameSpaceID_None) {
    if (NS_IS_ATOM_ARRAY_ATTRIBUTE(aAttribute)) {
      aResult.ParseAtomArray(aValue);
      return true;
    }

    if (aAttribute == nsGkAtoms::exportparts) {
      aResult.ParsePartMapping(aValue);
      return true;
    }

    if (aAttribute == nsGkAtoms::form || aAttribute == nsGkAtoms::_for ||
        aAttribute == nsGkAtoms::aria_activedescendant) {
      // Strings here are ids, so parse as an atom.
      aResult.ParseAtom(aValue);
      return true;
    }

    if (aAttribute == nsGkAtoms::id) {
      // Store id as an atom.  id="" means that the element has no id,
      // not that it has an empty string as the id.
      if (aValue.IsEmpty()) {
        return false;
      }
      aResult.ParseAtom(aValue);
      return true;
    }
    MOZ_ASSERT(!(NS_IS_ATOM_ATTRIBUTE(aAttribute) ||
                 NS_IS_ATOM_ARRAY_ATTRIBUTE(aAttribute)));
  }
  return false;
}

void Element::BeforeSetAttr(int32_t aNamespaceID, nsAtom* aName,
                            const nsAttrValue* aValue, bool aNotify) {
  MOZ_ASSERT(aName->IsStatic());
  if (aNamespaceID != kNameSpaceID_None) {
    return;
  }
  if (aName == nsGkAtoms::_class && aValue) {
    // Note: This flag is asymmetrical. It is never unset and isn't exact.
    // Note that SetSingleClassFromParser inlines BeforeSetAttr and
    // calls SetMayHaveClass directly. Making a subclass take action
    // on the class attribute in a BeforeSetAttr override would
    // require revising SetSingleClassFromParser.
    SetMayHaveClass();
  }
  if (aName == nsGkAtoms::id) {
    PreIdMaybeChange(aValue);
  }
}

void Element::AfterSetAttr(int32_t aNamespaceID, nsAtom* aName,
                           const nsAttrValue* aValue,
                           const nsAttrValue* aOldValue,
                           nsIPrincipal* aMaybeScriptedPrincipal,
                           bool aNotify) {
  MOZ_ASSERT(aName->IsStatic());
  if (aNamespaceID != kNameSpaceID_None) {
    return;
  }
  if (aName == nsGkAtoms::id) {
    PostIdMaybeChange(aValue);
  } else if (aName == nsGkAtoms::part) {
    bool isPart = !!aValue;
    if (HasPartAttribute() != isPart) {
      SetHasPartAttribute(isPart);
      if (ShadowRoot* shadow = GetContainingShadow()) {
        if (isPart) {
          shadow->PartAdded(*this);
        } else {
          shadow->PartRemoved(*this);
        }
      }
    }
    MOZ_ASSERT(HasPartAttribute() == isPart);
  } else if (aName == nsGkAtoms::slot && GetParent()) {
    if (ShadowRoot* shadow = GetParent()->GetShadowRoot()) {
      shadow->MaybeReassignContent(*this);
    }
  } else if (aName == nsGkAtoms::aria_activedescendant) {
    ClearExplicitlySetAttrElement(aName);
    IDREFAttributeValueChanged(aName, aValue);
  } else if (aName == nsGkAtoms::aria_controls ||
             aName == nsGkAtoms::aria_describedby ||
             aName == nsGkAtoms::aria_details ||
             aName == nsGkAtoms::aria_errormessage ||
             aName == nsGkAtoms::aria_flowto ||
             aName == nsGkAtoms::aria_labelledby ||
             aName == nsGkAtoms::aria_owns) {
    ClearExplicitlySetAttrElements(aName);
  } else if ((aName == nsGkAtoms::datal10nid ||
              aName == nsGkAtoms::datal10nargs) &&
             aNotify) {
    ClearElementTranslatedFromPrototype();
    auto* doc = OwnerDoc();
    if (!doc->mUntranslatedL10nProtoElements.IsEmpty()) [[unlikely]] {
      doc->mUntranslatedL10nProtoElements.Remove(this);
    }
  }
}

void Element::PreIdMaybeChange(const nsAttrValue* aValue) {
  RemoveFromIdTable();
}

void Element::PostIdMaybeChange(const nsAttrValue* aValue) {
  // id="" means that the element has no id, not that it has an empty
  // string as the id.
  if (aValue && !aValue->IsEmptyString()) {
    SetHasID();
    AddToIdTable(aValue->GetAtomValue());
  } else {
    ClearHasID();
  }

  // https://html.spec.whatwg.org/#link-type-expect
  // A changed id can change the target of a rel=expect link. Only an element in
  // the document tree can be a target.
  if (IsInUncomposedDoc() && StaticPrefs::dom_element_blocking_enabled()) {
    OwnerDoc()->ProcessInternalResourceLinks();
  }
}

void Element::OnAttrSetButNotChanged(int32_t aNamespaceID, nsAtom* aName,
                                     const nsAttrValueOrString& aValue,
                                     bool aNotify) {
  const CustomElementData* data = GetCustomElementData();
  if (data && data->mState == CustomElementData::State::eCustom) {
    CustomElementDefinition* definition = data->GetCustomElementDefinition();
    MOZ_ASSERT(definition, "Should have a valid CustomElementDefinition");

    if (definition->IsInObservedAttributeList(aName)) {
      nsAutoString value(aValue.String());
      LifecycleCallbackArgs args;
      args.mName = aName;
      args.mOldValue = value;
      args.mNewValue = std::move(value);
      SetLifecycleCallbackNamespaceURI(args, aNamespaceID);

      nsContentUtils::EnqueueLifecycleCallback(
          ElementCallbackType::eAttributeChanged, this, args, definition);
    }
  }

  if (aNamespaceID == kNameSpaceID_None &&
      aName == nsGkAtoms::aria_activedescendant) {
    ClearExplicitlySetAttrElement(aName);
  }

  if (aNamespaceID == kNameSpaceID_None &&
      (aName == nsGkAtoms::aria_controls ||
       aName == nsGkAtoms::aria_describedby ||
       aName == nsGkAtoms::aria_details ||
       aName == nsGkAtoms::aria_errormessage ||
       aName == nsGkAtoms::aria_flowto || aName == nsGkAtoms::aria_labelledby ||
       aName == nsGkAtoms::aria_owns)) {
    ClearExplicitlySetAttrElements(aName);
  }
}

EventListenerManager* Element::GetEventListenerManagerForAttr(
    nsAtom* aAttrName) {
  return GetOrCreateListenerManager();
}

bool Element::GetAttr(const nsAtom* aName, nsAString& aResult) const {
  const nsAttrValue* val = mAttrs.GetAttr(aName);
  if (!val) {
    aResult.Truncate();
    return false;
  }
  val->ToString(aResult);
  return true;
}

bool Element::GetAttr(int32_t aNameSpaceID, const nsAtom* aName,
                      nsAString& aResult) const {
  const nsAttrValue* val = mAttrs.GetAttr(aName, aNameSpaceID);
  if (!val) {
    aResult.Truncate();
    return false;
  }
  val->ToString(aResult);
  return true;
}

void Element::GetURIAttr(nsAtom* aAttr, nsAtom* aBaseAttr,
                         nsAString& aResult) const {
  nsCOMPtr<nsIURI> uri;
  const nsAttrValue* attr = GetURIAttr(aAttr, aBaseAttr, getter_AddRefs(uri));
  if (!attr) {
    aResult.Truncate();
    return;
  }
  if (!uri) {
    // Just return the attr value
    attr->ToString(aResult);
    return;
  }
  nsAutoCString spec;
  uri->GetSpec(spec);
  CopyUTF8toUTF16(spec, aResult);
}

void Element::GetURIAttr(nsAtom* aAttr, nsAtom* aBaseAttr,
                         nsACString& aResult) const {
  nsCOMPtr<nsIURI> uri;
  const nsAttrValue* attr = GetURIAttr(aAttr, aBaseAttr, getter_AddRefs(uri));
  if (!attr) {
    aResult.Truncate();
    return;
  }
  if (!uri) {
    // Just return the attr value
    nsAutoString value;
    attr->ToString(value);
    CopyUTF16toUTF8(value, aResult);
    return;
  }
  uri->GetSpec(aResult);
}

const nsAttrValue* Element::GetURIAttr(nsAtom* aAttr, nsAtom* aBaseAttr,
                                       nsIURI** aURI) const {
  *aURI = nullptr;

  const nsAttrValue* attr = mAttrs.GetAttr(aAttr);
  if (!attr) {
    return nullptr;
  }

  nsCOMPtr<nsIURI> baseURI = GetBaseURI();
  if (aBaseAttr) {
    nsAutoString baseAttrValue;
    if (GetAttr(aBaseAttr, baseAttrValue)) {
      nsCOMPtr<nsIURI> baseAttrURI;
      nsresult rv = nsContentUtils::NewURIWithDocumentCharset(
          getter_AddRefs(baseAttrURI), baseAttrValue, OwnerDoc(), baseURI);
      if (NS_FAILED(rv)) {
        return attr;
      }
      baseURI.swap(baseAttrURI);
    }
  }

  // Don't care about return value.  If it fails, we still want to
  // return true, and *aURI will be null.
  nsContentUtils::NewURIWithDocumentCharset(
      aURI, nsAttrValueOrString(attr).String(), OwnerDoc(), baseURI);
  return attr;
}

int32_t Element::FindAttrValueIn(int32_t aNameSpaceID, const nsAtom* aName,
                                 AttrArray::AttrValuesArray* aValues,
                                 nsCaseTreatment aCaseSensitive) const {
  return mAttrs.FindAttrValueIn(aNameSpaceID, aName, aValues, aCaseSensitive);
}

nsresult Element::UnsetAttr(int32_t aNameSpaceID, nsAtom* aName, bool aNotify,
                            bool* aHadValue) {
  NS_ASSERTION(nullptr != aName, "must have attribute name");

  int32_t index = mAttrs.IndexOfAttr(aName, aNameSpaceID);
  if (aHadValue) {
    *aHadValue = index >= 0;
  }
  if (index < 0) {
    return NS_OK;
  }

  Document* document = GetComposedDoc();
  mozAutoDocUpdate updateBatch(document, aNotify);

  if (aNotify) {
    MutationObservers::NotifyAttributeWillChange(this, aNameSpaceID, aName,
                                                 AttrModType::Removal);
  }

  if (aName->IsStatic()) {
    BeforeSetAttr(aNameSpaceID, aName, nullptr, aNotify);
  }

  // Clear the attribute out from attribute map.
  nsDOMSlots* slots = GetExistingDOMSlots();
  if (slots && slots->mAttributeMap) {
    slots->mAttributeMap->DropAttribute(aNameSpaceID, aName,
                                        mAttrs.AttrAt(index));
  }

  // The id-handling code, and in the future possibly other code, need to
  // react to unexpected attribute changes.
  nsMutationGuard::DidMutate();

  bool hadValidDir = false;
  bool hadDirAuto = false;

  if (aNameSpaceID == kNameSpaceID_None && aName == nsGkAtoms::dir) {
    hadValidDir = HasValidDir() || IsHTMLElement(nsGkAtoms::bdi);
    hadDirAuto = HasDirAuto();  // already takes bdi into account
  }

  if (IsAttrMapped(aNameSpaceID, aName)) {
    ScheduleForPresAttrEvaluationIfNeeded();
  }

  nsAttrValue oldValue;
  MOZ_TRY(mAttrs.RemoveAttrAt(index, oldValue));

  const CustomElementData* data = GetCustomElementData();
  if (data && data->mState == CustomElementData::State::eCustom) {
    CustomElementDefinition* definition = data->GetCustomElementDefinition();
    MOZ_ASSERT(definition, "Should have a valid CustomElementDefinition");
    if (definition->IsInObservedAttributeList(aName)) {
      LifecycleCallbackArgs args;
      args.mName = aName;
      oldValue.ToString(args.mOldValue);
      args.mNewValue = VoidString();
      SetLifecycleCallbackNamespaceURI(args, aNameSpaceID);
      nsContentUtils::EnqueueLifecycleCallback(
          ElementCallbackType::eAttributeChanged, this, args, definition);
    }
  }

  if (aName->IsStatic()) {
    AfterSetAttr(aNameSpaceID, aName, nullptr, &oldValue, nullptr, aNotify);
  }

  if (aNotify) {
    // We can always pass oldValue here since there is no new value which could
    // have corrupted it.
    MutationObservers::NotifyAttributeChanged(this, aNameSpaceID, aName,
                                              AttrModType::Removal, &oldValue);
  }

  if (aNameSpaceID == kNameSpaceID_None && aName == nsGkAtoms::dir) {
    OnSetDirAttr(this, nullptr, hadValidDir, hadDirAuto, aNotify);
  }

  return NS_OK;
}

void Element::DescribeAttribute(uint32_t index,
                                nsAString& aOutDescription) const {
  // name
  mAttrs.AttrNameAt(index)->GetQualifiedName(aOutDescription);

  // value
  aOutDescription.AppendLiteral("=\"");
  nsAutoString value;
  mAttrs.AttrAt(index)->ToString(value);
  for (uint32_t i = value.Length(); i > 0; --i) {
    if (value[i - 1] == char16_t('"')) value.Insert(char16_t('\\'), i - 1);
  }
  aOutDescription.Append(value);
  aOutDescription.Append('"');
}

#ifdef MOZ_DOM_LIST
void Element::ListAttributes(FILE* out) const {
  uint32_t index, count = mAttrs.AttrCount();
  for (index = 0; index < count; index++) {
    nsAutoString attributeDescription;
    DescribeAttribute(index, attributeDescription);

    fputs(" ", out);
    fputs(NS_LossyConvertUTF16toASCII(attributeDescription).get(), out);
  }
}

void Element::List(FILE* out, int32_t aIndent, const nsCString& aPrefix) const {
  int32_t indent;
  for (indent = aIndent; --indent >= 0;) fputs("  ", out);

  fputs(aPrefix.get(), out);

  fputs(NS_LossyConvertUTF16toASCII(mNodeInfo->QualifiedName()).get(), out);

  fprintf(out, "@%p", (void*)this);

  ListAttributes(out);

  fprintf(out, " state=[%llx]",
          static_cast<unsigned long long>(State().GetInternalValue()));
  fprintf(out, " flags=[%08x]", static_cast<unsigned int>(GetFlags()));
  fprintf(out, " styleflags=[%08x]",
          static_cast<unsigned int>(GetStyleFlags()));
  if (IsClosestCommonInclusiveAncestorForRangeInSelection()) {
    const ClosestCommonInclusiveAncestorSelectionData* data =
        GetExistingClosestCommonInclusiveAncestorSelectionData();
    int32_t count = 0;
    if (data) {
      // Can't use range-based iteration on a const LinkedList, unfortunately.
      for (const AbstractRange* r = data->mRanges.getFirst(); r;
           r = r->getNext()) {
        ++count;
      }
    }
    fprintf(out, " ranges:%d", count);
  }
  fprintf(out, " primaryframe=%p", static_cast<void*>(GetPrimaryFrame()));
  fprintf(out, " refcount=%" PRIuPTR "<", mRefCnt.get());

  nsIContent* child = GetFirstChild();
  if (child) {
    fputs("\n", out);

    for (; child; child = child->GetNextSibling()) {
      child->List(out, aIndent + 1);
    }

    for (indent = aIndent; --indent >= 0;) fputs("  ", out);
  }

  fputs(">\n", out);
}

void Element::DumpContent(FILE* out, int32_t aIndent, bool aDumpAll) const {
  int32_t indent;
  for (indent = aIndent; --indent >= 0;) fputs("  ", out);

  const nsString& buf = mNodeInfo->QualifiedName();
  fputs("<", out);
  fputs(NS_LossyConvertUTF16toASCII(buf).get(), out);

  if (aDumpAll) ListAttributes(out);

  fputs(">", out);

  if (aIndent) fputs("\n", out);

  for (nsIContent* child = GetFirstChild(); child;
       child = child->GetNextSibling()) {
    int32_t indent = aIndent ? aIndent + 1 : 0;
    child->DumpContent(out, indent, aDumpAll);
  }
  for (indent = aIndent; --indent >= 0;) fputs("  ", out);
  fputs("</", out);
  fputs(NS_LossyConvertUTF16toASCII(buf).get(), out);
  fputs(">", out);

  if (aIndent) fputs("\n", out);
}
#endif

void Element::Describe(nsAString& aOutDescription,
                       DescriptionKind aKind) const {
  aOutDescription.Append(mNodeInfo->QualifiedName());
  aOutDescription.AppendPrintf("@%p", (void*)this);

  uint32_t index, count = mAttrs.AttrCount();
  for (index = 0; index < count; index++) {
    if (aKind != DescriptionKind::AllAttributes) {
      bool includeClass = (aKind == DescriptionKind::IdAndClass);
      const nsAttrName* name = mAttrs.AttrNameAt(index);
      if (!name->Equals(nsGkAtoms::id) &&
          !(includeClass && name->Equals(nsGkAtoms::_class))) {
        continue;
      }
    }
    aOutDescription.Append(' ');
    nsAutoString attributeDescription;
    DescribeAttribute(index, attributeDescription);
    aOutDescription.Append(attributeDescription);
  }
}

bool Element::CheckHandleEventForLinksPrecondition(
    EventChainVisitor& aVisitor) const {
  // Make sure we actually are a link
  if (!IsLink()) {
    return false;
  }
  if (aVisitor.mEventStatus == nsEventStatus_eConsumeNoDefault ||
      (!aVisitor.mEvent->IsTrusted() &&
       (aVisitor.mEvent->mMessage != ePointerClick) &&
       (aVisitor.mEvent->mMessage != eKeyPress) &&
       (aVisitor.mEvent->mMessage != eLegacyDOMActivate)) ||
      aVisitor.mEvent->mFlags.mMultipleActionsPrevented) {
    return false;
  }
  return true;
}

void Element::GetEventTargetParentForLinks(EventChainPreVisitor& aVisitor) {
  // Optimisation: return early if this event doesn't interest us.
  // IMPORTANT: this switch and the switch below it must be kept in sync!
  switch (aVisitor.mEvent->mMessage) {
    // These must match the early-return switch in PostHandleEventForLinks.
    case eMouseDown:
    case ePointerClick:
    case ePointerAuxClick:
    case eLegacyDOMActivate:
    case eKeyPress:
      // Don't check CheckHandleEventForLinksPrecondition here, listeners may
      // still make us a link.
      aVisitor.mWantsPostHandleEvent = true;
      return;
    case eMouseOver:
    case eFocus:
    case eMouseOut:
    case eBlur:
    case ePointerDown:
      break;
    default:
      return;
  }

  // Make sure we meet the preconditions before continuing
  if (!CheckHandleEventForLinksPrecondition(aVisitor)) {
    return;
  }

  // We try to handle everything we can even when the URI is invalid. Though of
  // course we can't do stuff like updating the status bar, so return early here
  // instead.
  nsCOMPtr<nsIURI> absURI = GetHrefURI();
  if (!absURI) {
    return;
  }

  // We do the status bar updates in GetEventTargetParent so that the status bar
  // gets updated even if the event is consumed before we have a chance to set
  // it.
  switch (aVisitor.mEvent->mMessage) {
    // Set the status bar similarly for mouseover and focus
    case eMouseOver:
      aVisitor.mEventStatus = nsEventStatus_eConsumeNoDefault;
      [[fallthrough]];
    case eFocus: {
      InternalFocusEvent* focusEvent = aVisitor.mEvent->AsFocusEvent();
      if (!focusEvent || !focusEvent->mIsRefocus) {
        nsContentUtils::TriggerLinkMouseOver(this, absURI);
        // Make sure any ancestor links don't also TriggerLink
        aVisitor.mEvent->mFlags.mMultipleActionsPrevented = true;
      }
      break;
    }
    case eMouseOut:
      aVisitor.mEventStatus = nsEventStatus_eConsumeNoDefault;
      [[fallthrough]];
    case eBlur: {
      nsresult rv = LeaveLink(aVisitor.mPresContext);
      if (NS_SUCCEEDED(rv)) {
        aVisitor.mEvent->mFlags.mMultipleActionsPrevented = true;
      }
      break;
    }
    case ePointerDown:
      if (auto* speculationRules = OwnerDoc()->GetSpeculationRules()) {
        speculationRules->PointerDown(this);
      }
      break;
    default:
      // switch not in sync with the optimization switch earlier in this
      // function
      MOZ_ASSERT_UNREACHABLE("switch statements not in sync");
  }
}

// This dispatches a 'chromelinkclick' CustomEvent to chrome-only listeners,
// so that frontend can handle middle-clicks and ctrl/cmd/shift/etc.-clicks
// on links, without getting a call for every single click the user makes.
// Only supported for click or auxclick events.
void Element::DispatchChromeOnlyLinkClickEvent(
    EventChainPostVisitor& aVisitor) {
  MOZ_ASSERT(aVisitor.mEvent->mMessage == ePointerAuxClick ||
                 aVisitor.mEvent->mMessage == ePointerClick,
             "DispatchChromeOnlyLinkClickEvent supports only click and "
             "auxclick source events");
  Document* doc = OwnerDoc();
  RefPtr<XULCommandEvent> event =
      new XULCommandEvent(doc, aVisitor.mPresContext, nullptr);
  RefPtr<dom::Event> mouseDOMEvent = aVisitor.mDOMEvent;
  if (!mouseDOMEvent) {
    mouseDOMEvent = EventDispatcher::CreateEvent(
        aVisitor.mEvent->mOriginalTarget, aVisitor.mPresContext,
        aVisitor.mEvent, u""_ns);
    NS_ADDREF(aVisitor.mDOMEvent = mouseDOMEvent);
  }

  MouseEvent* mouseEvent = mouseDOMEvent->AsMouseEvent();
  event->InitCommandEvent(
      u"chromelinkclick"_ns, /* CanBubble */ true,
      /* Cancelable */ true, nsGlobalWindowInner::Cast(doc->GetInnerWindow()),
      0, mouseEvent->CtrlKey(), mouseEvent->AltKey(), mouseEvent->ShiftKey(),
      mouseEvent->MetaKey(), mouseEvent->Button(), mouseDOMEvent,
      mouseEvent->InputSource(CallerType::System), IgnoreErrors());
  // Note: we're always trusted, but the event we pass as the `sourceEvent`
  // might not be. Frontend code will check that event's trusted property to
  // make that determination; doing it this way means we don't also start
  // acting on web-generated custom 'chromelinkclick' events which would
  // provide additional attack surface for a malicious actor.
  event->SetTrusted(true);
  event->WidgetEventPtr()->mFlags.mOnlyChromeDispatch = true;
  DispatchEvent(*event);
}

nsresult Element::PostHandleEventForLinks(EventChainPostVisitor& aVisitor) {
  // Optimisation: return early if this event doesn't interest us.
  // IMPORTANT: this switch and the switch below it must be kept in sync!
  switch (aVisitor.mEvent->mMessage) {
    case eMouseDown:
    case ePointerClick:
    case ePointerAuxClick:
    case eLegacyDOMActivate:
    case eKeyPress:
      break;
    default:
      return NS_OK;
  }

  // Make sure we meet the preconditions before continuing
  if (!CheckHandleEventForLinksPrecondition(aVisitor)) {
    return NS_OK;
  }

  // We try to handle ~everything consistently even if the href is invalid
  // (GetHrefURI() returns null).
  nsresult rv = NS_OK;

  switch (aVisitor.mEvent->mMessage) {
    case eMouseDown: {
      if (!OwnerDoc()->LinkHandlingEnabled()) {
        break;
      }

      WidgetMouseEvent* const mouseEvent = aVisitor.mEvent->AsMouseEvent();
      mouseEvent->mFlags.mMultipleActionsPrevented |=
          mouseEvent->mButton == MouseButton::ePrimary ||
          mouseEvent->mButton == MouseButton::eMiddle;

      if (mouseEvent->mButton == MouseButton::ePrimary) {
        // For avoiding focus popup opened by clicking this link to get blurred,
        // we need this to get focused now.  However, if the mousedown occurs
        // in editable element in this link, we should not do this because its
        // editing host will get focus.
        if (IsInComposedDoc()) {
          Element* targetElement = Element::FromEventTargetOrNull(
              aVisitor.mEvent->GetDOMEventTarget());
          if (targetElement && targetElement->IsInclusiveDescendantOf(this) &&
              (!targetElement->IsEditable() ||
               targetElement->GetEditingHost() == this)) {
            if (RefPtr<nsFocusManager> fm = nsFocusManager::GetFocusManager()) {
              RefPtr<Element> kungFuDeathGrip(this);
              fm->SetFocus(kungFuDeathGrip, nsIFocusManager::FLAG_BYMOUSE |
                                                nsIFocusManager::FLAG_NOSCROLL);
            }
          }
        }

        // OK, we're pretty sure we're going to load, so warm up a speculative
        // connection to be sure we have one ready when we open the channel.
        if (nsIDocShell* shell = OwnerDoc()->GetDocShell()) {
          if (nsCOMPtr<nsIURI> absURI = GetHrefURI()) {
            if (nsCOMPtr<nsISpeculativeConnect> sc =
                    mozilla::components::IO::Service()) {
              nsCOMPtr<nsIInterfaceRequestor> ir = do_QueryInterface(shell);
              sc->SpeculativeConnect(absURI, NodePrincipal(), ir, false);
            }
          }
        }
      }
    } break;

    case ePointerClick: {
      WidgetMouseEvent* mouseEvent = aVisitor.mEvent->AsMouseEvent();
      if (mouseEvent->IsLeftClickEvent()) {
        if (!mouseEvent->IsControl() && !mouseEvent->IsMeta() &&
            !mouseEvent->IsAlt() && !mouseEvent->IsShift()) {
          if (OwnerDoc()->MayHaveDOMActivateListeners()) {
            // The default action is simply to dispatch DOMActivate.
            // But dispatch that only if needed.
            nsEventStatus status = nsEventStatus_eIgnore;
            // DOMActivate event should be trusted since the activation is
            // actually occurred even if the cause is an untrusted click event.
            InternalUIEvent actEvent(true, eLegacyDOMActivate, mouseEvent);
            actEvent.mDetail = 1;
            rv = EventDispatcher::Dispatch(this, aVisitor.mPresContext,
                                           &actEvent, nullptr, &status);
            if (NS_SUCCEEDED(rv)) {
              aVisitor.mEventStatus = nsEventStatus_eConsumeNoDefault;
            }
          } else {
            if (nsCOMPtr<nsIURI> absURI = GetHrefURI()) {
              // If you modify this code, tweak also the code handling
              // eLegacyDOMActivate.
              nsAutoString target;
              GetLinkTarget(target);
              UserNavigationInvolvement userInvolvement =
                  mouseEvent->IsTrusted()
                      ? UserNavigationInvolvement::Activation
                      : UserNavigationInvolvement::None;
              nsContentUtils::TriggerLinkClick(this, absURI, target,
                                               userInvolvement);
            }
            // Since we didn't dispatch DOMActivate because there were no
            // listeners, do still set mEventStatus as if it was dispatched
            // successfully.
            aVisitor.mEventStatus = nsEventStatus_eConsumeNoDefault;
          }
        }

        DispatchChromeOnlyLinkClickEvent(aVisitor);
      }
      break;
    }
    case ePointerAuxClick: {
      DispatchChromeOnlyLinkClickEvent(aVisitor);
      break;
    }
    case eLegacyDOMActivate: {
      // If you modify this code, tweak also the code handling
      // ePointerClick.
      if (aVisitor.mEvent->mOriginalTarget == this) {
        if (nsCOMPtr<nsIURI> absURI = GetHrefURI()) {
          nsAutoString target;
          GetLinkTarget(target);
          UserNavigationInvolvement userInvolvement =
              aVisitor.mEvent->IsTrusted()
                  ? UserNavigationInvolvement::Activation
                  : UserNavigationInvolvement::None;
          nsContentUtils::TriggerLinkClick(this, absURI, target,
                                           userInvolvement);
          aVisitor.mEventStatus = nsEventStatus_eConsumeNoDefault;
        }
      }
    } break;

    case eKeyPress: {
      WidgetKeyboardEvent* keyEvent = aVisitor.mEvent->AsKeyboardEvent();
      if (keyEvent && keyEvent->mKeyCode == NS_VK_RETURN) {
        nsEventStatus status = nsEventStatus_eIgnore;
        rv = DispatchClickEvent(aVisitor.mPresContext, keyEvent, this, false,
                                nullptr, &status);
        if (NS_SUCCEEDED(rv)) {
          aVisitor.mEventStatus = nsEventStatus_eConsumeNoDefault;
        }
      }
    } break;

    default:
      // switch not in sync with the optimization switch earlier in this
      // function
      MOZ_ASSERT_UNREACHABLE("switch statements not in sync");
      return NS_ERROR_UNEXPECTED;
  }

  return rv;
}

// static
void Element::SanitizeLinkOrFormTarget(nsAString& aTarget) {
  // <https://html.spec.whatwg.org/multipage/semantics.html#get-an-element's-target>
  // 2. If target is not null, and contains an ASCII tab or newline and a U+003C
  // (<), then set target to "_blank".
  if (!aTarget.IsEmpty() && aTarget.FindCharInSet(u"\t\n\r") != kNotFound &&
      aTarget.Contains('<')) {
    aTarget.AssignLiteral("_blank");
  }
}

void Element::GetLinkTarget(nsAString& aTarget) {
  GetLinkTargetImpl(aTarget);
  SanitizeLinkOrFormTarget(aTarget);
}

void Element::GetLinkTargetImpl(nsAString& aTarget) { aTarget.Truncate(); }

uintptr_t Element::GetRandomSeed() const {
  // Uses the element's address as the element identifier. If the element is
  // part of a cloned static document (e.g. for print previews), uses the seed
  // recorded during the clone instead, ensuring that the clone's random base
  // value is consistent with the element it was cloned from.
  if (HasProperties() && OwnerDoc()->IsStaticDocument()) {
    if (void* seed = GetProperty(nsGkAtoms::staticclonecssrandomseed)) {
      return reinterpret_cast<uintptr_t>(seed);
    }
  }
  return reinterpret_cast<uintptr_t>(this);
}

/* Part of https://dom.spec.whatwg.org/#concept-cloning-steps-for-a-single-node
   step 2 (if node is an element). */
nsresult Element::CopyInnerTo(Element* aDst) {
  // If the element is being cloned into a static document, record the seed.
  if (aDst->OwnerDoc()->IsStaticDocument()) {
    aDst->SetProperty(nsGkAtoms::staticclonecssrandomseed,
                      reinterpret_cast<void*>(GetRandomSeed()));
  }

  MOZ_TRY(aDst->mAttrs.EnsureCapacityToClone(mAttrs));

  // SVG attribute parsing has a lot of side effects, and some of its attributes
  // don't even point to standalone data, see nsAttrValue::StoresOwnData().
  // TODO(emilio): That set-up is kinda messed up.
  const bool isSVG = IsSVGElement();

  // 2.5. For each attribute of node's attribute list:
  //      2.5.1. Let copyAttribute be the result of cloning a single node given
  //             attribute, document, and null.
  //      2.5.2. Append copyAttribute to copy.
  uint32_t count = mAttrs.AttrCount();
  for (uint32_t i = 0; i < count; ++i) {
    BorrowedAttrInfo info = mAttrs.AttrInfoAt(i);
    const nsAttrName* name = info.mName;
    const nsAttrValue* value = info.mValue;
    if (value->Type() == nsAttrValue::eCSSDeclaration) {
      // We always clone CSS attributes, see
      // https://github.com/w3c/webappsec-csp/issues/212
      // Mark it as immutable, so that it gets deduplicated by CSSOM if needed.
      value->GetCSSDeclarationValue()->SetImmutable();
    } else if (isSVG) {
      nsAutoString valStr;
      value->ToString(valStr);
      // aDst started empty via EnsureCapacityToClone, so every attribute here
      // is a fresh addition and the fast path is safe.
      MOZ_TRY(aDst->SetAttr(name->NamespaceID(), name->LocalName(),
                            name->GetPrefix(), valStr, nullptr, false,
                            IsKnownNewAttr::Yes));
      continue;
    }
    MOZ_ASSERT(value->StoresOwnData());
    nsAttrValue valueCopy(*info.mValue);
    MOZ_TRY(aDst->SetParsedAttr(name->NamespaceID(), name->LocalName(),
                                name->GetPrefix(), valueCopy, false,
                                IsKnownNewAttr::Yes));
  }

  // NOTE: Custom element registry state propagation, definition lookup, and
  // upgrade reaction enqueuing are handled by CloneAndAdopt in nsINode.cpp,
  // which has access to the resolved registry (including fallbackRegistry from
  // importNode). CopyInnerTo only copies the CustomElementData type atom so
  // that CloneAndAdopt can use it for definition lookup.
  if (CustomElementData* data = GetCustomElementData()) {
    if (nsAtom* typeAtom = data->GetCustomElementType()) {
      aDst->SetCustomElementData(std::make_unique<CustomElementData>(typeAtom));
    }
  }

  dom::NodeInfo* dstNodeInfo = aDst->NodeInfo();
  if (dstNodeInfo->GetDocument()->IsStaticDocument()) {
    // Propagate :defined state to the static clone.
    if (State().HasState(ElementState::DEFINED)) {
      aDst->SetDefined(true);
    }
    // Propagate pseudo-element if needed.
    auto pseudo = GetPseudoElementType();
    if (pseudo != PseudoStyleType::NotPseudo) {
      aDst->SetPseudoElementType(pseudo);
    }
  }

  return NS_OK;
}

Element* Element::Closest(const nsACString& aSelector, ErrorResult& aResult) {
  AUTO_PROFILER_LABEL_DYNAMIC_NSCSTRING("Element::Closest",
                                        LAYOUT_SelectorQuery, aSelector);
  const StyleSelectorList* list = ParseSelectorList(aSelector, aResult);
  if (!list) {
    return nullptr;
  }

  return const_cast<Element*>(Servo_SelectorList_Closest(this, list));
}

bool Element::Matches(const nsACString& aSelector, ErrorResult& aResult) {
  AUTO_PROFILER_LABEL_DYNAMIC_NSCSTRING("Element::Matches",
                                        LAYOUT_SelectorQuery, aSelector);
  const StyleSelectorList* list = ParseSelectorList(aSelector, aResult);
  if (!list) {
    return false;
  }

  return Servo_SelectorList_Matches(this, list);
}

static constexpr nsAttrValue::EnumTableEntry kReferrerPolicyTable[] = {
    {GetEnumString(ReferrerPolicy::No_referrer).get(),
     static_cast<int16_t>(ReferrerPolicy::No_referrer)},
    {GetEnumString(ReferrerPolicy::Origin).get(),
     static_cast<int16_t>(ReferrerPolicy::Origin)},
    {GetEnumString(ReferrerPolicy::Origin_when_cross_origin).get(),
     static_cast<int16_t>(ReferrerPolicy::Origin_when_cross_origin)},
    {GetEnumString(ReferrerPolicy::No_referrer_when_downgrade).get(),
     static_cast<int16_t>(ReferrerPolicy::No_referrer_when_downgrade)},
    {GetEnumString(ReferrerPolicy::Unsafe_url).get(),
     static_cast<int16_t>(ReferrerPolicy::Unsafe_url)},
    {GetEnumString(ReferrerPolicy::Strict_origin).get(),
     static_cast<int16_t>(ReferrerPolicy::Strict_origin)},
    {GetEnumString(ReferrerPolicy::Same_origin).get(),
     static_cast<int16_t>(ReferrerPolicy::Same_origin)},
    {GetEnumString(ReferrerPolicy::Strict_origin_when_cross_origin).get(),
     static_cast<int16_t>(ReferrerPolicy::Strict_origin_when_cross_origin)},
};

bool Element::ParseReferrerAttribute(const nsAString& aString,
                                     nsAttrValue& aResult) {
  return aResult.ParseEnumValue(aString, kReferrerPolicyTable, false);
}

static constexpr nsAttrValue::EnumTableEntry kCORSAttributeTable[] = {
    // Order matters here
    // See ParseCORSValue
    {"anonymous", CORS_ANONYMOUS},
    {"use-credentials", CORS_USE_CREDENTIALS}};

/* static */
void Element::ParseCORSValue(const nsAString& aValue, nsAttrValue& aResult) {
  DebugOnly<bool> success =
      aResult.ParseEnumValue(aValue, kCORSAttributeTable, false,
                             // default value is anonymous if aValue is
                             // not a value we understand
                             &kCORSAttributeTable[0]);
  MOZ_ASSERT(success);
}

/* static */
CORSMode Element::StringToCORSMode(const nsAString& aValue) {
  if (aValue.IsVoid()) {
    return CORS_NONE;
  }

  nsAttrValue val;
  Element::ParseCORSValue(aValue, val);
  return CORSMode(val.GetEnumValue());
}

/* static */
CORSMode Element::AttrValueToCORSMode(const nsAttrValue* aValue) {
  if (!aValue) {
    return CORS_NONE;
  }

  return CORSMode(aValue->GetEnumValue());
}

/**
 * Returns nullptr if requests for fullscreen are allowed in the current
 * context. Requests are only allowed if the user initiated them (like with
 * a mouse-click or key press), unless this check has been disabled by
 * setting the pref "full-screen-api.allow-trusted-requests-only" to false
 * or if the caller is privileged. Permissions policy may also deny requests.
 * If fullscreen is not allowed, a key for the error message is returned.
 */
static const char* GetFullscreenError(CallerType aCallerType,
                                      Document* aDocument) {
  MOZ_ASSERT(aDocument);

  // Privileged callers can always request fullscreen
  if (aCallerType == CallerType::System) {
    return nullptr;
  }

  if (nsContentUtils::IsPDFJS(aDocument->GetPrincipal())) {
    // The built-in pdf viewer can always request fullscreen
    return nullptr;
  }

  if (const char* error = aDocument->GetFullscreenError(aCallerType)) {
    return error;
  }

  // Bypass user interaction checks if preference is set
  if (!StaticPrefs::full_screen_api_allow_trusted_requests_only()) {
    return nullptr;
  }

  if (!aDocument->ConsumeTransientUserGestureActivation()) {
    return "dom-fullscreen-denied-not-input-driven";
  }

  // Entering full-screen on mouse mouse event is only allowed with left mouse
  // button
  if (StaticPrefs::full_screen_api_mouse_event_allow_left_button_only() &&
      (EventStateManager::sCurrentMouseBtn == MouseButton::eMiddle ||
       EventStateManager::sCurrentMouseBtn == MouseButton::eSecondary)) {
    return "dom-fullscreen-denied-mouse-event-only-left-button";
  }

  return nullptr;
}

void Element::SetCapture(bool aRetargetToElement) {
  // If there is already an active capture, ignore this request. This would
  // occur if a splitter, frame resizer, etc had already captured and we don't
  // want to override those.
  if (!PresShell::GetCapturingContent()) {
    PresShell::SetCapturingContent(
        this, CaptureFlags::PreventDragStart |
                  (aRetargetToElement ? CaptureFlags::RetargetToElement
                                      : CaptureFlags::None));
  }
}

void Element::SetCaptureAlways(bool aRetargetToElement) {
  PresShell::SetCapturingContent(
      this, CaptureFlags::PreventDragStart | CaptureFlags::IgnoreAllowedState |
                (aRetargetToElement ? CaptureFlags::RetargetToElement
                                    : CaptureFlags::None));
}

void Element::ReleaseCapture() {
  if (PresShell::GetCapturingContent() == this) {
    PresShell::ReleaseCapturingContent();
  }
}

already_AddRefed<Promise> Element::RequestFullscreen(
    const FullscreenOptions& aOptions, CallerType aCallerType,
    ErrorResult& aRv) {
  if (aOptions.mKeyboardLock == FullscreenKeyboardLock::Browser) {
    OwnerDoc()->SetUseCounter(eUseCounter_custom_RequestedKeyboardLock);
  }

  auto request =
      FullscreenRequest::Create(this, aOptions.mKeyboardLock, aCallerType, aRv);
  RefPtr<Promise> promise = request->GetPromise();

  // Only grant fullscreen requests if this is called from inside a trusted
  // event handler (i.e. inside an event handler for a user initiated event).
  // This stops the fullscreen from being abused similar to the popups of old,
  // and it also makes it harder for bad guys' script to go fullscreen and
  // spoof the browser chrome/window and phish logins etc.
  // Note that requests for fullscreen inside a web app's origin are exempt
  // from this restriction.
  if (const char* error = GetFullscreenError(aCallerType, OwnerDoc())) {
    request->Reject(error);
  } else {
    const RefPtr<Document> doc = OwnerDoc();
    doc->RequestFullscreen(std::move(request));
  }
  return promise.forget();
}

already_AddRefed<Promise> Element::RequestPointerLock(
    const PointerLockOptions& aOptions, CallerType aCallerType,
    ErrorResult& aRv) {
  if (aOptions.mUnadjustedMovement) {
    OwnerDoc()->SetUseCounter(
        eUseCounter_custom_RequestedPointerLockUnadjustedMovement);
  }
  RefPtr<Promise> promise = Promise::CreateInfallible(GetRelevantGlobal());
  PointerLockManager::RequestLock(this, aOptions, aCallerType, promise);
  return promise.forget();
}

already_AddRefed<Flex> Element::GetAsFlexContainer() {
  // We need the flex frame to compute additional info, and use
  // that annotated version of the frame.
  nsFlexContainerFrame* flexFrame =
      nsFlexContainerFrame::GetFlexFrameWithComputedInfo(
          GetPrimaryFrame(FlushType::Layout));

  if (flexFrame) {
    RefPtr<Flex> flex = new Flex(this, flexFrame);
    return flex.forget();
  }
  return nullptr;
}

void Element::GetGridFragments(nsTArray<RefPtr<Grid>>& aResult) {
  nsGridContainerFrame* frame =
      nsGridContainerFrame::GetGridFrameWithComputedInfo(
          GetPrimaryFrame(FlushType::Layout));

  // If we get a nsGridContainerFrame from the prior call,
  // all the next-in-flow frames will also be nsGridContainerFrames.
  while (frame) {
    // Get the existing Grid object, if it exists. This object is
    // guaranteed to be up-to-date because GetGridFrameWithComputedInfo
    // will delete an existing one when regenerating grid info.
    Grid* gridFragment = frame->GetGridFragmentInfo();
    if (!gridFragment) {
      // Grid constructor will add itself as a property to frame, and
      // its unlink method will remove itself if the frame still exists.
      gridFragment = new Grid(this, frame);
    }
    aResult.AppendElement(gridFragment);
    frame = static_cast<nsGridContainerFrame*>(frame->GetNextInFlow());
  }
}

bool Element::HasGridFragments() {
  return !!nsGridContainerFrame::GetGridFrameWithComputedInfo(
      GetPrimaryFrame(FlushType::Layout));
}

already_AddRefed<DOMMatrixReadOnly> Element::GetTransformToAncestor(
    Element& aAncestor) {
  nsIFrame* primaryFrame = GetPrimaryFrame();
  nsIFrame* ancestorFrame = aAncestor.GetPrimaryFrame();

  Matrix4x4 transform;
  if (primaryFrame) {
    // If aAncestor is not actually an ancestor of this (including nullptr),
    // then the call to GetTransformToAncestor will return the transform
    // all the way up through the parent chain.
    transform = nsLayoutUtils::GetTransformToAncestor(
                    RelativeTo{primaryFrame}, RelativeTo{ancestorFrame},
                    TransformMatrixFlag::InCSSUnits)
                    .GetMatrix();
  }

  DOMMatrixReadOnly* matrix = new DOMMatrix(this, transform);
  RefPtr<DOMMatrixReadOnly> result(matrix);
  return result.forget();
}

already_AddRefed<DOMMatrixReadOnly> Element::GetTransformToParent() {
  nsIFrame* primaryFrame = GetPrimaryFrame();

  Matrix4x4 transform;
  if (primaryFrame) {
    nsIFrame* parentFrame = primaryFrame->GetParent();
    transform = nsLayoutUtils::GetTransformToAncestor(
                    RelativeTo{primaryFrame}, RelativeTo{parentFrame},
                    TransformMatrixFlag::InCSSUnits)
                    .GetMatrix();
  }

  DOMMatrixReadOnly* matrix = new DOMMatrix(this, transform);
  RefPtr<DOMMatrixReadOnly> result(matrix);
  return result.forget();
}

already_AddRefed<DOMMatrixReadOnly> Element::GetTransformToViewport() {
  nsIFrame* primaryFrame = GetPrimaryFrame();
  Matrix4x4 transform;
  if (primaryFrame) {
    transform =
        nsLayoutUtils::GetTransformToAncestor(
            RelativeTo{primaryFrame},
            RelativeTo{nsLayoutUtils::GetDisplayRootFrame(primaryFrame)},
            TransformMatrixFlag::InCSSUnits)
            .GetMatrix();
  }

  DOMMatrixReadOnly* matrix = new DOMMatrix(this, transform);
  RefPtr<DOMMatrixReadOnly> result(matrix);
  return result.forget();
}

already_AddRefed<Animation> Element::Animate(
    JSContext* aContext, JS::Handle<JSObject*> aKeyframes,
    const UnrestrictedDoubleOrKeyframeAnimationOptions& aOptions,
    ErrorResult& aError) {
  nsCOMPtr<nsIGlobalObject> relevantGlobal = GetRelevantGlobal();
  if (!relevantGlobal) {
    aError.Throw(NS_ERROR_FAILURE);
    return nullptr;
  }
  GlobalObject global(aContext, relevantGlobal->GetGlobalJSObject());
  MOZ_ASSERT(!global.Failed());

  // Implements:
  // <https://drafts.csswg.org/web-animations-1/#dom-animatable-animate>

  // Step 1. target is this.

  // Step 2. Construct a new KeyframeEffect object.
  // KeyframeEffect constructor doesn't follow the standard Xray calling
  // convention and needs to be called in caller's compartment.
  // This should match to RunConstructorInCallerCompartment attribute in
  // KeyframeEffect.webidl.
  RefPtr<KeyframeEffect> effect =
      KeyframeEffect::Constructor(global, this, aKeyframes, aOptions, aError);
  if (aError.Failed()) {
    return nullptr;
  }

  // Animation constructor follows the standard Xray calling convention and
  // needs to be called in the target element's realm.
  JSAutoRealm ar(aContext, global.Get());

  // Step 3. If options is a KeyframeAnimationOptions object, let timeline be
  // the timeline member of options or, if missing, the default document
  // timeline of the node document.
  Optional<AnimationTimeline*> timeline;
  if (aOptions.IsKeyframeAnimationOptions()) {
    const auto& tl = aOptions.GetAsKeyframeAnimationOptions().mTimeline;
    timeline.Construct(tl.WasPassed() ? tl.Value().get()
                                      : OwnerDoc()->Timeline());
  }

  // Step 4. Construct a new Animation object.
  RefPtr<Animation> animation =
      Animation::Constructor(global, effect, timeline, aError);
  if (aError.Failed()) {
    return nullptr;
  }

  // Step 5. If options is a KeyframeAnimationOptions object, assign the value
  // of the id member of options to animation's id attribute, and (Web
  // Animations Level 2) apply its rangeStart and rangeEnd members to the
  // animation's animation range.
  if (aOptions.IsKeyframeAnimationOptions()) {
    const KeyframeAnimationOptions& options =
        aOptions.GetAsKeyframeAnimationOptions();
    animation->SetId(options.mId);
    if (!AnimationUtils::ApplyKeyframeAnimationRange(options, animation,
                                                     aError)) {
      return nullptr;
    }
  }

  // Step 6. Play animation.
  animation->Play(aError, Animation::LimitBehavior::AutoRewind);
  if (aError.Failed()) {
    return nullptr;
  }

  return animation.forget();
}

void Element::GetAnimations(const GetAnimationsOptions& aOptions,
                            nsTArray<RefPtr<Animation>>& aAnimations,
                            ErrorResult& aError) {
  if (Document* doc = GetComposedDoc()) {
    // We don't need to explicitly flush throttled animations here, since
    // updating the animation style of elements will never affect the set of
    // running animations and it's only the set of running animations that is
    // important here.
    //
    // NOTE: Any changes to the flags passed to the following call should
    // be reflected in the flags passed in DocumentOrShadowRoot::GetAnimations
    // too.
    doc->FlushPendingNotifications(
        ChangesToFlush(FlushType::Style, /* aFlushAnimations = */ false,
                       /* aUpdateRelevancy = */ false));
  }

  GetAnimationsWithoutFlush(aOptions, aAnimations, aError);
}

static void GetAnimationsUnsorted(const Element* aElement,
                                  const PseudoStyleRequest& aPseudoRequest,
                                  nsTArray<RefPtr<Animation>>& aAnimations) {
  MOZ_ASSERT(aPseudoRequest.IsNotPseudo() ||
                 AnimationUtils::IsSupportedPseudoForAnimations(aPseudoRequest),
             "Unsupported pseudo type");
  MOZ_ASSERT(aElement, "Null element");

  EffectSet* effects = EffectSet::Get(aElement, aPseudoRequest);
  if (!effects) {
    return;
  }

  for (KeyframeEffect* effect : *effects) {
    MOZ_ASSERT(effect && effect->GetAnimation(),
               "Only effects associated with an animation should be "
               "added to an element's effect set");
    Animation* animation = effect->GetAnimation();

    MOZ_ASSERT(animation->IsRelevant(),
               "Only relevant animations should be added to an element's "
               "effect set");
    aAnimations.AppendElement(animation);
  }
}

static inline bool IsSupportedForGetAnimationsSubtree(PseudoStyleType aType) {
  return aType == PseudoStyleType::NotPseudo ||
         aType == PseudoStyleType::MozSnapshotContainingBlock ||
         PseudoStyle::IsViewTransitionPseudoElement(aType);
}

// This traverses the subtree from the root, |aRootElement|, to get the
// animations.
static void GetAnimationsUnsortedForSubtree(
    const Element* aRootElement, nsTArray<RefPtr<Animation>>& aAnimations) {
  const PseudoStyleType type = aRootElement->GetPseudoElementType();
  // Only elements and view transition pseudo-elements get handled in this
  // function.
  if (MOZ_UNLIKELY(!IsSupportedForGetAnimationsSubtree(type))) {
    return;
  }

  // For non pseudo-elements, we have to get the animations on the element
  // itself, ::before, ::after, and ::marker.
  if (type == PseudoStyleType::NotPseudo) {
    for (const nsIContent* node = aRootElement; node;
         node = node->GetNextNode(aRootElement)) {
      if (!node->IsElement()) {
        continue;
      }
      const Element* element = node->AsElement();
      GetAnimationsUnsorted(element, PseudoStyleRequest::NotPseudo(),
                            aAnimations);
      GetAnimationsUnsorted(element, PseudoStyleRequest::Before(), aAnimations);
      GetAnimationsUnsorted(element, PseudoStyleRequest::After(), aAnimations);
      GetAnimationsUnsorted(element, PseudoStyleRequest::Marker(), aAnimations);
      GetAnimationsUnsorted(element, PseudoStyleRequest::Backdrop(),
                            aAnimations);
    }
  }

  // If |aRootElement| is the document element, or it is a view transition
  // pseudo-element (including the snapshot containing block), we have to
  // traverse the view transition subtree. Otherwise, we can skip the traversal.
  if (!aRootElement->IsRootElement() && type == PseudoStyleType::NotPseudo) {
    return;
  }

  const Document* doc = aRootElement->OwnerDoc();
  const Element* originatingElement = doc->GetRootElement();
  if (!originatingElement) {
    return;
  }

  const Element* rootForTraversal = [&]() -> const Element* {
    if (!aRootElement->IsRootElement()) {
      // It is in the view transition pseudo-element tree already, so we use it
      // directly.
      return aRootElement;
    }
    // View transition pseudo-elements cannot be accessed directly from the
    // document element, so we have to retrieve its tree root from the active
    // view transition object.
    const ViewTransition* vt = doc->GetActiveViewTransition();
    return vt ? vt->GetViewTransitionTreeRoot() : nullptr;
  }();

  for (const nsIContent* node = rootForTraversal; node;
       node = node->GetNextNode(rootForTraversal)) {
    if (!node->IsElement()) {
      continue;
    }
    const Element* pseudo = node->AsElement();
    const PseudoStyleRequest request(
        pseudo->GetPseudoElementType(),
        pseudo->HasName()
            ? pseudo->GetParsedAttr(nsGkAtoms::name)->GetAtomValue()
            : nullptr);
    GetAnimationsUnsorted(originatingElement, request, aAnimations);
  }
}

void Element::GetAnimationsWithoutFlush(
    const GetAnimationsOptions& aOptions,
    nsTArray<RefPtr<Animation>>& aAnimations, ErrorResult& aError) {
  Element* elem = this;
  PseudoStyleRequest pseudoRequest;
  if (DOMStringIsNull(aOptions.mPseudoElement)) {
    // For animations on generated-content elements, the animations are
    // stored on the parent element.
    if (IsGeneratedContentContainerForBefore()) {
      elem = GetParentElement();
      pseudoRequest.mType = PseudoStyleType::Before;
    } else if (IsGeneratedContentContainerForAfter()) {
      elem = GetParentElement();
      pseudoRequest.mType = PseudoStyleType::After;
    } else if (IsGeneratedContentContainerForMarker()) {
      elem = GetParentElement();
      pseudoRequest.mType = PseudoStyleType::Marker;
    } else if (IsGeneratedContentContainerForBackdrop()) {
      elem = GetParentElement();
      pseudoRequest.mType = PseudoStyleType::Backdrop;
    } else if (IsGeneratedContentContainerForCheckmark()) {
      elem = GetParentElement();
      pseudoRequest.mType = PseudoStyleType::Checkmark;
    } else if (IsGeneratedContentContainerForPickerIcon()) {
      elem = GetParentElement();
      pseudoRequest.mType = PseudoStyleType::PickerIcon;
    }

    if (!elem) {
      return;
    }
  } else {
    if (aOptions.mPseudoElement.IsEmpty()) {
      aError.ThrowSyntaxError("The pseudo-element selector cannot be empty.");
      return;
    }
    Maybe<PseudoStyleRequest> request = PseudoStyleRequest::Parse(
        aOptions.mPseudoElement, OwnerDoc()->DefaultStyleAttrURLData());
    if (request.isNothing()) {
      aError.ThrowSyntaxError("The pseudo-element selector is not valid.");
      return;
    }
    pseudoRequest = request.value();
  }

  // NOTE: It's not possible to get animations on pseudo elements not supported
  // for animations such as ::part().
  if (!pseudoRequest.IsNotPseudo() &&
      !AnimationUtils::IsSupportedPseudoForAnimations(pseudoRequest)) {
    return;
  }

  // NOTE: Currently, it is only view transition pseudo elements that can have
  // a subtree among pseudo elements supported for animations.
  if (aOptions.mSubtree &&
      (pseudoRequest.IsNotPseudo() || pseudoRequest.IsViewTransition())) {
    const auto* subtreeRoot =
        pseudoRequest.IsNotPseudo() ? this : GetPseudoElement(pseudoRequest);
    if (!subtreeRoot) {
      return;
    }
    GetAnimationsUnsortedForSubtree(subtreeRoot, aAnimations);
  } else {
    GetAnimationsUnsorted(elem, pseudoRequest, aAnimations);
  }
  aAnimations.Sort(AnimationPtrComparator<RefPtr<Animation>>());
}

void Element::CloneAnimationsFrom(const Element& aOther) {
  AnimationTimeline* const timeline = OwnerDoc()->Timeline();
  MOZ_ASSERT(timeline, "Timeline has not been set on the document yet");
  // Iterate through all pseudo types and copy the effects from each of the
  // other element's effect sets into this element's effect set.
  // FIXME: Bug 1929470. This function is for printing, and it may be tricky to
  // support view transitions. We have to revisit here after we support view
  // transitions to make sure we clone the animations properly.
  for (PseudoStyleType pseudoType :
       {PseudoStyleType::NotPseudo, PseudoStyleType::Before,
        PseudoStyleType::After, PseudoStyleType::Marker,
        PseudoStyleType::Backdrop}) {
    // If the element has an effect set for this pseudo type (or not pseudo)
    // then copy the effects and animation properties.
    const PseudoStyleRequest request(pseudoType);
    if (auto* const effects = EffectSet::Get(&aOther, request)) {
      auto* const clonedEffects = EffectSet::GetOrCreate(this, request);
      for (KeyframeEffect* const effect : *effects) {
        auto* animation = effect->GetAnimation();
        if (animation->AsCSSTransition()) {
          // Don't clone transitions, for compat with other browsers.
          continue;
        }
        // Clone the effect.
        RefPtr<KeyframeEffect> clonedEffect = new KeyframeEffect(
            OwnerDoc(), OwningAnimationTarget{this, request}, *effect);

        // Clone the animation
        RefPtr<Animation> clonedAnimation = Animation::ClonePausedAnimation(
            OwnerDoc()->GetParentObject(), *animation, *clonedEffect,
            *timeline);
        if (!clonedAnimation) {
          continue;
        }
        clonedEffects->AddEffect(*clonedEffect);
      }
    }
  }
}

void Element::GetInnerHTML(nsAString& aInnerHTML, OOMReporter& aError) {
  GetMarkup(false, aInnerHTML);
}

void Element::GetInnerHTML(OwningTrustedHTMLOrNullIsEmptyString& aInnerHTML,
                           OOMReporter& aError) {
  GetInnerHTML(aInnerHTML.SetAsNullIsEmptyString(), aError);
}

void Element::SetInnerHTML(const TrustedHTMLOrNullIsEmptyString& aInnerHTML,
                           nsIPrincipal* aSubjectPrincipal,
                           ErrorResult& aError) {
  constexpr nsLiteralString sink = u"Element innerHTML"_ns;
  // Bug 2072122: Trusted Types readiness experiment only, to be removed.
  OwnerDoc()->RecordTrustedTypesHTMLSink(aInnerHTML.IsTrustedHTML());

  Maybe<nsAutoString> compliantStringHolder;
  const nsAString* compliantString =
      TrustedTypeUtils::GetTrustedTypesCompliantString(
          aInnerHTML, sink, kTrustedTypesOnlySinkGroup, *this,
          aSubjectPrincipal, compliantStringHolder, aError);

  if (aError.Failed()) {
    return;
  }

  SetInnerHTMLTrusted(*compliantString, aSubjectPrincipal, aError);
}

void Element::SetInnerHTMLTrusted(const nsAString& aInnerHTML,
                                  nsIPrincipal* aSubjectPrincipal,
                                  ErrorResult& aError) {
  SetInnerHTMLInternal(aInnerHTML, aError);
}

void Element::GetOuterHTML(OwningTrustedHTMLOrNullIsEmptyString& aOuterHTML) {
  GetMarkup(true, aOuterHTML.SetAsNullIsEmptyString());
}

void Element::SetOuterHTML(const TrustedHTMLOrNullIsEmptyString& aOuterHTML,
                           nsIPrincipal* aSubjectPrincipal,
                           ErrorResult& aError) {
  constexpr nsLiteralString sink = u"Element outerHTML"_ns;
  // Bug 2072122: Trusted Types readiness experiment only, to be removed.
  OwnerDoc()->RecordTrustedTypesHTMLSink(aOuterHTML.IsTrustedHTML());

  Maybe<nsAutoString> compliantStringHolder;
  const nsAString* compliantString =
      TrustedTypeUtils::GetTrustedTypesCompliantString(
          aOuterHTML, sink, kTrustedTypesOnlySinkGroup, *this,
          aSubjectPrincipal, compliantStringHolder, aError);
  if (aError.Failed()) {
    return;
  }

  nsCOMPtr<nsINode> parent = GetParentNode();
  if (!parent) {
    return;
  }

  if (parent->NodeType() == DOCUMENT_NODE) {
    aError.Throw(NS_ERROR_DOM_NO_MODIFICATION_ALLOWED_ERR);
    return;
  }

  if (OwnerDoc()->IsHTMLDocument()) {
    nsAtom* localName;
    int32_t namespaceID;
    if (parent->IsElement()) {
      localName = parent->NodeInfo()->NameAtom();
      namespaceID = parent->NodeInfo()->NamespaceID();
    } else {
      NS_ASSERTION(
          parent->NodeType() == DOCUMENT_FRAGMENT_NODE,
          "How come the parent isn't a document, a fragment or an element?");
      localName = nsGkAtoms::body;
      namespaceID = kNameSpaceID_XHTML;
    }
    auto* nim = NodeInfoManager();
    RefPtr<DocumentFragment> fragment = new (nim) DocumentFragment(nim);
    nsContentUtils::FragmentParseFlags parseFlags{
        nsContentUtils::FragmentParseFlag::PreventScriptExecution};
    if (OwnerDoc()->GetCompatibilityMode() == eCompatibility_NavQuirks) {
      parseFlags += nsContentUtils::FragmentParseFlag::Quirks;
    }
    nsContentUtils::ParseFragmentHTML(
        *compliantString, fragment, localName, namespaceID, parseFlags,
        nsContentUtils::kParseFragmentPrivilegedDefaultSanitization,
        mozilla::Nothing());
    parent->ReplaceChild(*fragment, *this, aError);
    return;
  }

  nsCOMPtr<nsINode> context;
  if (parent->IsElement()) {
    context = parent;
  } else {
    NS_ASSERTION(
        parent->NodeType() == DOCUMENT_FRAGMENT_NODE,
        "How come the parent isn't a document, a fragment or an element?");
    RefPtr<mozilla::dom::NodeInfo> info = NodeInfoManager()->GetNodeInfo(
        nsGkAtoms::body, nullptr, kNameSpaceID_XHTML, ELEMENT_NODE);
    context = NS_NewHTMLBodyElement(info.forget(), FROM_PARSER_FRAGMENT);
  }

  RefPtr<DocumentFragment> fragment = nsContentUtils::CreateContextualFragment(
      context, *compliantString, true, Nothing(), aError);
  if (aError.Failed()) {
    return;
  }
  parent->ReplaceChild(*fragment, *this, aError);
}

enum nsAdjacentPosition { eBeforeBegin, eAfterBegin, eBeforeEnd, eAfterEnd };

/* https://html.spec.whatwg.org/#dom-element-insertadjacenthtml */
void Element::InsertAdjacentHTML(
    const nsAString& aPosition, const TrustedHTMLOrString& aTrustedHTMLOrString,
    nsIPrincipal* aSubjectPrincipal, ErrorResult& aError) {
  // 1. "Let compliantString be the result of invoking the get trusted type
  //    compliant string algorithm..."
  constexpr nsLiteralString kSink = u"Element insertAdjacentHTML"_ns;
  // Bug 2072122: Trusted Types readiness experiment only, to be removed.
  OwnerDoc()->RecordTrustedTypesHTMLSink(aTrustedHTMLOrString.IsTrustedHTML());

  Maybe<nsAutoString> compliantStringHolder;
  const nsAString* compliantString =
      TrustedTypeUtils::GetTrustedTypesCompliantString(
          aTrustedHTMLOrString, kSink, kTrustedTypesOnlySinkGroup, *this,
          aSubjectPrincipal, compliantStringHolder, aError);

  if (aError.Failed()) {
    return;
  }

  // 2. "Let context be null."
  // 3. "Use the first matching item from this list:"
  nsAdjacentPosition position;
  if (aPosition.LowerCaseEqualsLiteral("beforebegin")) {
    position = eBeforeBegin;
  } else if (aPosition.LowerCaseEqualsLiteral("afterbegin")) {
    position = eAfterBegin;
  } else if (aPosition.LowerCaseEqualsLiteral("beforeend")) {
    position = eBeforeEnd;
  } else if (aPosition.LowerCaseEqualsLiteral("afterend")) {
    position = eAfterEnd;
  } else {
    // 3. "Otherwise: Throw a "SyntaxError" DOMException."
    aError.Throw(NS_ERROR_DOM_SYNTAX_ERR);
    return;
  }

  nsCOMPtr<nsIContent> destination;
  if (position == eBeforeBegin || position == eAfterEnd) {
    // 3. "Set context to this's parent. If context is null or a Document,
    //    throw a "NoModificationAllowedError" DOMException."
    destination = GetParent();
    if (!destination) {
      aError.Throw(NS_ERROR_DOM_NO_MODIFICATION_ALLOWED_ERR);
      return;
    }
  } else {
    // 3. "Set context to this."
    destination = this;
  }

  // mozAutoDocUpdate keeps the owner document alive.  Therefore, using a raw
  // pointer here is safe.
  Document* const doc = OwnerDoc();

  // Needed when insertAdjacentHTML is used in combination with contenteditable
  mozAutoDocUpdate updateBatch(doc, true);
  nsAutoScriptLoaderDisabler sld(doc);

  // https://html.spec.whatwg.org/#create-an-element-for-the-token
  // Step 6: Let registry be the result of looking up a custom element registry
  // given intendedParent.
  Maybe<RefPtr<CustomElementRegistry>> customElementRegistry =
      nsContentUtils::GetCustomElementRegistry(destination);

  // XXX: Fast path - parse directly into destination if possible, bypassing
  // the fragment creation in steps 4-5.
  nsIContent* oldLastChild = destination->GetLastChild();
  bool oldLastChildIsText = oldLastChild && oldLastChild->IsText();
  if (doc->IsHTMLDocument() && !OwnerDoc()->MayHaveDOMMutationObservers() &&
      // A <template for> parsed directly into destination could patch
      // markers already in the tree, which the fragment parse of steps 4-5
      // cannot see.
      !ProcessingInstruction::SubtreeHasPatchMarkers(destination) &&
      ((position == eBeforeEnd && !oldLastChildIsText) ||
       (position == eAfterEnd && !GetNextSibling()) ||
       (position == eAfterBegin && !GetFirstChild()))) {
    doc->SuspendDOMNotifications();
    int32_t contextNs = destination->GetNameSpaceID();
    nsAtom* contextLocal = destination->NodeInfo()->NameAtom();
    if (contextLocal == nsGkAtoms::html && contextNs == kNameSpaceID_XHTML) {
      // For compat with IE6 through IE9. Willful violation of HTML5 as of
      // 2011-04-06. CreateContextualFragment does the same already.
      // Spec bug: http://www.w3.org/Bugs/Public/show_bug.cgi?id=12434
      contextLocal = nsGkAtoms::body;
    }
    nsContentUtils::FragmentParseFlags parseFlags{
        nsContentUtils::FragmentParseFlag::PreventScriptExecution};
    if (doc->GetCompatibilityMode() == eCompatibility_NavQuirks) {
      parseFlags += nsContentUtils::FragmentParseFlag::Quirks;
    }
    aError = nsContentUtils::ParseFragmentHTML(
        *compliantString, destination, contextLocal, contextNs, parseFlags,
        nsContentUtils::kParseFragmentPrivilegedDefaultSanitization,
        std::move(customElementRegistry));
    doc->ResumeDOMNotifications();
    nsIContent* firstNewChild = oldLastChild ? oldLastChild->GetNextSibling()
                                             : destination->GetFirstChild();
    if (firstNewChild) {
      MutationObservers::NotifyContentAppended(destination, firstNewChild, {});
    }
    return;
  }

  // 4. "If context is not an Element or all of the following are true...
  //    then set context to the result of creating an element given this's
  //    node document, "body", and the HTML namespace."
  // 5. "Let fragment be the result of invoking the fragment parsing algorithm
  //    steps with context and compliantString."
  RefPtr<DocumentFragment> fragment = nsContentUtils::CreateContextualFragment(
      destination, *compliantString, true, std::move(customElementRegistry),
      aError);
  if (aError.Failed()) {
    return;
  }

  // Suppress assertion about node removal mutation events that can't have
  // listeners anyway, because no one has had the chance to register mutation
  // listeners on the fragment that comes from the parser.
  nsAutoScriptBlockerSuppressNodeRemoved scriptBlocker;

  // 6. "Use the first matching item from this list:"
  switch (position) {
    case eBeforeBegin:
      // "Insert fragment into this's parent before this."
      destination->InsertBefore(*fragment, this, aError);
      break;
    case eAfterBegin:
      // "Insert fragment into this before its first child."
      static_cast<nsINode*>(this)->InsertBefore(*fragment, GetFirstChild(),
                                                aError);
      break;
    case eBeforeEnd:
      // "Append fragment to this."
      static_cast<nsINode*>(this)->AppendChild(*fragment, aError);
      break;
    case eAfterEnd:
      // "Insert fragment into this's parent before this's next sibling."
      destination->InsertBefore(*fragment, GetNextSibling(), aError);
      break;
  }
}

nsINode* Element::InsertAdjacent(const nsAString& aWhere, nsINode* aNode,
                                 ErrorResult& aError) {
  if (aWhere.LowerCaseEqualsLiteral("beforebegin")) {
    nsCOMPtr<nsINode> parent = GetParentNode();
    if (!parent) {
      return nullptr;
    }
    parent->InsertBefore(*aNode, this, aError);
  } else if (aWhere.LowerCaseEqualsLiteral("afterbegin")) {
    nsCOMPtr<nsINode> refNode = GetFirstChild();
    static_cast<nsINode*>(this)->InsertBefore(*aNode, refNode, aError);
  } else if (aWhere.LowerCaseEqualsLiteral("beforeend")) {
    static_cast<nsINode*>(this)->AppendChild(*aNode, aError);
  } else if (aWhere.LowerCaseEqualsLiteral("afterend")) {
    nsCOMPtr<nsINode> parent = GetParentNode();
    if (!parent) {
      return nullptr;
    }
    nsCOMPtr<nsINode> refNode = GetNextSibling();
    parent->InsertBefore(*aNode, refNode, aError);
  } else {
    aError.Throw(NS_ERROR_DOM_SYNTAX_ERR);
    return nullptr;
  }

  return aError.Failed() ? nullptr : aNode;
}

Element* Element::InsertAdjacentElement(const nsAString& aWhere,
                                        Element& aElement,
                                        ErrorResult& aError) {
  nsINode* newNode = InsertAdjacent(aWhere, &aElement, aError);
  MOZ_ASSERT(!newNode || newNode->IsElement());

  return newNode ? newNode->AsElement() : nullptr;
}

void Element::InsertAdjacentText(const nsAString& aWhere,
                                 const nsAString& aData, ErrorResult& aError) {
  RefPtr<nsTextNode> textNode = OwnerDoc()->CreateTextNode(aData);
  InsertAdjacent(aWhere, textNode, aError);
}

TextEditor* Element::GetTextEditorInternal() {
  TextControlElement* textControlElement = TextControlElement::FromNode(this);
  return textControlElement ? MOZ_KnownLive(textControlElement)->GetTextEditor()
                            : nullptr;
}

void Element::ClearEditContext() {
  MOZ_ASSERT(HasFlag(ELEMENT_HAS_EDIT_CONTEXT));
  UnsetFlags(ELEMENT_HAS_EDIT_CONTEXT);
  EditContext::SetForElement(*this, nullptr);
}

nsresult Element::SetBoolAttr(nsAtom* aAttr, bool aValue) {
  if (aValue) {
    return SetAttr(kNameSpaceID_None, aAttr, u""_ns, true, IsKnownNewAttr::No);
  }

  return UnsetAttr(kNameSpaceID_None, aAttr, true);
}

void Element::GetEnumAttr(nsAtom* aAttr, const char* aDefault,
                          nsAString& aResult) const {
  GetEnumAttr(aAttr, aDefault, aDefault, aResult);
}

void Element::GetEnumAttr(nsAtom* aAttr, const char* aDefaultMissing,
                          const char* aDefaultInvalid,
                          nsAString& aResult) const {
  const nsAttrValue* attrVal = mAttrs.GetAttr(aAttr);

  aResult.Truncate();

  if (!attrVal) {
    if (aDefaultMissing) {
      AppendASCIItoUTF16(nsDependentCString(aDefaultMissing), aResult);
    } else {
      SetDOMStringToNull(aResult);
    }
  } else {
    if (attrVal->Type() == nsAttrValue::eEnum) {
      attrVal->GetEnumString(aResult, true);
    } else if (aDefaultInvalid) {
      AppendASCIItoUTF16(nsDependentCString(aDefaultInvalid), aResult);
    }
  }
}

void Element::SetOrRemoveNullableStringAttr(nsAtom* aName,
                                            const nsAString& aValue,
                                            ErrorResult& aError) {
  if (DOMStringIsNull(aValue)) {
    UnsetAttr(aName, aError);
  } else {
    SetAttr(aName, aValue, aError);
  }
}

Directionality Element::GetComputedDirectionality() const {
  if (nsIFrame* frame = GetPrimaryFrame()) {
    return frame->StyleVisibility()->mDirection == StyleDirection::Ltr
               ? Directionality::Ltr
               : Directionality::Rtl;
  }

  return GetDirectionality();
}

float Element::FontSizeInflation() {
  nsIFrame* frame = GetPrimaryFrame();
  if (!frame) {
    return -1.0;
  }

  if (nsLayoutUtils::FontSizeInflationEnabled(frame->PresContext())) {
    return nsLayoutUtils::FontSizeInflationFor(frame);
  }

  return 1.0;
}

void Element::GetImplementedPseudoElement(nsAString& aPseudo) const {
  PseudoStyleType pseudoType = GetPseudoElementType();
  if (pseudoType == PseudoStyleType::NotPseudo) {
    return SetDOMStringToNull(aPseudo);
  }
  nsDependentAtomString pseudo(PseudoStyle::GetAtom(pseudoType));

  // We want to use the modern syntax (::placeholder, etc), but the atoms only
  // contain one semi-colon.
  MOZ_ASSERT(pseudo.Length() > 2 && pseudo[0] == ':' && pseudo[1] != ':');

  aPseudo.Truncate();
  aPseudo.SetCapacity(pseudo.Length() + 1);
  aPseudo.Append(':');
  aPseudo.Append(pseudo);
}

// This function traverses the view transition pseudo-elements tree and finds
// the pseudo-element matched with |aRequest|.
static Element* SearchViewTransitionPseudo(const Element* aElement,
                                           const PseudoStyleRequest& aRequest) {
  // If |aElement| is not the root.
  if (!aElement->IsRootElement()) {
    return nullptr;
  }

  const Document* doc = aElement->OwnerDoc();
  const ViewTransition* vt = doc->GetActiveViewTransition();
  if (!vt) {
    return nullptr;
  }

  return vt->FindPseudo(aRequest);
}

Element* Element::GetPseudoElement(const PseudoStyleRequest& aRequest) const {
  switch (aRequest.mType) {
    case PseudoStyleType::NotPseudo:
      // It's unfortunate we have to do const cast, so we don't have to write
      // the almost duplicate function for the non-const function.
      return const_cast<Element*>(this);
    case PseudoStyleType::Before:
      return nsLayoutUtils::GetBeforePseudo(this);
    case PseudoStyleType::After:
      return nsLayoutUtils::GetAfterPseudo(this);
    case PseudoStyleType::Marker:
      return nsLayoutUtils::GetMarkerPseudo(this);
    case PseudoStyleType::Backdrop:
      return nsLayoutUtils::GetBackdropPseudo(this);
    case PseudoStyleType::Checkmark:
      return nsLayoutUtils::GetCheckmarkPseudo(this);
    case PseudoStyleType::PickerIcon:
      return nsLayoutUtils::GetPickerIconPseudo(this);
    case PseudoStyleType::ViewTransition:
    case PseudoStyleType::ViewTransitionGroup:
    case PseudoStyleType::ViewTransitionImagePair:
    case PseudoStyleType::ViewTransitionOld:
    case PseudoStyleType::ViewTransitionNew: {
      Element* result = SearchViewTransitionPseudo(this, aRequest);
      MOZ_ASSERT(!result || result->GetPseudoElementType() == aRequest.mType,
                 "The type should match");
      MOZ_ASSERT(!result || !result->HasName() ||
                     result->GetParsedAttr(nsGkAtoms::name)->GetAtomValue() ==
                         aRequest.mIdentifier,
                 "The identifier should match");
      return result;
    }
    default:
      return nullptr;
  }
}

ReferrerPolicy Element::GetReferrerPolicyAsEnum() const {
  return ReferrerPolicyFromAttr(GetParsedAttr(nsGkAtoms::referrerpolicy));
}

ReferrerPolicy Element::ReferrerPolicyFromAttr(
    const nsAttrValue* aValue) const {
  if (aValue && aValue->Type() == nsAttrValue::eEnum) {
    return ReferrerPolicy(aValue->GetEnumValue());
  }
  return ReferrerPolicy::_empty;
}

already_AddRefed<nsDOMStringMap> Element::Dataset() {
  nsExtendedDOMSlots* slots = ExtendedDOMSlots();
  if (!slots->mDataset) {
    // mDataset is a weak reference so assignment will not AddRef.
    // AddRef is called before returning the pointer.
    slots->mDataset = new nsDOMStringMap(this);
  }
  return do_AddRef(slots->mDataset);
}

void Element::ClearDataset() {
  nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots();
  MOZ_ASSERT(slots && slots->mDataset,
             "Slots should exist and dataset should not be null.");
  slots->mDataset = nullptr;
}

template <class T>
void Element::GetCustomInterface(nsGetterAddRefs<T> aResult) {
  nsCOMPtr<nsISupports> iface =
      CustomElementRegistry::CallGetCustomInterface(this, NS_GET_IID(T));
  if (iface) {
    if (NS_SUCCEEDED(CallQueryInterface(iface, static_cast<T**>(aResult)))) {
      return;
    }
  }
}

void Element::SetSavedScrollState(UniquePtr<ScrollState> aState) {
  ExtendedDOMSlots()->mSavedScrollState = std::move(aState);
}

void Element::ClearServoDataIfParentIsUnstyled(
    const Element* aFlattenedTreeParent) {
  if (!aFlattenedTreeParent || !aFlattenedTreeParent->HasServoData() ||
      Servo_Element_IsDisplayNone(aFlattenedTreeParent)) {
    RestyleManager::ClearServoDataFromSubtree(this);
  }
}

void Element::ClearServoData(Document* aDoc) {
  MOZ_ASSERT(aDoc);
  MOZ_ASSERT(NS_IsMainThread());
  if (HasServoData()) {
    Servo_Element_ClearData(this);
  } else {
    // NOTE: Matches the flags cleared in GeckoElement::clear_data.
    UnsetStyleFlags(NodeStyleFlags::HasSnapshot |
                    NodeStyleFlags::HandledSnapshot | kAllServoDescendantBits |
                    NodeStyleFlags::NeedsFrame);
  }
  // Since this element is losing its servo data, nothing under it may have
  // servo data either, so we can forget restyles rooted at this element. This
  // is necessary for correctness, since we invoke ClearServoData in various
  // places where an element's flattened tree parent changes, and such a change
  // may also make an element invalid to be used as a restyle root.
  if (aDoc->GetServoRestyleRoot() == this) {
    aDoc->ClearServoRestyleRoot();
  }
}

bool Element::IsPopoverOpenedInMode(PopoverAttributeState aMode) const {
  const auto* htmlElement = nsGenericHTMLElement::FromNode(this);
  return htmlElement && htmlElement->PopoverOpen() &&
         htmlElement->GetPopoverData()->GetOpenedInMode() == aMode;
}

bool Element::IsPopoverOpen() const {
  const auto* htmlElement = nsGenericHTMLElement::FromNode(this);
  return htmlElement && htmlElement->PopoverOpen();
}

void Element::SetAssociatedPopover(nsGenericHTMLElement& aPopover) {
  MOZ_ASSERT(IsHTMLElement());
  MOZ_ASSERT(aPopover.IsHTMLElement());
  auto* slots = ExtendedDOMSlots();
  slots->mAssociatedPopover = do_GetWeakReference(&aPopover);
}

nsGenericHTMLElement* Element::GetAssociatedPopover() const {
  if (const nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots()) {
    if (nsCOMPtr<nsGenericHTMLElement> popover =
            do_QueryReferent(slots->mAssociatedPopover)) {
      if (popover->GetPopoverData() &&
          popover->GetPopoverData()->GetInvoker() == this) {
        return popover;
      }
    }
  }
  return nullptr;
}

// https://html.spec.whatwg.org/#topmost-popover-ancestor
Element* Element::GetTopmostPopoverAncestor(const Element* aInvoker,
                                            bool isPopover) const {
  AutoTArray<RefPtr<Element>, 16> combinedPopovers;
  combinedPopovers.AppendElements(
      OwnerDoc()->PopoverListOf(PopoverAttributeState::Auto));
  combinedPopovers.AppendElements(
      OwnerDoc()->PopoverListOf(PopoverAttributeState::Hint));

  // Returns the index of the last item in combinedPopovers of which aNode is a
  // flat tree descendant, or -1 if none.
  auto lastAncestorIdx = [&](const nsINode* aNode) -> intptr_t {
    for (intptr_t i = (intptr_t)combinedPopovers.Length() - 1; i >= 0; --i) {
      if (aNode->IsInclusiveFlatTreeDescendantOf(combinedPopovers[i])) {
        return i;
      }
    }
    return -1;
  };

  intptr_t popoverAncestorIndex = lastAncestorIdx(this);
  intptr_t sourceAncestorIndex = aInvoker ? lastAncestorIdx(aInvoker) : -1;
  intptr_t ancestorIndex = std::max(popoverAncestorIndex, sourceAncestorIndex);
  return ancestorIndex >= 0 ? combinedPopovers[ancestorIndex].get() : nullptr;
}

ElementAnimationData& Element::CreateAnimationData() {
  MOZ_ASSERT(!GetAnimationData());
  SetMayHaveAnimations();
  auto* slots = ExtendedDOMSlots();
  slots->mAnimations = std::make_unique<ElementAnimationData>();
  return *slots->mAnimations;
}

PopoverData& Element::CreatePopoverData() {
  MOZ_ASSERT(!GetPopoverData());
  auto* slots = ExtendedDOMSlots();
  slots->mPopoverData = std::make_unique<PopoverData>();
  return *slots->mPopoverData;
}

void Element::ClearPopoverData() {
  nsExtendedDOMSlots* slots = GetExistingExtendedDOMSlots();
  if (slots) {
    slots->mPopoverData = nullptr;
  }
}

void Element::SetCustomElementData(UniquePtr<CustomElementData> aData) {
  SetHasCustomElementData();

  if (aData->mState != CustomElementData::State::eCustom) {
    SetDefined(false);
  }

  nsExtendedDOMSlots* slots = ExtendedDOMSlots();
  MOZ_ASSERT(!slots->mCustomElementData,
             "Custom element data may not be changed once set.");
#if DEBUG
  // We assert only XUL usage, since web may pass whatever as 'is' value
  if (NodeInfo()->NamespaceID() == kNameSpaceID_XUL) {
    nsAtom* name = NodeInfo()->NameAtom();
    nsAtom* type = aData->GetCustomElementType();
    // Check to see if the tag name is a dashed name.
    if (nsContentUtils::IsNameWithDash(name)) {
      // Assert that a tag name with dashes is always an autonomous custom
      // element.
      MOZ_ASSERT(type == name);
    } else {
      // Could still be an autonomous custom element with a non-dashed tag name.
      // Need the check below for sure.
      if (type != name) {
        // Assert that the name of the built-in custom element type is always
        // a dashed name.
        MOZ_ASSERT(nsContentUtils::IsNameWithDash(type));
      }
    }
  }
#endif
  slots->mCustomElementData = std::move(aData);
}

void Element::ClearCustomElementData() {
  MOZ_ASSERT(HasCustomElementData());

  ClearHasCustomElementData();

  // This is correct for something like <div is="custom-div">, because
  // after "removing" the custom elements data, this is again a known
  // built-in and thus defined element.
  SetDefined(!nsContentUtils::IsCustomElementName(NodeInfo()->NameAtom(),
                                                  NodeInfo()->NamespaceID()));

  nsExtendedDOMSlots* slots = ExtendedDOMSlots();
  slots->mCustomElementData = nullptr;
}

nsTArray<RefPtr<nsAtom>>& Element::EnsureCustomStates() {
  MOZ_ASSERT(IsHTMLElement());
  nsExtendedDOMSlots* slots = ExtendedDOMSlots();
  return slots->mCustomStates;
}

CustomElementDefinition* Element::GetCustomElementDefinition() const {
  CustomElementData* data = GetCustomElementData();
  if (!data) {
    return nullptr;
  }

  return data->GetCustomElementDefinition();
}

void Element::SetCustomElementDefinition(CustomElementDefinition* aDefinition) {
  CustomElementData* data = GetCustomElementData();
  MOZ_ASSERT(data);

  data->SetCustomElementDefinition(aDefinition);
}

already_AddRefed<nsIDOMXULButtonElement> Element::AsXULButton() {
  nsCOMPtr<nsIDOMXULButtonElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULContainerElement> Element::AsXULContainer() {
  nsCOMPtr<nsIDOMXULContainerElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULContainerItemElement> Element::AsXULContainerItem() {
  nsCOMPtr<nsIDOMXULContainerItemElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULControlElement> Element::AsXULControl() {
  nsCOMPtr<nsIDOMXULControlElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULMenuListElement> Element::AsXULMenuList() {
  nsCOMPtr<nsIDOMXULMenuListElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULMultiSelectControlElement>
Element::AsXULMultiSelectControl() {
  nsCOMPtr<nsIDOMXULMultiSelectControlElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULRadioGroupElement> Element::AsXULRadioGroup() {
  nsCOMPtr<nsIDOMXULRadioGroupElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULSelectControlElement> Element::AsXULSelectControl() {
  nsCOMPtr<nsIDOMXULSelectControlElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIDOMXULSelectControlItemElement>
Element::AsXULSelectControlItem() {
  nsCOMPtr<nsIDOMXULSelectControlItemElement> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIBrowser> Element::AsBrowser() {
  nsCOMPtr<nsIBrowser> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

already_AddRefed<nsIAutoCompletePopup> Element::AsAutoCompletePopup() {
  nsCOMPtr<nsIAutoCompletePopup> value;
  GetCustomInterface(getter_AddRefs(value));
  return value.forget();
}

nsPresContext* Element::GetPresContext(PresContextFor aFor) const {
  // Get the document
  Document* doc =
      (aFor == eForComposedDoc) ? GetComposedDoc() : GetUncomposedDoc();
  if (doc) {
    return doc->GetPresContext();
  }

  return nullptr;
}

MOZ_DEFINE_MALLOC_SIZE_OF(ServoElementMallocSizeOf)
MOZ_DEFINE_MALLOC_ENCLOSING_SIZE_OF(ServoElementMallocEnclosingSizeOf)

void Element::AddSizeOfExcludingThis(nsWindowSizes& aSizes,
                                     size_t* aNodeSize) const {
  FragmentOrElement::AddSizeOfExcludingThis(aSizes, aNodeSize);
  *aNodeSize += mAttrs.SizeOfExcludingThis(aSizes.mState.mMallocSizeOf);

  if (HasServoData()) {
    // Measure the ElementData object itself.
    aSizes.mLayoutElementDataObjects +=
        aSizes.mState.mMallocSizeOf(mServoData.Get());

    // Measure mServoData, excluding the ComputedValues. This measurement
    // counts towards the element's size. We use ServoElementMallocSizeOf and
    // ServoElementMallocEnclosingSizeOf rather than |aState.mMallocSizeOf| to
    // better distinguish in DMD's output the memory measured within Servo
    // code.
    *aNodeSize += Servo_Element_SizeOfExcludingThisAndCVs(
        ServoElementMallocSizeOf, ServoElementMallocEnclosingSizeOf,
        &aSizes.mState.mSeenPtrs, this);

    // Now measure just the ComputedValues (and style structs) under
    // mServoData. This counts towards the relevant fields in |aSizes|.
    if (auto* style = Servo_Element_GetMaybeOutOfDateStyle(this)) {
      if (!aSizes.mState.HaveSeenPtr(style)) {
        style->AddSizeOfIncludingThis(aSizes, &aSizes.mLayoutComputedValuesDom);
      }

      for (size_t i = 0; i < PseudoStyle::kEagerPseudoCount; i++) {
        if (auto* style = Servo_Element_GetMaybeOutOfDatePseudoStyle(this, i)) {
          if (!aSizes.mState.HaveSeenPtr(style)) {
            style->AddSizeOfIncludingThis(aSizes,
                                          &aSizes.mLayoutComputedValuesDom);
          }
        }
      }
    }
  }
}

#ifdef DEBUG
static bool BitsArePropagated(const Element* aElement, NodeStyleFlags aBits,
                              nsINode* aRestyleRoot) {
  const Element* curr = aElement;
  while (curr) {
    if (curr == aRestyleRoot) {
      return true;
    }
    if (!curr->HasAllStyleFlags(aBits)) {
      return false;
    }
    nsINode* parentNode = curr->GetParentNode();
    curr = curr->GetFlattenedTreeParentElementForStyle();
    MOZ_ASSERT_IF(!curr,
                  parentNode == aElement->OwnerDoc() ||
                      parentNode == parentNode->OwnerDoc()->GetRootElement());
  }
  return true;
}
#endif

static inline void AssertNoBitsPropagatedFrom(nsINode* aRoot) {
#ifdef DEBUG
  if (!aRoot || !aRoot->IsElement()) {
    return;
  }

  auto* element = aRoot->GetFlattenedTreeParentElementForStyle();
  while (element) {
    MOZ_ASSERT(!element->HasAnyOfStyleFlags(Element::kAllServoDescendantBits));
    element = element->GetFlattenedTreeParentElementForStyle();
  }
#endif
}

// Sets `aBits` on `aElement` and all of its flattened-tree ancestors up to and
// including aStopAt or the root element (whichever is encountered first), and
// as long as `aBitsToStopAt` isn't found anywhere in the chain.
static inline Element* PropagateBits(Element* aElement, NodeStyleFlags aBits,
                                     nsINode* aStopAt,
                                     NodeStyleFlags aBitsToStopAt) {
  Element* curr = aElement;
  while (curr && !curr->HasAllStyleFlags(aBitsToStopAt)) {
    curr->SetStyleFlags(aBits);
    if (curr == aStopAt) {
      break;
    }
    curr = curr->GetFlattenedTreeParentElementForStyle();
  }

  if (aBitsToStopAt != aBits && curr) {
    curr->SetStyleFlags(aBits);
  }

  return curr;
}

// Notes that a given element is "dirty" with respect to the given descendants
// bit (which may be one of dirty descendants, dirty animation descendants, or
// need frame construction for descendants).
//
// This function operates on the dirty element itself, despite the fact that the
// bits are generally used to describe descendants. This allows restyle roots
// to be scoped as tightly as possible. On the first call to NoteDirtyElement
// since the last restyle, we don't set any descendant bits at all, and just set
// the element as the restyle root.
//
// Because the style traversal handles multiple tasks (styling,
// animation-ticking, and lazy frame construction), there are potentially three
// separate kinds of dirtiness to track. Rather than maintaining three separate
// restyle roots, we use a single root, and always bubble it up to be the
// nearest common ancestor of all the dirty content in the tree. This means that
// we need to track the types of dirtiness that the restyle root corresponds to,
// so SetServoRestyleRoot accepts a bitfield along with an element.
//
// The overall algorithm is as follows:
// * When the first dirty element is noted, we just set as the restyle root.
// * When additional dirty elements are noted, we propagate the given bit up
//   the tree, until we either reach the restyle root or the document root.
// * If we reach the document root, we then propagate the bits associated with
//   the restyle root up the tree until we cross the path of the new root. Once
//   we find this common ancestor, we record it as the restyle root, and then
//   clear the bits between the new restyle root and the document root.
// * If we have dirty content beneath multiple "document style traversal roots"
//   (which are the main DOM + each piece of document-level native-anoymous
//   content), we set the restyle root to the nsINode of the document itself.
//   This is the bail-out case where we traverse everything.
//
// Note that, since we track a root, we try to optimize the case where an
// element under the current root is dirtied, that's why we don't trivially use
// `nsContentUtils::GetCommonFlattenedTreeAncestorForStyle`.
static void NoteDirtyElement(Element* aElement, NodeStyleFlags aBits) {
  MOZ_ASSERT(aElement->IsInComposedDoc());

  // Check the existing root early on, since it may allow us to short-circuit
  // before examining the parent chain.
  Document* doc = aElement->GetComposedDoc();
  nsINode* existingRoot = doc->GetServoRestyleRoot();
  if (existingRoot == aElement) {
    doc->SetServoRestyleRootDirtyBits(doc->GetServoRestyleRootDirtyBits() |
                                      aBits);
    return;
  }

  nsINode* parent = aElement->GetFlattenedTreeParentNodeForStyle();
  if (!parent) {
    // The element is not in the flattened tree, bail.
    return;
  }

  if (MOZ_LIKELY(parent->IsElement())) {
    // If our parent is unstyled, we can inductively assume that it will be
    // traversed when the time is right, and that the traversal will reach us
    // when it happens. Nothing left to do.
    if (!parent->AsElement()->HasServoData()) {
      return;
    }

    // Similarly, if our parent already has the bit we're propagating, we can
    // assume everything is already set up.
    if (parent->HasAllStyleFlags(aBits)) {
      return;
    }

    // If the parent is styled but is display:none, we're done.
    //
    // We can't check for a frame here, since <frame> elements inside <frameset>
    // still need to generate a frame, even if they're display: none. :(
    //
    // The servo traversal doesn't keep style data under display: none subtrees,
    // so in order for it to not need to cleanup each time anything happens in a
    // display: none subtree, we keep it clean.
    //
    // Also, we can't be much more smarter about using the parent's frame in
    // order to avoid work here, because since the style system keeps style data
    // in, e.g., subtrees under a leaf frame, missing restyles and such in there
    // has observable behavior via getComputedStyle, for example.
    if (Servo_Element_IsDisplayNone(parent->AsElement())) {
      return;
    }
  }

  if (PresShell* presShell = doc->GetPresShell()) {
    presShell->EnsureStyleFlush();
  }

  MOZ_ASSERT(parent->IsElement() || parent == doc);

  // The bit checks below rely on this to arrive to useful conclusions about the
  // shape of the tree.
  AssertNoBitsPropagatedFrom(existingRoot);

  // If there's no existing restyle root, or if the root is already aElement,
  // just note the root+bits and return.
  if (!existingRoot) {
    doc->SetServoRestyleRoot(aElement, aBits);
    return;
  }

  // There is an existing restyle root - walk up the tree from our element,
  // propagating bits as we go.
  const bool reachedDocRoot =
      !parent->IsElement() ||
      !PropagateBits(parent->AsElement(), aBits, existingRoot, aBits);

  const auto existingBits = doc->GetServoRestyleRootDirtyBits();
  if (!reachedDocRoot || existingRoot == doc) {
    // We're a descendant of the existing root. All that's left to do is to
    // make sure the bit we propagated is also registered on the root.
    doc->SetServoRestyleRoot(existingRoot, existingBits | aBits);
  } else {
    // We reached the root without crossing the pre-existing restyle root. We
    // now need to find the nearest common ancestor, so climb up from the
    // existing root, extending bits along the way.
    Element* rootParent = existingRoot->GetFlattenedTreeParentElementForStyle();
    // We can stop at the first occurrence of `aBits` in order to find the
    // common ancestor.
    if (Element* commonAncestor =
            PropagateBits(rootParent, existingBits, aElement, aBits)) {
      MOZ_ASSERT(commonAncestor == aElement ||
                 commonAncestor ==
                     nsContentUtils::GetCommonFlattenedTreeAncestorForStyle(
                         aElement, rootParent));

      // We found a common ancestor. Make that the new style root, and clear the
      // bits between the new style root and the document root.
      doc->SetServoRestyleRoot(commonAncestor, existingBits | aBits);
      Element* curr = commonAncestor;
      while ((curr = curr->GetFlattenedTreeParentElementForStyle())) {
        MOZ_ASSERT(curr->HasAllStyleFlags(aBits));
        curr->UnsetStyleFlags(aBits);
      }
      AssertNoBitsPropagatedFrom(commonAncestor);
    } else {
      // We didn't find a common ancestor element. That means we're descended
      // from two different document style roots, so the common ancestor is the
      // document.
      doc->SetServoRestyleRoot(doc, existingBits | aBits);
    }
  }

  // See the comment in Document::SetServoRestyleRoot about the !IsElement()
  // check there. Same justification here.
  MOZ_ASSERT(aElement == doc->GetServoRestyleRoot() ||
             !doc->GetServoRestyleRoot()->IsElement() ||
             nsContentUtils::ContentIsFlattenedTreeDescendantOfForStyle(
                 aElement, doc->GetServoRestyleRoot()));
  MOZ_ASSERT(aElement == doc->GetServoRestyleRoot() ||
             !doc->GetServoRestyleRoot()->IsElement() || !parent->IsElement() ||
             BitsArePropagated(parent->AsElement(), aBits,
                               doc->GetServoRestyleRoot()));
  MOZ_ASSERT(doc->GetServoRestyleRootDirtyBits() & aBits);
}

void Element::NoteDirtySubtreeForServo() {
  MOZ_ASSERT(IsInComposedDoc());
  MOZ_ASSERT(HasServoData());

  Document* doc = GetComposedDoc();
  nsINode* existingRoot = doc->GetServoRestyleRoot();
  const auto existingBits =
      existingRoot ? doc->GetServoRestyleRootDirtyBits() : NodeStyleFlags(0);

  if (existingRoot && existingRoot->IsElement() && existingRoot != this &&
      nsContentUtils::ContentIsFlattenedTreeDescendantOfForStyle(
          existingRoot->AsElement(), this)) {
    PropagateBits(
        existingRoot->AsElement()->GetFlattenedTreeParentElementForStyle(),
        existingBits, this, existingBits);

    doc->ClearServoRestyleRoot();
  }

  NoteDirtyElement(this, existingBits | NodeStyleFlags::HasDirtyDescendants);
}

void Element::NoteDirtyForServo() {
  NoteDirtyElement(this, NodeStyleFlags::HasDirtyDescendants);
}

void Element::NoteDescendantsNeedFramesForServo() {
  // Since lazy frame construction can be required for non-element nodes, this
  // Note() method operates on the parent of the frame-requiring content, unlike
  // the other Note() methods above (which operate directly on the element that
  // needs processing).
  NoteDirtyElement(this, NodeStyleFlags::DescendantsNeedFrames);
  SetStyleFlags(NodeStyleFlags::DescendantsNeedFrames);
}

double Element::FirstLineBoxBSize() const {
  const nsBlockFrame* frame = do_QueryFrame(GetPrimaryFrame());
  if (!frame) {
    return 0.0;
  }
  nsBlockFrame::ConstLineIterator line = frame->LinesBegin();
  nsBlockFrame::ConstLineIterator lineEnd = frame->LinesEnd();
  return line != lineEnd
             ? nsPresContext::AppUnitsToDoubleCSSPixels(line->BSize())
             : 0.0;
}

// static
nsAtom* Element::GetEventNameForAttr(nsAtom* aAttr) {
  if (aAttr == nsGkAtoms::onwebkitanimationend) {
    return nsGkAtoms::onwebkitAnimationEnd;
  }
  if (aAttr == nsGkAtoms::onwebkitanimationiteration) {
    return nsGkAtoms::onwebkitAnimationIteration;
  }
  if (aAttr == nsGkAtoms::onwebkitanimationstart) {
    return nsGkAtoms::onwebkitAnimationStart;
  }
  if (aAttr == nsGkAtoms::onwebkittransitionend) {
    return nsGkAtoms::onwebkitTransitionEnd;
  }
  return aAttr;
}

void Element::RegUnRegAccessKey(bool aDoReg) {
  // first check to see if we have an access key
  nsAutoString accessKey;
  GetAttr(nsGkAtoms::accesskey, accessKey);
  if (accessKey.IsEmpty()) {
    return;
  }

  // We have an access key, so get the ESM from the pres context.
  if (nsPresContext* presContext = GetPresContext(eForComposedDoc)) {
    EventStateManager* esm = presContext->EventStateManager();

    // Register or unregister as appropriate.
    if (aDoReg) {
      esm->RegisterAccessKey(this, (uint32_t)accessKey.First());
    } else {
      esm->UnregisterAccessKey(this, (uint32_t)accessKey.First());
    }
  }
}

/* https://html.spec.whatwg.org/#target-for-html-insertion */
static FragmentOrElement* TargetForHTMLInsertion(Element* aElement) {
  if (auto* templateElement = HTMLTemplateElement::FromNode(aElement)) {
    return templateElement->Content();
  }
  return aElement;
}

void Element::SetHTML(const nsAString& aHTML, const SetHTMLOptions& aOptions,
                      ErrorResult& aError) {
  nsContentUtils::SetHTML(this, this, aHTML, aOptions, aError);
}

/* https://html.spec.whatwg.org/#dom-element-appendhtml */
void Element::AppendHTML(const nsAString& aHTML, const SetHTMLOptions& aOptions,
                         ErrorResult& aError) {
  RefPtr<FragmentOrElement> target = TargetForHTMLInsertion(this);
  nsContentUtils::SetHTML(target, this, aHTML, aOptions, aError,
                          nsContentUtils::HTMLInsertMode::Insert);
}

/* https://html.spec.whatwg.org/#dom-element-prependhtml */
void Element::PrependHTML(const nsAString& aHTML,
                          const SetHTMLOptions& aOptions, ErrorResult& aError) {
  RefPtr<FragmentOrElement> target = TargetForHTMLInsertion(this);
  nsContentUtils::SetHTML(target, this, aHTML, aOptions, aError,
                          nsContentUtils::HTMLInsertMode::Insert,
                          target->GetFirstChild());
}

void Element::GetHTML(const GetHTMLOptions& aOptions, nsAString& aResult) {
  if (aOptions.mSerializableShadowRoots || !aOptions.mShadowRoots.IsEmpty()) {
    nsContentUtils::SerializeNodeToMarkup<SerializeShadowRoots::Yes>(
        this, true, aResult, aOptions.mSerializableShadowRoots,
        aOptions.mShadowRoots);
  } else {
    nsContentUtils::SerializeNodeToMarkup<SerializeShadowRoots::No>(
        this, true, aResult, aOptions.mSerializableShadowRoots,
        aOptions.mShadowRoots);
  }
}

StylePropertyMapReadOnly* Element::ComputedStyleMap() {
  nsDOMSlots* slots = DOMSlots();

  if (!slots->mComputedStyleMap) {
    slots->mComputedStyleMap = MakeRefPtr<StylePropertyMapReadOnly>(this);
  }

  return slots->mComputedStyleMap;
}

bool Element::Translate() const {
  if (const auto* parent = Element::FromNodeOrNull(mParent)) {
    return parent->Translate();
  }
  return true;
}

EditorBase* Element::GetExtantEditor() const {
  if (!IsInComposedDoc()) {
    return nullptr;
  }
  const bool isInDesignMode = IsInDesignMode();
  // Even if a text control element is an editing host, TextEditor handles
  // user input.  Therefore, we should return TextEditor (or nullptr) in this
  // case.  Note that text control element in the design mode does not work as
  // a text control.  Therefore, in that case, we should return HTMLEditor.
  if (!isInDesignMode) {
    if (const auto* textControlElement = TextControlElement::FromNode(this)) {
      if (textControlElement->IsSingleLineTextControlOrTextArea()) {
        return textControlElement->GetExtantTextEditor();
      }
    }
  }

  if (!isInDesignMode && !IsEditable()) {
    return nullptr;
  }
  // FYI: This never creates HTMLEditor immediately.
  nsDocShell* const docShell = nsDocShell::Cast(OwnerDoc()->GetDocShell());
  return docShell ? docShell->GetHTMLEditorInternal() : nullptr;
}

/* https://html.spec.whatwg.org/#dom-element-sethtmlunsafe */
void Element::SetHTMLUnsafe(const TrustedHTMLOrString& aHTML,
                            const SetHTMLUnsafeOptions& aOptions,
                            nsIPrincipal* aSubjectPrincipal,
                            ErrorResult& aError) {
  Maybe<nsAutoString> compliantStringHolder;
  const nsAString* html = nsContentUtils::GetCompliantHTMLForInsertion(
      aHTML, u"Element setHTMLUnsafe"_ns, *this, aSubjectPrincipal,
      compliantStringHolder, aError);
  if (aError.Failed()) {
    return;
  }
  nsContentUtils::SetHTMLUnsafe(this, this, *html, aOptions, aError);
}

/* https://html.spec.whatwg.org/#dom-element-appendhtmlunsafe */
void Element::AppendHTMLUnsafe(const TrustedHTMLOrString& aHTML,
                               const SetHTMLUnsafeOptions& aOptions,
                               nsIPrincipal* aSubjectPrincipal,
                               ErrorResult& aError) {
  Maybe<nsAutoString> compliantStringHolder;
  const nsAString* html = nsContentUtils::GetCompliantHTMLForInsertion(
      aHTML, u"Element appendHTMLUnsafe"_ns, *this, aSubjectPrincipal,
      compliantStringHolder, aError);
  if (aError.Failed()) {
    return;
  }
  RefPtr<FragmentOrElement> target = TargetForHTMLInsertion(this);
  nsContentUtils::SetHTMLUnsafe(target, this, *html, aOptions, aError,
                                nsContentUtils::HTMLInsertMode::Insert);
}

/* https://html.spec.whatwg.org/#dom-element-prependhtmlunsafe */
void Element::PrependHTMLUnsafe(const TrustedHTMLOrString& aHTML,
                                const SetHTMLUnsafeOptions& aOptions,
                                nsIPrincipal* aSubjectPrincipal,
                                ErrorResult& aError) {
  Maybe<nsAutoString> compliantStringHolder;
  const nsAString* html = nsContentUtils::GetCompliantHTMLForInsertion(
      aHTML, u"Element prependHTMLUnsafe"_ns, *this, aSubjectPrincipal,
      compliantStringHolder, aError);
  if (aError.Failed()) {
    return;
  }
  RefPtr<FragmentOrElement> target = TargetForHTMLInsertion(this);
  RefPtr<nsINode> firstChild = target->GetFirstChild();
  nsContentUtils::SetHTMLUnsafe(target, this, *html, aOptions, aError,
                                nsContentUtils::HTMLInsertMode::Insert,
                                firstChild);
}

/* https://html.spec.whatwg.org/#dom-element-streamappendhtmlunsafe */
already_AddRefed<WritableStream> Element::StreamAppendHTMLUnsafe(
    const SetHTMLUnsafeOptions& aOptions, ErrorResult& aError) {
  RefPtr<FragmentOrElement> target = TargetForHTMLInsertion(this);
  if (target->IsHTMLElement(nsGkAtoms::html)) {
    aError.ThrowHierarchyRequestError(
        "Cannot stream HTML into the root element.");
    return nullptr;
  }
  return nsContentUtils::StreamAppendHTMLUnsafe(target, this, aOptions, aError);
}

// https://html.spec.whatwg.org/#event-beforematch
void Element::FireBeforematchEvent(ErrorResult& aRv) {
  RefPtr<Event> event = NS_NewDOMEvent(this, nullptr, nullptr);
  event->InitEvent(u"beforematch"_ns,
                   /*aCanBubble=*/true,
                   /*aCancelable=*/false);

  event->SetTrusted(true);
  DispatchEvent(*event, aRv);
}

bool Element::BlockingContainsRender() const {
  const nsAttrValue* attrValue = GetParsedAttr(nsGkAtoms::blocking);
  if (!attrValue || !StaticPrefs::dom_element_blocking_enabled()) {
    return false;
  }
  return attrValue->Contains(nsGkAtoms::render, eIgnoreCase);
}

void Element::UnblockRenderingIfNotPotentiallyRenderBlocking() {
  if (StaticPrefs::dom_element_blocking_enabled() &&
      !IsPotentiallyRenderBlocking()) {
    OwnerDoc()->UnblockRendering(*this);
  }
}

static bool IsOffsetParent(nsIFrame* aFrame) {
  LayoutFrameType frameType = aFrame->Type();

  if (frameType == LayoutFrameType::TableCell ||
      frameType == LayoutFrameType::TableWrapper) {
    // Per the IDL for Element, only td, th, and table are acceptable
    // offsetParents apart from body or positioned elements; we need to check
    // the content type as well as the frame type so we ignore anonymous tables
    // created by an element with display: table-cell with no actual table
    nsIContent* content = aFrame->GetContent();

    return content->IsAnyOfHTMLElements(nsGkAtoms::table, nsGkAtoms::td,
                                        nsGkAtoms::th);
  }
  return false;
}

struct OffsetResult {
  Element* mParent = nullptr;
  nsRect mRect;
};

static OffsetResult GetUnretargetedOffsetsFor(const Element& aElement) {
  nsIFrame* frame = aElement.GetPrimaryFrame();
  if (!frame) {
    return {};
  }

  nsIFrame* styleFrame = nsLayoutUtils::GetStyleFrame(frame);

  nsIFrame* parent = frame->GetParent();
  nsPoint origin(0, 0);

  nsIContent* offsetParent = nullptr;
  Element* docElement = aElement.GetComposedDoc()->GetRootElement();
  nsIContent* content = frame->GetContent();
  const auto effectiveZoom = frame->Style()->EffectiveZoom();

  if (content &&
      (content->IsHTMLElement(nsGkAtoms::body) || content == docElement)) {
    parent = frame;
  } else {
    const bool isPositioned = styleFrame->IsAbsPosContainingBlock();
    const bool isAbsolutelyPositioned = frame->IsAbsolutelyPositioned();
    origin += frame->GetPositionIgnoringScrolling();

    for (; parent; parent = parent->GetParent()) {
      content = parent->GetContent();

      // Stop at the first ancestor that is positioned.
      if (parent->IsAbsPosContainingBlock()) {
        offsetParent = content;
        break;
      }

      // WebKit-ism: offsetParent stops at zoom changes.
      // See https://github.com/w3c/csswg-drafts/issues/10252
      if (effectiveZoom != parent->Style()->EffectiveZoom()) {
        offsetParent = content;
        break;
      }

      // Add the parent's origin to our own to get to the
      // right coordinate system.
      const bool isOffsetParent = !isPositioned && IsOffsetParent(parent);
      if (!isOffsetParent) {
        origin += parent->GetPositionIgnoringScrolling();
      }

      if (content) {
        // If we've hit the document element, break here.
        if (content == docElement) {
          break;
        }

        // Break if the ancestor frame type makes it suitable as offset parent
        // and this element is *not* positioned or if we found the body element.
        if (isOffsetParent || content->IsHTMLElement(nsGkAtoms::body)) {
          offsetParent = content;
          break;
        }
      }
    }

    if (isAbsolutelyPositioned && !offsetParent &&
        !frame->GetParent()->IsViewportFrame()) {
      // If this element is absolutely positioned, but we don't have
      // an offset parent it means this element is an absolutely
      // positioned child that's not nested inside another positioned
      // element, in this case the element's frame's parent is the
      // frame for the HTML element so we fail to find the body in the
      // parent chain. We want the offset parent in this case to be
      // the body, so we just get the body element from the document.
      //
      // We use GetBodyElement() here, not GetBody(), because we don't want to
      // end up with framesets here.
      offsetParent = aElement.GetComposedDoc()->GetBodyElement();
    }
  }

  // Make the position relative to the padding edge.
  if (parent) {
    const nsStyleBorder* border = parent->StyleBorder();
    origin.x -= border->GetComputedBorderWidth(eSideLeft);
    origin.y -= border->GetComputedBorderWidth(eSideTop);
  }

  // Get the union of all rectangles in this and continuation frames.
  // It doesn't really matter what we use as aRelativeTo here, since
  // we only care about the size. We just have to use something non-null.
  nsRect rcFrame = nsLayoutUtils::GetAllInFlowRectsUnion(frame, frame);
  rcFrame.MoveTo(origin);
  return {Element::FromNodeOrNull(offsetParent), rcFrame};
}

static bool ShouldBeRetargeted(const Element& aReferenceElement,
                               const Element& aElementToMaybeRetarget) {
  ShadowRoot* shadow = aElementToMaybeRetarget.GetContainingShadow();
  if (!shadow) {
    return false;
  }
  for (ShadowRoot* scope = aReferenceElement.GetContainingShadow(); scope;
       scope = scope->Host()->GetContainingShadow()) {
    if (scope == shadow) {
      return false;
    }
  }

  return true;
}

Element* Element::GetOffsetRect(CSSIntRect& aRect) {
  aRect = CSSIntRect();

  nsIFrame* frame = GetPrimaryFrame(FlushType::Layout);
  if (!frame) {
    return nullptr;
  }

  OffsetResult thisResult = GetUnretargetedOffsetsFor(*this);
  nsRect rect = thisResult.mRect;
  Element* parent = thisResult.mParent;
  while (parent && ShouldBeRetargeted(*this, *parent)) {
    OffsetResult result = GetUnretargetedOffsetsFor(*parent);
    rect += result.mRect.TopLeft();
    parent = result.mParent;
  }

  aRect = CSSIntRect::FromAppUnitsRounded(
      frame->Style()->EffectiveZoom().Unzoom(rect));
  return parent;
}

}  // namespace mozilla::dom
