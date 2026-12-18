/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { setTimeout, clearTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { loader } from "resource://devtools/shared/loader/Loader.sys.mjs";
import { EventEmitter } from "resource://gre/modules/EventEmitter.sys.mjs";

const { ParentProcessWatcherRegistry } = ChromeUtils.importESModule(
  "resource://devtools/server/actors/watcher/ParentProcessWatcherRegistry.sys.mjs",
  // ParentProcessWatcherRegistry needs to be a true singleton and loads ActorManagerParent
  // which also has to be a true singleton.
  { global: "shared" }
);

const lazy = {};
loader.lazyRequireGetter(
  lazy,
  "JsWindowActorTransport",
  "devtools/shared/transport/js-window-actor-transport",
  true
);

export class DevToolsProcessParent extends JSProcessActorParent {
  constructor() {
    super();

    EventEmitter.decorate(this);
  }

  // Boolean to indicate if the related content process is slow to respond
  // and may be hanging or frozen. When true, we should avoid waiting for its replies.
  #frozen = false;

  #destroyed = false;

  // Map of various data specific to each active Watcher Actor.
  // A Watcher will become "active" once we receive a first target actor
  // notified by the content process, which happens only once
  // the watcher starts watching for some target types.
  //
  // This Map is keyed by "watcher connection prefix".
  // This is a unique prefix, per watcher actor, which will
  // be used in the "forwardingPrefix" documented below.
  //
  // Note that We may have multiple Watcher actors,
  // which will resuse the same DevToolsServerConnection (watcher.conn)
  // if they are instantiated from the same client connection.
  // Or be using distinct DevToolsServerConnection, if they
  // are instantiated via distinct client connections.
  //
  // The Map's values are objects containing the following properties:
  // - watcher:
  //     The watcher actor instance.
  // - targetActorForms:
  //     The list of all active target actor forms
  //     related to this watcher actor.
  // - transport:
  //     The JsWindowActorTransport which will receive and emit
  //     the RDP packets from the current JS Process Actor's content process.
  //     We spawn one transpart per Watcher and Content process pair.
  // - forwardingPrefix:
  //     The forwarding prefix is specific to the transport.
  //     It helps redirect RDP packets between this "transport" and
  //     the DevToolsServerConnection (watcher.conn), in the parent process,
  //     which receives and emits RDP packet from/to the client.

  #watchers = new Map();

  /**
   * Request the content process to create all the targets currently watched
   * and start observing for new ones to be created later.
   */
  watchTargets({ watcherActorID, targetType }) {
    return this.sendQuery("DevToolsProcessParent:watchTargets", {
      watcherActorID,
      targetType,
    });
  }

  /**
   * Request the content process to stop observing for currently watched targets
   * and destroy all the currently active ones.
   */
  unwatchTargets({ watcherActorID, targetType, options }) {
    this.sendAsyncMessage("DevToolsProcessParent:unwatchTargets", {
      watcherActorID,
      targetType,
      options,
    });
  }

  /**
   * Communicate to the content process that some data have been added or set.
   */
  addOrSetSessionDataEntry({ watcherActorID, type, entries, updateType }) {
    return this.sendQuery("DevToolsProcessParent:addOrSetSessionDataEntry", {
      watcherActorID,
      type,
      entries,
      updateType,
    });
  }

  /**
   * Communicate to the content process that some data have been removed.
   */
  removeSessionDataEntry({ watcherActorID, type, entries }) {
    this.sendAsyncMessage("DevToolsProcessParent:removeSessionDataEntry", {
      watcherActorID,
      type,
      entries,
    });
  }

  destroyWatcher({ watcherActorID }) {
    return this.sendAsyncMessage("DevToolsProcessParent:destroyWatcher", {
      watcherActorID,
    });
  }

  /**
   * Called when the content process notified us about a new target actor
   */
  #onTargetAvailable({ watcherActorID, forwardingPrefix, targetActorForm }) {
    const watcher = ParentProcessWatcherRegistry.getWatcher(watcherActorID);

    if (!watcher) {
      throw new Error(
        `Watcher Actor with ID '${watcherActorID}' can't be found.`
      );
    }

    const expectedPrefix =
      watcher.watcherConnectionPrefix + ".process" + this.manager.childID + "/";
    if (forwardingPrefix != expectedPrefix) {
      throw new Error(
        `Unexpected forwarding prefix: ${forwardingPrefix} (expected: ${expectedPrefix})`
      );
    }
    this.#assertTargetActorForm(targetActorForm);

    for (const name in targetActorForm) {
      if (name === "actor" || name.endsWith("Actor")) {
        const actorID = targetActorForm[name];
        if (!actorID.startsWith(expectedPrefix)) {
          throw new Error(
            `Unexpected actor ID on target. ${name}=${actorID} prefix:${expectedPrefix}`
          );
        }
      }
    }

    const connection = watcher.conn;

    // If this is the first target actor for this watcher,
    // hook up the DevToolsServerConnection which will bridge
    // communication between the parent process DevToolsServer
    // and the content process.
    if (!this.#watchers.get(watcher.watcherConnectionPrefix)) {
      connection.on("closed", this.#onConnectionClosed);

      // Create a js-window-actor based transport.
      const transport = new lazy.JsWindowActorTransport(
        this,
        forwardingPrefix,
        "DevToolsProcessParent:packet"
      );
      transport.hooks = {
        onPacket: connection.send.bind(connection),
        onClosed() {},
      };
      transport.ready();

      connection.setForwarding(forwardingPrefix, transport);

      this.#watchers.set(watcher.watcherConnectionPrefix, {
        watcher,
        // This prefix is the prefix of the DevToolsServerConnection, running
        // in the content process, for which we should forward packets to, based on its prefix.
        // While `watcher.connection` is also a DevToolsServerConnection, but from this process,
        // the parent process. It is the one receiving Client packets and the one, from which
        // we should forward packets from.
        forwardingPrefix,
        transport,
        targetActorForms: [],
      });
    }

    this.#watchers
      .get(watcher.watcherConnectionPrefix)
      .targetActorForms.push(targetActorForm);

    watcher.notifyTargetAvailable(targetActorForm);
  }

  /**
   * Called when the content process notified us about a target actor that has been destroyed.
   */
  #onTargetDestroyed({ actors, options }) {
    for (const { watcherActorID, targetActorForm } of actors) {
      const watcher = ParentProcessWatcherRegistry.getWatcher(watcherActorID);
      // As we instruct to destroy all targets when the watcher is destroyed,
      // we may easily receive the target destruction notification *after*
      // the watcher has been removed from the registry.
      if (!watcher || watcher.isDestroyed()) {
        continue;
      }

      const watcherInfo = this.#watchers.get(watcher.watcherConnectionPrefix);
      if (watcherInfo) {
        const idx = watcherInfo.targetActorForms.findIndex(
          form => form.actor == targetActorForm.actor
        );
        if (idx != -1) {
          const [form] = watcherInfo.targetActorForms.splice(idx, 1);
          // Only notify about the target destruction if this target was already notified as "available",
          // also ignore the form passed on destroy to only pass the form we had on "available".
          watcher.notifyTargetDestroyed(form, options);
        } else {
          throw new Error(
            `No target actor was registered with this actor ID: ${targetActorForm.actor}`
          );
        }
        // Once the last active target is removed, disconnect the DevTools transport
        // and cleanup everything bound to this DOM Process. We will re-instantiate
        // a new connection/transport on the next reported target actor.
        if (!watcherInfo.targetActorForms.length) {
          this.#unregisterWatcher(watcherInfo.watcher, options);
        }
      }
    }
  }

  /**
   * Do various assertions against a target actor "form" sent by the content process.
   * To ensure:
   *  - it relates to the JSActor's content process and does not impersonate
   * another one,
   *  - it relates to the WindowGlobal it refers to.
   */
  #assertTargetActorForm(targetActorForm) {
    const { innerWindowId, browsingContextID, isTopLevelTarget, targetType } =
      targetActorForm;

    if (!targetType) {
      throw new Error("Target actor is missing a targetType");
    }

    if (targetType == "frame" || targetType == "content_script") {
      if (!innerWindowId) {
        throw new Error(
          `Missing innerWindowId attribute for a frame or content_script target`
        );
      }
      const windowGlobal = WindowGlobalParent.getByInnerWindowId(innerWindowId);
      if (!windowGlobal) {
        throw new Error(
          `Unable to find WindowGlobal in the parent process for ${innerWindowId}`
        );
      }
      if (windowGlobal.domProcess != this.manager) {
        throw new Error(
          `The target's window global  ${innerWindowId}' ${windowGlobal.domProcess.osPid} doesn't relate to this process ${this.manager.osPid}`
        );
      }
      if (isTopLevelTarget && windowGlobal.browsingContext.parent) {
        throw new Error(
          `The target's window global ${innerWindowId}' has a parent BrowsingContext whereas it is reported to be top level target`
        );
      }
      // content script targets aren't providing the browsingContextID attribute
      if (targetType == "frame") {
        if (!("browsingContextID" in targetActorForm)) {
          throw new Error(
            `The frame target's is missing a browsing context ID`
          );
        }
        if (browsingContextID != windowGlobal.browsingContext.id) {
          throw new Error(
            `The frame target's browsing context ID '${browsingContextID}' doesn't match its window global one '${windowGlobal.browsingContext.id}'`
          );
        }
      }
    } else if (innerWindowId || browsingContextID) {
      throw new Error(
        `Only frame target can specify a innerWindowId or browsingContextID attribute`
      );
    }
    if (isTopLevelTarget && targetType != "frame") {
      throw new Error(
        `Unexpected top level target with targetType different than frame ("${targetType}")`
      );
    }
  }

  #onConnectionClosed = (status, prefix) => {
    for (const watcherInfo of this.#watchers.values()) {
      if (watcherInfo.watcher.conn?.prefix == prefix) {
        this.#unregisterWatcher(watcherInfo.watcher);
      }
    }
  };

  /**
   * Unregister a given watcher.
   * This will also close and unregister the related given DevToolsServerConnection,
   * if no other watcher is active on the same, possibly shared, connection.
   * (when remote debugging many tabs on the same connection)
   *
   * @param {WatcherActor} watcher
   * @param {object} options
   * @param {boolean} options.isModeSwitching
   *        true when this is called as the result of a change to the devtools.browsertoolbox.scope pref
   */
  #unregisterWatcher(watcher, options = {}) {
    const watcherInfo = this.#watchers.get(watcher.watcherConnectionPrefix);
    if (!watcherInfo) {
      return;
    }
    this.#watchers.delete(watcher.watcherConnectionPrefix);

    for (const actor of watcherInfo.targetActorForms) {
      watcherInfo.watcher.notifyTargetDestroyed(actor, options);
    }

    let connectionUsedByAnotherWatcher = false;
    for (const info of this.#watchers.values()) {
      if (info.watcher.conn == watcherInfo.watcher.conn) {
        connectionUsedByAnotherWatcher = true;
        break;
      }
    }

    if (!connectionUsedByAnotherWatcher) {
      const { forwardingPrefix, transport } = watcherInfo;
      if (transport) {
        // If we have a child transport, the actor has already
        // been created. We need to stop using this transport.
        transport.close(options);
      }
      // When cancelling the forwarding, one RDP event is sent to the client to purge all requests
      // and actors related to a given prefix.
      // Be careful that any late RDP event would be ignored by the client passed this call.
      watcherInfo.watcher.conn.cancelForwarding(forwardingPrefix);
    }

    if (!this.#watchers.size) {
      this.#destroy(options);
    }
  }

  /**
   * Destroy and cleanup everything for this DOM Process.
   *
   * @param {object} options
   * @param {boolean} options.isModeSwitching
   *        true when this is called as the result of a change to the devtools.browsertoolbox.scope pref
   */
  #destroy(options) {
    if (this.#destroyed) {
      return;
    }
    this.#destroyed = true;

    for (const watcherInfo of this.#watchers.values()) {
      this.#unregisterWatcher(watcherInfo.watcher, options);
    }
  }

  /**
   * Used by DevTools Transport to send packets to the content process.
   */

  sendPacket(packet, prefix) {
    this.sendAsyncMessage("DevToolsProcessParent:packet", { packet, prefix });
  }

  /**
   * JsProcessActor API
   */

  /**
   * JS Actor override of `sendQuery` method, whose main goal is the ignore possibly freezing processes.
   * This also prints a warning when the query failed to be sent, or when a process hangs.
   *
   * @param String msg
   * @param Array<json> args
   * @return Promise<undefined>
   *   We only use sendQuery for two queries ("watchTargets" and "addOrSetSessionDataEntry") and
   *   none of them use any returned value (except a promise to know when their processing is done).
   */
  async sendQuery(msg, args) {
    // If any previous query timed out and did not reply yet, the process is considered frozen
    // and are no longer waiting for the process response.
    if (this.#frozen) {
      this.sendAsyncMessage(msg, args);
      return Promise.resolve();
    }

    // Cache `osPid` and avoid querying `this.manager` attribute later as it may result into
    // a `AssertReturnTypeMatchesJitinfo` assertion crash into GenericGetter .
    const { osPid } = this.manager;

    const { resolve, reject, promise } = Promise.withResolvers();

    // The process may be slow to resolve the query, or even be completely frozen.
    // Use a timeout to detect when it happens.
    const timeout = setTimeout(() => {
      this.#frozen = true;
      // A process being slow to reply is common and recoverable, especially
      // during startup, so log this as a warning rather than an error.
      console.warn(
        `Content process ${osPid} isn't responsive while sending "${msg}" request. DevTools will ignore this process for now.`
      );
      // Do not consider timeout as an error as it may easily break the frontend.
      resolve();
    }, 1000);

    // Use a inlined async function in order to be able to retrieve the async stack correctly
    // when querying `new Error().stack` after the async step.
    (async () => {
      let response, error;
      try {
        response = await super.sendQuery(msg, args);
      } catch (e) {
        error = e;
      }

      // Ignore frozen processes when the JS Process Actor is destroyed.
      // Either the process was shut down or DevTools unregistered the Actor.
      if (this.#frozen && !this.#destroyed) {
        console.warn(
          `Content process ${osPid} is responsive again. DevTools resumes operations against it.`
        );
      }

      clearTimeout(timeout);
      // If any of the ongoing query resolved, consider the process as responsive again
      this.#frozen = false;

      if (error) {
        console.error("Failed to sendQuery in DevToolsProcessParent", msg);
        console.error(error.toString());
        reject(error);
      } else if (response?.error) {
        // DevToolsProcessChild intercepts all exceptions and translate them into a non-throwing
        // query response with information about the content process stack trace.
        //
        // Re-throw a specific exception object to convey the stacktraces up to the frontend and the AppErrorBoundary.
        // (protocol.js Actor layer will intercept this error object and pass it up to the client)
        reject({
          name: response.error,
          message: response.message,
          stack: new Error().stack,
          contentProcessStack: response.stack,
        });
      } else {
        resolve();
      }
    })();

    return promise;
  }

  /**
   * Called by the JSProcessActor API when the content process sent us a message
   */
  receiveMessage(message) {
    // Assert all incoming objects, but this can be later refined via bug 1456526.
    assertJSON(message.data);
    switch (message.name) {
      case "DevToolsProcessChild:targetAvailable":
        return this.#onTargetAvailable(message.data);
      case "DevToolsProcessChild:packet":
        return this.emit("packet-received", message);
      case "DevToolsProcessChild:targetDestroyed":
        return this.#onTargetDestroyed(message.data);
      case "DevToolsProcessChild:bf-cache-navigation-pageshow": {
        const browsingContext = BrowsingContext.get(
          message.data.browsingContextId
        );
        if (browsingContext.currentWindowGlobal.domProcess != this.manager) {
          throw new Error(
            `The browsing context ID '${message.data.browsingContextId}' doesn't relate to this process ${this.manager.osPid}`
          );
        }
        for (const watcherActor of ParentProcessWatcherRegistry.getWatchersForBrowserId(
          browsingContext.browserId
        )) {
          watcherActor.emit("bf-cache-navigation-pageshow", {
            windowGlobal: browsingContext.currentWindowGlobal,
          });
        }
        return null;
      }
      case "DevToolsProcessChild:bf-cache-navigation-pagehide": {
        const browsingContext = BrowsingContext.get(
          message.data.browsingContextId
        );
        if (browsingContext.currentWindowGlobal.domProcess != this.manager) {
          throw new Error(
            `The browsing context ID '${message.data.browsingContextId}' doesn't relate to this process ${this.manager.osPid}`
          );
        }
        for (const watcherActor of ParentProcessWatcherRegistry.getWatchersForBrowserId(
          browsingContext.browserId
        )) {
          watcherActor.emit("bf-cache-navigation-pagehide", {
            windowGlobal: browsingContext.currentWindowGlobal,
          });
        }
        return null;
      }
      default:
        throw new Error(
          "Unsupported message in DevToolsProcessParent: " + message.name
        );
    }
  }

  /**
   * Called by the JSProcessActor API when this content process is destroyed.
   */
  didDestroy() {
    this.#destroy();
  }
}

/**
 * Check that all incoming values from the content processes are JSON-like.
 *
 * @param {any} obj
 * @param {object} global
 *        Self defined argument to be used recursively.
 *        Helps compute the packet's global only once.
 *        We have to care about the packet's global in the context of the browser toolbox
 *        where "Object" in the current scope, may not be the same as packet's one.
 */
function assertJSON(obj, global = Cu.getGlobalForObject(obj)) {
  const type = typeof obj;
  // All these types are fine, no matter what the actual value
  if (
    type === "string" ||
    type === "boolean" ||
    type === "number" ||
    type === "undefined"
  ) {
    return;
  }

  // Reject all other types: bigint, function, symbol
  if (type !== "object") {
    throw new Error("Invalid object type: " + type);
  }

  if (obj === null) {
    return;
  }

  const proto = Object.getPrototypeOf(obj);
  if (proto !== global.Object.prototype && proto !== global.Array.prototype) {
    throw new Error("Invalid object with non object proto: " + proto);
  }

  for (const name in obj) {
    assertJSON(obj[name], global);
  }
}

export class BrowserToolboxDevToolsProcessParent extends DevToolsProcessParent {}
