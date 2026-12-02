/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Scrolling fires continuously; report each direction at most this often.
const SCROLL_REPORT_MAX_INTERVAL_MS = 250;

// Input the user can scroll the page with. mousedown covers scrollbar drags
// and autoscroll; pointer events aren't dispatched to the system group.
const SCROLL_INPUT_EVENTS = ["wheel", "keydown", "mousedown", "touchstart"];

// Passive so the wheel and touch listeners don't make APZ wait on content.
const LISTENER_OPTIONS = {
  mozSystemGroup: true,
  wantUntrusted: false,
  passive: true,
};

/**
 * Content-side actor for Mini Window.
 */
export class MiniWindowChild extends JSWindowActorChild {
  #lastScrollY = 0;
  #lastReportUp = null;
  #lastReportTime = 0;

  /**
   * Wait for the user's first scroll input, then start reporting their
   * scrolling to show and hide the toolbar.
   */
  #enableScrollReveal() {
    this.#disableScrollReveal();
    for (let type of SCROLL_INPUT_EVENTS) {
      this.contentWindow?.addEventListener(type, this, LISTENER_OPTIONS);
    }
  }

  #startScrollReports() {
    for (let type of SCROLL_INPUT_EVENTS) {
      this.contentWindow?.removeEventListener(type, this, LISTENER_OPTIONS);
    }
    this.#lastScrollY = this.#scrollY();
    this.contentWindow?.addEventListener(
      "mozvisualscroll",
      this,
      LISTENER_OPTIONS
    );
  }

  #disableScrollReveal() {
    for (let type of [...SCROLL_INPUT_EVENTS, "mozvisualscroll"]) {
      this.contentWindow?.removeEventListener(type, this, LISTENER_OPTIONS);
    }
  }

  handleEvent(event) {
    switch (event.type) {
      case "mozvisualscroll":
        this.#onScroll(event);
        break;
      case "wheel":
      case "keydown":
      case "mousedown":
      case "touchstart":
        this.#startScrollReports();
        break;
      case "pagehide":
        // The parent's ResetApzFrame lands on the incoming document once a
        // navigation commits, so unframe this one before session history saves
        // its zoom for going back.
        this.#resetApzFrame();
        break;
    }
  }

  /**
   * @returns {number} The visual viewport's vertical offset in the page.
   */
  #scrollY() {
    let utils = this.contentWindow?.windowUtils;
    if (!utils) {
      return 0;
    }
    let x = {},
      y = {};
    utils.getVisualViewportOffset(x, y);
    return y.value;
  }

  /**
   * @param {Event} event
   */
  #onScroll(event) {
    let y = this.#scrollY();
    if (y === this.#lastScrollY) {
      return;
    }
    let up = y < this.#lastScrollY;
    this.#lastScrollY = y;
    if (
      up === this.#lastReportUp &&
      event.timeStamp - this.#lastReportTime < SCROLL_REPORT_MAX_INTERVAL_MS
    ) {
      return;
    }
    this.#lastReportUp = up;
    this.#lastReportTime = event.timeStamp;
    this.sendAsyncMessage("Scrolled", { up });
  }

  receiveMessage(message) {
    switch (message.name) {
      case "EnableScrollReveal":
        this.#enableScrollReveal();
        break;
      case "ApzFrame":
        this.#apzFrame(message.data);
        break;
      case "ResetApzFrame":
        this.#resetApzFrame();
        break;
      case "DisableScrollReveal":
        this.#disableScrollReveal();
        break;
    }
    return undefined;
  }

  /**
   * Hold the page at the layout viewport size the crop was captured against,
   * and zoom its visual viewport onto the crop.
   *
   * @param {object} data
   * @param {object} data.crop - crop rect, content CSS px {left, top, width, height}.
   * @param {number} data.layoutWidth - the layout viewport width to hold.
   * @param {number} data.layoutHeight - the layout viewport height to hold.
   */
  #apzFrame({ crop, layoutWidth, layoutHeight }) {
    let win = this.contentWindow;
    let utils = win?.windowUtils;
    if (!utils) {
      return;
    }
    win.document.setViewportSizeOverrideForMiniWindow(
      layoutWidth,
      layoutHeight
    );
    win.addEventListener("pagehide", this, {
      mozSystemGroup: true,
      once: true,
    });

    let current = utils.getResolution();
    utils.setResolutionAndScaleTo(
      (win.visualViewport.width * current) / crop.width
    );

    utils.scrollToVisual(
      crop.left,
      crop.top,
      utils.UPDATE_TYPE_MAIN_THREAD,
      utils.SCROLL_MODE_INSTANT
    );
  }

  /**
   * Lift the layout viewport override, which also resets the zoom, so the tab
   * goes back to its origin window unframed.
   */
  #resetApzFrame() {
    let win = this.contentWindow;
    win?.removeEventListener("pagehide", this, { mozSystemGroup: true });
    win?.document.clearViewportSizeOverrideForMiniWindow();
  }
}
