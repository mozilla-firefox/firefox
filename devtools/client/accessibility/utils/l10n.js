/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

let localization;
function getLocalization() {
  if (!localization) {
    localization = new Localization(
      ["devtools/client/accessibility.ftl"],
      true
    );
  }
  return localization;
}

exports.L10N = {
  /**
   * Retrieve the value of a localized message.
   *
   * @param {string} id
   *        The Fluent message id.
   * @param {object} [args]
   *        The variables used to format the message.
   * @return {string}
   */
  getStr(id, args) {
    return getLocalization().formatValueSync(id, args);
  },

  /**
   * Retrieve the value and the attributes of a localized message.
   *
   * @param {string} id
   *        The Fluent message id.
   * @return {{value: string|null, attributes: object}}
   *         The value, and an object mapping attribute names to their
   *         localized values.
   */
  getMessage(id) {
    const [message] = getLocalization().formatMessagesSync([{ id }]);
    const attributes = {};
    for (const { name, value } of message?.attributes || []) {
      attributes[name] = value;
    }
    return { value: message?.value ?? null, attributes };
  },

  /**
   * Retrieve the attributes of a localized message.
   *
   * @param {string} id
   *        The Fluent message id.
   * @return {object}
   *         An object mapping attribute names to their localized values.
   */
  getAttributes(id) {
    return this.getMessage(id).attributes;
  },
};
