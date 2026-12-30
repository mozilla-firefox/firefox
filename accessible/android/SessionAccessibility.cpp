/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "SessionAccessibility.h"

#include "AccAttributes.h"
#include "AccessibilityEvent.h"
#include "AndroidBridge.h"
#include "AndroidUiThread.h"
#include "DocAccessibleParent.h"
#include "DocAccessibleWrap.h"
#include "IDSet.h"
#include "JavaBuiltins.h"
#include "LocalAccessible-inl.h"
#include "Pivot.h"
#include "mozilla/MouseEvents.h"
#include "mozilla/PresShell.h"
#include "mozilla/a11y/Accessible.h"
#include "mozilla/a11y/DocAccessibleParent.h"
#include "mozilla/a11y/DocManager.h"
#include "mozilla/a11y/HyperTextAccessibleBase.h"
#include "mozilla/dom/BrowserParent.h"
#include "mozilla/dom/CanonicalBrowsingContext.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/DocumentInlines.h"
#include "mozilla/dom/MouseEventBinding.h"
#include "mozilla/dom/WindowGlobalParent.h"
#include "mozilla/intl/FluentArg.h"
#include "mozilla/jni/GeckoBundleUtils.h"
#include "mozilla/jni/NativesInlines.h"
#include "mozilla/widget/GeckoViewSupport.h"
#include "nsAccUtils.h"
#include "nsAccessibilityService.h"
#include "nsContentUtils.h"
#include "nsIAccessiblePivot.h"
#include "nsThreadUtils.h"

