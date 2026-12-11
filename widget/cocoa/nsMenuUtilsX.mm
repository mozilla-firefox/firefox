/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "nsMenuUtilsX.h"
#include <unordered_set>

#include "NativeMenuMac.h"
#include "TextInputHandler.h"
#include "gfxPlatform.h"
#include "mozilla/EventForwards.h"
#include "mozilla/StaticPrefs_widget.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/DocumentInlines.h"
#include "mozilla/dom/Event.h"
#include "mozilla/dom/XULCommandEvent.h"
#include "nsCocoaUtils.h"
#include "nsCocoaWindow.h"
#include "nsComputedDOMStyle.h"
#include "nsGkAtoms.h"
#include "nsGlobalWindowInner.h"
#include "nsMenuBarX.h"
#include "nsMenuItemX.h"
#include "nsMenuX.h"
#include "nsObjCExceptions.h"
#include "nsPIDOMWindow.h"
#include "nsPresContext.h"
#include "nsQueryObject.h"
#include "nsUnicharUtils.h"

using namespace mozilla;

bool nsMenuUtilsX::gIsSynchronouslyActivatingNativeMenuItemDuringTest = false;

void nsMenuUtilsX::DispatchCommandTo(nsIContent* aTargetContent,
                                     NSEventModifierFlags aModifierFlags,
                                     int16_t aButton) {
  MOZ_ASSERT(aTargetContent, "null ptr");

  dom::Document* doc = aTargetContent->OwnerDoc();
  auto event =
      MakeRefPtr<dom::XULCommandEvent>(doc, doc->GetPresContext(), nullptr);

  bool ctrlKey = aModifierFlags & NSEventModifierFlagControl;
  bool altKey = aModifierFlags & NSEventModifierFlagOption;
  bool shiftKey = aModifierFlags & NSEventModifierFlagShift;
  bool cmdKey = aModifierFlags & NSEventModifierFlagCommand;

  IgnoredErrorResult rv;
  event->InitCommandEvent(u"command"_ns, true, true,
                          nsGlobalWindowInner::Cast(doc->GetInnerWindow()), 0,
                          ctrlKey, altKey, shiftKey, cmdKey, aButton, nullptr,
                          0, rv);
  if (!rv.Failed()) {
    event->SetTrusted(true);
    aTargetContent->DispatchEvent(*event);
  }
}

// System Settings stores the key as typed on the keyboard layout in use: a
// letter or digit on its own, with Shift in the modifier mask or as an
// uppercase letter, and a character that needs Shift, such as "@", as that
// character. So the pressed key is compared through what it produces on the
// layout with and without Shift, and Option and Control never change the
// character that counts.
static bool EventMatchesKeyEquivalentOnLayout(
    NSEvent* aEvent, uint32_t aKey, NSEventModifierFlags aEventFlags,
    NSEventModifierFlags aRequiredFlags,
    mozilla::widget::TISInputSourceWrapper& aLayout) {
  uint32_t unshifted = aLayout.CharForKeyCode(aEvent.keyCode, 0);
  uint32_t shifted = aLayout.CharForKeyCode(aEvent.keyCode, shiftKey);
  // The layout gives function keys, arrows, Home, End and similar keys no
  // character or a control character, while AppKit names them with its own
  // characters, such as NSF14FunctionKey. Such keys are compared through the
  // character AppKit gives the event.
  if (mozilla::widget::IsControlChar(unshifted) &&
      mozilla::widget::IsControlChar(shifted)) {
    NSString* characters = aEvent.charactersIgnoringModifiers;
    return characters.length == 1 && [characters characterAtIndex:0] == aKey &&
           aEventFlags == aRequiredFlags;
  }
  if (unshifted && ToLowerCase(unshifted) == ToLowerCase(aKey)) {
    return aEventFlags == aRequiredFlags;
  }
  if (shifted && shifted == aKey) {
    return aEventFlags == (aRequiredFlags | NSEventModifierFlagShift);
  }
  return false;
}

bool nsMenuUtilsX::EventMatchesKeyEquivalent(
    NSEvent* aEvent, NSString* aKeyEquivalent,
    NSEventModifierFlags aModifierMask) {
  return EventMatchesKeyEquivalent(
      aEvent, aKeyEquivalent, aModifierMask,
      mozilla::widget::TISInputSourceWrapper::CurrentInputSource());
}

