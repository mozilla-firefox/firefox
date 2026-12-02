"use strict";

/**
 * Checks two things for the MediaFoundation CDMs:
 * - Every (origin, top-level origin) pair gets its own store in the profile, a
 *   sandboxed frame gets a throwaway store, and clearing a site's data removes
 *   only the stores of the pairs that involve that site.
 * - With real PlayReady, the identity key in the clear part of the license
 *   challenge is different for each origin pair, and the same when a pair
 *   uses the CDM again.
 */

// The Media Foundation ClearKey CDM always loads the test library, so this
// test does not depend on which CDM an earlier test created.
const kKeySystem = "org.w3.clearkey";
const kPlayReady = "com.microsoft.playready.recommendation";
const kSiteA = "https://example.com";
const kSiteB = "https://example.org";
const kFrameOrigin = "https://example.net";
const kPage = "browser/dom/media/test/browser/file_empty_page.html";

add_setup(async function setupTestingPrefs() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["media.wmf.media-engine.enabled", 2],
      ["media.eme.wmf.clearkey.enabled", true],
      ["media.eme.playready.enabled", true],
      // The test origins are not on the list of sites allowed to use a
      // MediaFoundation CDM.
      ["media.eme.mfcdm.origin-filter.enabled", 0],
      // PlayReady shows the DRM content notification, which sets this pref the
      // first time it is shown. Setting it here keeps the test from changing it.
      ["browser.eme.ui.firstContentShown", true],
    ],
  });
  registerCleanupFunction(async () => {
    for (const site of ["example.com", "example.org", "example.net"]) {
      await new Promise(resolve =>
        Services.clearData.deleteDataFromSite(
          site,
          {},
          true,
          Ci.nsIClearDataService.CLEAR_EME,
          resolve
        )
      );
    }
  });
});

// This runs before the ClearKey tasks, because PlayReady reports this
// configuration as not supported once the MediaFoundation ClearKey CDM has
// been created in the same browser.
add_task(async function testPlayReadyIdentityPerOriginPair() {
  // The clear part of a PlayReady license challenge holds the public key of the
  // identity in the CDM's store.
  const keyOf = (aTopLevelOrigin, aFrameOrigin) =>
    generateRequestInTab(aTopLevelOrigin, aFrameOrigin, {
      keySystem: kPlayReady,
      request: playReadyChallengeKey,
    });
  const siteA = await keyOf(kSiteA);
  const siteB = await keyOf(kSiteB);
  const frameUnderA = await keyOf(kSiteA, kFrameOrigin);
  const frameUnderB = await keyOf(kSiteB, kFrameOrigin);
  ok(siteA, "The license challenge has a public key");
  is(
    new Set([siteA, siteB, frameUnderA, frameUnderB]).size,
    4,
    "Two sites and an iframe under each have four identities"
  );
  is(await keyOf(kSiteA), siteA, "The same origin pair keeps its identity");
});

add_task(async function testStorePerOriginPair() {
  is((await getStoreDirs()).length, 0, "No store exists before the test");

  info("Use the CDM in two sites and in one iframe origin under both sites");
  const throwawayStores = await getThrowawayStoreDirs();
  await generateRequestInTab(kSiteA, null, {
    async whileOpen() {
      Assert.deepEqual(
        await getThrowawayStoreDirs(),
        throwawayStores,
        "A site's CDM uses its site store, not a throwaway one"
      );
    },
  });
  await generateRequestInTab(kSiteB);
  await generateRequestInTab(kSiteA, kFrameOrigin);
  await generateRequestInTab(kSiteB, kFrameOrigin);
  const stores = await getStoreDirs();
  is(stores.length, 4, "Each origin pair has its own store");

  info("Use the CDM in the first site again; it must reuse its store");
  await generateRequestInTab(kSiteA);
  Assert.deepEqual(
    await getStoreDirs(),
    stores,
    "The same origin pair reuses its store"
  );

  info("Clear the first site's data; its pairs' stores must be removed");
  await new Promise(resolve =>
    Services.clearData.deleteDataFromSite(
      "example.com",
      {},
      true,
      Ci.nsIClearDataService.CLEAR_EME,
      resolve
    )
  );
  // Node ID requests run on the same thread as the clearing, so this request
  // completes after the clearing has finished.
  await generateRequestInTab(kSiteB);
  const remaining = await getStoreDirs();
  is(remaining.length, 2, "Only the stores of the other site's pairs remain");
  ok(
    remaining.every(dir => stores.includes(dir)),
    "The remaining stores are kept as they were"
  );
});

add_task(async function testThrowawayStoreForOpaqueOrigin() {
  const stores = await getStoreDirs();
  const throwawayStores = await getThrowawayStoreDirs();
  await generateRequestInTab(kSiteA, kFrameOrigin, {
    sandboxed: true,
    async whileOpen() {
      const added = (await getThrowawayStoreDirs()).filter(
        dir => !throwawayStores.includes(dir)
      );
      is(
        added.length,
        1,
        "A sandboxed frame's CDM has its store in the throwaway storage"
      );
    },
  });
  Assert.deepEqual(
    await getStoreDirs(),
    stores,
    "A sandboxed frame uses the CDM without a site store"
  );
});

// Following are helper functions.

