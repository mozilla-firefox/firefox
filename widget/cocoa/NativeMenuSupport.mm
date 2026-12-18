/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/widget/NativeMenuSupport.h"

#include "MainThreadUtils.h"
#include "NativeMenuMac.h"
#include "gfxPlatform.h"
#include "mozilla/StaticPrefs_browser.h"
#include "mozilla/StaticPrefs_widget.h"
#include "nsCocoaWindow.h"
#include "nsContentUtils.h"
#include "nsMenuBarX.h"
#include "nsMenuUtilsX.h"

namespace mozilla::widget {

void NativeMenuSupport::CreateNativeMenuBar(nsIWidget* aParent,
                                            dom::Element* aMenuBarElement) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread(),
                     "Attempting to create native menu bar on wrong thread!");
  if (aMenuBarElement) {
    aMenuBarElement->SetBoolAttr(nsGkAtoms::native, true);
  }

  if (nsMenuUtilsX::UsesSingleMenuBar() &&
      !nsMenuUtilsX::IsHiddenWindowWidget(aParent)) {
    RefPtr<nsMenuBarX> menuBar = nsMenuUtilsX::GetHiddenWindowMenuBar();
    if (menuBar && menuBar->CanServe(aMenuBarElement)) {
      // The hidden window's menubar serves this window as well and shows its
      // menubar while it is main, so the window gets no native menubar of its
      // own. A window with a menubar of its own, which is not the shared
      // markup, keeps building it, and so does a modal window, which gets one
      // with only the application menu.
      static_cast<nsCocoaWindow*>(aParent)->ServeMenuBar(aMenuBarElement);
      return;
    }
  }

  // Create the menubar and give it to the parent window. The parent takes
  // ownership.
  static_cast<nsCocoaWindow*>(aParent)->SetMenuBar(
      MakeRefPtr<nsMenuBarX>(aMenuBarElement));
}

already_AddRefed<NativeMenu> NativeMenuSupport::CreateNativePopupMenu(
    dom::Element* aPopup) {
  // NSMenus don't show over another application's fullscreen Space.
  nsIWidget* topLevel = nsContentUtils::GetTopLevelWidget(
      nsContentUtils::WidgetForDocument(aPopup->OwnerDoc()));
  if (topLevel && topLevel->IsNativeWidget() &&
      static_cast<nsCocoaWindow*>(topLevel)
          ->FloatsOverFullscreenApplications()) {
    aPopup->SetBoolAttr(nsGkAtoms::nonnative, true);
    return nullptr;
  }
  return MakeAndAddRef<NativeMenuMac>(aPopup);
}

bool NativeMenuSupport::ShouldUseNativeAnchoredMenus() {
  return !gfxPlatform::IsHeadless() &&
         StaticPrefs::widget_macos_native_anchored_menus();
}

bool NativeMenuSupport::ShouldUseNativeContextMenus() {
  return !gfxPlatform::IsHeadless() &&
         StaticPrefs::widget_macos_native_context_menus();
}

}  // namespace mozilla::widget
