/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  sinon: "resource://testing-common/Sinon.sys.mjs",
  GeolocationUtils:
    "moz-src:///browser/components/urlbar/private/GeolocationUtils.sys.mjs",
});

/**
 *
 */
class _GeolocationTestUtils {
  get SAN_FRANCISCO() {
    return {
      country_code: "US",
      city: "San Francisco",
      region_code: "CA",
    };
  }

  /**
   * Initializes the utils.
   *
   * @param {object} scope
   *   The global JS scope where tests are being run. This allows the instance
   *   to access test helpers like `Assert` that are available in the scope.
   */
  init(scope) {
    if (!scope) {
      throw new Error(
        "GeolocationTestUtils.init() must be called with a scope"
      );
    }

    this.#scope = scope;
  }

  /**
   * Setup stubs for GeolocationUtils.geolocation() and geolocationWithStatus()
   * using given geolocation. geolocationWithStatus() reports no status, since
   * no request is sent.
   *
   * @param {object} geolocation
   * @param {string} [geolocation.country_code]
   * @param {string} [geolocation.city]
   * @param {string} [geolocation.region_code]
   * @returns {Function} function to restore the stub.
   */
  stubGeolocation(geolocation) {
    let sandbox = lazy.sinon.createSandbox();
    sandbox.stub(lazy.GeolocationUtils, "geolocation").resolves(geolocation);
    // New Tab's train-hop tests use this helper on Firefox versions before 164,
    // whose GeolocationUtils has no geolocationWithStatus().
    if (lazy.GeolocationUtils.geolocationWithStatus) {
      sandbox
        .stub(lazy.GeolocationUtils, "geolocationWithStatus")
        .resolves({ geolocation, status: null, httpStatus: null });
    }

    let cleanup = () => {
      sandbox.restore();
    };

    this.#scope.registerCleanupFunction?.(cleanup);

    return cleanup;
  }

  #scope;
}

export let GeolocationTestUtils = new _GeolocationTestUtils();
