/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ASRouter } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/ASRouter.sys.mjs"
);

describe("Smart Window init", () => {
  let sandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
  });

  afterEach(async () => {
    await closeTestWindows();
    sandbox.restore();
  });

  it("sends ASRouter the smartWindowNewTab trigger when a Smart Window opens", async () => {
    const sendTrigger = sandbox.stub(ASRouter, "sendTriggerMessage");

    closeAfterTest(
      await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true })
    );

    await TestUtils.waitForCondition(
      () => sendTrigger.calledWithMatch({ id: "smartWindowNewTab" }),
      "Wait for the smartWindowNewTab trigger"
    );
    Assert.ok(
      sendTrigger.calledWithMatch({ id: "smartWindowNewTab" }),
      "ASRouter smartWindowNewTab trigger fired with the correct id"
    );
  });
});