async function generateRequestInTab(
  aTopLevelOrigin,
  aFrameOrigin,
  {
    sandboxed = false,
    whileOpen = null,
    keySystem = kKeySystem,
    request = generateRequest,
  } = {}
) {
  let result;
  await BrowserTestUtils.withNewTab(
    `${aTopLevelOrigin}/${kPage}`,
    async browser => {
      let context = browser.browsingContext;
      if (aFrameOrigin) {
        await SpecialPowers.spawn(
          browser,
          [`${aFrameOrigin}/${kPage}`, sandboxed],
          async (src, isSandboxed) => {
            const frame = content.document.createElement("iframe");
            frame.allow = "encrypted-media";
            if (isSandboxed) {
              frame.sandbox = "allow-scripts";
            }
            frame.src = src;
            const loaded = new Promise(r =>
              frame.addEventListener("load", r, { once: true })
            );
            content.document.body.appendChild(frame);
            await loaded;
          }
        );
        context = context.children[0];
      }
      result = await SpecialPowers.spawn(context, [keySystem], request);
      if (whileOpen) {
        await whileOpen();
      }
    }
  );
  return result;
}

async function generateRequest(aKeySystem) {
  const access = await content.navigator.requestMediaKeySystemAccess(
    aKeySystem,
    [
      {
        initDataTypes: ["keyids"],
        videoCapabilities: [{ contentType: `video/mp4;codecs="avc1.640028"` }],
        sessionTypes: ["temporary"],
      },
    ]
  );
  const mediaKeys = await access.createMediaKeys();
  // Keeps the CDM alive until the tab closes.
  content.wrappedJSObject.testMediaKeys = Cu.waiveXrays(mediaKeys);
  const session = mediaKeys.createSession("temporary");
  const message = new Promise(r =>
    session.addEventListener("message", r, { once: true })
  );
  const initData = JSON.stringify({ kids: ["oSNFZ4k"], type: "temporary" });
  await session.generateRequest(
    "keyids",
    new content.TextEncoder().encode(initData)
  );
  await message;
  await session.close();
}

// Returns the public key in the clear part of a PlayReady license challenge.
async function playReadyChallengeKey(aKeySystem) {
  const access = await content.navigator.requestMediaKeySystemAccess(
    aKeySystem,
    [
      {
        initDataTypes: ["cenc"],
        videoCapabilities: [{ contentType: `video/mp4;codecs="avc1.42E01E"` }],
        sessionTypes: ["temporary"],
      },
    ]
  );
  const mediaKeys = await access.createMediaKeys();
  const session = mediaKeys.createSession("temporary");
  const message = new Promise(r =>
    session.addEventListener("message", r, { once: true })
  );

  // A pssh box with a PlayReady object that holds only a key ID.
  const le = (aValue, aSize) =>
    Array.from({ length: aSize }, (_, i) => (aValue >>> (8 * i)) & 255);
  const be = (aValue, aSize) => le(aValue, aSize).reverse();
  const header =
    `<WRMHEADER xmlns="http://schemas.microsoft.com/DRM/2007/03/PlayReadyHeader" ` +
    `version="4.0.0.0"><DATA><PROTECTINFO><KEYLEN>16</KEYLEN><ALGID>AESCTR` +
    `</ALGID></PROTECTINFO><KID>AAAAEAAQABAQAAAAAAAAAQ==</KID></DATA></WRMHEADER>`;
  const record = Array.from(header).flatMap(c => le(c.charCodeAt(0), 2));
  const object = [
    ...le(10 + record.length, 4),
    ...le(1, 2),
    ...le(1, 2),
    ...le(record.length, 2),
    ...record,
  ];
  const systemId = [
    0x9a, 0x04, 0xf0, 0x79, 0x98, 0x40, 0x42, 0x86, 0xab, 0x92, 0xe6, 0x5b,
    0xe0, 0x88, 0x5f, 0x95,
  ];
  const body = [0, 0, 0, 0, ...systemId, ...be(object.length, 4), ...object];
  const pssh = new Uint8Array([
    ...be(8 + body.length, 4),
    ...[0x70, 0x73, 0x73, 0x68],
    ...body,
  ]);
  await session.generateRequest("cenc", pssh);

  // The CDM sends the license challenge as UTF-16 XML. The Challenge element
  // holds the license request, encoded in base64. Decode it and read the
  // public key in its clear part.
  const event = await message;
  const wrapper = new TextDecoder("utf-16le").decode(event.message);
  const challenge = /<Challenge[^>]*>([^<]*)<\/Challenge>/.exec(wrapper);
  const xml = challenge ? content.atob(challenge[1]) : "";
  const key = /<PublicKey>([^<]*)<\/PublicKey>/.exec(xml);
  await session.close();
  return key ? key[1] : "";
}

async function getThrowawayStoreDirs() {
  const gmpDir = PathUtils.join(PathUtils.profileDir, "gmp");
  if (!(await IOUtils.exists(gmpDir))) {
    return [];
  }
  const dirs = [];
  for (const platformDir of await IOUtils.getChildren(gmpDir)) {
    const throwaway = PathUtils.join(platformDir, "mfcdm-throwaway");
    if (await IOUtils.exists(throwaway)) {
      dirs.push(...(await IOUtils.getChildren(throwaway)));
    }
  }
  return dirs.sort();
}

async function getStoreDirs() {
  const gmpDir = PathUtils.join(PathUtils.profileDir, "gmp");
  if (!(await IOUtils.exists(gmpDir))) {
    return [];
  }
  const dirs = [];
  for (const platformDir of await IOUtils.getChildren(gmpDir)) {
    const storage = PathUtils.join(platformDir, "mfcdm-clearkey", "storage");
    if (await IOUtils.exists(storage)) {
      dirs.push(...(await IOUtils.getChildren(storage)));
    }
  }
  return dirs.sort();
}
