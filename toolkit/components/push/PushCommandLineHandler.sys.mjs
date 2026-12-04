/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};

XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "PushService",
  "@mozilla.org/push/Service;1",
  Ci.nsIPushService
);

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  OBSERVER_TOPIC_PUSH_SERVICE_READY:
    "moz-src:///dom/push/PushServiceWebSocket.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "Timer", () =>
  ChromeUtils.importESModule("resource://gre/modules/Timer.sys.mjs")
);

/**
 * Command-line handler for the --receive-push-messages argument.
 */
export class CommandLineHandler {
  static classID = Components.ID("{10fc3d88-c2b2-4e3f-85e2-13dc355d0257}");
  static contractID = "@mozilla.org/push/receive-push-messages-clh;1";

  QueryInterface = ChromeUtils.generateQI([Ci.nsICommandLineHandler]);

  /**
   * Handle the --receive-push-messages argument, which opens Firefox without a
   * window, receives any pending push messages, and then exits.
   *
   * @param {nsICommandLine} cmdLine The command line to handle.
   */
  handle(cmdLine) {
    // Don't receive push messages in a child process
    if (Services.appinfo.processType != Ci.nsIXULRuntime.PROCESS_TYPE_DEFAULT) {
      return;
    }

    if (!cmdLine.handleFlag("receive-push-messages", false)) {
      return;
    }

    // Don't display a window
    cmdLine.preventDefault = true;

    // Firefox is already running and receiving push messages
    if (cmdLine.state != Ci.nsICommandLine.STATE_INITIAL_LAUNCH) {
      return;
    }

    Glean.backgroundNotificationHelper.wake.add(1);

    this.markDeliveringWhileClosed();

    // Keep Firefox alive while receiving push messages
    Services.startup.enterLastWindowClosingSurvivalArea();

    this.receivePushMessages()
      .catch(e => {
        console.error("Error receiving push messages:", e);
      })
      .finally(() => {
        Services.startup.exitLastWindowClosingSurvivalArea();
      });
  }

  /**
   * Tells the Windows alerts service that toasts shown from now on arrive while
   * the browser is closed, until the first browser window finishes starting.
   */
  markDeliveringWhileClosed() {
    if (!("nsIWindowsAlertsService" in Ci)) {
      return;
    }

    let alertsService = Cc["@mozilla.org/system-alerts-service;1"]
      ?.getService(Ci.nsIAlertsService)
      ?.QueryInterface(Ci.nsIWindowsAlertsService);
    if (!alertsService) {
      return;
    }

    alertsService.deliveringWhileClosed = true;
    let observer = () => {
      Services.obs.removeObserver(observer, "browser-delayed-startup-finished");
      alertsService.deliveringWhileClosed = false;
    };
    Services.obs.addObserver(observer, "browser-delayed-startup-finished");
  }

  /**
   * Ensure the Push Service is ready to receive push messages.
   *
   * @returns {Promise<{ready: Promise}|null>} `ready` resolves when the Push
   *   Service is ready to receive push messages. It is wrapped, because an
   *   async function would wait for a promise it returns. `null` if the Push
   *   Service is unavailable or won't connect (offline or disabled).
   */
  async ensurePushServiceReady() {
    if (
      Services.io.offline ||
      !Services.prefs.getBoolPref("dom.push.connection.enabled", true)
    ) {
      return null;
    }

    // Observed before starting the Push Service, so it can't be missed.
    const ready = lazy.BrowserUtils.promiseObserved(
      lazy.OBSERVER_TOPIC_PUSH_SERVICE_READY
    );

    try {
      await lazy.PushService.wrappedJSObject.ensureReady();
    } catch (e) {
      if (e.result != Cr.NS_ERROR_NOT_AVAILABLE) {
        throw e;
      }
      return null;
    }

    return { ready };
  }

