"use strict";

/* import-globals-from head_siteContainer.js */
loadTestSubscript("head_siteContainer.js");

const SJS = "siteContainer_redirect.sjs";

function clickLink(tab, href) {
  return SpecialPowers.spawn(tab.linkedBrowser, [href], url => {
    let a = content.document.createElement("a");
    a.href = url;
    a.referrerPolicy = "unsafe-url";
    content.document.body.appendChild(a);
    a.click();
  });
}

async function recordedReferers(labels) {
  return fetch(`${BASE_COM}${SJS}?referers=${labels}`).then(r => r.json());
}

function documentReferrer(tab) {
  return SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    return content.document.referrer;
  });
}

add_task(async function test_referrer_kept_without_switch() {
  let tab = await openTabIn(OTHER_CONTAINER);
  let url = `${BASE_NET}${SJS}?record=SAME`;
  let loaded = BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);
  await clickLink(tab, url);
  await loaded;

  let referers = await recordedReferers("SAME");
  is(referers.SAME, URL_COM, "Referer is sent without a container switch");
  is(await documentReferrer(tab), URL_COM, "document.referrer is set");

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_referrer_dropped_on_switch() {
  let tab = await openTabIn(OTHER_CONTAINER);
  let url = `${BASE_ORG}${SJS}?record=DIRECT`;
  let retargeted = BrowserTestUtils.waitForNewTab(gBrowser, url, true);
  await clickLink(tab, url);
  retargeted = await retargeted;
  await assertContainer(retargeted, BOUND_CONTAINER, "Switched link");

  let referers = await recordedReferers("DIRECT");
  is(referers.DIRECT, "", "No Referer is sent into the other container");
  is(await documentReferrer(retargeted), "", "document.referrer is empty");

  BrowserTestUtils.removeTab(retargeted);
  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_referrer_dropped_on_switching_redirect() {
  let tab = await openTabIn(OTHER_CONTAINER);
  let target = `${BASE_ORG}${SJS}?record=REDIRECTED`;
  let url = `${BASE_COM}${SJS}?record=HOP&to=${encodeURIComponent(target)}`;
  let retargeted = BrowserTestUtils.waitForNewTab(gBrowser, target, true);
  await clickLink(tab, url);
  retargeted = await retargeted;
  await assertContainer(retargeted, BOUND_CONTAINER, "Switching redirect");

  let referers = await recordedReferers("HOP,REDIRECTED");
  is(referers.HOP, URL_COM, "The hop in the original container got a Referer");
  is(
    referers.REDIRECTED,
    "",
    "No Referer is sent once the redirect switched container"
  );
  is(await documentReferrer(retargeted), "", "document.referrer is empty");

  BrowserTestUtils.removeTab(retargeted);
  BrowserTestUtils.removeTab(tab);
});
