/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const EventEmitter = require("resource://devtools/shared/event-emitter.js");

const {
  bindActionCreators,
} = require("resource://devtools/client/shared/vendor/redux.js");
const {
  Connector,
} = require("resource://devtools/client/netmonitor/src/connector/index.js");
const {
  configureStore,
} = require("resource://devtools/client/netmonitor/src/create-store.js");
const {
  EVENTS,
} = require("resource://devtools/client/netmonitor/src/constants.js");
const Actions = require("resource://devtools/client/netmonitor/src/actions/index.js");

const {
  getDisplayedRequestById,
  getRequestById,
  getSortedRequests,
} = require("resource://devtools/client/netmonitor/src/selectors/index.js");

function extensionMayAccessURL(extensionPolicy, url) {
  const uri = url && URL.parse(url)?.URI;
  if (!uri) {
    return false;
  }
  // Access to the devtools.network API is gated on the "devtools" permission,
  // which has the "Extend developer tools to access your data in open tabs"
  // warning. This supersedes the need for host permissions, hence
  // ACCESS_WITHOUT_HOST_PERMISSIONS below.
  return extensionPolicy.canAccessURI(
    uri,
    WebExtensionPolicy.ACCESS_WITHOUT_HOST_PERMISSIONS |
      WebExtensionPolicy.ACCESS_FILE_WITH_OPT_IN |
      WebExtensionPolicy.ACCESS_OWN_EXTENSION
  );
}

/**
 * Whether the extension may access the request URL and requesting document.
 *
 * @param {WebExtensionPolicy} extensionPolicy
 * @param {object} request
 * @returns {boolean}
 */
function extensionMayAccessRequest(extensionPolicy, request) {
  if (!extensionMayAccessURL(extensionPolicy, request.url)) {
    return false;
  }
  if (request.isNavigationRequest) {
    // Top-level document load, without a requesting document.
    return true;
  }
  return extensionMayAccessURL(
    extensionPolicy,
    request.cause?.loadingDocumentUri
  );
}

/**
 * API object for NetMonitor panel (like a facade). This object can be
 * consumed by other panels, WebExtension API, etc.
 *
 * This object doesn't depend on the panel UI and can be created
 * and used even if the Network panel UI doesn't exist.
 */
class NetMonitorAPI extends EventEmitter {
  #requestFinishedListeners;

  constructor() {
    super();

    // Connector to the backend.
    this.connector = new Connector();

    // Listeners for `devtools.network.onRequestFinished` WebExt API, mapped to
    // the WebExtensionPolicy of their extension.
    this.#requestFinishedListeners = new Map();

    // Bind event handlers
    this.onPayloadReady = this.onPayloadReady.bind(this);
  }
  async connect(toolbox) {
    // Bail out if already connected.
    if (this.toolbox) {
      return;
    }

    this.toolbox = toolbox;

    // Configure store/state object.
    this.store = configureStore(
      this.connector,
      this.toolbox.commands,
      this.toolbox.telemetry
    );
    this.actions = bindActionCreators(Actions, this.store.dispatch);

    // Register listener for new requests (utilized by WebExtension API).
    this.on(EVENTS.PAYLOAD_READY, this.onPayloadReady);

    // Initialize connection to the backend. Pass `this` as the owner,
    // so this object can receive all emitted events.
    const connection = {
      toolbox,
      owner: this,
    };

    await this.connector.connect(connection, this.actions, this.store.getState);
  }

  /**
   * Clean up (unmount from DOM, remove listeners, disconnect).
   */
  destroy() {
    this.off(EVENTS.PAYLOAD_READY, this.onPayloadReady);

    this.connector.disconnect();

    if (this.harExportConnector) {
      this.harExportConnector.disconnect();
    }
  }

  // HAR

