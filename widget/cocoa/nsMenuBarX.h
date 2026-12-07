/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsMenuBarX_h_
#define nsMenuBarX_h_

#import <Cocoa/Cocoa.h>

#include "mozilla/UniquePtr.h"
#include "mozilla/WeakPtr.h"

#include "nsChangeObserver.h"
#include "nsISupports.h"
#include "nsMenuParentX.h"
#include "nsString.h"
#include "nsTArray.h"

class nsAppMenuItemIcon;
class nsMenuBarX;
class nsMenuGroupOwnerX;
class nsMenuX;
class nsIWidget;
class nsIContent;

namespace mozilla {
namespace dom {
class Document;
class Element;
}  // namespace dom
}  // namespace mozilla

// ApplicationMenuDelegate is used to receive Cocoa notifications.
@interface ApplicationMenuDelegate : NSObject <NSMenuDelegate> {
  nsMenuBarX* mApplicationMenu;        // weak ref
  NSMenuItem* mSetAsDefaultMenuItem;   // weak ref
  NSMenuItem* mReferralsPageMenuItem;  // weak ref
}
- (id)initWithApplicationMenu:(nsMenuBarX*)aApplicationMenu;
- (NSMenuItem*)setAsDefaultMenuItem;
- (void)setSetAsDefaultMenuItem:(NSMenuItem*)menuItem;
- (NSMenuItem*)referralsPageMenuItem;
- (void)setReferralsPageMenuItem:(NSMenuItem*)menuItem;
@end

// Objective-C class used for menu items to allow Gecko to override their
// standard behavior in order to highlight an item without running its action.
@interface GeckoNSMenuItem : NSMenuItem {
}
- (id)target;
- (SEL)action;
- (void)_doNothing:(id)aSender;
@end

// Objective-C class used to allow us to intervene with keyboard event handling,
// particularly to leave key equivalents to the Gecko window that is key. We
// allow mouse actions to work normally.
@interface GeckoNSMenu : NSMenu {
}
- (BOOL)performSuperKeyEquivalent:(NSEvent*)aEvent;
- (void)addItem:(NSMenuItem*)aNewItem;
- (NSMenuItem*)addItemWithTitle:(NSString*)aString
                         action:(SEL)aSelector
                  keyEquivalent:(NSString*)aKeyEquiv;
- (void)insertItem:(NSMenuItem*)aNewItem atIndex:(NSInteger)aIndex;
- (NSMenuItem*)insertItemWithTitle:(NSString*)aString
                            action:(SEL)aSelector
                     keyEquivalent:(NSString*)aKeyEquiv
                           atIndex:(NSInteger)aIndex;
- (void)_overrideClassOfMenuItem:(NSMenuItem*)aMenuItem;
@end

// Objective-C class used as action target for menu items. The single instance
// also watches for menu item changes made by AppKit.
@interface NativeMenuItemTarget : NSObject {
}
- (void)menuDidChangeItem:(NSNotification*)aNotification;
- (IBAction)menuItemHit:(id)aSender;
@end

