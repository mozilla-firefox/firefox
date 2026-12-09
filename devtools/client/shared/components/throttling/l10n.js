/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

loader.lazyGetter(this, "L10N", () => {
  return new Localization(["devtools/client/network-throttling.ftl"], true);
});

module.exports = {
  getStr: (id, args) => L10N.formatValueSync(id, args),
};