#ifdef DEBUG
#  include <android/log.h>
#  define AALOG(args...) \
    __android_log_print(ANDROID_LOG_INFO, "GeckoAccessibilityNative", ##args)
#else
#  define AALOG(args...) \
    do {                 \
    } while (0)
#endif

using namespace mozilla::a11y;

// IDs should be a positive 32bit integer.
IDSet sIDSet(31UL);

class Settings final
    : public mozilla::java::SessionAccessibility::Settings::Natives<Settings> {
 public:
  static void ToggleNativeAccessibility(bool aEnable) {
    if (aEnable) {
      GetOrCreateAccService();
    } else if (PlatformDisabledState() != ePlatformIsForceEnabled) {
      // Accessibility isn't force enabled, so shut it down.
      MaybeShutdownAccService(nsAccessibilityService::ePlatformAPI);
    }
  }
};

static constexpr int32_t kMaxLocalizedHeadingLevel = 6;

struct LocalizedStrings {
  nsTHashMap<role, nsString> mRoles;
  // Keyed by Accessible::LandmarkRole().
  nsTHashMap<nsStaticAtom*, nsString> mLandmarks;
  // Indexed by heading level - 1.
  nsString mHeadingLevels[kMaxLocalizedHeadingLevel];
  nsString mStateRequired;
  nsString mStatePartiallyChecked;
};

constinit static LocalizedStrings sLocalizedStrings;

static bool FormatString(const nsACString& aL10nId, nsAString& aResult,
                         const nsTArray<mozilla::intl::FluentArg>& aArgs = {}) {
  if (NS_SUCCEEDED(nsContentUtils::FormatFluentString(
          mozilla::dom::FluentResourceFile::DOM_ACCESSIBLE, aL10nId, aArgs,
          aResult))) {
    return true;
  }
  aResult.Truncate();
  return false;
}

static void GetRoleDescription(Accessible* aAccessible, role aRole,
                               AccAttributes* aAttributes,
                               nsAString& aGeckoRole,
                               nsAString& aRoleDescription) {
  MOZ_ASSERT(XRE_IsParentProcess());

  GetAccService()->GetStringRole(aRole, aGeckoRole);

  if (aRole == roles::HEADING && aAttributes) {
    // The heading level is an attribute, so we need that.
    auto level = aAttributes->GetAttribute<int32_t>(nsGkAtoms::level);
    if (level && *level >= 1 && *level <= kMaxLocalizedHeadingLevel) {
      const nsString& str = sLocalizedStrings.mHeadingLevels[*level - 1];
      if (!str.IsEmpty()) {
        aRoleDescription.Assign(str);
        return;
      }
    }
  }

  if (aRole == roles::LANDMARK || aRole == roles::REGION) {
    if (nsStaticAtom* landmark = aAccessible->LandmarkRole()) {
      if (auto str = sLocalizedStrings.mLandmarks.Lookup(landmark)) {
        aRoleDescription.Assign(*str);
        return;
      }
    }
  }

  if (auto str = sLocalizedStrings.mRoles.Lookup(aRole)) {
    aRoleDescription.Assign(*str);
  }
}

SessionAccessibility::SessionAccessibility(
    jni::NativeWeakPtr<widget::GeckoViewSupport> aWindow,
    java::SessionAccessibility::NativeProvider::Param aSessionAccessibility)
    : mWindow(aWindow), mSessionAccessibility(aSessionAccessibility) {}

void SessionAccessibility::SetAttached(bool aAttached,
                                       already_AddRefed<Runnable> aRunnable) {
  if (RefPtr<nsThread> uiThread = GetAndroidUiThread()) {
    uiThread->Dispatch(NS_NewRunnableFunction(
        "SessionAccessibility::Attach",
        [aAttached,
         sa = java::SessionAccessibility::NativeProvider::GlobalRef(
             mSessionAccessibility),
         runnable = RefPtr<Runnable>(aRunnable)] {
          sa->SetAttached(aAttached);
          if (runnable) {
            runnable->Run();
          }
        }));
  }
}

void SessionAccessibility::Init() {
  java::SessionAccessibility::NativeProvider::Natives<
      SessionAccessibility>::Init();
  Settings::Init();
}

void SessionAccessibility::InitLocalizedStrings() {
  FormatString("a11y-android-state-required"_ns,
               sLocalizedStrings.mStateRequired);
  FormatString("a11y-android-state-partially-checked"_ns,
               sLocalizedStrings.mStatePartiallyChecked);

  for (int32_t level = 1; level <= kMaxLocalizedHeadingLevel; level++) {
    nsAutoString levelString;
    levelString.AppendInt(level);
    AutoTArray<intl::FluentArg, 1> args;
    args.AppendElement(intl::FluentArg("level"_ns, levelString));
    FormatString("a11y-android-heading-level"_ns,
                 sLocalizedStrings.mHeadingLevels[level - 1], args);
  }

  struct RoleString {
    role mRole;
    nsLiteralCString mL10nId;
  };
  static const RoleString kRoleStrings[] = {
      {roles::MENUBAR, "a11y-android-role-menubar"_ns},
      {roles::SCROLLBAR, "a11y-android-role-scrollbar"_ns},
      {roles::ALERT, "a11y-role-alert"_ns},
      {roles::MENUPOPUP, "a11y-android-role-menupopup"_ns},
      {roles::DOCUMENT, "a11y-role-document"_ns},
      {roles::PANE, "a11y-android-role-pane"_ns},
      {roles::DIALOG, "a11y-role-dialog"_ns},
      {roles::SEPARATOR, "a11y-role-separator"_ns},
      {roles::TOOLBAR, "a11y-android-role-toolbar"_ns},
      {roles::STATUSBAR, "a11y-android-role-statusbar"_ns},
      {roles::COLUMNHEADER, "a11y-android-role-columnheader"_ns},
      {roles::ROWHEADER, "a11y-android-role-rowheader"_ns},
      {roles::LINK, "a11y-android-role-link"_ns},
      {roles::OUTLINE, "a11y-android-role-outline"_ns},
      {roles::OUTLINEITEM, "a11y-android-role-outlineitem"_ns},
      {roles::PAGETAB, "a11y-role-tab"_ns},
      {roles::PROPERTYPAGE, "a11y-android-role-propertypage"_ns},
      {roles::COMBOBOX, "a11y-android-role-combobox"_ns},
      {roles::SPINBUTTON, "a11y-android-role-spinbutton"_ns},
      {roles::DIAGRAM, "a11y-android-role-diagram"_ns},
      {roles::ANIMATION, "a11y-android-role-animation"_ns},
      {roles::BUTTONMENU, "a11y-android-role-buttonmenu"_ns},
      {roles::WHITESPACE, "a11y-android-role-whitespace"_ns},
      {roles::PAGETABLIST, "a11y-android-role-pagetablist"_ns},
      {roles::CANVAS, "a11y-android-role-canvas"_ns},
      {roles::CHECK_MENU_ITEM, "a11y-android-role-checkmenuitem"_ns},
      {roles::RADIO_MENU_ITEM, "a11y-android-role-radiomenuitem"_ns},
      {roles::TEXT_CONTAINER, "a11y-android-role-textcontainer"_ns},
      {roles::TOGGLE_BUTTON, "a11y-android-role-togglebutton"_ns},
      {roles::TREE_TABLE, "a11y-android-role-treetable"_ns},
      {roles::CAPTION, "a11y-android-role-caption"_ns},
      {roles::HEADING, "a11y-role-heading"_ns},
      {roles::COMBOBOX_LIST, "a11y-android-role-comboboxlist"_ns},
      {roles::COMBOBOX_OPTION, "a11y-android-role-comboboxoption"_ns},
      {roles::IMAGE_MAP, "a11y-android-role-imagemap"_ns},
      {roles::OPTION, "a11y-android-role-listboxoption"_ns},
      {roles::LISTBOX, "a11y-android-role-listbox"_ns},
      {roles::FLAT_EQUATION, "a11y-android-role-flatequation"_ns},
      {roles::NOTE, "a11y-role-note"_ns},
      {roles::FIGURE, "a11y-role-figure"_ns},
      {roles::DEFINITION_LIST, "a11y-android-role-definitionlist"_ns},
      {roles::TERM, "a11y-role-term"_ns},
      {roles::DEFINITION, "a11y-role-definition"_ns},
      {roles::SUMMARY, "a11y-role-summary"_ns},
      {roles::MATHML_TABLE, "a11y-android-role-mathmltable"_ns},
      {roles::MATHML_CELL, "a11y-android-role-mathmlcell"_ns},
      {roles::MATHML_ENCLOSED, "a11y-android-role-mathmlenclosed"_ns},
      {roles::MATHML_FRACTION, "a11y-android-role-mathmlfraction"_ns},
      {roles::MATHML_ROOT, "a11y-android-role-mathmlroot"_ns},
      {roles::MATHML_SQUARE_ROOT, "a11y-android-role-mathmlsquareroot"_ns},
      {roles::SUBSCRIPT, "a11y-android-role-subscript"_ns},
      {roles::SUPERSCRIPT, "a11y-android-role-superscript"_ns},
      {roles::NAVIGATION, "a11y-landmark-navigation"_ns},
      {roles::REGION, "a11y-landmark-region"_ns},
  };
  for (const RoleString& entry : kRoleStrings) {
    nsString localized;
    if (FormatString(entry.mL10nId, localized)) {
      sLocalizedStrings.mRoles.InsertOrUpdate(entry.mRole,
                                              std::move(localized));
    }
  }

  struct LandmarkString {
    nsStaticAtom* mLandmark;
    nsLiteralCString mL10nId;
  };
  static const LandmarkString kLandmarkStrings[] = {
      {nsGkAtoms::banner, "a11y-landmark-banner"_ns},
      {nsGkAtoms::complementary, "a11y-landmark-complementary"_ns},
      {nsGkAtoms::contentinfo, "a11y-landmark-content-info"_ns},
      {nsGkAtoms::main, "a11y-landmark-main"_ns},
      {nsGkAtoms::navigation, "a11y-landmark-navigation"_ns},
      {nsGkAtoms::region, "a11y-landmark-region"_ns},
      {nsGkAtoms::search, "a11y-landmark-search"_ns},
  };
  for (const LandmarkString& entry : kLandmarkStrings) {
    nsString localized;
    if (FormatString(entry.mL10nId, localized)) {
      sLocalizedStrings.mLandmarks.InsertOrUpdate(entry.mLandmark,
                                                  std::move(localized));
    }
  }
}

void SessionAccessibility::ClearLocalizedStrings() { sLocalizedStrings = {}; }

void SessionAccessibility::GetNodeInfo(int32_t aID,
                                       mozilla::jni::Object::Param aNodeInfo) {
  MOZ_ASSERT(AndroidBridge::IsJavaUiThread());
  ReleasableMonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  java::GeckoBundle::GlobalRef ret = nullptr;
  RefPtr<SessionAccessibility> self(this);
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (acc->IsLocal()) {
      mal.Unlock();
      nsAppShell::SyncRunEvent(
          [this, self, aID, aNodeInfo = jni::Object::GlobalRef(aNodeInfo)] {
            if (Accessible* acc = GetAccessibleByID(aID)) {
              PopulateNodeInfo(acc, aNodeInfo);
            } else {
              AALOG("oops, nothing for %d", aID);
            }
          });
    } else {
      PopulateNodeInfo(acc, aNodeInfo);
    }
  } else {
    AALOG("oops, nothing for %d", aID);
  }
}

