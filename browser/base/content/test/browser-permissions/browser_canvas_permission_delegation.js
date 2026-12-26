/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The canvas extraction permission is delegated to the top-level document, so
 * a grant made from a same-site frame is stored on the top-level origin, shown
 * in the site identity panel and revocable there. These tests cover each
 * canvas API and frame relationship against that model.
 */

"use strict";

requestLongerTimeout(4);

const TEST_DIR = getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content",
  ""
);
const PAGE = "file_canvas_permission_delegation.html";
const CANVAS_SIZE = 16;
const PERMISSION = "canvas";
const PROMPT_ID = "canvas-permissions-prompt";

const TOP = "https://example.com";
const SAME_SITE = "https://test1.example.com";
const SAME_SITE_NESTED = "https://sub1.test1.example.com";
const WWW = "https://www.example.com";
const THIRD_PARTY = "https://example.org";

// The prompt targets as enabled by privacy.resistFingerprinting.
const RFP_PROMPT_OVERRIDES =
  "-AllTargets,+CanvasRandomization,+CanvasImageExtractionPrompt," +
  "+CanvasExtractionFromThirdPartiesIsBlocked," +
  "+CanvasExtractionBeforeUserInputIsBlocked";

const ALL_KINDS = [
  "2d-getImageData",
  "2d-toDataURL",
  "2d-toBlob",
  "windowless-2d-getImageData",
  "windowless-2d-toDataURL",
  "webgl-readPixels",
  "webgl-toDataURL",
  "offscreen-2d-getImageData",
  "offscreen-2d-convertToBlob",
  "worker-2d-getImageData",
  "worker-2d-convertToBlob",
  "worker-webgl-readPixels",
  "transferred-2d-toDataURL",
];

// An opaque origin cannot construct the page's worker.
const MAIN_THREAD_KINDS = ALL_KINDS.filter(
  kind => !kind.startsWith("worker-") && !kind.startsWith("transferred-")
);

// The randomization tests cover documents that have a window.
const RANDOMIZATION_KINDS = ALL_KINDS.filter(
  kind => !kind.startsWith("windowless-")
);

// Efficient canvas randomization only changes encoded images.
const ENCODING_KINDS = [
  "2d-toDataURL",
  "2d-toBlob",
  "webgl-toDataURL",
  "offscreen-2d-convertToBlob",
  "worker-2d-convertToBlob",
];

const common = {};
Services.scriptloader.loadSubScript(
  getRootDirectory(gTestPath) + "canvas_permission_delegation_common.js",
  common
);

function pageURL(origin) {
  return origin + TEST_DIR + PAGE;
}

function principalFor(origin, originAttributes = {}) {
  return Services.scriptSecurityManager.createContentPrincipal(
    Services.io.newURI(origin),
    originAttributes
  );
}

function setCanvasPermission(origin, action, originAttributes) {
  Services.perms.addFromPrincipal(
    principalFor(origin, originAttributes),
    PERMISSION,
    action
  );
}

function exactCanvasPermission(origin, originAttributes) {
  return Services.perms.testExactPermissionFromPrincipal(
    principalFor(origin, originAttributes),
    PERMISSION
  );
}

function pushOverrides(overrides, extraPrefs = []) {
  return SpecialPowers.pushPrefEnv({
    set: [
      ["privacy.fingerprintingProtection", true],
      ["privacy.fingerprintingProtection.overrides", overrides],
      ...extraPrefs,
    ],
  });
}

async function addFrame(parentBC, origin, sandbox = null) {
  return SpecialPowers.spawn(
    parentBC,
    [pageURL(origin), sandbox],
    async (src, sandboxValue) => {
      const iframe = content.document.createElement("iframe");
      if (sandboxValue !== null) {
        iframe.setAttribute("sandbox", sandboxValue);
      }
      const loaded = new Promise(resolve =>
        iframe.addEventListener("load", resolve, { once: true })
      );
      iframe.src = src;
      content.document.body.appendChild(iframe);
      await loaded;
      return iframe.browsingContext;
    }
  );
}

// Efficient canvas randomization keeps the pixels and adds this PNG chunk.
const RANDOMIZATION_PNG_CHUNK = "deBG";

