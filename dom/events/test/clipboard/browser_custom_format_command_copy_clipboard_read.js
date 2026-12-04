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
  let promise = new Promise(resolve => {
    document.addEventListener(
      "copy",
      e => {
        let dataTransfer = e.clipboardData;
        dataTransfer.setData("text/plain", aText);
        dataTransfer.setData(aWebCustomFormat, aText);
        e.preventDefault();
        resolve();
      },
      { once: true }
    );
  });
  document.execCommand("copy");
  return await promise;
}

async function readClipboardData() {
  return await navigator.clipboard.read().then(async items => {
    let result = {};
    if (items.length) {
      for (let type of items[0].types) {
        let data = await items[0].getType(type);
        result[type] = await data.text();
      }
    }
    return result;
  });
}

/**
 *  Each test task writes a web custom format and text/plain with a copy
 *  event’s DataTransfer.setData() from a different source, then checks which
 *  readers from different sources can see the web custom format with
 *  navigator.clipboard.read().
 */

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["dom.events.testing.asyncClipboard", true]],
  });
});

add_task(async function test_data_from_page() {
  const text = "page-" + Math.random();
  await writeCustomFormatFromPage(kSameOriginUrl, text);

  // System
  await testReadClipboardDataFromSystem(text, true);
  // Same-origin
  await testReadClipboardDataFromPage(kSameOriginUrl, text, true);
  await testReadClipboardDataFromExtensionContentScript(
    kSameOriginUrl,
    false,
    text,
    true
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
  await testReadClipboardDataFromExtensionContentScript(
    kCrossOriginUrl,
    true,
    text,
    true
  );
  // Extension background
  await testReadClipboardDataFromExtensionBackground(false, text, false);
  await testReadClipboardDataFromExtensionBackground(true, text, true);
});

add_task(async function test_data_from_extension_content_script() {
  const text = "extension-content-script-" + Math.random();
  await writeCustomFormatFromExtensionContentScript(kSameOriginUrl, text);

  // System
  // The data principal is the page's, not the extension's, so the results
  // should match test_data_from_page.
  await testReadClipboardDataFromSystem(text, true);
  // Same-origin
  await testReadClipboardDataFromPage(
    kSameOriginUrl,
    text,
    true,
    readClipboardData
  );
  await testReadClipboardDataFromExtensionContentScript(
    kSameOriginUrl,
    false,
    text,
    true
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
  await testReadClipboardDataFromExtensionContentScript(
    kCrossOriginUrl,
    true,
    text,
    true
  );
  // Extension background
  await testReadClipboardDataFromExtensionBackground(false, text, false);
  await testReadClipboardDataFromExtensionBackground(true, text, true);
});

add_task(async function test_cross_origin_pref_enabled() {
  await SpecialPowers.pushPrefEnv({
    set: [["clipboard.readCrossOriginCustomFormats.enabled", true]],
  });

  const text = "cross-origin-pre-enabled-" + Math.random();
  await writeCustomFormatFromPage(kSameOriginUrl, text);

  // System
  await testReadClipboardDataFromSystem(text, true);
  // Pages
  for (const url of [kSameOriginUrl, kCrossOriginUrl]) {
    await testReadClipboardDataFromPage(url, text, true);
    await testReadClipboardDataFromExtensionContentScript(
      url,
      false,
      text,
      true
    );
    await testReadClipboardDataFromExtensionContentScript(
      url,
      true,
      text,
      true
    );
  }
  // Extension background
  await testReadClipboardDataFromExtensionBackground(false, text, true);
  await testReadClipboardDataFromExtensionBackground(true, text, true);

  await SpecialPowers.popPrefEnv();
});

add_task(async function test_data_without_principal() {
  const text = "no-principal-" + Math.random();
  info(`Write ${text} to clipboard without principal`);

  const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(
    Ci.nsITransferable
  );
  trans.init(null);
  // Set web custom element data.
  let data = Cc["@mozilla.org/supports-cstring;1"].createInstance(
    Ci.nsISupportsCString
  );
  data.data = text;
  trans.addDataFlavor(kWebCustomFormat);
  trans.setTransferData(kWebCustomFormat, data);
  // Set text/plain
  data = Cc["@mozilla.org/supports-string;1"].createInstance(
    Ci.nsISupportsString
  );
  data.data = text;
  trans.addDataFlavor("text/plain");
  trans.setTransferData("text/plain", data);
  // Write to clipboard
  Services.clipboard.setData(trans, null, Ci.nsIClipboard.kGlobalClipboard);

  // System
  await testReadClipboardDataFromSystem(text, true);
  // Pages
  for (const url of [kSameOriginUrl, kCrossOriginUrl]) {
    await testReadClipboardDataFromPage(url, text, false);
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
  // Extension background
  await testReadClipboardDataFromExtensionBackground(false, text, false);
  await testReadClipboardDataFromExtensionBackground(true, text, true);
});
