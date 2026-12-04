/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineLazyGetter(lazy, "l10n", function () {
  return new Localization(
    ["branding/brand.ftl", "browser/permissions.ftl"],
    true /* aSync */
  );
});

/**
 * Synchronous access to the permission prompt strings in
 * browser/permissions.ftl.
 */
export const PermissionL10n = {
  get l10n() {
    return lazy.l10n;
  },

  formatValue(id, args) {
    return lazy.l10n.formatValueSync(id, args);
  },

  /**
   * Returns the label and access key of a prompt button from a Fluent message
   * with .label and .accesskey attributes.
   *
   * @param {string} id - Fluent message id.
   * @returns {{label: string, accessKey: string}}
   */
  formatButton(id) {
    let [message] = lazy.l10n.formatMessagesSync([id]);
    let getAttribute = name =>
      message.attributes.find(attr => attr.name == name)?.value;
    return {
      label: getAttribute("label"),
      accessKey: getAttribute("accesskey"),
    };
  },
};