async function classifyDataURL(dataURL) {
  const pngBytes = atob(dataURL.slice(dataURL.indexOf(",") + 1));
  const img = new Image();
  img.src = dataURL;
  try {
    await img.decode();
  } catch (e) {
    return "placeholder";
  }
  const canvas = document.createElementNS(
    "http://www.w3.org/1999/xhtml",
    "canvas"
  );
  canvas.width = CANVAS_SIZE;
  canvas.height = CANVAS_SIZE;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const result = common.classifyPixels(
    ctx.getImageData(0, 0, CANVAS_SIZE, CANVAS_SIZE).data
  );
  if (result == "exact" && pngBytes.includes(RANDOMIZATION_PNG_CHUNK)) {
    return "randomized";
  }
  return result;
}

/**
 * Runs one extraction in the page loaded in aBC and returns "exact",
 * "randomized", "placeholder" or "unavailable" (no WebGL).
 *
 * @param {BrowsingContext} aBC the frame to extract in.
 * @param {string} aKind one of ALL_KINDS.
 * @param {boolean} [aUserInput] whether the extraction handles user input.
 */
async function extractIn(aBC, aKind, aUserInput = false) {
  const json = await SpecialPowers.spawn(
    aBC,
    [aKind, aUserInput],
    async (kind, userInput) => {
      let promise;
      const run = () => {
        promise = content.wrappedJSObject.runExtraction(kind);
      };
      if (userInput) {
        E10SUtils.wrapHandlingUserInput(content, true, run);
      } else {
        run();
      }
      return promise;
    }
  );
  const value = JSON.parse(json);
  if (value.error) {
    ok(false, `${aKind} threw: ${value.error}`);
    return "error";
  }
  if (value.dataURL !== undefined) {
    return classifyDataURL(value.dataURL);
  }
  return value.result;
}

async function checkFrame(aBC, aExpected, aLabel, aKinds = ALL_KINDS) {
  for (const kind of aKinds) {
    const result = await extractIn(aBC, kind);
    if (result == "unavailable") {
      info(`${aLabel}: ${kind} skipped, WebGL is unavailable`);
      continue;
    }
    is(result, aExpected, `${aLabel}: ${kind}`);
  }
}

async function waitForFrameResult(aBC, aKind, aExpected, aLabel) {
  await TestUtils.waitForCondition(
    async () => (await extractIn(aBC, aKind)) == aExpected,
    `${aLabel}: waiting for ${aKind} to be ${aExpected}`
  );
}

function getCanvasNotification(aBrowser) {
  return PopupNotifications.getNotification(PROMPT_ID, aBrowser);
}

function removeCanvasNotification(aBrowser) {
  getCanvasNotification(aBrowser)?.remove();
}

async function checkPromptIsForHost(aBrowser, aHost, aLabel) {
  await TestUtils.waitForCondition(
    () => getCanvasNotification(aBrowser),
    `${aLabel}: waiting for the canvas prompt`
  );
  is(
    getCanvasNotification(aBrowser).options.name,
    aHost,
    `${aLabel}: prompt is for the top-level host`
  );
  removeCanvasNotification(aBrowser);
}

// Each task runs this in a finally block, so that a failure doesn't leave a
// grant or prefs behind for the following tasks.
async function resetPermissionAndPrefs() {
  Services.perms.removeByType(PERMISSION);
  await SpecialPowers.popPrefEnv();
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.baselineFingerprintingProtection", false]],
  });
  registerCleanupFunction(() => Services.perms.removeByType(PERMISSION));
});

