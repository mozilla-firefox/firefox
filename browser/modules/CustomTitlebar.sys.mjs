/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";

/**
 * Manages whether a browser window draws its tabs in the titlebar. Each window
 * has its own instance, which `forWindow` creates on first use.
 */
export class CustomTitlebar {
  static #instances = new WeakMap();

  /**
   * Returns the window's instance, creating it on first use. Callers don't
   * need `CustomTitlebar.init` to have run: conditions set with `allowedBy`
   * before it are applied once it runs.
   *
   * @param {Window} window
   * @returns {CustomTitlebar}
   */
  static forWindow(window) {
    let instance = CustomTitlebar.#instances.get(window);
    if (!instance) {
      instance = new CustomTitlebar(window);
      CustomTitlebar.#instances.set(window, instance);
    }
    return instance;
  }

  /**
   * Starts following the titlebar pref and applies the window's state. The
   * window calls this before its initial XUL layout.
   *
   * @param {Window} window
   */
  static init(window) {
    CustomTitlebar.forWindow(window).#start();
  }

  /**
   * Stops following the titlebar pref. The window calls this when it starts
   * unloading.
   *
   * @param {Window} window
   */
  static uninit(window) {
    let instance = CustomTitlebar.#instances.get(window);
    if (instance) {
      instance.#stop();
      CustomTitlebar.#instances.delete(window);
    }
  }

  #window;

  #systemSupported = null;

  #initialized = false;

  #disallowed = {};

  static #prefName = "browser.tabs.inTitlebar";

  /**
   * @param {Window} window The browser window whose titlebar this manages.
   */
  constructor(window) {
    this.#window = window;
  }

  #start() {
    this.#readPref();
    Services.prefs.addObserver(CustomTitlebar.#prefName, this);

    this.#initialized = true;
    this.#update();
  }

  allowedBy(condition, allow) {
    if (allow) {
      if (condition in this.#disallowed) {
        delete this.#disallowed[condition];
        this.#update();
      }
    } else if (!(condition in this.#disallowed)) {
      this.#disallowed[condition] = null;
      this.#update();
    }
  }

  get systemSupported() {
    if (this.#systemSupported === null) {
      let isSupported = false;
      switch (AppConstants.MOZ_WIDGET_TOOLKIT) {
        case "windows":
        case "cocoa":
          isSupported = true;
          break;
        case "gtk":
          isSupported = this.#window.matchMedia(
            "(-moz-gtk-csd-available)"
          ).matches;
          break;
      }
      this.#systemSupported = isSupported;
    }
    return this.#systemSupported;
  }

  get enabled() {
    return this.#window.document.documentElement.hasAttribute("customtitlebar");
  }

  observe(subject, topic) {
    if (topic == "nsPref:changed") {
      this.#readPref();
    }
  }

  #readPref() {
    let hiddenTitlebar = Services.appinfo.drawInTitlebar;
    this.allowedBy("pref", hiddenTitlebar);
  }

  #update() {
    if (!this.#initialized) {
      return;
    }

    let { document, TabBarVisibility, ToolbarIconColor } = this.#window;
    let allowed =
      this.systemSupported &&
      !this.#window.fullScreen &&
      !Object.keys(this.#disallowed).length;

    document.documentElement.toggleAttribute("customtitlebar", allowed);

    TabBarVisibility.update(true);
    ToolbarIconColor.inferFromText("customtitlebar", this.#window, allowed);
  }

  #stop() {
    Services.prefs.removeObserver(CustomTitlebar.#prefName, this);
  }
}
