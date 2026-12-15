/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { UrlbarInputBase } from "chrome://browser/content/urlbar/UrlbarInputBase.mjs";

/**
 * The New Tab search bar input, backing the `moz-newtab-searchbar` custom
 * element. It loads in the content process of about:newtab and about:home, so
 * it can only import modules that are safe to load there.
 */
export class NewtabSearchbarInput extends UrlbarInputBase {}

customElements.define("moz-newtab-searchbar", NewtabSearchbarInput);