// Once instantiated, this object lives until its DOM node or its parent window
// is destroyed. Do not hold references to this, they can become invalid any
// time the DOM node can be destroyed.
class nsMenuBarX : public nsMenuParentX,
                   public nsChangeObserver,
                   public mozilla::SupportsWeakPtr {
 public:
  explicit nsMenuBarX(mozilla::dom::Element* aElement);

  NS_INLINE_DECL_REFCOUNTING(nsMenuBarX)

  static NativeMenuItemTarget* sNativeEventTarget;
  static nsMenuBarX* sLastGeckoMenuBarPainted;

  // The following content nodes have been removed from the menu system.
  // We save them here for use in command handling.
  RefPtr<nsIContent> mAboutItemContent;
  RefPtr<nsIContent> mPrefItemContent;
  RefPtr<nsIContent> mSetAsDefaultItemContent;
  RefPtr<nsIContent> mReferralsPageItemContent;
  RefPtr<nsIContent> mAccountItemContent;
  RefPtr<nsIContent> mQuitItemContent;

  // nsChangeObserver
  NS_DECL_CHANGEOBSERVER

  // nsMenuParentX
  nsMenuBarX* AsMenuBar() override { return this; }

  // nsMenuBarX
  uint32_t GetMenuCount();
  bool MenuContainsAppMenu();
  nsMenuX* GetMenuAt(uint32_t aIndex);
  nsMenuX* GetXULHelpMenu();
  void SetSystemHelpMenu();
  nsresult Paint();
  void PaintAsync();
  void PaintAsyncIfNeeded();
  void ForceUpdateNativeMenuAt(const nsAString& aIndexString);
  void ForceNativeMenuReload();  // used for testing
  static void ResetNativeApplicationMenu();
  void SetNeedsRebuild();
  void ApplicationMenuOpened();
  bool PerformKeyEquivalent(NSEvent* aEvent);
  GeckoNSMenu* NativeNSMenu() { return mNativeMenu; }

  // Whether this menubar, the hidden window's, can stand in for a window's
  // menubar element, which is the shared browser menubar markup.
  bool CanServe(mozilla::dom::Element* aMenuBarElement);
  // Shows the menubar of the main window that this menubar, the hidden
  // window's, serves: aMenuBarElement, or the hidden window's own menubar when
  // that is null. The menus stay in place and only their content is rebuilt
  // from aMenuBarElement, so that NSApp.mainMenu stays the same. While a menu
  // is open, this waits until it has closed.
  void ShowMenuBarOf(mozilla::dom::Element* aMenuBarElement);
  // Shows the hidden window's own menubar again if this shows aMenuBarElement.
  void StopShowingMenuBarOf(mozilla::dom::Element* aMenuBarElement);
  // Called once a top-level menu has finished closing.
  void MenuDidClose();

  // Highlights aItem in the menu bar the way AppKit does when a key equivalent
  // runs an item, without running its action. Does nothing for an item that
  // is not in the main menu, is hidden, or is disabled.
  static void HighlightNativeMenuItem(NSMenuItem* aItem);

  // The application menu item whose XUL node in aKeyElement's document has
  // aKeyElement as its key, or nil.
  static NSMenuItem* ApplicationMenuItemForKeyElement(
      mozilla::dom::Element* aKeyElement);

  // Mirrors the shortcut AppKit reports for aItem into the key element behind
  // it, in every window for an application menu item.
  static void CopyUserKeyEquivalentOfItemToKeyElements(NSMenuItem* aItem);

  // nsMenuParentX
  void MenuChildChangedVisibility(const MenuChild& aChild,
                                  bool aIsVisible) override;
  size_t NestingDepth() override { return 0; }

 protected:
  virtual ~nsMenuBarX();

  void ConstructNativeMenus();
  void ConstructFallbackNativeMenus();
  void InsertMenuAtIndex(RefPtr<nsMenuX>&& aMenu, uint32_t aIndex);
  void RemoveMenuAtIndex(uint32_t aIndex);
  RefPtr<mozilla::dom::Element> HideItem(mozilla::dom::Document* aDocument,
                                         const nsAString& aID);
  void AquifyMenuBar();
  NSMenuItem* CreateNativeAppMenuItem(nsMenuX* aMenu, const nsAString& aNodeID,
                                      SEL aAction, int aTag,
                                      NativeMenuItemTarget* aTarget);
  void CreateApplicationMenu(nsMenuX* aMenu);
  void BindToContent(nsIContent* aContent);
  void BindToPendingContent();
  bool IsAnyMenuOpen();
  // Drops the application menu items' content, and the fallback the other
  // menubars use for it when it is this menubar's.
  void ForgetAppMenuItemContent();
  void CopyAllUserKeyEquivalentsToKeyElements();
  // The application menu is shared by all menu bars, but each window has its
  // own key elements for its items.
  void CopyAppMenuUserKeyEquivalentsToKeyElements();

  // Calculates the index at which aChild's NSMenuItem should be inserted into
  // our NSMenu. The order of NSMenuItems in the NSMenu is the same as the order
  // of nsMenuX objects in mMenuArray; there are two differences:
  //  - mMenuArray contains both visible and invisible menus, and the NSMenu
  //  only contains visible
  //    menus.
  //  - Our NSMenu may also contain an item for the app menu, whereas mMenuArray
  //  never does.
  // So the insertion index is equal to the number of visible previous siblings
  // of aChild in mMenuArray, plus one if the app menu is present.
  NSInteger CalculateNativeInsertionPoint(nsMenuX* aChild);

  // The menubar element shown, and the one this menubar was created for.
  RefPtr<nsIContent> mContent;
  RefPtr<nsIContent> mOwnContent;
  // The menubar element to show once no menu is open anymore.
  RefPtr<nsIContent> mPendingContent;
  // Whether the window of mContent, while it waits for a menu to close, is
  // gone.
  bool mIsContentGone = false;
  RefPtr<nsMenuGroupOwnerX> mMenuGroupOwner;
  nsTArray<RefPtr<nsMenuX>> mMenuArray;
  GeckoNSMenu* mNativeMenu;  // root menu, representing entire menu bar
  bool mNeedsRebuild;
  ApplicationMenuDelegate* mApplicationMenuDelegate;

  nsTArray<mozilla::UniquePtr<nsAppMenuItemIcon>> mAppMenuIcons;
};

#endif  // nsMenuBarX_h_
