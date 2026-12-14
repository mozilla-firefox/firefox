/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Some sites refuse to run features unless the non-standard Network
 * Information API (navigator.connection) is present. This defines a
 * minimal stand-in reporting a fast connection where it is missing.
 */

if (!navigator.connection) {
  const connection = Object.freeze({
    downlink: 10,
    effectiveType: "4g",
    rtt: 50,
    saveData: false,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true;
    },
  });
  Object.defineProperty(Navigator.prototype, "connection", {
    configurable: true,
    enumerable: true,
    get() {
      return connection;
    },
  });
  window.__webcompat = (window.__webcompat ?? new Set()).add(
    "navigator.connection"
  );
}
