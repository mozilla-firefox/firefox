/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Bug 2104982 - WebCodecs follows the fingerprinting protection of the global
 * it is exposed in, so site-level granular overrides apply to it, in windows,
 * dedicated workers and frames. Extension content scripts get what the page
 * they run in gets.
 */

"use strict";

// Every interface hidden by RFPTarget::WebCodecs, through each of
// nsRFPService::ExposeWebCodecsAPI, nsRFPService::ExposeWebCodecsAPIImageDecoder
// and VideoFrame::PrefEnabled.
const WEBCODECS_APIS = [
  "AudioData",
  "AudioDecoder",
  "AudioEncoder",
  "EncodedAudioChunk",
  "EncodedVideoChunk",
  "ImageDecoder",
  "ImageTrack",
  "ImageTrackList",
  "VideoColorSpace",
  "VideoDecoder",
  "VideoEncoder",
  "VideoFrame",
];

const FIRST_PARTY_PAGE =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.com"
  ) + "empty.html";

const THIRD_PARTY_PAGE =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.net"
  ) + "empty.html";

const BASE_PREFS = [
  ["dom.media.webcodecs.enabled", true],
  ["dom.media.webcodecs.image-decoder.enabled", true],
  ["privacy.resistFingerprinting", false],
  ["privacy.fingerprintingProtection", true],
  ["privacy.fingerprintingProtection.overrides", "-AllTargets,+WebCodecs"],
];

function granularOverridesPref(overrides) {
  return [
    "privacy.fingerprintingProtection.granularOverrides",
    JSON.stringify(overrides),
  ];
}

// The function bodies are evaluated in the page and in a worker, so they cannot
// refer to WEBCODECS_APIS.
const exposedAPIs = async () =>
  [
    "AudioData",
    "AudioDecoder",
    "AudioEncoder",
    "EncodedAudioChunk",
    "EncodedVideoChunk",
    "ImageDecoder",
    "ImageTrack",
    "ImageTrackList",
    "VideoColorSpace",
    "VideoDecoder",
    "VideoEncoder",
    "VideoFrame",
  ].filter(name => typeof globalThis[name] !== "undefined");

async function checkExposure(browsingContext, expectExposed, label) {
  const expected = expectExposed ? WEBCODECS_APIS : [];
  Assert.deepEqual(
    await runFunctionInWindow(browsingContext, exposedAPIs),
    expected,
    `WebCodecs should be ${expectExposed ? "exposed" : "hidden"} in the ${label} window`
  );
  Assert.deepEqual(
    await runFunctionInWorker(browsingContext, exposedAPIs),
    expected,
    `WebCodecs should be ${expectExposed ? "exposed" : "hidden"} in a worker of the ${label} window`
  );
}

async function withFirstAndThirdPartyContexts(prefs, callback) {
  await SpecialPowers.pushPrefEnv({ set: [...BASE_PREFS, ...prefs] });
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    FIRST_PARTY_PAGE
  );
  try {
    const firstParty = tab.linkedBrowser.browsingContext;
    const thirdParty = await SpecialPowers.spawn(
      firstParty,
      [THIRD_PARTY_PAGE],
      async url => {
        const iframe = content.document.createElement("iframe");
        const { promise, resolve } = Promise.withResolvers();
        iframe.onload = resolve;
        iframe.src = url;
        content.document.body.appendChild(iframe);
        await promise;
        return iframe.browsingContext;
      }
    );
    await callback(firstParty, thirdParty);
  } finally {
    BrowserTestUtils.removeTab(tab);
    await SpecialPowers.popPrefEnv();
  }
}

add_task(async function test_hidden_without_granular_override() {
  await withFirstAndThirdPartyContexts([], async (firstParty, thirdParty) => {
    await checkExposure(firstParty, false, "first-party");
    await checkExposure(thirdParty, false, "third-party");
  });
});

add_task(async function test_exempted_first_party_and_its_third_parties() {
  await withFirstAndThirdPartyContexts(
    [
      granularOverridesPref([
        {
          firstPartyDomain: "example.com",
          thirdPartyDomain: "*",
          overrides: "-WebCodecs",
        },
      ]),
    ],
    async (firstParty, thirdParty) => {
      await checkExposure(firstParty, true, "first-party");
      await checkExposure(thirdParty, true, "third-party");
    }
  );
});

add_task(async function test_exempted_first_party_only() {
  await withFirstAndThirdPartyContexts(
    [
      granularOverridesPref([
        { firstPartyDomain: "example.com", overrides: "-WebCodecs" },
      ]),
    ],
    async (firstParty, thirdParty) => {
      await checkExposure(firstParty, true, "first-party");
      await checkExposure(thirdParty, false, "third-party");
    }
  );
});

