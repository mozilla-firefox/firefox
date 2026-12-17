/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "NativeMenu.h"

#include "mozilla/ComputedStyle.h"
#include "mozilla/dom/Element.h"
#include "mozilla/dom/HTMLImageElement.h"
#include "mozilla/dom/ResponsiveImageSelector.h"
#include "nsComputedDOMStyle.h"
#include "nsXULPopupManager.h"

namespace mozilla::widget {

void NativeMenu::OnOpened() {
  if (RefPtr pm = nsXULPopupManager::GetInstance()) {
    pm->OnNativeMenuOpened(this);
  }
}

void NativeMenu::OnClosed() {
  if (RefPtr pm = nsXULPopupManager::GetInstance()) {
    pm->OnNativeMenuClosed(this);
  }
}

void NativeMenu::OnSubMenuWillOpen(dom::Element* aPopupElement) {
  if (RefPtr pm = nsXULPopupManager::GetInstance()) {
    pm->OnNativeSubMenuWillOpen(this, aPopupElement);
  }
}

void NativeMenu::OnSubMenuDidOpen(dom::Element* aPopupElement) {
  if (RefPtr pm = nsXULPopupManager::GetInstance()) {
    pm->OnNativeSubMenuDidOpen(this, aPopupElement);
  }
}

void NativeMenu::OnSubMenuClosed(dom::Element* aPopupElement) {
  if (RefPtr pm = nsXULPopupManager::GetInstance()) {
    pm->OnNativeSubMenuClosed(this, aPopupElement);
  }
}

void NativeMenu::OnWillActivateItem(dom::Element* aMenuItemElement) {
  if (RefPtr pm = nsXULPopupManager::GetInstance()) {
    pm->OnNativeMenuWillActivateItem(this, aMenuItemElement);
  }
}

NativeMenuIcon NativeMenu::GetIcon(dom::Element& aElement) {
  RefPtr img =
      dom::HTMLImageElement::FromNodeOrNull(aElement.GetFirstElementChild());
  if (!img) {
    return {};
  }
  // We need the style for context paint, even if we end up using the image
  // attribute.
  RefPtr<const ComputedStyle> style = nsComputedDOMStyle::GetComputedStyle(img);
  if (RefPtr uri = img->GetCurrentURI()) {
    return {std::move(uri), std::move(style)};
  }
  // Try to take the selected image from the image selector. This works even if
  // the image hasn't loaded yet (due to loading=lazy or such).
  if (auto* selector = img->GetResponsiveImageSelector()) {
    if (RefPtr uri = selector->GetSelectedImageURL()) {
      return {std::move(uri), std::move(style)};
    }
  }
  // Otherwise look for the icon's content property.
  if (!style) {
    return {};
  }
  auto items = style->StyleContent()->NonAltContentItems();
  if (items.Length() != 1 || !items[0].IsImage()) {
    return {};
  }
  const auto* url = items[0].AsImage().GetImageRequestURLValue();
  if (!url) {
    return {};
  }
  RefPtr uri = url->GetURI();
  if (!uri) {
    return {};
  }
  return {std::move(uri), std::move(style)};
}

dom::Element* NativeMenu::GetIconOwner(const nsINode& aNode) {
  if (!aNode.IsHTMLElement(nsGkAtoms::img)) {
    return nullptr;
  }
  dom::Element* parent = aNode.GetParentElement();
  if (!parent ||
      !parent->IsAnyOfXULElements(nsGkAtoms::menu, nsGkAtoms::menuitem) ||
      parent->GetFirstElementChild() != &aNode) {
    return nullptr;
  }
  return parent;
}

void NativeMenu::DidFirePopupShowing(dom::Element& aPopup) {
  if (nsXULPopupManager* pm = nsXULPopupManager::GetInstance()) {
    pm->UpdateMenuItems(&aPopup);
  }
}

}  // namespace mozilla::widget
