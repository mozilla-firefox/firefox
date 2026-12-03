/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AsyncShutdown } from "resource://gre/modules/AsyncShutdown.sys.mjs";

/**
 * Opens a store on a test file the way the browser does, and restarts it: its
 * own shutdown barrier writes the pending changes, as at shutdown, before a new
 * instance loads the same file.
 */
export class RestartableStore {
  #StoreImpl;
  #path;
  #shutdown;

  /**
   * @param {Function} StoreImpl - A store class that takes `{ path, finalizeAt }`.
   * @param {string} path - The test file, kept apart from the profile's store.
   */
  constructor(StoreImpl, path) {
    this.#StoreImpl = StoreImpl;
    this.#path = path;
    this.store = this.#open();
  }

  #open() {
    this.#shutdown = new AsyncShutdown.Barrier(
      `${this.#StoreImpl.name} test shutdown`
    );
    return new this.#StoreImpl({
      path: this.#path,
      finalizeAt: this.#shutdown.client,
    });
  }

  /**
   * Writes the pending changes as at shutdown and opens the file again.
   *
   * @returns {Promise<object>} The new store instance.
   */
  async restart() {
    await this.#shutdown.wait();
    this.store = this.#open();
    return this.store;
  }

  /**
   * Writes the pending changes as at shutdown and deletes the file, leaving an
   * empty store open on it.
   *
   * @returns {Promise<object>} The new store instance.
   */
  async reset() {
    await this.#shutdown.wait();
    await IOUtils.remove(this.#path, { ignoreAbsent: true });
    this.store = this.#open();
    return this.store;
  }

  /**
   * Writes the pending changes as at shutdown.
   */
  async close() {
    await this.#shutdown.wait();
  }
}