int SessionAccessibility::GetNodeClassName(int32_t aID) {
  MOZ_ASSERT(AndroidBridge::IsJavaUiThread());
  ReleasableMonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  int32_t classNameEnum = java::SessionAccessibility::CLASSNAME_VIEW;
  RefPtr<SessionAccessibility> self(this);
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (acc->IsLocal()) {
      mal.Unlock();
      nsAppShell::SyncRunEvent([this, self, aID, &classNameEnum] {
        if (Accessible* acc = GetAccessibleByID(aID)) {
          classNameEnum = AccessibleWrap::AndroidClass(acc);
        }
      });
    } else {
      classNameEnum = AccessibleWrap::AndroidClass(acc);
    }
  }

  return classNameEnum;
}

void SessionAccessibility::SetText(int32_t aID, jni::String::Param aText) {
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (acc->IsRemote()) {
      acc->AsRemote()->ReplaceText(PromiseFlatString(aText->ToString()));
    } else if (acc->AsLocal()->IsHyperText()) {
      acc->AsLocal()->AsHyperText()->ReplaceText(aText->ToString());
    }
  }
}

void SessionAccessibility::Click(int32_t aID) {
  MOZ_ASSERT(NS_IsMainThread());
  MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  if (Accessible* acc = GetAccessibleByID(aID)) {
    acc->DoAction(0);
  }
}

void SessionAccessibility::ChangeValueBySteps(int32_t aID, double aSteps) {
  MOZ_ASSERT(NS_IsMainThread());
  MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  if (Accessible* acc = GetAccessibleByID(aID)) {
    double newValue = acc->CurValue() + (acc->Step() * aSteps);
    acc->SetCurValue(newValue);
  }
}

bool SessionAccessibility::Pivot(int32_t aID, int32_t aGranularity,
                                 bool aForward, bool aInclusive) {
  MOZ_ASSERT(AndroidBridge::IsJavaUiThread());
  MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  RefPtr<SessionAccessibility> self(this);
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (acc->IsLocal()) {
      nsAppShell::PostEvent(
          [this, self, aID, aGranularity, aForward, aInclusive] {
            MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
            if (Accessible* _acc = GetAccessibleByID(aID)) {
              MOZ_ASSERT(_acc->IsLocal());
              if (Accessible* result = AccessibleWrap::DoPivot(
                      _acc, aGranularity, aForward, aInclusive)) {
                SendAccessibilityFocusedEvent(result, true);
              }
            }
          });
      return true;
    }
    Accessible* result =
        AccessibleWrap::DoPivot(acc, aGranularity, aForward, aInclusive);
    if (result) {
      int32_t virtualViewID = GetOrAssignVirtualViewID(result);
      nsAppShell::PostEvent([this, self, virtualViewID] {
        MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
        if (Accessible* acc = GetAccessibleByID(virtualViewID)) {
          SendAccessibilityFocusedEvent(acc, true);
        }
      });
      return true;
    }
  }

  return false;
}

void SessionAccessibility::ExploreByTouch(int32_t aID, float aX, float aY) {
  MOZ_ASSERT(AndroidBridge::IsJavaUiThread());
  MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  RefPtr<SessionAccessibility> self(this);
  if (Accessible* origin = GetAccessibleByID(aID)) {
    if (origin->IsLocal()) {
      nsAppShell::PostEvent([this, self, aID, aX, aY] {
        MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
        if (Accessible* origin = GetAccessibleByID(aID)) {
          if (Accessible* result =
                  AccessibleWrap::ExploreByTouch(origin, aX, aY)) {
            SendHoverEnterEvent(result);
          }
        }
      });
    } else {
      if (Accessible* result = AccessibleWrap::ExploreByTouch(origin, aX, aY)) {
        int32_t resultID = GetOrAssignVirtualViewID(result);
        nsAppShell::PostEvent([this, self, resultID] {
          MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
          if (Accessible* result = GetAccessibleByID(resultID)) {
            SendHoverEnterEvent(result);
          }
        });
      }
    }
  }
}

static void GetSelectionOrCaret(HyperTextAccessibleBase* aHyperTextAcc,
                                int32_t* aStartOffset, int32_t* aEndOffset) {
  if (!aHyperTextAcc->SelectionBoundsAt(0, aStartOffset, aEndOffset)) {
    *aStartOffset = *aEndOffset = aHyperTextAcc->CaretOffset();
  }
}

static void AdjustCaretToTextNavigation(Accessible* aAccessible,
                                        int32_t aStartOffset,
                                        int32_t aEndOffset, bool aForward,
                                        bool aSelect) {
  MOZ_ASSERT(NS_IsMainThread());
  if (!(aAccessible->State() & states::EDITABLE)) {
    return;
  }

  HyperTextAccessibleBase* editable = aAccessible->AsHyperTextBase();
  MOZ_ASSERT(editable);
  if (!editable) {
    return;
  }

  int32_t newOffset = aForward ? aEndOffset : aStartOffset;
  if (aSelect) {
    int32_t anchor = editable->CaretOffset();
    if (editable->SelectionCount()) {
      int32_t startSel, endSel;
      GetSelectionOrCaret(editable, &startSel, &endSel);
      anchor = startSel == anchor ? endSel : startSel;
    }
    editable->SetSelectionBoundsAt(0, anchor, newOffset);
  } else {
    editable->SetCaretOffset(newOffset);
  }
}

bool SessionAccessibility::NavigateText(int32_t aID, int32_t aGranularity,
                                        int32_t aStartOffset,
                                        int32_t aEndOffset, bool aForward,
                                        bool aSelect) {
  MOZ_ASSERT(AndroidBridge::IsJavaUiThread());
  MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
  RefPtr<SessionAccessibility> self(this);
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (acc->IsLocal()) {
      nsAppShell::PostEvent([this, self, aID, aGranularity, aStartOffset,
                             aEndOffset, aForward, aSelect] {
        MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
        if (Accessible* _acc = GetAccessibleByID(aID)) {
          auto result = AccessibleWrap::NavigateText(
              _acc, aGranularity, aStartOffset, aEndOffset, aForward, aSelect);

          if (result) {
            SendTextTraversedEvent(_acc, result->first, result->second);
            AdjustCaretToTextNavigation(_acc, result->first, result->second,
                                        aForward, aSelect);
          }
        }
      });
      return true;
    } else {
      auto result = AccessibleWrap::NavigateText(
          acc, aGranularity, aStartOffset, aEndOffset, aForward, aSelect);
      if (result) {
        nsAppShell::PostEvent([this, self, aID, result, aForward, aSelect] {
          MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
          if (Accessible* _acc = GetAccessibleByID(aID)) {
            SendTextTraversedEvent(_acc, result->first, result->second);
            AdjustCaretToTextNavigation(_acc, result->first, result->second,
                                        aForward, aSelect);
          }
        });
      }

      return !!result;
    }
  }

  return false;
}