  /**
   * Receive push messages.
   *
   * Nothing tells us how many push messages are pending, so we cannot wait for
   * the last one. Instead we listen and stop once they stop arriving.
   *
   * The per message timeout starts once the Push Service is ready. It restarts
   * on every push message, so a steady stream keeps receiving. The total
   * timeout starts right away and never restarts, so a stream that never ends,
   * or a Push Service that never gets ready, cannot keep Firefox alive forever.
   * Both come from prefs under app.backgroundNotifications.receivePushMessages.
   *
   * A push message arriving isn't the same as it being handled. Its service
   * worker still has to run its push event, and for a notification, call
   * showNotification(). Each message is counted as pending until its
   * push-message-handled notification arrives, and receiving doesn't stop
   * while any message is pending. The total timeout stops new messages from
   * being handled and waits for the pending ones. Their workers' own timers
   * bound how long that takes.
   *
   * Does nothing if push is disabled or won't connect, because there is
   * nothing to receive.
   *
   * @returns {Promise<void>} Resolves when receiving stops.
   */
  async receivePushMessages() {
    const pushServiceReady = await this.ensurePushServiceReady();
    if (!pushServiceReady) {
      return;
    }

    await new Promise(resolve => {
      let receiving = true;
      let pendingMessages = 0;
      let messagesStoppedArriving = false;
      let capped = false;
      let pushTopicObserver = null;
      let pushMessageHandledTopicObserver = null;
      let notificationShownObserver = null;
      const pushTopic = lazy.PushService.pushTopic;
      const pushMessageHandledTopic = lazy.PushService.pushMessageHandledTopic;
      // Fired by nsAlertsService for every web content alert shown, private
      // browsing aside. Gated by browser.alerts.capture.enabled, a kill switch.
      const notificationShownTopic = "web-notification-shown";
      let perMessageTimer = null;
      let totalTimer = null;
      let totalMessages = 0;
      let totalNotifications = 0;

      const stopReceiving = () => {
        if (!receiving) {
          return;
        }
        receiving = false;
        Services.obs.removeObserver(pushTopicObserver, pushTopic);
        Services.obs.removeObserver(
          pushMessageHandledTopicObserver,
          pushMessageHandledTopic
        );
        Services.obs.removeObserver(
          notificationShownObserver,
          notificationShownTopic
        );
        lazy.Timer.clearTimeout(perMessageTimer);
        lazy.Timer.clearTimeout(totalTimer);
        Glean.backgroundNotificationHelper.wakeMessages.accumulateSingleSample(
          totalMessages
        );
        Glean.backgroundNotificationHelper.wakeNotifications.accumulateSingleSample(
          totalNotifications
        );
        resolve();
      };

      const stopReceivingWhenDone = () => {
        if (messagesStoppedArriving && pendingMessages == 0) {
          stopReceiving();
        }
      };

      const perMessageTimeoutMs = Services.prefs.getIntPref(
        "app.backgroundNotifications.receivePushMessages.perMessageTimeoutMs",
        5000
      );

      const startPerMessageTimer = () => {
        if (capped) {
          return;
        }
        messagesStoppedArriving = false;
        lazy.Timer.clearTimeout(perMessageTimer);
        perMessageTimer = lazy.Timer.setTimeout(() => {
          messagesStoppedArriving = true;
          stopReceivingWhenDone();
        }, perMessageTimeoutMs);
      };

      const totalTimeoutMs = Services.prefs.getIntPref(
        "app.backgroundNotifications.receivePushMessages.totalTimeoutMs",
        60000
      );

      const startTotalTimer = () => {
        totalTimer = lazy.Timer.setTimeout(() => {
          // New messages aren't acked, so they come back on the next connection
          lazy.PushService.wrappedJSObject.ignoreNewMessages();
          capped = true;
          messagesStoppedArriving = true;
          lazy.Timer.clearTimeout(perMessageTimer);
          stopReceivingWhenDone();
        }, totalTimeoutMs);
      };

      pushTopicObserver = () => {
        totalMessages++;
        pendingMessages++;
        startPerMessageTimer();
      };

      pushMessageHandledTopicObserver = () => {
        if (pendingMessages > 0) {
          pendingMessages--;
        }
        stopReceivingWhenDone();
      };

      notificationShownObserver = () => totalNotifications++;

      // The per message timer starts once the Push Service is ready, so a slow
      // start doesn't eat into it.
      pushServiceReady.ready.then(startPerMessageTimer);

      Services.obs.addObserver(pushTopicObserver, pushTopic);
      Services.obs.addObserver(
        pushMessageHandledTopicObserver,
        pushMessageHandledTopic
      );
      Services.obs.addObserver(
        notificationShownObserver,
        notificationShownTopic
      );
      startTotalTimer();
    });
  }
}
