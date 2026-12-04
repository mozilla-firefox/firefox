/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

Services.scriptloader.loadSubScript(
  new URL("head_custom_format.js", gTestPath).href,
  this
);

/**
 *  Utility functions for head_custom_format.js
 */

async function writeCustomFormat(aWebCustomFormat, aText) {
  return await navigator.clipboard.write([
    new ClipboardItem({
      [aWebCustomFormat]: new Blob([aText], { type: aWebCustomFormat }),
      "text/plain": new Blob([aText], { type: "text/plain" }),
    }),
  ]);
}

async function readClipboardData() {
  let promise = new Promise(resolve => {
    document.addEventListener(
      "paste",
      e => {
        let dataTransfer = e.clipboardData;
        let result = {};
        for (const type of dataTransfer.types) {
          result[type] = dataTransfer.getData(type);
        }
        e.preventDefault();
        resolve(result);
      },
      { once: true }
    );
  });
  document.execCommand("paste");
  return await promise;
}

/**
 *  Each test task writes a web custom format and text/plain with
 *  navigator.clipboard.write() from a different source, then checks which
 *  readers from different sources can see the web custom format with
 *  execCommand("paste").
 */

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.events.testing.asyncClipboard", true]],
  });
});

add_task(async function test_data_from_page() {
  const text = "page-" + Math.random();
  await writeCustomFormatFromPage(kSameOriginUrl, text);

  // Same-origin
  // XXX: same-origin page should be able to get custom data.
  await testReadClipboardDataFromPage(kSameOriginUrl, text, false);
  // XXX: extension content script without clipboardRead permission for
  // same-origin page should be able to get custom data.
  await testReadClipboardDataFromExtensionContentScript(
    kSameOriginUrl,
    false,
    text,
    false
  );
  await testReadClipboardDataFromExtensionContentScript(
    kSameOriginUrl,
    true,
    text,
    true
  );
  // Cross-origin
  await testReadClipboardDataFromPage(kCrossOriginUrl, text, false);
  await testReadClipboardDataFromExtensionContentScript(
    kCrossOriginUrl,
    false,
    text,
    false
  );
  // XXX: extension content script with clipboardRead permission should be
  // able to get custom data.
  await testReadClipboardDataFromExtensionContentScript(
    kCrossOriginUrl,
    true,
    text,
    false
  );
});

add_task(async function test_data_from_extension_content_script() {
  const text = "extension-content-script-" + Math.random();
  await writeCustomFormatFromExtensionContentScript(kSameOriginUrl, text);

  // Same-origin
  // XXX: same-origin page should be able to get custom data.
  await testReadClipboardDataFromPage(kSameOriginUrl, text, false);
  // XXX: extension content script without clipboardRead permission for
  // same-origin page should be able to get custom data.
  await testReadClipboardDataFromExtensionContentScript(
    kSameOriginUrl,
    false,
    text,
    false
  );
  await testReadClipboardDataFromExtensionContentScript(
    kSameOriginUrl,
    true,
    text,
    true
  );
  // Cross-origin
  await testReadClipboardDataFromPage(kCrossOriginUrl, text, false);
  await testReadClipboardDataFromExtensionContentScript(
    kCrossOriginUrl,
    false,
    text,
    false
  );
  // XXX: extension content script with clipboardRead permission should be
  // able to get custom data.
  await testReadClipboardDataFromExtensionContentScript(
    kCrossOriginUrl,
    true,
    text,
    false
  );
});

add_task(async function test_data_from_extension_background() {
  const text = "extension-background-" + Math.random();
  await writeCustomFormatFromExtensionBackground(text);

  // The data principal is the writing extension's moz-extension: principal.
  // Each read helper below installs a different extension, so none of them is
  // same-origin with the data.
  // Pages
  for (const url of [kSameOriginUrl, kCrossOriginUrl]) {
    await testReadClipboardDataFromPage(url, text, false);
    await testReadClipboardDataFromExtensionContentScript(
      url,
      false,
      text,
      false
    );
    // XXX: extension content script with clipboardRead permission should be
    // able to get custom data.
    await testReadClipboardDataFromExtensionContentScript(
      url,
      true,
      text,
      false
    );
  }
});

add_task(async function test_data_from_system() {
  const text = "system-" + Math.random();
  info(`Write ${text} to clipboard from system`);
  await writeCustomFormat(kWebCustomFormat, text);

  // Pages
  for (const url of [kSameOriginUrl, kCrossOriginUrl]) {
    await testReadClipboardDataFromPage(url, text, false);
    await testReadClipboardDataFromExtensionContentScript(
      url,
      false,
      text,
      false
    );
    // XXX: extension content script with clipboardRead permission should be
    // able to get custom data.
    await testReadClipboardDataFromExtensionContentScript(
      url,
      true,
      text,
      false
    );
  }
});

add_task(async function test_cross_origin_pref_enabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["clipboard.readCrossOriginCustomFormats.enabled", true]],
  });

  const text = "cross-origin-pre-enabled-" + Math.random();
  await writeCustomFormatFromPage(kSameOriginUrl, text);

  // Pages
  for (const url of [kSameOriginUrl, kCrossOriginUrl]) {
    // XXX: should be able to get custom data when pref is on.
    await testReadClipboardDataFromPage(url, text, false);
    // XXX: should be able to get custom data when pref is on.
    await testReadClipboardDataFromExtensionContentScript(
      url,
      false,
      text,
      false
    );
    await testReadClipboardDataFromExtensionContentScript(
      url,
      true,
      text,
      true
    );
  }

  await SpecialPowers.popPrefEnv();
});