void SessionAccessibility::SetSelection(int32_t aID, int32_t aStart,
                                        int32_t aEnd) {
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (auto* textAcc = acc->AsHyperTextBase()) {
      if (aStart == aEnd) {
        textAcc->SetCaretOffset(aStart);
      } else {
        textAcc->SetSelectionBoundsAt(0, aStart, aEnd);
      }
    }
  }
}

void SessionAccessibility::Cut(int32_t aID) {
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (auto* textAcc = acc->AsHyperTextBase()) {
      int32_t startSel, endSel;
      if (textAcc->SelectionBoundsAt(0, &startSel, &endSel)) {
        textAcc->CutText(startSel, endSel);
      }
    }
  }
}

void SessionAccessibility::Copy(int32_t aID) {
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (auto* textAcc = acc->AsHyperTextBase()) {
      int32_t startSel, endSel;
      GetSelectionOrCaret(textAcc, &startSel, &endSel);
      textAcc->CopyText(startSel, endSel);
    }
  }
}

void SessionAccessibility::Paste(int32_t aID) {
  if (Accessible* acc = GetAccessibleByID(aID)) {
    if (auto* textAcc = acc->AsHyperTextBase()) {
      textAcc->PasteText(nsIAccessibleText::TEXT_OFFSET_CARET);
    }
  }
}

RefPtr<SessionAccessibility> SessionAccessibility::GetInstanceFor(
    Accessible* aAccessible) {
  MOZ_ASSERT(NS_IsMainThread());
  if (LocalAccessible* localAcc = aAccessible->AsLocal()) {
    DocAccessible* docAcc = localAcc->Document();
    // If the accessible is being shutdown from the doc's shutdown
    // the doc accessible won't have a ref to a presshell anymore,
    // but we should have a ref to the DOM document node, and the DOM doc
    // has a ref to the presshell.
    dom::Document* doc = docAcc ? docAcc->DocumentNode() : nullptr;
    if (doc && doc->IsContentDocument()) {
      // Only content accessibles should have an associated SessionAccessible.
      return GetInstanceFor(doc->GetPresShell());
    }
  } else {
    dom::CanonicalBrowsingContext* cbc = aAccessible->AsRemote()
                                             ->Document()
                                             ->Manager()
                                             ->GetBrowsingContext()
                                             ->Top();
    dom::BrowserParent* bp = cbc->GetBrowserParent();
    if (!bp) {
      bp = aAccessible->AsRemote()->Document()->GetBrowserParent();
    }
    if (auto element = bp->GetOwnerElement()) {
      if (auto doc = element->OwnerDoc()) {
        if (nsPresContext* presContext = doc->GetPresContext()) {
          return GetInstanceFor(presContext->PresShell());
        }
      } else {
        MOZ_ASSERT_UNREACHABLE(
            "Browser parent's element does not have owner doc.");
      }
    }
  }

  return nullptr;
}

RefPtr<SessionAccessibility> SessionAccessibility::GetInstanceFor(
    PresShell* aPresShell) {
  MOZ_ASSERT(NS_IsMainThread());
  if (!aPresShell) {
    return nullptr;
  }

  nsCOMPtr<nsIWidget> rootWidget = aPresShell->GetRootWidget();
  // `rootWidget` can be one of several types. Here we make sure it is an
  // android nsWindow.
  if (RefPtr<nsWindow> window = nsWindow::From(rootWidget)) {
    return window->GetSessionAccessibility();
  }

  return nullptr;
}

void SessionAccessibility::SendAccessibilityFocusedEvent(
    Accessible* aAccessible, bool aScrollIntoView) {
  MOZ_ASSERT(NS_IsMainThread());
  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_ACCESSIBILITY_FOCUSED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), nullptr);
  if (aScrollIntoView) {
    aAccessible->ScrollTo(nsIAccessibleScrollType::SCROLL_TYPE_ANYWHERE);
  }
}

void SessionAccessibility::SendHoverEnterEvent(Accessible* aAccessible) {
  MOZ_ASSERT(NS_IsMainThread());
  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_HOVER_ENTER,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), nullptr);
}

void SessionAccessibility::SendFocusEvent(Accessible* aAccessible) {
  MOZ_ASSERT(NS_IsMainThread());
  // Suppress focus events from about:blank pages.
  // This is important for tests.
  if (aAccessible->IsDoc() && aAccessible->ChildCount() == 0) {
    return;
  }

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_FOCUSED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), nullptr);
}

void SessionAccessibility::SendScrollingEvent(Accessible* aAccessible,
                                              int32_t aScrollX,
                                              int32_t aScrollY,
                                              int32_t aMaxScrollX,
                                              int32_t aMaxScrollY) {
  MOZ_ASSERT(NS_IsMainThread());
  int32_t virtualViewId = AccessibleWrap::GetVirtualViewID(aAccessible);

  if (virtualViewId != kNoID) {
    // XXX: Support scrolling in subframes
    return;
  }

  GECKOBUNDLE_START(eventInfo);
  GECKOBUNDLE_PUT(eventInfo, "scrollX", java::sdk::Integer::ValueOf(aScrollX));
  GECKOBUNDLE_PUT(eventInfo, "scrollY", java::sdk::Integer::ValueOf(aScrollY));
  GECKOBUNDLE_PUT(eventInfo, "maxScrollX",
                  java::sdk::Integer::ValueOf(aMaxScrollX));
  GECKOBUNDLE_PUT(eventInfo, "maxScrollY",
                  java::sdk::Integer::ValueOf(aMaxScrollY));
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_SCROLLED, virtualViewId,
      AccessibleWrap::AndroidClass(aAccessible), eventInfo);
  SendWindowContentChangedEvent();
}

class NamedLeafRule : public PivotRule {
 public:
  uint16_t Match(Accessible* aAcc) override {
    uint16_t result = nsIAccessibleTraversalRule::FILTER_IGNORE;

    if (nsAccUtils::MustPrune(aAcc)) {
      result |= nsIAccessibleTraversalRule::FILTER_IGNORE_SUBTREE;
    }

    if (aAcc->State() & states::INVISIBLE) {
      result |= nsIAccessibleTraversalRule::FILTER_IGNORE_SUBTREE;
      return result;
    }

    if ((!aAcc->HasChildren() || nsAccUtils::MustPrune(aAcc)) &&
        !aAcc->NameIsEmpty()) {
      result |= nsIAccessibleTraversalRule::FILTER_MATCH;
    }

    return result;
  }
};