bool nsMenuUtilsX::EventMatchesKeyEquivalent(
    NSEvent* aEvent, NSString* aKeyEquivalent,
    NSEventModifierFlags aModifierMask,
    mozilla::widget::TISInputSourceWrapper& aInputSource) {
  if (aKeyEquivalent.length != 1) {
    return false;
  }
  uint32_t key = [aKeyEquivalent characterAtIndex:0];

  const NSEventModifierFlags relevantFlags =
      NSEventModifierFlagCommand | NSEventModifierFlagOption |
      NSEventModifierFlagControl | NSEventModifierFlagShift;
  NSEventModifierFlags eventFlags = aEvent.modifierFlags & relevantFlags;
  NSEventModifierFlags requiredFlags = aModifierMask & relevantFlags;
  if (ToLowerCase(key) != key) {
    // AppKit expresses Shift through an uppercase key equivalent.
    requiredFlags |= NSEventModifierFlagShift;
  }

  if (EventMatchesKeyEquivalentOnLayout(aEvent, key, eventFlags, requiredFlags,
                                        aInputSource)) {
    return true;
  }
  if (aInputSource.IsASCIICapable()) {
    return false;
  }
  // On a layout that can't type ASCII, such as Russian, a key that types no
  // ASCII character with or without Shift is also compared through the
  // ASCII-capable layout, as TISInputSourceWrapper::ComputeGeckoKeyCode()
  // does.
  auto typesASCII = [](uint32_t aChar) {
    return aChar < 0x80 && !mozilla::widget::IsControlChar(aChar);
  };
  if (typesASCII(aInputSource.CharForKeyCode(aEvent.keyCode, 0)) ||
      typesASCII(aInputSource.CharForKeyCode(aEvent.keyCode, shiftKey))) {
    return false;
  }
  mozilla::widget::TISInputSourceWrapper asciiCapableLayout;
  asciiCapableLayout.InitByCurrentASCIICapableKeyboardLayout();
  return EventMatchesKeyEquivalentOnLayout(aEvent, key, eventFlags,
                                           requiredFlags, asciiCapableLayout);
}