add_task(async function test_no_permission_blocks_all_frames() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const topBC = browser.browsingContext;
      const sameOrigin = await addFrame(topBC, TOP);
      const sameSite = await addFrame(topBC, SAME_SITE);
      const nested = await addFrame(sameSite, SAME_SITE_NESTED);
      const thirdParty = await addFrame(topBC, THIRD_PARTY);

      for (const [bc, label] of [
        [topBC, "top-level"],
        [sameOrigin, "same-origin frame"],
        [sameSite, "same-site frame"],
        [nested, "nested same-site frame"],
      ]) {
        removeCanvasNotification(browser);
        await checkFrame(bc, "placeholder", label);
        await checkPromptIsForHost(browser, "example.com", label);
      }

      removeCanvasNotification(browser);
      await checkFrame(thirdParty, "placeholder", "third-party frame");
      ok(
        !getCanvasNotification(browser),
        "A third-party frame does not prompt"
      );
    });

    for (const origin of [TOP, SAME_SITE, SAME_SITE_NESTED, THIRD_PARTY]) {
      is(
        exactCanvasPermission(origin),
        Services.perms.UNKNOWN_ACTION,
        `Nothing was stored for ${origin}`
      );
    }
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_top_level_grant_applies_to_same_site_frames() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    setCanvasPermission(TOP, Services.perms.ALLOW_ACTION);

    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const topBC = browser.browsingContext;
      const sameOrigin = await addFrame(topBC, TOP);
      const sameSite = await addFrame(topBC, SAME_SITE);
      const nested = await addFrame(sameSite, SAME_SITE_NESTED);
      const sandboxed = await addFrame(topBC, TOP, "allow-scripts");
      const thirdParty = await addFrame(topBC, THIRD_PARTY);
      const sameSiteInThirdParty = await addFrame(thirdParty, TOP);

      await checkFrame(topBC, "exact", "top-level");
      await checkFrame(sameOrigin, "exact", "same-origin frame");
      await checkFrame(sameSite, "exact", "same-site frame");
      await checkFrame(nested, "exact", "nested same-site frame");

      // An opaque origin cannot hold the permission, delegated or not.
      await checkFrame(
        sandboxed,
        "placeholder",
        "opaque-origin frame",
        MAIN_THREAD_KINDS
      );
      ok(
        !getCanvasNotification(browser),
        "An opaque-origin frame does not prompt"
      );

      // These are not same-site with the top-level document all the way up, so
      // the third-party block applies before the delegated grant.
      await checkFrame(thirdParty, "placeholder", "third-party frame");
      await checkFrame(
        sameSiteInThirdParty,
        "placeholder",
        "same-site frame inside a third-party frame"
      );
      removeCanvasNotification(browser);
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_frame_origin_grant_is_not_used() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    // A grant stored for a frame's own origin, as the prompt used to do.
    setCanvasPermission(SAME_SITE, Services.perms.ALLOW_ACTION);

    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);
      await checkFrame(sameSite, "placeholder", "same-site frame");
      await checkPromptIsForHost(browser, "example.com", "same-site frame");
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