add_task(async function test_exempted_third_party_only() {
  await withFirstAndThirdPartyContexts(
    [
      granularOverridesPref([
        {
          firstPartyDomain: "*",
          thirdPartyDomain: "example.net",
          overrides: "-WebCodecs",
        },
      ]),
    ],
    async (firstParty, thirdParty) => {
      await checkExposure(firstParty, false, "first-party");
      await checkExposure(thirdParty, true, "third-party");
    }
  );
});

// Cloning and transferring a VideoFrame checks the protection of the global
// that serializes it and of the global that deserializes it, so both run in
// the page and its worker.
const sendVideoFramesToWorker = async () => {
  if (typeof VideoFrame === "undefined") {
    return { error: "VideoFrame is not exposed in the window" };
  }
  // A frame the worker cannot deserialize fires messageerror on the worker's
  // global, not on the Worker object, so the worker reports it back.
  const workerSource = `
    onmessage = e => postMessage({
      isVideoFrame: e.data instanceof VideoFrame,
      width: e.data instanceof VideoFrame ? e.data.displayWidth : -1,
    });
    onmessageerror = () => postMessage({ error: "messageerror in the worker" });
  `;
  const worker = new Worker(
    URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }))
  );
  const send = transfer =>
    new Promise((resolve, reject) => {
      worker.onmessage = e =>
        e.data.error ? reject(new Error(e.data.error)) : resolve(e.data);
      worker.onmessageerror = () => reject(new Error("messageerror"));
      const canvas = document.createElement("canvas");
      canvas.width = 4;
      canvas.height = 2;
      canvas.getContext("2d").fillRect(0, 0, 4, 2);
      const frame = new VideoFrame(canvas, { timestamp: 0 });
      worker.postMessage(frame, transfer ? [frame] : []);
    });
  try {
    return { cloned: await send(false), transferred: await send(true) };
  } catch (e) {
    return { error: String(e) };
  } finally {
    worker.terminate();
  }
};

add_task(async function test_videoframe_clone_and_transfer_to_worker() {
  await withFirstAndThirdPartyContexts(
    [
      granularOverridesPref([
        { firstPartyDomain: "example.com", overrides: "-WebCodecs" },
      ]),
    ],
    async firstParty => {
      const results = await runFunctionInWindow(
        firstParty,
        sendVideoFramesToWorker
      );
      Assert.equal(results.error, undefined, "Sending VideoFrames should work");
      Assert.deepEqual(
        results.cloned,
        { isVideoFrame: true, width: 4 },
        "A cloned VideoFrame should arrive in the worker"
      );
      Assert.deepEqual(
        results.transferred,
        { isVideoFrame: true, width: 4 },
        "A transferred VideoFrame should arrive in the worker"
      );
    }
  );
});

// Content scripts see the page's interfaces through Xrays, so they get the
// page's decision, including its site-level exceptions.
async function contentScriptExposedAPIs(prefs) {
  await SpecialPowers.pushPrefEnv({ set: [...BASE_PREFS, ...prefs] });
  const extension = ExtensionTestUtils.loadExtension({
    manifest: {
      content_scripts: [
        {
          matches: ["https://example.com/*"],
          js: ["content.js"],
          run_at: "document_end",
        },
      ],
    },
    files: {
      "content.js": `
        browser.test.sendMessage(
          "exposed",
          ${JSON.stringify(WEBCODECS_APIS)}.filter(
            name => typeof window[name] !== "undefined"
          )
        );`,
    },
  });
  await extension.startup();
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    FIRST_PARTY_PAGE
  );
  try {
    return await extension.awaitMessage("exposed");
  } finally {
    BrowserTestUtils.removeTab(tab);
    await extension.unload();
    await SpecialPowers.popPrefEnv();
  }
}

add_task(async function test_content_script_follows_protected_page() {
  Assert.deepEqual(
    await contentScriptExposedAPIs([]),
    [],
    "WebCodecs should be hidden from a content script on a protected page"
  );
});

add_task(async function test_content_script_follows_exempted_page() {
  Assert.deepEqual(
    await contentScriptExposedAPIs([
      granularOverridesPref([
        { firstPartyDomain: "example.com", overrides: "-WebCodecs" },
      ]),
    ]),
    WEBCODECS_APIS,
    "WebCodecs should be exposed to a content script on an exempted page"
  );
});