NSString* nsMenuUtilsX::TruncateLabelToWidth(NSString* aLabel, NSFont* aFont,
                                             CGFloat aMaxWidth) {
  NS_OBJC_BEGIN_TRY_ABORT_BLOCK;

  NSDictionary* attrs = @{NSFontAttributeName : aFont};
  if ([aLabel sizeWithAttributes:attrs].width <= aMaxWidth) {
    return aLabel;
  }

  NSString* ellipsis = @"…";
  NSUInteger low = 0;
  NSUInteger high = aLabel.length;
  while (low < high) {
    NSUInteger mid = (low + high + 1) / 2;
    NSString* candidate =
        [[aLabel substringToIndex:mid] stringByAppendingString:ellipsis];
    if ([candidate sizeWithAttributes:attrs].width <= aMaxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  if (low < aLabel.length) {
    low = [aLabel rangeOfComposedCharacterSequenceAtIndex:low].location;
  }
  return [[aLabel substringToIndex:low] stringByAppendingString:ellipsis];

  NS_OBJC_END_TRY_ABORT_BLOCK;
}

NSString* nsMenuUtilsX::GetTruncatedCocoaLabel(const nsString& aLabel,
                                               nsIContent* aContent,
                                               bool* aIsTruncationDeferred) {
  NS_OBJC_BEGIN_TRY_ABORT_BLOCK;

  NSString* label = nsCocoaUtils::ToNSString(aLabel);
  *aIsTruncationDeferred = nsMenuX::sSimulatedOpeningLevel > 0;
  if (*aIsTruncationDeferred || !aContent || !aContent->IsElement()) {
    return label;
  }

  RefPtr<const ComputedStyle> style =
      nsComputedDOMStyle::GetComputedStyleNoFlush(aContent->AsElement());
  if (!style) {
    return label;
  }

  // Native menu items usually have no frame and never use anchor positioning.
  const AnchorPosResolutionParams params{
      nullptr, style->StyleDisplay()->mPosition, nullptr, {}};
  const auto maxWidth = style->StylePosition()->GetMaxWidth(params);
  if (!maxWidth->ConvertsToLength()) {
    return label;
  }
  const CGFloat maxWidthPx =
      nsPresContext::AppUnitsToFloatCSSPixels(maxWidth->ToLength());

  return TruncateLabelToWidth(
      label, [NSFont menuFontOfSize:style->StyleFont()->mSize.ToCSSPixels()],
      maxWidthPx);

  NS_OBJC_END_TRY_ABORT_BLOCK;
}

uint8_t nsMenuUtilsX::GeckoModifiersForNodeAttribute(
    const nsString& modifiersAttribute) {
  uint8_t modifiers = knsMenuItemNoModifier;
  char* str = ToNewCString(modifiersAttribute);
  char* newStr;
  char* token = strtok_r(str, ", \t", &newStr);
  while (token != nullptr) {
    if (strcmp(token, "shift") == 0) {
      modifiers |= knsMenuItemShiftModifier;
    } else if (strcmp(token, "alt") == 0) {
      modifiers |= knsMenuItemAltModifier;
    } else if (strcmp(token, "control") == 0) {
      modifiers |= knsMenuItemControlModifier;
    } else if ((strcmp(token, "accel") == 0) || (strcmp(token, "meta") == 0)) {
      modifiers |= knsMenuItemCommandModifier;
    }
    token = strtok_r(nullptr, ", \t", &newStr);
  }
  free(str);

  return modifiers;
}

unsigned int nsMenuUtilsX::MacModifiersForGeckoModifiers(
    uint8_t geckoModifiers) {
  unsigned int macModifiers = 0;

  if (geckoModifiers & knsMenuItemShiftModifier) {
    macModifiers |= NSEventModifierFlagShift;
  }
  if (geckoModifiers & knsMenuItemAltModifier) {
    macModifiers |= NSEventModifierFlagOption;
  }
  if (geckoModifiers & knsMenuItemControlModifier) {
    macModifiers |= NSEventModifierFlagControl;
  }
  if (geckoModifiers & knsMenuItemCommandModifier) {
    macModifiers |= NSEventModifierFlagCommand;
  }

  return macModifiers;
}

already_AddRefed<nsMenuBarX> nsMenuUtilsX::GetHiddenWindowMenuBar() {
  if (gfxPlatform::IsHeadless()) {
    return nullptr;
  }
  nsCOMPtr<nsIWidget> hiddenWindowWidget =
      nsCocoaUtils::GetHiddenWindowWidget();
  if (hiddenWindowWidget) {
    return static_cast<nsCocoaWindow*>(hiddenWindowWidget.get())->GetMenuBar();
  }
  return nullptr;
}

bool nsMenuUtilsX::UsesSingleMenuBar() {
  return StaticPrefs::widget_macos_single_menubar();
}

bool nsMenuUtilsX::IsHiddenWindowWidget(nsIWidget* aWidget) {
  nsCOMPtr<nsIWidget> hiddenWindowWidget =
      nsCocoaUtils::GetHiddenWindowWidget();
  return aWidget && aWidget == hiddenWindowWidget;
}

bool nsMenuUtilsX::NodeIsHiddenOrCollapsed(nsIContent* aContent) {
  return aContent->IsElement() &&
         (aContent->AsElement()->GetBoolAttr(nsGkAtoms::hidden) ||
          aContent->AsElement()->GetBoolAttr(nsGkAtoms::collapsed));
}

NSMenuItem* nsMenuUtilsX::NativeMenuItemWithLocation(NSMenu* aRootMenu,
                                                     NSString* aLocationString,
                                                     bool aIsMenuBar) {
  NSArray<NSString*>* indexes =
      [aLocationString componentsSeparatedByString:@"|"];
  unsigned int pathLength = indexes.count;
  if (pathLength == 0) {
    return nil;
  }

  NSMenu* currentSubmenu = aRootMenu;
  for (unsigned int depth = 0; depth < pathLength; depth++) {
    NSInteger targetIndex = [indexes objectAtIndex:depth].integerValue;
    if (aIsMenuBar && depth == 0) {
      // We remove the application menu from consideration for the top-level
      // menu.
      targetIndex++;
    }
    int itemCount = currentSubmenu.numberOfItems;
    if (targetIndex < 0 || targetIndex >= itemCount) {
      return nil;
    }
    NSMenuItem* menuItem = [currentSubmenu itemAtIndex:targetIndex];
    // if this is the last index just return the menu item
    if (depth == pathLength - 1) {
      return menuItem;
    }
    // if this is not the last index find the submenu and keep going
    if (menuItem.hasSubmenu) {
      currentSubmenu = menuItem.submenu;
    } else {
      return nil;
    }
  }

  return nil;
}

NSAttributedString* nsMenuUtilsX::AttributedStringForContent(
    nsIContent* aContent, NSString* aLabel) {
  // Get the computed font size for the menu item and apply it to
  // NSAttributedString.

  if (!aContent->IsElement()) {
    return nil;
  }

  RefPtr<const ComputedStyle> style =
      nsComputedDOMStyle::GetComputedStyleNoFlush(aContent->AsElement());

  if (!style) {
    return nil;
  }

  float fontSize = style->StyleFont()->mSize.ToCSSPixels();
  float zoom = 1.0;

  if (nsIFrame* frame = aContent->AsElement()->GetPrimaryFrame()) {
    zoom = frame->PresContext()->GetFullZoom();
  }

  if (fontSize == 0.f) {
    // Cocoa uses the default font size when 0 is passed, so let's approximate
    // to remain consistent with non-native menus.
    fontSize = 0.01f;
  }

  NSFont* font = [NSFont menuFontOfSize:zoom * fontSize];
  NSMutableParagraphStyle* paragraphStyle =
      [[[NSMutableParagraphStyle alloc] init] autorelease];
  if (style->StyleVisibility()->mDirection == StyleDirection::Rtl) {
    paragraphStyle.alignment = NSTextAlignmentRight;
  } else {
    paragraphStyle.alignment = NSTextAlignmentLeft;
  }
  paragraphStyle.lineBreakMode = NSLineBreakByTruncatingTail;

  NSDictionary* attrs = @{
    NSFontAttributeName : font,
    NSParagraphStyleAttributeName : paragraphStyle
  };

  return [[[NSAttributedString alloc] initWithString:aLabel
                                          attributes:attrs] autorelease];
}

static void CheckNativeMenuConsistencyImpl(
    NSMenu* aMenu, std::unordered_set<void*>& aSeenObjects);

static void CheckNativeMenuItemConsistencyImpl(
    NSMenuItem* aMenuItem, std::unordered_set<void*>& aSeenObjects) {
  bool inserted = aSeenObjects.insert(aMenuItem).second;
  MOZ_RELEASE_ASSERT(inserted,
                     "Duplicate NSMenuItem object in native menu structure");

  id representedObject = aMenuItem.representedObject;
  if ([representedObject isKindOfClass:[MOZMenuItemRepresentedObject class]]) {
    nsMenuGroupOwnerX* owner =
        ((MOZMenuItemRepresentedObject*)representedObject).menuGroupOwner;
    nsMenuItemX* menuItemX = owner->GetMenuItemForCommandID(aMenuItem.tag);
    if (menuItemX) {
      inserted = aSeenObjects.insert(menuItemX).second;
      MOZ_RELEASE_ASSERT(
          inserted,
          "Duplicate represented nsMenuItemX object in native menu structure");

      nsIContent* menuItemContent = menuItemX->Content();
      inserted = aSeenObjects.insert(menuItemContent).second;
      MOZ_RELEASE_ASSERT(inserted, "Duplicate represented <menuitem> "
                                   "nsIContent in native menu structure");
    } else {
      // The NSMenuItems created in nsMenuBar::CreateNativeAppMenuItem don't
      // have corresponding nsMenuItemX objects. Ignore those.
    }
  }

  if (aMenuItem.hasSubmenu) {
    CheckNativeMenuConsistencyImpl(aMenuItem.submenu, aSeenObjects);
  }
}

static void CheckNativeMenuConsistencyImpl(
    NSMenu* aMenu, std::unordered_set<void*>& aSeenObjects) {
  bool inserted = aSeenObjects.insert(aMenu).second;
  MOZ_RELEASE_ASSERT(inserted,
                     "Duplicate NSMenu object in native menu structure");
  for (NSMenuItem* item in aMenu.itemArray) {
    CheckNativeMenuItemConsistencyImpl(item, aSeenObjects);
  }
}

void nsMenuUtilsX::CheckNativeMenuConsistency(NSMenu* aMenu) {
  std::unordered_set<void*> seenObjects;
  CheckNativeMenuConsistencyImpl(aMenu, seenObjects);
}

void nsMenuUtilsX::CheckNativeMenuConsistency(NSMenuItem* aMenuItem) {
  std::unordered_set<void*> seenObjects;
  CheckNativeMenuItemConsistencyImpl(aMenuItem, seenObjects);
}

static void DumpNativeNSMenuItemImpl(NSMenuItem* aItem, uint32_t aIndent,
                                     const Maybe<int>& aIndexInParentMenu);

static void DumpNativeNSMenuImpl(NSMenu* aMenu, uint32_t aIndent) {
  printf("%*sNSMenu [%p] %-16s\n", aIndent * 2, "", aMenu,
         (aMenu.title.length == 0 ? "(no title)" : aMenu.title.UTF8String));
  int index = 0;
  for (NSMenuItem* item in aMenu.itemArray) {
    DumpNativeNSMenuItemImpl(item, aIndent + 1, Some(index));
    index++;
  }
}

static void DumpNativeNSMenuItemImpl(NSMenuItem* aItem, uint32_t aIndent,
                                     const Maybe<int>& aIndexInParentMenu) {
  printf("%*s", aIndent * 2, "");
  if (aIndexInParentMenu) {
    printf("[%d] ", *aIndexInParentMenu);
  }
  printf(
      "NSMenuItem [%p] %-16s%s\n", aItem,
      aItem.isSeparatorItem
          ? "----"
          : (aItem.title.length == 0 ? "(no title)" : aItem.title.UTF8String),
      aItem.hasSubmenu ? " [hasSubmenu]" : "");
  if (aItem.hasSubmenu) {
    DumpNativeNSMenuImpl(aItem.submenu, aIndent + 1);
  }
}

void nsMenuUtilsX::DumpNativeMenu(NSMenu* aMenu) {
  DumpNativeNSMenuImpl(aMenu, 0);
}

void nsMenuUtilsX::DumpNativeMenuItem(NSMenuItem* aMenuItem) {
  DumpNativeNSMenuItemImpl(aMenuItem, 0, Nothing());
}
