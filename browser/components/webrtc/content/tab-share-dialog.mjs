/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const args = window.arguments[0];
const picker = document.querySelector("screen-share-picker");
picker.host = args.host;
picker.addEventListener("screen-share-picker:close", () => window.close());
