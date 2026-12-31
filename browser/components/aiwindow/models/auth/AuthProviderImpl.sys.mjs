/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Base class for the account backends used by AuthProvider. Subclasses
 * implement every method below.
 *
 * @fires AuthProviderImpl#"AuthProviderImpl:Logout"
 *  When the user signs out of their account.
 * @fires AuthProviderImpl#"AuthProviderImpl:FallbackNeeded"
 *  When this backend can no longer be used and AuthProvider should switch to
 *  another one. detail: { reason }, recorded as the reason key on
 *  auth_impl_switched.
 */
export class AuthProviderImpl extends EventTarget {
  /**
   * Clears any state this backend persisted. Called whenever another backend
   * is selected, even if this one was never instantiated.
   */
  static cleanup() {}

  /**
   * Releases the runtime resources held by this instance. Called when another
   * instance replaces it.
   */
  uninit() {}

  /**
   * The backend name recorded as the provider key on Smart Window telemetry.
   *
   * @type {string}
   */
  get providerName() {
    throw new Error("Not implemented");
  }

  /**
   * @returns {Promise<string|null>} The access token, or null if none could
   *   be obtained
   */
  async getToken() {
    throw new Error("Not implemented");
  }

  /**
   * Reacts to the server rejecting a token.
   *
   * @param {string|null} _token
   * @param {object} _options See AuthProvider.handleTokenRejection
   * @returns {Promise<boolean>} See AuthProvider.handleTokenRejection
   */
  async handleTokenRejection(_token, _options) {
    throw new Error("Not implemented");
  }

  /**
   * @returns {Promise<boolean>} Whether the user is signed in
   */
  async isSignedIn() {
    throw new Error("Not implemented");
  }

  /**
   * Whether the user is signed in, from state known without waiting, for
   * callers that cannot await isSignedIn.
   *
   * @type {boolean}
   */
  get signedIn() {
    return false;
  }

  /**
   * @returns {Promise<boolean>} Whether the sign-in flow can be shown at all
   */
  async canSignIn() {
    throw new Error("Not implemented");
  }

  /**
   * Whether the sign-in flow asks the user to accept the Terms of Use.
   *
   * @type {boolean}
   */
  get signInIncludesToU() {
    return false;
  }

  /**
   * Shows the sign-in flow.
   *
   * @param {Browser} _browser
   * @returns {Promise<boolean>} Whether the user signed in successfully
   */
  async signIn(_browser) {
    throw new Error("Not implemented");
  }
}
