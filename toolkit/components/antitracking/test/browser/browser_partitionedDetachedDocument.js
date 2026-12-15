"use strict";

const SJS_PATH = TEST_PATH + "browser_partitionedDetachedDocument.sjs";
const TOP_SJS = TEST_DOMAIN_HTTPS + SJS_PATH;
const THIRD_PARTY_SJS = TEST_4TH_PARTY_DOMAIN_HTTPS + SJS_PATH;

async function getRecordedCookie(key) {
  let url = `${THIRD_PARTY_SJS}?result&key=${key}`;
  let cookie;
  await TestUtils.waitForCondition(async () => {
    cookie = await fetch(url).then(r => r.text());
    return !!cookie;
  }, `Waiting for the request with key ${key}`);
  return cookie;
}

async function clearAllData() {
  await new Promise(resolve => {
    Services.clearData.deleteData(Ci.nsIClearDataService.CLEAR_ALL, () =>
      resolve()
    );
  });
}

async function setCookie(aBrowsingContext, aSJS, aName) {
  await SpecialPowers.spawn(
    aBrowsingContext,
    [aSJS, aName],
    async (url, name) => {
      await content
        .fetch(`${url}?set=${name}`, { credentials: "include" })
        .then(r => r.text());
    }
  );
}

async function openThirdPartyIframe() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_TOP_PAGE_HTTPS
  );

  info("Embed a third-party iframe.");
  await SpecialPowers.spawn(
    tab.linkedBrowser,
    [TEST_4TH_PARTY_PAGE_HTTPS],
    async src => {
      let iframe = content.document.createElement("iframe");
      iframe.src = src;
      let loaded = ContentTaskUtils.waitForEvent(iframe, "load");
      content.document.body.appendChild(iframe);
      await loaded;
    }
  );
  let thirdPartyBC = tab.linkedBrowser.browsingContext.children[0];

  info("Set a partitioned cookie for the third party.");
  await setCookie(thirdPartyBC, THIRD_PARTY_SJS, "partitioned");

  return { tab, thirdPartyBC };
}

// Creates an iframe with the id "nested" loading aURL in aBrowsingContext's
// document and returns its browsing context. aSandbox, if non-null, is set as
// the iframe's sandbox attribute.
async function createNestedIframe(aBrowsingContext, aURL, aSandbox = null) {
  return SpecialPowers.spawn(
    aBrowsingContext,
    [aURL, aSandbox],
    async (url, sandbox) => {
      let iframe = content.document.createElement("iframe");
      iframe.id = "nested";
      if (sandbox !== null) {
        iframe.setAttribute("sandbox", sandbox);
      }
      iframe.src = url;
      let loaded = ContentTaskUtils.waitForEvent(iframe, "load");
      content.document.body.appendChild(iframe);
      await loaded;

      if (sandbox !== null) {
        ok(
          iframe.contentDocument.nodePrincipal.isNullPrincipal,
          "The sandboxed document should have a null principal"
        );
      }
      return iframe.browsingContext;
    }
  );
}

async function prefetchFromNestedDocument(
  aBrowsingContext,
  aSJS,
  aKey,
  aDetach
) {
  await SpecialPowers.spawn(
    aBrowsingContext,
    [aSJS, aKey, aDetach],
    (sjs, key, detach) => {
      let iframe = content.document.getElementById("nested");
      let doc = iframe.contentDocument;
      if (detach) {
        iframe.remove();
      }
      let link = doc.createElement("link");
      link.rel = "prefetch";
      link.href = `${sjs}?key=${key}&${Math.random()}`;
      doc.head.appendChild(link);
    }
  );
}

// Issues a prefetch to aSJS from the document of the "nested" iframe in
// aBrowsingContext's document with key "<aKeyPrefix>-attached", then removes
// the iframe and issues another one from the same, now detached, document with
// key "<aKeyPrefix>-detached".
async function prefetchFromDetachedDocument(
  aBrowsingContext,
  aSJS,
  aKeyPrefix
) {
  info("Prefetch from the attached nested document.");
  await prefetchFromNestedDocument(
    aBrowsingContext,
    aSJS,
    `${aKeyPrefix}-attached`,
    false
  );
  await getRecordedCookie(`${aKeyPrefix}-attached`);

  info("Detach the nested document and prefetch from it.");
  await prefetchFromNestedDocument(
    aBrowsingContext,
    aSJS,
    `${aKeyPrefix}-detached`,
    true
  );
}

