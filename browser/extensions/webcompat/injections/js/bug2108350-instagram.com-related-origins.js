/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2108350 - Passkey two-step verification never loads
 *
 * Instagram only uses WebAuthn related origin requests for an allowlist of
 * Chrome, Edge and Safari UAs.  Other browsers get a cross-origin
 * accounts.meta.com iframe, which www.instagram.com's CSP blocks.  Firefox
 * supports related origin requests, so we make Instagram's check say so by
 * wrapping its module definition function.
 */

if (!window.__firefoxWebCompatFixBug2108350) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2108350", {
    configurable: false,
    value: true,
  });

  const wrapFactory = factory => {
    const wrapped = function (...args) {
      const result = factory.apply(this, args);
      for (const arg of args) {
        if (typeof arg?.isRelatedOriginSupported === "function") {
          arg.isRelatedOriginSupported = () => true;
          console.info(
            "Instagram's passkey support check has been altered for compatibility reasons. See https://bugzil.la/2108350 for details."
          );
        }
      }
      return result;
    };
    // Meta's module loader passes arguments based on the factory's length.
    Object.defineProperty(wrapped, "length", { value: factory.length });
    return wrapped;
  };

  let define;
  Object.defineProperty(window, "__d", {
    configurable: true,
    get() {
      return define;
    },
    set(original) {
      if (typeof original !== "function") {
        define = original;
        return;
      }
      define = function (name, deps, factory, ...rest) {
        if (name === "CAAPasskeyUtils" && typeof factory === "function") {
          factory = wrapFactory(factory);
        }
        return original.call(this, name, deps, factory, ...rest);
      };
    },
  });
}
