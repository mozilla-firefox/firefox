/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/*
 * Reads the token data of the enterprise console SSO callback page and sends
 * it to the application. This does the work of FeltWindowChild on desktop.
 *
 * The match pattern accepts all hosts. The application accepts the data only
 * if the sender URL is the callback page of the configured console.
 */
(function () {
  const tokenData = document.getElementById("token_data");
  if (!tokenData) {
    return;
  }
  const port = browser.runtime.connectNative("mozacEnterpriseSso");
  port.postMessage({ type: "token_data", data: tokenData.textContent });
})();