  /**
   * Support for `devtools.network.getHAR` (get collected data as HAR)
   *
   * @param {WebExtensionPolicy} [extensionPolicy]
   *        If set, only requests that the extension may access are included.
   */
  async getHar(extensionPolicy) {
    const {
      HarExporter,
    } = require("resource://devtools/client/netmonitor/src/har/har-exporter.js");
    const state = this.store.getState();

    const options = {
      connector: this.connector,
      items: getSortedRequests(state),
    };
    if (extensionPolicy) {
      options.items = options.items.filter(request =>
        extensionMayAccessRequest(extensionPolicy, request)
      );
    }

    return HarExporter.getHar(options);
  }

  /**
   * Support for `devtools.network.onRequestFinished`. A hook for
   * every finished HTTP request used by WebExtensions API.
   */
  async onPayloadReady(resource) {
    if (!this.#requestFinishedListeners.size) {
      return;
    }

    const {
      HarExporter,
    } = require("resource://devtools/client/netmonitor/src/har/har-exporter.js");

    const connector = await this.getHarExportConnector();
    const request = getDisplayedRequestById(
      this.store.getState(),
      resource.actor
    );
    if (!request) {
      console.error("HAR: request not found " + resource.actor);
      return;
    }

    const listeners = [];
    for (const [listener, extensionPolicy] of this.#requestFinishedListeners) {
      if (extensionMayAccessRequest(extensionPolicy, request)) {
        listeners.push(listener);
      }
    }
    if (!listeners.length) {
      return;
    }

    const options = {
      connector,
      includeResponseBodies: false,
      items: [request],
    };

    const har = await HarExporter.getHar(options);

    // There is page so remove the page reference.
    const harEntry = har.log.entries[0];
    delete harEntry.pageref;

    for (const listener of listeners) {
      // The listener may have been removed while the HAR was being built.
      if (this.#requestFinishedListeners.has(listener)) {
        listener({
          harEntry,
          requestId: resource.actor,
        });
      }
    }
  }

  /**
   * Support for `Request.getContent` WebExt API (lazy loading response body)
   *
   * @param {string} requestId
   * @param {WebExtensionPolicy} extensionPolicy
   *        Extension requesting the content, used for access checks.
   * @returns {Promise<object|null>}
   *        null if the request is unknown or inaccessible.
   */
  async fetchResponseContent(requestId, extensionPolicy) {
    const request = getRequestById(this.store.getState(), requestId);
    if (!request || !extensionMayAccessRequest(extensionPolicy, request)) {
      return null;
    }
    return this.connector.requestData(requestId, "responseContent");
  }

  /**
   * Add listener for `onRequestFinished` events.
   *
   * @param {object} listener
   *        The listener to be called it's expected to be
   *        a function that takes ({harEntry, requestId})
   *        as first argument.
   * @param {WebExtensionPolicy} extensionPolicy
   *        Extension listening for events, used for access checks.
   */
  addRequestFinishedListener(listener, extensionPolicy) {
    this.#requestFinishedListeners.set(listener, extensionPolicy);
  }

  removeRequestFinishedListener(listener) {
    this.#requestFinishedListeners.delete(listener);
  }

  hasRequestFinishedListeners() {
    return this.#requestFinishedListeners.size > 0;
  }

  /**
   * Separate connector for HAR export.
   */
  async getHarExportConnector() {
    if (this.harExportConnector) {
      // Wait for the connector to be ready to avoid exceptions if this method is called
      // twice during its initialization.
      await this.harExportConnectorReady;
      return this.harExportConnector;
    }

    const connection = {
      toolbox: this.toolbox,
    };

    this.harExportConnector = new Connector();
    this.harExportConnectorReady = this.harExportConnector.connect(connection);

    await this.harExportConnectorReady;
    return this.harExportConnector;
  }

  /**
   * Resends a given network request
   *
   * @param {string} requestId
   *        Id of the network request
   */
  resendRequest(requestId) {
    // Flush queued requests.
    this.store.dispatch(Actions.batchFlush());
    // Send custom request with same url, headers and body as the request
    // with the given requestId.
    this.store.dispatch(Actions.sendCustomRequest(requestId));
  }
}

exports.NetMonitorAPI = NetMonitorAPI;
