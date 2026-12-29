/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AIStorage } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ai/AIStorage.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { AITAB_PAGE_TYPES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs"
);

const HOST = "hotels-in-lisbon";
const RESEARCH_HOST = "lisbon-research";

function surfaceWithTitle(title) {
  return {
    components: [
      { id: "root", component: "Page", header: "hdr", children: ["lead"] },
      { id: "hdr", component: "Header", title },
      {
        id: "lead",
        component: "TextBlock",
        lead: "Budget Central Hostel is $72 / night.",
      },
    ],
    dataModel: {},
  };
}

async function storePage(
  title,
  isEdit,
  { host = HOST, pageType = undefined } = {}
) {
  const page = { convId: "conv-aitab", slug: host, title, pageType };
  await (isEdit ? AITabStore.edit(page) : AITabStore.create(page));
  await AIStorage.put(
    host,
    "/index.aitab",
    JSON.stringify({
      title,
      components: { metadata: {}, surface: surfaceWithTitle(title) },
    }),
    "application/vnd.mozilla.aitab+json"
  );
}

function readPage(browser, expectedTitle) {
  return SpecialPowers.spawn(browser, [expectedTitle], async title => {
    await content.customElements.whenDefined("aitab-page");
    const page = content.document.querySelector("aitab-page");
    await page.wrappedJSObject.updateComplete;
    const root = page.shadowRoot;
    const findHeader = () => root.querySelector("aitab-header");
    await ContentTaskUtils.waitForMutationCondition(
      root,
      { childList: true, subtree: true },
      findHeader
    );
    const header = findHeader();
    const headerJS = header.wrappedJSObject;
    await headerJS.updateComplete;
    await ContentTaskUtils.waitForMutationCondition(
      header.shadowRoot,
      { childList: true, characterData: true, subtree: true },
      () =>
        headerJS.title === title &&
        header.shadowRoot.querySelector("h1")?.textContent === title
    );
    Assert.equal(
      page.wrappedJSObject.status,
      "ready",
      "The AITab page is ready"
    );
    return {
      hasL10n: !!content.document.l10n,
      title: content.document.title,
      createdAt: headerJS.createdAt,
      editable: headerJS.editable,
      lead: root.querySelector("aitab-text-block")?.wrappedJSObject.heading,
    };
  });
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["network.ai-scheme.enabled", true]],
  });

  registerCleanupFunction(async () => {
    await AITabStore.destroyDatabase();
    for (const host of [HOST, RESEARCH_HOST]) {
      await new Promise(resolve =>
        Services.clearData.deleteDataFromPrincipal(
          Services.scriptSecurityManager.createContentPrincipal(
            Services.io.newURI(`ai://${host}`),
            {}
          ),
          false,
          Ci.nsIClearDataService.CLEAR_DOM_QUOTA,
          resolve
        )
      );
    }
  });
});

add_task(async function test_aitab_document_is_rendered() {
  await storePage("Hotels in Lisbon", false);

  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    `ai://${HOST}/`
  );
  let otherTab;
  try {
    const rendered = await readPage(tab.linkedBrowser, "Hotels in Lisbon");

    Assert.ok(rendered.hasL10n, "The AITab document is localized");
    Assert.equal(rendered.title, "Hotels in Lisbon");
    Assert.equal(rendered.lead, "Budget Central Hostel is $72 / night.");
    Assert.ok(rendered.createdAt, "The parent provides the creation date");
    Assert.ok(rendered.editable, "A chat page can be revised");

    // A modification made while another tab is selected shows up when the
    // page is selected again.
    otherTab = await BrowserTestUtils.openNewForegroundTab(gBrowser);
    await storePage("Hotels in Porto", true);
    await BrowserTestUtils.switchTab(gBrowser, tab);
    const refreshed = await readPage(tab.linkedBrowser, "Hotels in Porto");
    Assert.equal(refreshed.title, "Hotels in Porto");
  } finally {
    if (otherTab) {
      BrowserTestUtils.removeTab(otherTab);
    }
    BrowserTestUtils.removeTab(tab);
  }
});

add_task(async function test_aitab_document_of_non_editable_page() {
  await storePage("Lisbon research", false, {
    host: RESEARCH_HOST,
    pageType: AITAB_PAGE_TYPES.RESEARCH,
  });

  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    `ai://${RESEARCH_HOST}/`
  );
  try {
    const rendered = await readPage(tab.linkedBrowser, "Lisbon research");
    Assert.ok(!rendered.editable, "A research page cannot be revised");
  } finally {
    BrowserTestUtils.removeTab(tab);
  }
});
