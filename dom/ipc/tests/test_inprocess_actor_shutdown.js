/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Observers run newest first, so registering this before the in-process actors
// start runs it right after InProcessParent::Shutdown. It holds what it needs
// because the test's globals are gone by then.
const shutdownObserver = {
  obs: Services.obs,
  browser: null,
  observe() {
    this.obs.removeObserver(this, "xpcom-shutdown");
    if (!this.browser) {
      return;
    }
    // Debug builds asserted here before bug 2102248.
    void this.browser.document.defaultView.windowGlobalChild.parentActor;
    this.browser.close();
  },
};
shutdownObserver.obs.addObserver(shutdownObserver, "xpcom-shutdown");

add_task(function test_parent_actor_before_shutdown() {
  shutdownObserver.browser = Services.appShell.createWindowlessBrowser(true);
  ok(
    shutdownObserver.browser.document.defaultView.windowGlobalChild.parentActor,
    "An in-process child reaches its parent actor"
  );
});