// A document without a window is checked as part of the window that created
// it, so the third-party block applies to it too, whatever is granted to the
// frame's origin.
add_task(async function test_windowless_document_in_third_party_frame() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    setCanvasPermission(THIRD_PARTY, Services.perms.ALLOW_ACTION);

    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const thirdParty = await addFrame(browser.browsingContext, THIRD_PARTY);
      await checkFrame(thirdParty, "placeholder", "third-party frame", [
        "2d-getImageData",
        "windowless-2d-getImageData",
        "windowless-2d-toDataURL",
      ]);
      ok(
        !getCanvasNotification(browser),
        "A third-party frame does not prompt"
      );
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

// The shape of bug 2097498: the extracting frame's origin is a parent domain
// of the top-level host, so a grant on it used to apply to the whole tab
// without being shown in the site identity panel.
add_task(async function test_parent_domain_frame() {
  // The site identity panel only lists the permission under full RFP.
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.resistFingerprinting", true]],
  });
  try {
    setCanvasPermission(SAME_SITE, Services.perms.ALLOW_ACTION);
    await BrowserTestUtils.withNewTab(
      pageURL(SAME_SITE_NESTED),
      async browser => {
        const frame = await addFrame(browser.browsingContext, SAME_SITE);
        await checkFrame(
          frame,
          "placeholder",
          "frame with a parent-domain grant"
        );
        await checkFrame(
          browser.browsingContext,
          "placeholder",
          "top-level with a parent-domain grant",
          ["2d-getImageData"]
        );
        removeCanvasNotification(browser);
        ok(
          !SitePermissions.getAllForBrowser(browser).some(
            p => p.id == PERMISSION
          ),
          "The site identity panel has nothing to show"
        );
      }
    );
    Services.perms.removeByType(PERMISSION);

    setCanvasPermission(SAME_SITE_NESTED, Services.perms.ALLOW_ACTION);
    await BrowserTestUtils.withNewTab(
      pageURL(SAME_SITE_NESTED),
      async browser => {
        const frame = await addFrame(browser.browsingContext, SAME_SITE);
        await checkFrame(frame, "exact", "frame with a top-level grant");
        const shown = SitePermissions.getAllForBrowser(browser).find(
          p => p.id == PERMISSION
        );
        is(
          shown?.state,
          SitePermissions.ALLOW,
          "The site identity panel shows the grant the frame uses"
        );
      }
    );
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_grant_does_not_apply_to_subdomain_tab() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    setCanvasPermission(TOP, Services.perms.ALLOW_ACTION);

    await BrowserTestUtils.withNewTab(pageURL(WWW), async browser => {
      const frame = await addFrame(browser.browsingContext, TOP);
      await checkFrame(frame, "placeholder", "frame in a subdomain tab", [
        "2d-getImageData",
        "worker-2d-getImageData",
      ]);
      await checkPromptIsForHost(browser, "www.example.com", "subdomain tab");
      // Page Info matches on the exact host, like the site identity panel.
      is(
        SitePermissions.getForPrincipal(principalFor(TOP), PERMISSION).state,
        SitePermissions.ALLOW,
        "Page Info shows the grant for its own host"
      );
      is(
        SitePermissions.getForPrincipal(principalFor(WWW), PERMISSION).state,
        SitePermissions.getDefault(PERMISSION),
        "Page Info does not show the parent domain's grant for a subdomain"
      );
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_top_level_deny_applies_to_same_site_frames() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    setCanvasPermission(TOP, Services.perms.DENY_ACTION);
    setCanvasPermission(SAME_SITE, Services.perms.ALLOW_ACTION);

    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);
      await checkFrame(sameSite, "placeholder", "same-site frame");
      ok(!getCanvasNotification(browser), "A denied site is not prompted");
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_prompt_from_same_site_frame() {
  // The site identity panel only lists the permission under full RFP.
  await SpecialPowers.pushPrefEnv({
    set: [["privacy.resistFingerprinting", true]],
  });
  try {
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);

      const popupShown = BrowserTestUtils.waitForEvent(
        PopupNotifications.panel,
        "popupshown"
      );
      is(
        await extractIn(sameSite, "2d-toDataURL", true),
        "placeholder",
        "Extraction is blocked while prompting"
      );
      await popupShown;
      is(
        getCanvasNotification(browser).options.name,
        "example.com",
        "The doorhanger names the top-level host"
      );

      const popupHidden = BrowserTestUtils.waitForEvent(
        PopupNotifications.panel,
        "popuphidden"
      );
      EventUtils.synthesizeMouseAtCenter(
        PopupNotifications.panel.firstElementChild.button,
        {}
      );
      await popupHidden;

      is(
        exactCanvasPermission(TOP),
        Services.perms.ALLOW_ACTION,
        "The grant is stored for the top-level origin"
      );
      is(
        exactCanvasPermission(SAME_SITE),
        Services.perms.UNKNOWN_ACTION,
        "Nothing is stored for the frame's origin"
      );

      await waitForFrameResult(sameSite, "2d-getImageData", "exact", "granted");
      await checkFrame(sameSite, "exact", "same-site frame after the grant");

      await openPermissionPopup();
      const permissionList = document.getElementById(
        "permission-popup-permission-list"
      );
      const item = permissionList.querySelector(
        ".permission-popup-permission-item-canvas"
      );
      ok(item, "The site identity panel lists the canvas permission");
      item.querySelector(".permission-popup-permission-remove-button").click();
      await closePermissionPopup();

      is(
        exactCanvasPermission(TOP),
        Services.perms.UNKNOWN_ACTION,
        "Removing it in the site identity panel revokes the grant"
      );
      await waitForFrameResult(
        sameSite,
        "2d-getImageData",
        "placeholder",
        "revoked"
      );
      await checkFrame(
        sameSite,
        "placeholder",
        "same-site frame after revoking"
      );
      removeCanvasNotification(browser);
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_prompt_from_worker_in_same_site_frame() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  try {
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);

      is(
        await extractIn(sameSite, "worker-2d-getImageData"),
        "placeholder",
        "Worker extraction is blocked before the grant"
      );
      await TestUtils.waitForCondition(
        () => getCanvasNotification(browser),
        "Waiting for the worker's canvas prompt"
      );
      const notification = getCanvasNotification(browser);
      is(
        notification.options.name,
        "example.com",
        "The worker's prompt names the top-level host"
      );
      ok(notification.dismissed, "Without user input only the icon is shown");

      notification.mainAction.callback({ checkboxChecked: true });
      notification.remove();
      is(
        exactCanvasPermission(TOP),
        Services.perms.ALLOW_ACTION,
        "The worker's grant is stored for the top-level origin"
      );
      is(
        exactCanvasPermission(SAME_SITE),
        Services.perms.UNKNOWN_ACTION,
        "Nothing is stored for the worker's origin"
      );

      await waitForFrameResult(
        sameSite,
        "worker-2d-getImageData",
        "exact",
        "worker granted"
      );
      await checkFrame(sameSite, "exact", "same-site worker after the grant", [
        "worker-2d-getImageData",
        "worker-2d-convertToBlob",
        "worker-webgl-readPixels",
        "transferred-2d-toDataURL",
      ]);
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

// Without the third-party block a cross-site frame reaches the delegated
// permission. With Fission it is in another process than the top-level
// document, and reads the permission the top-level WindowContext publishes.
add_task(async function test_cross_site_frame_without_third_party_block() {
  await pushOverrides(
    "-AllTargets,+CanvasImageExtractionPrompt," +
      "+CanvasExtractionBeforeUserInputIsBlocked"
  );
  try {
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const crossSite = await addFrame(browser.browsingContext, THIRD_PARTY);
      info(
        `The cross-site frame is ${
          crossSite.currentWindowGlobal.osPid ==
          browser.browsingContext.currentWindowGlobal.osPid
            ? "in"
            : "out of"
        } process`
      );

      await checkFrame(crossSite, "placeholder", "cross-site frame", [
        "2d-getImageData",
        "worker-2d-getImageData",
      ]);
      await checkPromptIsForHost(browser, "example.com", "cross-site frame");

      setCanvasPermission(TOP, Services.perms.ALLOW_ACTION);
      await waitForFrameResult(
        crossSite,
        "2d-getImageData",
        "exact",
        "cross-site frame granted"
      );
      await checkFrame(crossSite, "exact", "cross-site frame after the grant");

      Services.perms.removeFromPrincipal(principalFor(TOP), PERMISSION);
      await waitForFrameResult(
        crossSite,
        "2d-getImageData",
        "placeholder",
        "cross-site frame revoked"
      );
      removeCanvasNotification(browser);
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_randomization_uses_top_level_grant() {
  await pushOverrides("-AllTargets,+CanvasRandomization");
  try {
    for (const [origin, expected] of [
      [null, "randomized"],
      [SAME_SITE, "randomized"],
      [TOP, "exact"],
    ]) {
      const label = origin ? `grant on ${origin}` : "no grant";
      if (origin) {
        setCanvasPermission(origin, Services.perms.ALLOW_ACTION);
      }
      await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
        const sameSite = await addFrame(browser.browsingContext, SAME_SITE);
        await checkFrame(
          sameSite,
          expected,
          `same-site frame, ${label}`,
          RANDOMIZATION_KINDS
        );
      });
      Services.perms.removeByType(PERMISSION);
    }
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_efficient_randomization_uses_top_level_grant() {
  await pushOverrides("-AllTargets,+EfficientCanvasRandomization");
  try {
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);
      await checkFrame(sameSite, "randomized", "no grant", ENCODING_KINDS);
    });

    setCanvasPermission(SAME_SITE, Services.perms.ALLOW_ACTION);
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);
      await checkFrame(
        sameSite,
        "randomized",
        "frame-origin grant",
        ENCODING_KINDS
      );
    });
    Services.perms.removeByType(PERMISSION);

    setCanvasPermission(TOP, Services.perms.ALLOW_ACTION);
    await BrowserTestUtils.withNewTab(pageURL(TOP), async browser => {
      const sameSite = await addFrame(browser.browsingContext, SAME_SITE);
      await checkFrame(sameSite, "exact", "top-level grant", ENCODING_KINDS);
    });
  } finally {
    await resetPermissionAndPrefs();
  }
});

