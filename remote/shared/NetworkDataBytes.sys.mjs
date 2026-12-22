/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

export class NetworkDataBytes {
  #getBytesValue;

  /**
   * Common interface used to handle network BytesValue for collected data which
   * might be encoded and require an additional async step in order to retrieve
   * the actual bytes.
   *
   * This is a simple wrapper mostly designed to ensure a common interface in
   * case this is used for request or response bodies.
   *
   * @param {object} options
   * @param {Function} options.getBytesValue
   *     A -potentially async- callable which returns an object with a `value`
   *     string property holding the bytes, and an `isBase64` boolean property
   *     set to true if `value` represents base64-encoded binary data.
   */
  constructor(options) {
    this.#getBytesValue = options.getBytesValue;
  }

  /**
   * @returns {Promise<{isBase64: boolean, value: string}>}
   */
  async getBytesValue() {
    return this.#getBytesValue();
  }
}

/**
 * Serialize bytes as a string if they are valid UTF-8, or as base64 otherwise.
 *
 * @see https://w3c.github.io/webdriver-bidi/#serialize-protocol-bytes
 *
 * @param {Uint8Array} bytes
 *     The bytes to serialize.
 * @returns {{isBase64: boolean, value: string}}
 *     The serialized bytes.
 */
export function serializeBytes(bytes) {
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

  try {
    return { isBase64: false, value: decoder.decode(bytes) };
  } catch (e) {
    if (!(e instanceof TypeError)) {
      throw e;
    }
    return { isBase64: true, value: bytes.toBase64() };
  }
}