void SessionAccessibility::MaybeSendLiveRegionEvents(Accessible* aAccessible,
                                                     int32_t aStartTextOffset,
                                                     int32_t aEndTextOffset) {
  Accessible* liveRegion = nsAccUtils::GetLiveRegionRoot(aAccessible);
  if (!liveRegion) {
    // We are not in a live region, do nothing.
    return;
  }

  Maybe<bool> atomic;
  nsAutoString busy;
  liveRegion->LiveRegionAttributes(nullptr, nullptr, &atomic, &busy);
  if (busy.EqualsIgnoreCase("true")) {
    // If we are in a busy live region, do nothing. We don't need to climb to a
    // parent region because the aria-busy of the child region mutes any changes
    // in it.
    return;
  }

  if (aStartTextOffset < 0) {
    // This accessible and its subtree have been inserted.
    // If this region is atomic, walk the region's tree instead of just this
    // subtree.
    auto p = a11y::Pivot((atomic && *atomic) ? liveRegion : aAccessible);
    NamedLeafRule rule = NamedLeafRule();
    Accessible* match = p.Next(nullptr, rule, true);
    uint32_t matchCount = 1;
    while (match) {
      // Send WINDOW_CONTENT_CHANGED events for each leaf... within a limit.
      SendWindowContentChangedEvent(match);
      if (++matchCount > kLiveRegionContentChangedLimit) {
        break;
      }
      match = p.Next(match, rule);
    }
  } else if (aEndTextOffset > 0) {
    // Text leafs have changed within this container, fire an event for each
    // one.
    if (HyperTextAccessibleBase* ht = aAccessible->AsHyperTextBase()) {
      uint32_t childCount = aAccessible->ChildCount();
      for (uint32_t idx = ht->GetChildIndexAtOffset(aStartTextOffset);
           idx < childCount && ht->GetChildOffset(idx) < aEndTextOffset;
           idx++) {
        Accessible* child = aAccessible->ChildAt(idx);
        if (!child->IsTextLeaf()) {
          continue;
        }

        if (atomic && *atomic) {
          // A text change in an atomic live region, call this method on the
          // entire region.
          MaybeSendLiveRegionEvents(liveRegion);
          return;
        }

        // Send WINDOW_CONTENT_CHANGED events on each child leaf that was
        // inserted.
        SendWindowContentChangedEvent(child);
      }
    }
  }
}

void SessionAccessibility::SendWindowContentChangedEvent(
    Accessible* aAccessible) {
  int32_t virtualViewId =
      aAccessible ? GetOrAssignVirtualViewID(aAccessible) : kNoID;
  int32_t className = aAccessible
                          ? AccessibleWrap::AndroidClass(aAccessible)
                          : java::SessionAccessibility::CLASSNAME_WEBVIEW;

  GECKOBUNDLE_START(eventInfo);
  if (aAccessible) {
    // If an accessible has been provided, consider this a subtree change type.
    GECKOBUNDLE_PUT(
        eventInfo, "contentChangeType",
        java::sdk::Integer::ValueOf(
            java::sdk::AccessibilityEvent::CONTENT_CHANGE_TYPE_SUBTREE));
  }
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_WINDOW_CONTENT_CHANGED, virtualViewId,
      className, eventInfo);
}

void SessionAccessibility::SendWindowStateChangedEvent(
    Accessible* aAccessible) {
  MOZ_ASSERT(NS_IsMainThread());
  // Suppress window state changed events from about:blank pages.
  // This is important for tests.
  if (aAccessible->IsDoc() && aAccessible->ChildCount() == 0) {
    return;
  }

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_WINDOW_STATE_CHANGED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), nullptr);

  SendWindowContentChangedEvent();
}

void SessionAccessibility::SendTextSelectionChangedEvent(
    Accessible* aAccessible, int32_t aCaretOffset) {
  MOZ_ASSERT(NS_IsMainThread());
  int32_t fromIndex = aCaretOffset;
  int32_t startSel = -1;
  int32_t endSel = -1;
  bool hasSelection =
      aAccessible->AsHyperTextBase()->SelectionBoundsAt(0, &startSel, &endSel);

  if (hasSelection) {
    fromIndex = startSel == aCaretOffset ? endSel : startSel;
  }

  nsAutoString text;
  if (aAccessible->IsHyperText()) {
    aAccessible->AsHyperTextBase()->TextSubstring(0, -1, text);
  } else if (aAccessible->IsText()) {
    aAccessible->AppendTextTo(text, 0, -1);
  }

  GECKOBUNDLE_START(eventInfo);
  GECKOBUNDLE_PUT(eventInfo, "text", jni::StringParam(text));
  GECKOBUNDLE_PUT(eventInfo, "fromIndex",
                  java::sdk::Integer::ValueOf(fromIndex));
  GECKOBUNDLE_PUT(eventInfo, "toIndex",
                  java::sdk::Integer::ValueOf(aCaretOffset));
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_TEXT_SELECTION_CHANGED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), eventInfo);
}

void SessionAccessibility::SendTextChangedEvent(Accessible* aAccessible,
                                                const nsAString& aStr,
                                                int32_t aStart, uint32_t aLen,
                                                bool aIsInsert,
                                                bool aFromUser) {
  MOZ_ASSERT(NS_IsMainThread());
  if (!aFromUser) {
    if (aIsInsert) {
      // This is a non-user insertion. If it is in a live region it needs to be
      // handled differently.
      MaybeSendLiveRegionEvents(aAccessible, aStart, aStart + aLen);
    }

    return;
  }

  nsAutoString text;
  if (aAccessible->IsHyperText()) {
    aAccessible->AsHyperTextBase()->TextSubstring(0, -1, text);
  } else if (aAccessible->IsText()) {
    aAccessible->AppendTextTo(text, 0, -1);
  }
  nsAutoString beforeText(text);
  if (aIsInsert) {
    beforeText.Cut(aStart, aLen);
  } else {
    beforeText.Insert(aStr, aStart);
  }

  GECKOBUNDLE_START(eventInfo);
  GECKOBUNDLE_PUT(eventInfo, "text", jni::StringParam(text));
  GECKOBUNDLE_PUT(eventInfo, "beforeText", jni::StringParam(beforeText));
  GECKOBUNDLE_PUT(eventInfo, "fromIndex", java::sdk::Integer::ValueOf(aStart));
  GECKOBUNDLE_PUT(eventInfo, "addedCount",
                  java::sdk::Integer::ValueOf(aIsInsert ? aLen : 0));
  GECKOBUNDLE_PUT(eventInfo, "removedCount",
                  java::sdk::Integer::ValueOf(aIsInsert ? 0 : aLen));
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_TEXT_CHANGED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), eventInfo);
}