add_task(async function test_private_browsing_grants_are_separate() {
  await pushOverrides(RFP_PROMPT_OVERRIDES);
  const privateWin = await BrowserTestUtils.openNewBrowserWindow({
    private: true,
  });
  try {
    async function checkPrivateFrame(expected, label) {
      const tab = await BrowserTestUtils.openNewForegroundTab(
        privateWin.gBrowser,
        pageURL(TOP)
      );
      const sameSite = await addFrame(
        tab.linkedBrowser.browsingContext,
        SAME_SITE
      );
      await checkFrame(sameSite, expected, label, [
        "2d-getImageData",
        "worker-2d-getImageData",
      ]);
      privateWin.PopupNotifications.getNotification(
        PROMPT_ID,
        tab.linkedBrowser
      )?.remove();
      BrowserTestUtils.removeTab(tab);
    }

    setCanvasPermission(TOP, Services.perms.ALLOW_ACTION);
    await checkPrivateFrame(
      "placeholder",
      "private same-site frame, normal grant"
    );

    setCanvasPermission(TOP, Services.perms.ALLOW_ACTION, {
      privateBrowsingId: 1,
    });
    await checkPrivateFrame("exact", "private same-site frame, private grant");
  } finally {
    await BrowserTestUtils.closeWindow(privateWin);
    await resetPermissionAndPrefs();
  }
});