async function checkCookies(aKey, aExpectPartitioned, aDescription) {
  let cookie = await getRecordedCookie(aKey);
  let names = cookie.split("; ").map(c => c.split("=")[0]);
  is(
    names.includes("unpartitioned"),
    !aExpectPartitioned,
    `${aDescription} ${aExpectPartitioned ? "shouldn't" : "should"} send unpartitioned cookies (got "${cookie}")`
  );
  is(
    names.includes("partitioned"),
    aExpectPartitioned,
    `${aDescription} ${aExpectPartitioned ? "should" : "shouldn't"} send partitioned cookies (got "${cookie}")`
  );
}

add_setup(async function () {
  await clearAllData();
  registerCleanupFunction(clearAllData);

  await SpecialPowers.pushPrefEnv({
    set: [["network.cookie.cookieBehavior", BEHAVIOR_PARTITION_FOREIGN]],
  });

  for (let [page, sjs] of [
    [TEST_4TH_PARTY_PAGE_HTTPS, THIRD_PARTY_SJS],
    [TEST_TOP_PAGE_HTTPS, TOP_SJS],
  ]) {
    info(`Set an unpartitioned cookie in a first-party tab for ${page}.`);
    let firstPartyTab = await BrowserTestUtils.openNewForegroundTab(
      gBrowser,
      page
    );
    await setCookie(
      firstPartyTab.linkedBrowser.browsingContext,
      sjs,
      "unpartitioned"
    );
    BrowserTestUtils.removeTab(firstPartyTab);
  }
});

add_task(async function test_detached_document_prefetch_third_party() {
  let { tab, thirdPartyBC } = await openThirdPartyIframe();

  await createNestedIframe(thirdPartyBC, TEST_4TH_PARTY_PAGE_HTTPS);
  await prefetchFromDetachedDocument(
    thirdPartyBC,
    THIRD_PARTY_SJS,
    "thirdParty"
  );
  await checkCookies(
    "thirdParty-attached",
    true,
    "Prefetch from the attached third-party document"
  );
  await checkCookies(
    "thirdParty-detached",
    true,
    "Prefetch from the detached third-party document"
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_detached_document_prefetch_first_party() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_4TH_PARTY_PAGE_HTTPS
  );
  let topBC = tab.linkedBrowser.browsingContext;

  await createNestedIframe(topBC, TEST_4TH_PARTY_PAGE_HTTPS);
  await prefetchFromDetachedDocument(topBC, THIRD_PARTY_SJS, "firstParty");
  await checkCookies(
    "firstParty-attached",
    false,
    "Prefetch from the attached first-party document"
  );
  await checkCookies(
    "firstParty-detached",
    false,
    "Prefetch from the detached first-party document"
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_detached_document_prefetch_sandboxed() {
  let { tab, thirdPartyBC } = await openThirdPartyIframe();

  await createNestedIframe(thirdPartyBC, TEST_4TH_PARTY_PAGE_HTTPS, "");
  await prefetchFromDetachedDocument(
    thirdPartyBC,
    THIRD_PARTY_SJS,
    "sandboxed"
  );
  await checkCookies(
    "sandboxed-attached",
    true,
    "Prefetch from the attached sandboxed third-party document"
  );
  await checkCookies(
    "sandboxed-detached",
    true,
    "Prefetch from the detached sandboxed third-party document"
  );

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_detached_document_prefetch_aba() {
  let { tab, thirdPartyBC } = await openThirdPartyIframe();

  let abaBC = await createNestedIframe(thirdPartyBC, TEST_TOP_PAGE_HTTPS);
  info("Set a partitioned cookie in the A -> B -> A iframe.");
  await setCookie(abaBC, TOP_SJS, "partitioned");

  // The A -> B -> A iframe is out-of-process to its parent with Fission, so
  // detach a same-site iframe nested in it instead.
  await createNestedIframe(
    abaBC,
    TEST_DOMAIN_HTTPS + TEST_PATH + "3rdParty.html"
  );
  await prefetchFromDetachedDocument(abaBC, TOP_SJS, "aba");
  await checkCookies(
    "aba-attached",
    true,
    "Prefetch from the attached A -> B -> A -> A document"
  );
  await checkCookies(
    "aba-detached",
    true,
    "Prefetch from the detached A -> B -> A -> A document"
  );

  BrowserTestUtils.removeTab(tab);
});
