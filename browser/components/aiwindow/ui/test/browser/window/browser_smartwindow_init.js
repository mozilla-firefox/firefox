/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ASRouter } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/ASRouter.sys.mjs"
);

describe("Smart Window init", () => {
  const sandbox = useSandbox();

  afterEach(closeTestWindows);

  it("sends ASRouter the smartWindowNewTab trigger when a Smart Window opens", async () => {
    const triggerSent = Promise.withResolvers();
    const sendTrigger = sandbox.stub(ASRouter, "sendTriggerMessage");
    sendTrigger
      .withArgs(sinon.match({ id: "smartWindowNewTab" }))
      .callsFake(trigger => triggerSent.resolve(trigger));

    const win = closeAfterTest(
      await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true })
    );

    const { browser } = await triggerSent.promise;
    Assert.equal(
      browser,
      win.gBrowser.selectedBrowser,
      "The trigger targets the new Smart Window's tab"
    );
  });
});
