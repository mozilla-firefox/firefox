"use strict";

const THIRD_PARTY_COOKIES_SJS =
  TEST_4TH_PARTY_DOMAIN_HTTPS + TEST_PATH + "cookies.sjs";

async function setCookie(aBrowsingContext, aValue) {
  await SpecialPowers.spawn(
    aBrowsingContext,
    [THIRD_PARTY_COOKIES_SJS, aValue],
    async (url, value) => {
      await content
        .fetch(`${url}?${value}`, { credentials: "include" })
        .then(r => r.text());
    }
  );
}

async function getDocumentCookie(aBrowsingContext) {
  return SpecialPowers.spawn(
    aBrowsingContext,
    [],
    () => content.document.cookie
  );
}

async function openDirectIframe() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_TOP_PAGE_HTTPS
  );
  let bc = await SpecialPowers.spawn(
    tab.linkedBrowser,
    [TEST_4TH_PARTY_PAGE_HTTPS],
    async src => {
      let iframe = content.document.createElement("iframe");
      iframe.src = src;
      let loaded = ContentTaskUtils.waitForEvent(iframe, "load");
      content.document.body.appendChild(iframe);
      await loaded;
      return iframe.browsingContext;
    }
  );
  return { tab, bc };
}

// Opens a popup with window.open("") from the top-level page and writes a
// third-party iframe into its initial about:blank document. Returns the tab of
// the opener and the browsing context of the iframe.
async function openPopupIframe() {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_TOP_PAGE_HTTPS
  );
  let bc = await SpecialPowers.spawn(
    tab.linkedBrowser,
    [TEST_4TH_PARTY_PAGE_HTTPS],
    async src => {
      await content.wrappedJSObject.eval(`new Promise(resolve => {
        window.popup = window.open("");
        let doc = window.popup.document;
        doc.write('<iframe id="tp" src="${src}"></iframe>');
        doc.close();
        doc.getElementById("tp").onload = () => resolve();
      })`);
      return Cu.unwaiveXrays(
        content.wrappedJSObject.popup.document.getElementById("tp")
      ).browsingContext;
    }
  );
  is(
    bc.top.currentWindowGlobal.documentPrincipal.origin,
    TEST_DOMAIN_HTTPS.slice(0, -1),
    "The popup should inherit the principal of the opener"
  );
  return { tab, bc };
}

async function closePopup(aTab) {
  await SpecialPowers.spawn(aTab.linkedBrowser, [], () =>
    content.wrappedJSObject.popup.close()
  );
}

async function checkSubresourceCookies(aBrowsingContext, aDesc) {
  let [fetchCookie, xhrCookie] = await SpecialPowers.spawn(
    aBrowsingContext,
    [THIRD_PARTY_COOKIES_SJS],
    async url => {
      let fetchText = await content
        .fetch(url, { credentials: "include" })
        .then(r => r.text());
      let xhrText = await new content.Promise(resolve => {
        let xhr = new content.XMLHttpRequest();
        xhr.open("GET", url);
        xhr.withCredentials = true;
        xhr.onloadend = () => resolve(xhr.responseText);
        xhr.send();
      });
      return [fetchText, xhrText];
    }
  );
  is(
    fetchCookie,
    "cookie:foopy=partitioned",
    `${aDesc} should only send partitioned cookies for fetch`
  );
  is(
    xhrCookie,
    "cookie:foopy=partitioned",
    `${aDesc} should only send partitioned cookies for XHR`
  );
}

add_setup(async function () {
  await clearSiteTestData();
  registerCleanupFunction(clearSiteTestData);

  await SpecialPowers.pushPrefEnv({
    set: [
      ["network.cookie.cookieBehavior", BEHAVIOR_PARTITION_FOREIGN],
      ["dom.disable_open_during_load", false],
    ],
  });

  info("Set an unpartitioned cookie in a first-party tab.");
  let firstPartyTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_4TH_PARTY_PAGE_HTTPS
  );
  await setCookie(firstPartyTab.linkedBrowser.browsingContext, "unpartitioned");
  BrowserTestUtils.removeTab(firstPartyTab);

  info("Set a partitioned cookie in a third-party iframe.");
  let { tab, bc } = await openDirectIframe();
  await setCookie(bc, "partitioned");
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_direct_iframe() {
  let { tab, bc } = await openDirectIframe();

  is(
    await getDocumentCookie(bc),
    "foopy=partitioned",
    "The iframe document should see the partitioned cookie"
  );
  await checkSubresourceCookies(bc, "The iframe");

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_popup_iframe() {
  let { tab, bc } = await openPopupIframe();

  is(
    await getDocumentCookie(bc),
    "foopy=partitioned",
    "The popup iframe document should see the partitioned cookie"
  );
  await checkSubresourceCookies(bc, "The popup iframe");

  info("Set a cookie from a subresource of the popup iframe.");
  await setCookie(bc, "fromPopup");
  is(
    await getDocumentCookie(bc),
    "foopy=fromPopup",
    "The cookie should be set in the partitioned jar"
  );

  await closePopup(tab);
  BrowserTestUtils.removeTab(tab);

  let firstPartyTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    TEST_4TH_PARTY_PAGE_HTTPS
  );
  is(
    await getDocumentCookie(firstPartyTab.linkedBrowser.browsingContext),
    "foopy=unpartitioned",
    "The cookie shouldn't be set in the unpartitioned jar"
  );
  BrowserTestUtils.removeTab(firstPartyTab);
});
