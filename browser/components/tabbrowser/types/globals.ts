/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Types the tabbrowser modules name in their JSDoc. Defining them here saves
// every module an `@import` of its own.

type TabMetricsContext = import("../TabMetrics.sys.mjs").TabMetricsContext;
type TabGroupColor = import("../content/tabgroup.mjs").TabGroupColor;
type TabGroupId = import("../../sessionstore/TabGroupState.sys.mjs").TabGroupId;
type TabGroupStateData =
  import("../../sessionstore/TabGroupState.sys.mjs").TabGroupStateData;
type SavedTabGroupStateData =
  import("../../sessionstore/TabGroupState.sys.mjs").SavedTabGroupStateData;

// Sessionstore names TabStateData in its JSDoc without defining it anywhere.
type TabStateData = any;

// nsBrowserStatusFilter has no interface of its own to create it through.
type BrowserStatusFilter = nsIWebProgress & nsIWebProgressListener;

type BrowserSharingState =
  import("../../../../toolkit/content/widgets/browser-custom-element.mjs").BrowserSharingState;
type WebRTCSharingState =
  import("../../../../toolkit/content/widgets/browser-custom-element.mjs").WebRTCSharingState;

// addEventListener as dom/webidl/EventTarget.webidl declares it, with the
// fourth `wantsUntrusted` argument that the DOM typelib lacks.
interface GeckoEventTarget {
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
    wantsUntrusted?: boolean | null
  ): void;
}

// What Cu.getWeakReference returns, with the type of the object it refers to.
interface WeakReferenceTo<T> extends xpcIJSWeakReference {
  get(): T | null;
}
