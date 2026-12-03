/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { JSONFile } from "resource://gre/modules/JSONFile.sys.mjs";

/**
 * Base for Smart Window stores kept in one compressed JSON file. Data loads on
 * first use, and mutations save after a delay or, at the latest, when
 * `finalizeAt` completes: at profile-before-change unless a test passes its own
 * shutdown barrier.
 */
export class JSONFileStoreBase {
  #path;
  #finalizeAt;
  #defaultPath;
  #fileOptions;
  /** @type {Promise<void>|null} */
  #initPromise = null;

  /**
   * @param {object} options
   * @param {string} [options.path] - The file to load and save.
   * @param {nsIAsyncShutdownClient} [options.finalizeAt] - Writes pending
   *   changes before it completes.
   * @param {() => string} options.defaultPath - The profile's file, resolved
   *   on first use so the profile can be set up after the module loads.
   * @param {object} options.fileOptions - Further JSONFile options, such as
   *   `sanitizedBasename` and `dataPostProcessor`.
   */
  constructor({ path, finalizeAt, defaultPath, fileOptions }) {
    this.#path = path;
    this.#finalizeAt = finalizeAt;
    this.#defaultPath = defaultPath;
    this.#fileOptions = fileOptions;
  }

  /**
   * Opens the file and loads it, once.
   *
   * @returns {Promise<void>}
   */
  ensureInitialized() {
    this.#initPromise ??= this.#init();
    return this.#initPromise;
  }

  async #init() {
    this.#path ??= this.#defaultPath();
    const file = new JSONFile({
      path: this.#path,
      compression: "lz4",
      saveDelayMs: 1000,
      finalizeAt: this.#finalizeAt,
      ...this.#fileOptions,
    });
    await IOUtils.makeDirectory(PathUtils.parent(this.#path));
    await this.loadFile(file, this.#path);
  }

  /**
   * Loads the file and keeps it for the subclass's operations.
   *
   * @param {JSONFile} file
   * @param {string} path
   * @returns {Promise<void>}
   */
  async loadFile(file, path) {
    throw new Error(
      `${this.constructor.name} must implement loadFile(${path})`
    );
  }
}