void SessionAccessibility::SendTextTraversedEvent(Accessible* aAccessible,
                                                  int32_t aStartOffset,
                                                  int32_t aEndOffset) {
  MOZ_ASSERT(NS_IsMainThread());
  nsAutoString text;
  if (aAccessible->IsHyperText()) {
    aAccessible->AsHyperTextBase()->TextSubstring(0, -1, text);
  } else if (aAccessible->IsText()) {
    aAccessible->AppendTextTo(text, 0, -1);
  }

  GECKOBUNDLE_START(eventInfo);
  GECKOBUNDLE_PUT(eventInfo, "text", jni::StringParam(text));
  GECKOBUNDLE_PUT(eventInfo, "fromIndex",
                  java::sdk::Integer::ValueOf(aStartOffset));
  GECKOBUNDLE_PUT(eventInfo, "toIndex",
                  java::sdk::Integer::ValueOf(aEndOffset));
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::
          TYPE_VIEW_TEXT_TRAVERSED_AT_MOVEMENT_GRANULARITY,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), eventInfo);
}

void SessionAccessibility::SendClickedEvent(Accessible* aAccessible,
                                            uint32_t aFlags) {
  GECKOBUNDLE_START(eventInfo);
  GECKOBUNDLE_PUT(eventInfo, "flags", java::sdk::Integer::ValueOf(aFlags));
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_CLICKED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), eventInfo);
}

void SessionAccessibility::SendSelectedEvent(Accessible* aAccessible,
                                             bool aSelected) {
  MOZ_ASSERT(NS_IsMainThread());
  GECKOBUNDLE_START(eventInfo);
  // Boolean::FALSE/TRUE gets clobbered by a macro, so ugh.
  GECKOBUNDLE_PUT(eventInfo, "selected",
                  java::sdk::Integer::ValueOf(aSelected ? 1 : 0));
  GECKOBUNDLE_FINISH(eventInfo);

  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_SELECTED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), eventInfo);
}

void SessionAccessibility::SendAnnouncementEvent(Accessible* aAccessible,
                                                 const nsAString& aAnnouncement,
                                                 uint16_t aPriority) {
  MOZ_ASSERT(NS_IsMainThread());
  GECKOBUNDLE_START(eventInfo);
  GECKOBUNDLE_PUT(eventInfo, "text", jni::StringParam(aAnnouncement));
  GECKOBUNDLE_FINISH(eventInfo);

  // Announcements should have the root as their source, so we ignore the
  // accessible of the event.
  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_ANNOUNCEMENT, kNoID,
      java::SessionAccessibility::CLASSNAME_WEBVIEW, eventInfo);
}

void SessionAccessibility::SendValueChangedEvent(Accessible* aAccessible) {
  mSessionAccessibility->SendEvent(
      java::sdk::AccessibilityEvent::TYPE_VIEW_SCROLLED,
      GetOrAssignVirtualViewID(aAccessible),
      AccessibleWrap::AndroidClass(aAccessible), nullptr);
}

