/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

const banner = document.createElement("div");
banner.textContent = "Web flow runner loaded";
banner.style.cssText =
  "position:fixed;top:0;left:0;right:0;z-index:2147483647;padding:8px;background:#ffd567;color:#000;font:16px sans-serif;text-align:center;";
document.body.appendChild(banner);
