/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// Tests that the parent controller built for a message-path input takes its
// private-browsing state from the actor's browsing context, not from the
// child's messages, and rejects query contexts that disagree with it.

const INSTANCE_ID = 2 ** 30;

async function withForgedController(win, isPrivate, task) {
  let sandbox = sinon.createSandbox();
  let proto = UrlbarParentController.prototype;
  let setChild = sandbox.spy(proto, "setChild");
  let startQuery = sandbox.spy(proto, "startQuery");
  let actor = win.windowGlobalChild.getActor("Urlbar");

  actor.sendAsyncMessage("Init", {
    instanceId: INSTANCE_ID,
    sapName: "urlbar",
    isPrivate,
  });
  await TestUtils.waitForCondition(
    () => setChild.called,
    "Waiting for the parent to build a controller"
  );
  let controller = setChild.firstCall.thisValue;

  let sendQuery = (contextIsPrivate, userContextId) => {
    let queryContext = new UrlbarQueryContext({
      searchString: "test",
      allowAutofill: false,
      isPrivate: contextIsPrivate,
      maxResults: 1,
      sapName: "urlbar",
    }).toWire();
    if (userContextId !== undefined) {
      queryContext.userContextId = userContextId;
    }
    return actor.sendQuery("StartQuery", {
      instanceId: INSTANCE_ID,
      queryContext,
    });
  };
  let startedQueries = () =>
    startQuery.getCalls().filter(c => c.thisValue == controller).length;

  try {
    await task({ controller, sendQuery, startedQueries });
  } finally {
    sandbox.restore();
    actor.sendAsyncMessage("Destroy", { instanceId: INSTANCE_ID });
  }
}

add_task(async function private_window() {
  let win = await BrowserTestUtils.openNewBrowserWindow({ private: true });
  await withForgedController(
    win,
    false,
    async ({ controller, sendQuery, startedQueries }) => {
      Assert.ok(
        controller.isPrivate,
        "The controller of a private window is private"
      );
      await Assert.rejects(
        sendQuery(false),
        /isPrivate/,
        "A non-private query in a private window is rejected"
      );
      await Assert.rejects(
        sendQuery(true, 0),
        /isPrivate/,
        "A private query with a non-private container id is rejected"
      );
      Assert.equal(startedQueries(), 0, "No rejected query was started");
      await sendQuery(true);
      Assert.equal(startedQueries(), 1, "A private query is started");
    }
  );
  await BrowserTestUtils.closeWindow(win);
});

add_task(async function normal_window() {
  await withForgedController(
    window,
    true,
    async ({ controller, sendQuery, startedQueries }) => {
      Assert.ok(
        !controller.isPrivate,
        "The controller of a non-private window is not private"
      );
      await Assert.rejects(
        sendQuery(true),
        /isPrivate/,
        "A private query in a non-private window is rejected"
      );
      await Assert.rejects(
        sendQuery(false, UrlbarShared.PRIVATE_USER_CONTEXT_ID),
        /isPrivate/,
        "A non-private query with the private container id is rejected"
      );
      Assert.equal(startedQueries(), 0, "No rejected query was started");
      await sendQuery(false);
      Assert.equal(startedQueries(), 1, "A non-private query is started");
    }
  );
});