void SessionAccessibility::PopulateNodeInfo(
    Accessible* aAccessible, mozilla::jni::Object::Param aNodeInfo) {
  nsAutoString name;
  ENameValueFlag nameFlag = aAccessible->Name(name);
  nsAutoString textValue;
  aAccessible->Value(textValue);
  nsAutoString nodeID;
  aAccessible->DOMNodeID(nodeID);
  nsAutoString accDesc;
  aAccessible->Description(accDesc);
  nsAutoString language;
  aAccessible->Language(language);
  uint64_t state = aAccessible->State();
  LayoutDeviceIntRect bounds = aAccessible->Bounds();
  int32_t virtualViewID = GetOrAssignVirtualViewID(aAccessible);
  Accessible* parent = virtualViewID != kNoID ? aAccessible->Parent() : nullptr;
  int32_t parentID = parent ? GetOrAssignVirtualViewID(parent) : 0;
  role role = aAccessible->Role();
  if (role == roles::LINK && !(state & states::LINKED)) {
    // A link without the linked state (<a> with no href) shouldn't be presented
    // as a link.
    role = roles::TEXT;
  }

  uint32_t flags = AccessibleWrap::GetFlags(aAccessible);

  int32_t className = AccessibleWrap::AndroidClass(aAccessible);

  nsAutoString hint;
  nsAutoString text;
  nsAutoString description;
  nsAutoString containerTitle;
  if (state & states::EDITABLE) {
    // An editable field's name is populated in the hint.
    hint.Assign(name);
    text.Assign(textValue);
  } else {
    if (role == roles::LINK || role == roles::HEADING) {
      description.Assign(name);
    } else if (role == roles::GROUPING) {
      containerTitle.Assign(name);
    } else if (role != roles::CELL || nameFlag != eNameFromSubtree) {
      // In most cases, use the name as the text. We discard the name completely
      // for a table cell where the name is computed from the subtree because
      // we don't want UI Automator to find the cell instead of a link inside
      // it. TraversalRule ignores table cells anyway, so this is only relevant
      // to UI Automator.
      text.Assign(name);
    }
  }

  if (!accDesc.IsEmpty()) {
    if (!hint.IsEmpty()) {
      // If this is an editable, the description is concatenated with a
      // whitespace directly after the name.
      hint.AppendLiteral(" ");
    }
    hint.Append(accDesc);
  }

  if (mozilla::jni::GetAPIVersion() < 36) {
    // Version 36 introduces isFieldRequired and partial checked states,
    // but for older devices we add these states to the hint string.
    AutoTArray<nsString, 1> stateStrings;
    if ((state & states::REQUIRED) != 0) {
      if (!sLocalizedStrings.mStateRequired.IsEmpty()) {
        stateStrings.AppendElement(sLocalizedStrings.mStateRequired);
      }
    }

    if ((state & states::MIXED) != 0 && (state & states::CHECKABLE) != 0) {
      // A checkable widget is in a "mixed" state.
      if (!sLocalizedStrings.mStatePartiallyChecked.IsEmpty()) {
        stateStrings.AppendElement(sLocalizedStrings.mStatePartiallyChecked);
      }
    }

    if (!stateStrings.IsEmpty()) {
      if (!hint.IsEmpty()) {
        // If the hint is non-empty, concatenate with a comma for a brief pause.
        hint.AppendLiteral(", ");
      }
      StringJoinAppend(hint, u" "_ns, stateStrings);
    }
  }

  RefPtr<AccAttributes> attributes = aAccessible->Attributes();
  nsAccUtils::SetAccGroupAttrs(attributes, aAccessible);

  nsAutoString geckoRole;
  nsAutoString roleDescription;
  if (virtualViewID != kNoID) {
    GetRoleDescription(aAccessible, role, attributes, geckoRole,
                       roleDescription);
  }

  int32_t inputType = 0;
  if (attributes) {
    nsString inputTypeAttr;
    attributes->GetAttribute(nsGkAtoms::textInputType, inputTypeAttr);
    inputType = AccessibleWrap::GetInputType(inputTypeAttr);
  }

  // XXX: Instead of generating cpp bindings for `android.view.View`, just use
  // integers here.
  nsAutoString live;
  int32_t liveRegion = 0;  // View.ACCESSIBILITY_LIVE_REGION_NONE
  nsAccUtils::GetLiveRegionSetting(aAccessible, live);
  if (live.EqualsLiteral("polite")) {
    liveRegion = 1;  // View.ACCESSIBILITY_LIVE_REGION_POLITE
  } else if (live.EqualsLiteral("assertive")) {
    liveRegion = 2;  // View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE
  }

  auto childCount = aAccessible->ChildCount();
  nsTArray<int32_t> children(childCount);
  if (!nsAccUtils::MustPrune(aAccessible)) {
    for (uint32_t i = 0; i < childCount; i++) {
      auto child = aAccessible->ChildAt(i);
      children.AppendElement(GetOrAssignVirtualViewID(child));
    }
  }

  const int32_t boundsArray[4] = {bounds.x, bounds.y, bounds.x + bounds.width,
                                  bounds.y + bounds.height};

  mSessionAccessibility->PopulateNodeInfo(
      aNodeInfo, virtualViewID, parentID, jni::IntArray::From(children), flags,
      className, jni::IntArray::New(boundsArray, 4), jni::StringParam(text),
      jni::StringParam(description), jni::StringParam(hint),
      jni::StringParam(geckoRole), jni::StringParam(roleDescription),
      jni::StringParam(nodeID), jni::StringParam(containerTitle),
      jni::StringParam(language), inputType, liveRegion);

  if (aAccessible->HasNumericValue()) {
    double curValue = aAccessible->CurValue();
    double minValue = aAccessible->MinValue();
    double maxValue = aAccessible->MaxValue();
    double step = aAccessible->Step();

    // XXX: Currently, the only two accessibles that support SetCurValue are
    // native ranges and spinners.
    bool isSettable =
        (aAccessible->IsHTMLSpinner() || aAccessible->IsHTMLRange()) &&
        (state & (states::READONLY | states::UNAVAILABLE)) == 0;

    int32_t rangeType = 0;  // integer
    if (maxValue == 1 && minValue == 0) {
      rangeType = 2;  // percent
    } else if (std::round(step) != step) {
      rangeType = 1;  // float;
    }

    mSessionAccessibility->PopulateNodeRangeInfo(
        aNodeInfo, rangeType, static_cast<float>(minValue),
        static_cast<float>(maxValue), static_cast<float>(curValue), isSettable);
  }

  if (attributes) {
    Maybe<int32_t> rowIndex =
        attributes->GetAttribute<int32_t>(nsGkAtoms::posinset);
    if (rowIndex) {
      mSessionAccessibility->PopulateNodeCollectionItemInfo(
          aNodeInfo, *rowIndex - 1, 1, 0, 1);
    }

    Maybe<int32_t> rowCount =
        attributes->GetAttribute<int32_t>(nsGkAtoms::child_item_count);
    if (rowCount) {
      int32_t selectionMode = 0;
      if (aAccessible->IsSelect()) {
        selectionMode = (state & states::MULTISELECTABLE) ? 2 : 1;
      }
      mSessionAccessibility->PopulateNodeCollectionInfo(
          aNodeInfo, *rowCount, 1, selectionMode,
          attributes->HasAttribute(nsGkAtoms::tree));
    }
  }
}

Accessible* SessionAccessibility::GetAccessibleByID(int32_t aID) const {
  return mIDToAccessibleMap.Get(aID);
}

#ifdef DEBUG
static bool IsDetachedDoc(Accessible* aAccessible) {
  if (!aAccessible->IsRemote() || !aAccessible->AsRemote()->IsDoc()) {
    return false;
  }

  return !aAccessible->Parent() ||
         aAccessible->Parent()->FirstChild() != aAccessible;
}
#endif

SessionAccessibility::IDMappingEntry::IDMappingEntry(Accessible* aAccessible)
    : mInternalID(0) {
  *this = aAccessible;
}

SessionAccessibility::IDMappingEntry&
SessionAccessibility::IDMappingEntry::operator=(Accessible* aAccessible) {
  mInternalID = aAccessible->ID();
  MOZ_ASSERT(!(mInternalID & IS_REMOTE), "First bit is used in accessible ID!");
  if (aAccessible->IsRemote()) {
    mInternalID |= IS_REMOTE;
  }

  Accessible* docAcc = nsAccUtils::DocumentFor(aAccessible);
  MOZ_ASSERT(docAcc);
  if (docAcc) {
    MOZ_ASSERT(docAcc->IsRemote() == aAccessible->IsRemote());
    if (docAcc->IsRemote()) {
      mDoc = docAcc->AsRemote()->AsDoc();
    } else {
      mDoc = docAcc->AsLocal();
    }
  }

  return *this;
}

SessionAccessibility::IDMappingEntry::operator Accessible*() const {
  if (mInternalID == 0) {
    return static_cast<LocalAccessible*>(mDoc.get());
  }

  if (mInternalID == IS_REMOTE) {
    return static_cast<DocAccessibleParent*>(mDoc.get());
  }

  if (mInternalID & IS_REMOTE) {
    return static_cast<DocAccessibleParent*>(mDoc.get())
        ->GetAccessible(mInternalID & ~IS_REMOTE);
  }

  Accessible* accessible =
      static_cast<LocalAccessible*>(mDoc.get())
          ->AsDoc()
          ->GetAccessibleByUniqueID(reinterpret_cast<void*>(mInternalID));
  // If the accessible is retrievable from the DocAccessible, it can't be
  // defunct.
  MOZ_ASSERT(!accessible->AsLocal()->IsDefunct());

  return accessible;
}

void SessionAccessibility::RegisterAccessible(Accessible* aAccessible) {
  if (IPCAccessibilityActive()) {
    // Don't register accessible in content process.
    return;
  }

  nsAccessibilityService::GetAndroidMonitor().AssertCurrentThreadOwns();
  if (RefPtr<SessionAccessibility> sessionAcc = GetInstanceFor(aAccessible)) {
    sessionAcc->AssignVirtualViewID(aAccessible);
  }
}

