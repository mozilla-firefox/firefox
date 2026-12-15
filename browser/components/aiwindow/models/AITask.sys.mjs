/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * A unit of AI work with a stable identity, such as a conversation or a
 * monitor. Its principal, ai://<id>, identifies the task.
 */
export class AITask {
  /** @type {string} */
  #id;

  /** @type {nsIPrincipal | null} */
  #principal = null;

  /**
   * @returns {string}
   */
  static generateUUID() {
    return crypto.randomUUID();
  }

  /**
   * @param {string} id
   *   A UUID, as returned by AITask.generateUUID().
   */
  constructor(id) {
    if (typeof id !== "string" || !UUID_RE.test(id)) {
      throw new Error(`Invalid AITask id: ${id}`);
    }
    this.#id = id;
  }

  /**
   * @returns {string}
   */
  get id() {
    return this.#id;
  }

  /**
   * @returns {nsIPrincipal}
   */
  get principal() {
    this.#principal ??= Services.scriptSecurityManager.createContentPrincipal(
      Services.io.newURI(`ai://${this.#id}`),
      {}
    );
    return this.#principal;
  }
}
