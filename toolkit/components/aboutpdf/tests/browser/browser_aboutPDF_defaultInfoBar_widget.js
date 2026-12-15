/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

add_task(async function test_kit_replaces_type_icon_and_bar_dismisses() {
  const tab = await openAboutPDF();
  registerCleanupFunction(() => BrowserTestUtils.removeTab(tab));
  await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    const doc = content.document;
    const script = doc.createElement("script");
    script.type = "module";
    script.src = "chrome://global/content/pdf-default-info-bar.mjs";
    doc.head.append(script);
    await content.customElements.whenDefined("pdf-default-info-bar");

    const bar = doc.createElement("pdf-default-info-bar");
    bar.setAttribute("dismissable", "");
    bar.setAttribute("heading", "Heading");
    const message = doc.createElement("span");
    message.slot = "message";
    message.textContent = "Message";
    const button = doc.createElement("moz-button");
    button.slot = "actions";
    button.setAttribute("type", "primary");
    button.setAttribute("label", "Action");
    bar.append(message, button);
    doc.body.prepend(bar);
    // Xrays hide Lit's updateComplete.
    await bar.wrappedJSObject.updateComplete;

    const root = bar.shadowRoot;
    ok(!root.querySelector(".icon"), "the type icon is not rendered");
    const kit = root.querySelector(".kit");
    is(
      kit.src,
      "chrome://global/skin/illustrations/kit-curious.svg",
      "Kit is shown in place of the icon"
    );
    is(kit.alt, "", "Kit is decorative");
    await ContentTaskUtils.waitForCondition(
      () => kit.complete && kit.naturalWidth > 0,
      "the illustration is packaged and loads"
    );

    is(root.querySelector(".heading").textContent, "Heading", "heading shown");
    await ContentTaskUtils.waitForCondition(
      () => root.querySelector(".actions").classList.contains("active"),
      "the slotted action is shown"
    );

    await ContentTaskUtils.waitForCondition(
      () =>
        Math.abs(
          kit.getBoundingClientRect().bottom -
            root.querySelector(".container").getBoundingClientRect().bottom
        ) < 1,
      "the widget stylesheet applies and Kit sits on the bottom edge"
    );

    const dismissed = new Promise(resolve =>
      bar.addEventListener("message-bar:user-dismissed", resolve, {
        once: true,
      })
    );
    root.querySelector("moz-button.close").click();
    await dismissed;
    ok(!bar.isConnected, "dismissing removes the bar");
  });
});