void SessionAccessibility::AssignVirtualViewID(Accessible* aAccessible) {
  nsAccessibilityService::GetAndroidMonitor().AssertCurrentThreadOwns();
  bool isTopLevel = false;
  if (aAccessible->IsLocal() && aAccessible->IsDoc()) {
    DocAccessibleWrap* doc =
        static_cast<DocAccessibleWrap*>(aAccessible->AsLocal()->AsDoc());
    isTopLevel = doc->IsTopLevelContentDoc();
  } else if (aAccessible->IsRemote() && aAccessible->IsDoc()) {
    isTopLevel = aAccessible->AsRemote()->AsDoc()->IsTopLevel();
  }

  int32_t virtualViewID = kNoID;
  if (!isTopLevel) {
    if (mIDToAccessibleMap.IsEmpty()) {
      // We expect there to already be at least one accessible
      // registered (the top-level one). If it isn't we are
      // probably in a shutdown process where it was already
      // unregistered. So we don't register this accessible.
      return;
    }
    // Don't use the special "unset" value (0).
    while ((virtualViewID = sIDSet.GetID()) == kUnsetID) {
    }
  }
  AccessibleWrap::SetVirtualViewID(aAccessible, virtualViewID);

  Accessible* oldAcc = mIDToAccessibleMap.Get(virtualViewID);
  if (oldAcc) {
    // About to overwrite mapping of registered accessible. This should
    // only happen when the registered accessible is a detached document.
    MOZ_ASSERT(IsDetachedDoc(oldAcc),
               "ID already registered to non-detached document");
    AccessibleWrap::SetVirtualViewID(oldAcc, kUnsetID);
  }

  mIDToAccessibleMap.InsertOrUpdate(virtualViewID, aAccessible);
}

int32_t SessionAccessibility::GetOrAssignVirtualViewID(
    Accessible* aAccessible) {
  int32_t id = AccessibleWrap::GetVirtualViewID(aAccessible);
  if (id != kUnsetID || !aAccessible->IsRemote()) {
    return id;
  }

  // A remote accessible that was created before its window had a
  // SessionAccessibility has no ID yet, so assign one now. Top-level documents
  // are excluded because assigning one makes it the root.
  RemoteAccessible* remote = aAccessible->AsRemote();
  if (remote->IsDoc() && remote->AsDoc()->IsTopLevel()) {
    return id;
  }
  AssignVirtualViewID(aAccessible);
  return AccessibleWrap::GetVirtualViewID(aAccessible);
}

void SessionAccessibility::UnregisterAccessible(Accessible* aAccessible) {
  if (IPCAccessibilityActive()) {
    // Don't unregister accessible in content process.
    return;
  }

  nsAccessibilityService::GetAndroidMonitor().AssertCurrentThreadOwns();
  int32_t virtualViewID = AccessibleWrap::GetVirtualViewID(aAccessible);
  if (virtualViewID == kUnsetID) {
    return;
  }

  RefPtr<SessionAccessibility> sessionAcc = GetInstanceFor(aAccessible);
  if (sessionAcc) {
    Accessible* registeredAcc =
        sessionAcc->mIDToAccessibleMap.Get(virtualViewID);
    if (registeredAcc != aAccessible) {
      // Attempting to unregister an accessible that is not mapped to
      // its virtual view ID. This probably means it is a detached document
      // and a more recent document overwrote its '-1' mapping.
      // We set its own virtual view ID to `kUnsetID` and return early.
      MOZ_ASSERT(!registeredAcc || IsDetachedDoc(aAccessible),
                 "Accessible is detached document");
      AccessibleWrap::SetVirtualViewID(aAccessible, kUnsetID);
      return;
    }

    MOZ_ASSERT(registeredAcc, "Unregistering unregistered accessible");
    MOZ_ASSERT(registeredAcc == aAccessible, "Unregistering wrong accessible");
    sessionAcc->mIDToAccessibleMap.Remove(virtualViewID);
  }

  if (virtualViewID > kNoID) {
    sIDSet.ReleaseID(virtualViewID);
  }

  AccessibleWrap::SetVirtualViewID(aAccessible, kUnsetID);
}

void SessionAccessibility::UnregisterAll(PresShell* aPresShell) {
  if (IPCAccessibilityActive()) {
    // Don't unregister accessible in content process.
    return;
  }

  nsAccessibilityService::GetAndroidMonitor().AssertCurrentThreadOwns();
  RefPtr<SessionAccessibility> sessionAcc = GetInstanceFor(aPresShell);
  if (sessionAcc) {
    sessionAcc->mIDToAccessibleMap.Clear();
  }
}

static bool IsAttachedToEmbedder(DocAccessibleParent* aDoc) {
  Accessible* parent = aDoc->Parent();
  return parent && parent->FirstChild() == aDoc;
}

void SessionAccessibility::RegisterExistingTopLevelDocs() {
  MOZ_ASSERT(NS_IsMainThread());
  if (IPCAccessibilityActive()) {
    return;
  }

  const nsTArray<DocAccessibleParent*>* remoteDocs =
      DocManager::TopLevelRemoteDocs();
  if (!remoteDocs) {
    return;
  }

  AutoTArray<DocAccessibleParent*, 2> docs;
  for (DocAccessibleParent* doc : *remoteDocs) {
    if (!doc->IsShutdown() && !doc->IsPrintDoc() &&
        GetInstanceFor(doc).get() == this) {
      docs.AppendElement(doc);
    }
  }
  if (docs.IsEmpty()) {
    return;
  }

  // While navigating, the window can have the previous document as well. Only
  // the document attached to its embedder may become the root.
  if (docs.Length() > 1 &&
      std::any_of(docs.begin(), docs.end(), IsAttachedToEmbedder)) {
    docs.RemoveElementsBy(
        [](DocAccessibleParent* aDoc) { return !IsAttachedToEmbedder(aDoc); });
  }

  {
    MonitorAutoLock mal(nsAccessibilityService::GetAndroidMonitor());
    for (DocAccessibleParent* doc : docs) {
      AssignVirtualViewID(doc);
    }
  }

  // Like SendFocusEvent and SendWindowStateChangedEvent, don't send an event
  // for documents without children, such as the initial about:blank.
  if (std::any_of(docs.begin(), docs.end(), [](DocAccessibleParent* aDoc) {
        return aDoc->HasChildren();
      })) {
    SendWindowContentChangedEvent();
  }
}
