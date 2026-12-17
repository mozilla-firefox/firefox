/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// The tab strip's custom elements, as the modules that drive them see them.
//
// Projects outside browser/components/tabbrowser reach these by naming this
// file in their tsconfig `include`.

type MozTabbrowserTab = import("../content/tab.mjs").MozTabbrowserTab;

type MozTabbrowserTabs = import("../content/tabs.mjs").MozTabbrowserTabs;

// A tab strip item that can be dragged.
type DragAndDropElement =
  | MozTabbrowserTab
  | MozTabbrowserTabGroupLabel
  | MozTabSplitViewWrapper;

type MozTabbrowserTabGroup =
  import("../content/tabgroup.mjs").MozTabbrowserTabGroup;

interface MozTabbrowserTabGroupLabel extends XULElement {
  // Constant, as on the tab group the label stands in for. The label is a plain
  // element with no class of its own, so tabgroup.mjs assigns all four.
  pinned: false;
  splitview: null;

  container: MozTabbrowserTabs;
  group: MozTabbrowserTabGroup;

  // Assigned by the tab strip.
  elementIndex: number;

  // Never set: a label cannot be multiselected.
  multiselected: undefined;
}

type MozTabbrowserTabGroupMenu =
  import("../content/tabgroup-menu.mjs").MozTabbrowserTabGroupMenu;

type MozTabbrowserTabNoteMenu =
  import("../content/tabnote-menu.mjs").MozTabbrowserTabNoteMenu;

type MozAddressFooter =
  import("../content/address-footer.mjs").MozAddressFooter;

type MozTabSplitViewWrapper =
  import("../content/tabsplitview.mjs").MozTabSplitViewWrapper;

// What a split view contributes to session state, as its `state` getter builds
// it and sessionstore stores it.
type TabSplitViewStateData =
  import("../content/tabsplitview.mjs").TabSplitViewStateData;

// toolkit/content/widgets/findbar.js, which tsc cannot see. Declares only the
// members tabbrowser uses.
interface MozFindbar extends XULElement {
  browser: MozBrowser;
  readonly _findField: HTMLInputElement;
  readonly FIND_NORMAL: number;
  findMode: number;
  close(noAnim?: boolean): void;
  onFindCommand(): Promise<void>;
}

// toolkit/content/widgets/notificationbox.js, which tsc cannot see. Declares
// only the members tabbrowser uses.
interface MozNotificationBox {
  readonly stack: XULElement;
  // Unset until `stack` first creates the element.
  readonly _stack?: XULElement;
  readonly PRIORITY_INFO_MEDIUM: number;
  getNotificationWithValue(value: string): MozNotificationMessage | null;
  appendNotification(
    type: string,
    notification: {
      label: MozNotificationLabel;
      image?: string;
      priority: number;
    },
    buttons?: object[]
  ): Promise<MozNotificationMessage>;
}

type MozNotificationLabel = string | { "l10n-id": string };

// toolkit/content/widgets/notificationbox.js. Declares only the members
// tabbrowser uses.
interface MozNotificationMessage extends HTMLElement {
  label: MozNotificationLabel;
}

// toolkit/content/widgets/named-deck.js, which tsc cannot see. Declares only
// the members tabbrowser uses.
interface MozNamedDeck extends HTMLElement {
  selectedViewName: string;
}

// toolkit/content/widgets/toolbarbutton.js, which tsc cannot see. Declares
// only the members tabbrowser uses.
interface MozToolbarbutton extends XULElement {
  readonly menupopup: XULPopupElement | null;
  readonly icon: Element | null;
  readonly iconImage: Element | null;
  disabled: boolean;
}

// The base of <menu> and <menuitem> in toolkit/content/widgets/menu.js, which
// tsc cannot see. `disabled` comes from MozElements.BaseControl in
// toolkit/content/customElements.js. Declares only the members tabbrowser
// uses.
interface MozMenuItemBase extends XULElement {
  disabled: boolean;
}

// toolkit/content/widgets/moz-checkbox, whose Lit reactive properties tsc
// cannot see. Declares only the members tabbrowser uses.
interface MozCheckbox extends HTMLElement {
  label: string;
  iconSrc: string;
  checked: boolean;
}

// toolkit/content/widgets/moz-visual-picker, whose Lit reactive properties tsc
// cannot see. Declares only the members tabbrowser uses.
interface MozVisualPicker extends HTMLElement {
  name: string;
  value: string | null;
  disabled: boolean;
}

// toolkit/content/widgets/moz-visual-picker, whose Lit reactive properties tsc
// cannot see. Declares only the members tabbrowser uses.
interface MozVisualPickerItem extends HTMLElement {
  value: string;
}

// toolkit/content/widgets/arrowscrollbox.js, which tsc cannot see. Declares
// only the members tabbrowser uses.
interface MozArrowScrollbox extends XULElement {
  readonly scrollbox: Element;
  readonly overflowing: boolean;
  smoothScroll: boolean;
  readonly scrollClientRect: DOMRect;
  readonly scrollbox: XULElement;
  readonly scrollIncrement: number;
  readonly scrollPosition: number;
  readonly startEndProps: ["top", "bottom"] | ["left", "right"];
  readonly _scrollButtonUp: Element;
  readonly _scrollButtonDown: Element;
  _getScrollableElements(): Element[];
  _canScrollToElement(element: Element): boolean;
  ensureElementIsVisible(element: Element, aInstant?: boolean): void;
  cancelEnsureElementIsVisible(): void;
  scrollByPixels(aPixels: number, aInstant?: boolean): void;
}

// browser/components/sidebar/sidebar-pins-promo.mjs, whose Lit element tsc
// cannot see from this project. Declares only the members tabbrowser uses.
interface SidebarPinsPromo extends HTMLElement {
  readonly shouldRender: boolean;
}

// toolkit/content/widgets/tabbox.js, which tsc cannot see. Declares only the
// members tabbrowser uses.
interface MozTabpanels extends MozXULElement {
  // The ids of the panels shown side by side.
  splitViewPanels: string[];
  updateSelectedIndex(index: number): void;
  removeTabsFromSplitview(tabs: MozTabbrowserTab[]): void;
  suspendSplitViewPanels(tabs: MozTabbrowserTab[]): void;
}
