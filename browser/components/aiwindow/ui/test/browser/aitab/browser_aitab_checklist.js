/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);
const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { AITAB_PAGE_TYPES } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs"
);

const PAGE_SLUG = "checklist-test-page";
const PAGE_URL = `about:smartpage?page=${PAGE_SLUG}`;
const SET_CHECKED_EVENT = "AITab:SetChecklistItemChecked";
const FLIGHTS_ID = "f1a2b3c4";
const PASSPORT_ID = "d5e6f7a8";

describe("AITab checklists", () => {
  let context;

  beforeEach(async () => {
    context = await setupChecklistTest();
  });

  afterEach(async () => {
    await cleanupChecklistTest(context);
    context = null;
  });

  it("saves a check without adding a version", async () => {
    await storeChecklistPage();
    const tab = await openChecklistPage(context);

    const response = await setItemChecked(tab, PASSPORT_ID, true);

    Assert.deepEqual(response, { success: true }, "The check is saved");
    const page = await AITabStore.getBySlug(PAGE_SLUG);
    Assert.deepEqual(
      page.localState,
      { checklistItems: { [PASSPORT_ID]: { checked: true } } },
      "The check is stored by item id"
    );
    Assert.deepEqual(
      await AITabStore.getVersionsBySlug(PAGE_SLUG),
      [1],
      "A check is not a revision of the page"
    );
  });

  it("keeps every check when several are saved at once", async () => {
    await storeChecklistPage();
    const firstTab = await openChecklistPage(context);
    const secondTab = await openChecklistPage(context);
    const actors = [firstTab, secondTab].map(tab =>
      tab.linkedBrowser.browsingContext.currentWindowGlobal.getActor("AITab")
    );

    const responses = await Promise.all(
      [FLIGHTS_ID, PASSPORT_ID].map((itemId, i) =>
        actors[i].receiveMessage({
          name: SET_CHECKED_EVENT,
          data: { itemId, checked: true },
        })
      )
    );

    Assert.deepEqual(
      responses,
      [{ success: true }, { success: true }],
      "Both checks are saved"
    );
    Assert.deepEqual(
      (await AITabStore.getBySlug(PAGE_SLUG)).localState.checklistItems,
      { [FLIGHTS_ID]: { checked: true }, [PASSPORT_ID]: { checked: true } },
      "Neither check overwrites the other"
    );
  });

  it("refuses an item that is not on a checklist", async () => {
    await storeChecklistPage();
    const tab = await openChecklistPage(context);

    const response = await setItemChecked(tab, "not-an-item", true);

    Assert.equal(response.success, false, "The check is refused");
    Assert.equal(
      (await AITabStore.getBySlug(PAGE_SLUG)).localState,
      null,
      "Nothing is stored"
    );
  });

  it("refuses a checked value that is not a boolean", async () => {
    await storeChecklistPage();
    const tab = await openChecklistPage(context);

    const response = await setItemChecked(tab, PASSPORT_ID, "yes");

    Assert.equal(response.success, false, "The check is refused");
    Assert.equal(
      (await AITabStore.getBySlug(PAGE_SLUG)).localState,
      null,
      "Nothing is stored"
    );
  });

  it("saves checks on a page that cannot be revised", async () => {
    await storeChecklistPage(AITAB_PAGE_TYPES.RESEARCH);
    const tab = await openChecklistPage(context);

    const response = await setItemChecked(tab, PASSPORT_ID, true);

    Assert.deepEqual(response, { success: true }, "The check is saved");
  });

  it("shows saved checks beside the model's pre-checks", async () => {
    await storeChecklistPage();
    await AITabStore.updateLocalState(PAGE_SLUG, {
      checklistItems: { [FLIGHTS_ID]: { checked: false } },
    });

    const tab = await openChecklistPage(context);

    Assert.deepEqual(
      await getChecklistItems(tab),
      [
        {
          id: FLIGHTS_ID,
          text: "Book flights",
          checked: true,
          userChecked: false,
        },
        { id: PASSPORT_ID, text: "Renew passport" },
      ],
      "The user's uncheck of a pre-checked item sits beside the pre-check"
    );
  });

  it("restores clicked checkboxes after a reload", async () => {
    await storeChecklistPage();
    const tab = await openChecklistPage(context);

    await clickCheckbox(tab, "Book flights");
    await clickCheckbox(tab, "Renew passport");
    await TestUtils.waitForCondition(async () => {
      const { localState } = await AITabStore.getBySlug(PAGE_SLUG);
      return (
        localState?.checklistItems[FLIGHTS_ID]?.checked === false &&
        localState.checklistItems[PASSPORT_ID]?.checked === true
      );
    }, "Both clicks are saved");

    await BrowserTestUtils.reloadTab(tab);
    await waitForChecklistPage(tab);

    Assert.deepEqual(
      await getCheckboxStates(tab),
      { "Book flights": false, "Renew passport": true },
      "The reloaded page shows the user's choices over the pre-checks"
    );
  });

  it("unchecks the box again when the check cannot be saved", async () => {
    await storeChecklistPage();
    const tab = await openChecklistPage(context);
    await AITabStore.deleteBySlug(PAGE_SLUG);

    await SpecialPowers.spawn(
      tab.linkedBrowser,
      [SET_CHECKED_EVENT],
      async eventType => {
        const page = content.document.querySelector("aitab-page");
        const checkbox = await ContentTaskUtils.waitForCondition(
          () =>
            page.shadowRoot
              .querySelector("aitab-list")
              ?.shadowRoot?.querySelector(
                'moz-checkbox[label="Renew passport"]'
              ),
          "The checkbox renders"
        );
        await checkbox.wrappedJSObject.updateComplete;
        const input = checkbox.shadowRoot.querySelector("input");
        const response = ContentTaskUtils.waitForEvent(
          page,
          `${eventType}:Response`,
          false,
          null,
          true
        );

        input.click();
        Assert.ok(
          input.checked,
          "The box is checked while the save is pending"
        );

        const { detail } = await response;
        Assert.equal(detail.success, false, "The save fails");
        await ContentTaskUtils.waitForCondition(
          () => !input.checked,
          "The box returns to its last saved state"
        );
      }
    );
  });

  it("shows a check made in another tab when switching back", async () => {
    await storeChecklistPage();
    const firstTab = await openChecklistPage(context);
    const secondTab = await openChecklistPage(context);
    await setItemChecked(secondTab, PASSPORT_ID, true);

    await BrowserTestUtils.switchTab(context.win.gBrowser, firstTab);

    await SpecialPowers.spawn(
      firstTab.linkedBrowser,
      [PASSPORT_ID],
      async itemId => {
        const page = content.document.querySelector("aitab-page");
        await ContentTaskUtils.waitForCondition(
          () =>
            page.wrappedJSObject.page.children
              .find(child => child.id == "todo")
              .groups[0].items.find(item => item.id == itemId).userChecked,
          "The first tab refreshes with the check from the second"
        );
      }
    );
  });
});

/**
 * Prefs, sign-in and model mocks for a test, and the Smart Window it runs in.
 *
 * @returns {Promise<object>} State for cleanupChecklistTest.
 */
async function setupChecklistTest() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.smartwindow.aitab.enabled", true],
      ["browser.smartwindow.memories.generateFromConversation", false],
      ["browser.smartwindow.memories.generateFromHistory", false],
    ],
  });
  const context = {
    restoreSignIn: skipSignIn(),
    mockEngineManager: new MockEngineManager(),
    win: null,
  };
  context.win = await openAIWindow();
  return context;
}

/**
 * Undoes setupChecklistTest, and deletes the stored page.
 *
 * @param {object} context
 */
async function cleanupChecklistTest(context) {
  try {
    if (context.win && !context.win.closed) {
      await BrowserTestUtils.closeWindow(context.win);
    }
  } finally {
    await context.mockEngineManager.cleanupMocks();
    context.restoreSignIn();
    await AITabStore.deleteBySlug(PAGE_SLUG);
    await SpecialPowers.popPrefEnv();
  }
}

/**
 * Stores a page with a checklist, whose first item the model pre-checked, and
 * an informational list.
 *
 * @param {number} [pageType]
 */
function storeChecklistPage(pageType = AITAB_PAGE_TYPES.CHAT) {
  return AITabStore.create({
    convId: PAGE_SLUG,
    slug: PAGE_SLUG,
    title: "Trip prep",
    pageType,
    components: {
      surface: {
        components: [
          {
            id: "root",
            component: "Page",
            header: "hdr",
            children: ["todo", "notes"],
          },
          { id: "hdr", component: "Header", title: "Trip prep" },
          {
            id: "todo",
            component: "List",
            checklist: true,
            groups: [
              {
                items: [
                  { text: "Book flights", id: FLIGHTS_ID, checked: true },
                  { text: "Renew passport", id: PASSPORT_ID },
                ],
              },
            ],
          },
          {
            id: "notes",
            component: "List",
            groups: [{ items: [{ text: "Lisbon is hilly" }] }],
          },
        ],
        dataModel: {},
      },
    },
  });
}

/**
 * Opens the stored page in a new tab and waits until it has loaded its data.
 *
 * @param {object} context
 * @returns {Promise<MozTabbrowserTab>}
 */
async function openChecklistPage(context) {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    context.win.gBrowser,
    PAGE_URL
  );
  await waitForChecklistPage(tab);
  return tab;
}

/**
 * @param {MozTabbrowserTab} tab
 */
function waitForChecklistPage(tab) {
  return SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    await content.customElements.whenDefined("aitab-page");
    const page = content.document.querySelector("aitab-page");
    await ContentTaskUtils.waitForCondition(
      () => page.wrappedJSObject.status == "ready",
      "The page loads its data"
    );
  });
}

/**
 * Clicks a checklist item's checkbox as the user would.
 *
 * @param {MozTabbrowserTab} tab
 * @param {string} label
 */
function clickCheckbox(tab, label) {
  return SpecialPowers.spawn(tab.linkedBrowser, [label], async text => {
    const page = content.document.querySelector("aitab-page");
    const checkbox = await ContentTaskUtils.waitForCondition(
      () =>
        page.shadowRoot
          .querySelector("aitab-list")
          ?.shadowRoot?.querySelector(`moz-checkbox[label="${text}"]`),
      `The "${text}" checkbox renders`
    );
    await checkbox.wrappedJSObject.updateComplete;
    const input = checkbox.shadowRoot.querySelector("input");
    input.scrollIntoView({ block: "center" });
    ContentTaskUtils.getEventUtils(content).synthesizeMouseAtCenter(
      input,
      {},
      content
    );
  });
}

/**
 * @param {MozTabbrowserTab} tab
 * @returns {Promise<Record<string, boolean>>} Whether each rendered checkbox
 *   is checked, by label.
 */
function getCheckboxStates(tab) {
  return SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
    const page = content.document.querySelector("aitab-page");
    const checkboxes = await ContentTaskUtils.waitForCondition(() => {
      const found = page.shadowRoot
        .querySelector("aitab-list")
        ?.shadowRoot?.querySelectorAll("moz-checkbox");
      return found?.length && [...found];
    }, "The checkboxes render");
    await Promise.all(
      checkboxes.map(checkbox => checkbox.wrappedJSObject.updateComplete)
    );
    return Object.fromEntries(
      checkboxes.map(checkbox => [
        checkbox.getAttribute("label"),
        checkbox.shadowRoot.querySelector("input").checked,
      ])
    );
  });
}

/**
 * Asks the parent to save a check, as the page does for its other requests.
 *
 * @param {MozTabbrowserTab} tab
 * @param {string} itemId
 * @param {*} checked
 * @returns {Promise<object>} The parent's response.
 */
function setItemChecked(tab, itemId, checked) {
  return SpecialPowers.spawn(
    tab.linkedBrowser,
    [SET_CHECKED_EVENT, itemId, checked],
    async (eventType, id, value) => {
      const page = content.document.querySelector("aitab-page");
      const response = new Promise(resolve =>
        page.addEventListener(
          `${eventType}:Response`,
          event => resolve(JSON.parse(JSON.stringify(event.detail))),
          { once: true }
        )
      );
      page.dispatchEvent(
        new content.CustomEvent(eventType, {
          bubbles: true,
          detail: Cu.cloneInto({ itemId: id, checked: value }, content),
        })
      );
      return response;
    }
  );
}

/**
 * @param {MozTabbrowserTab} tab
 * @returns {Promise<object[]>} The checklist items the page was handed.
 */
function getChecklistItems(tab) {
  return SpecialPowers.spawn(tab.linkedBrowser, [], () => {
    const { children } =
      content.document.querySelector("aitab-page").wrappedJSObject.page;
    const list = children.find(child => child.id == "todo");
    return JSON.parse(JSON.stringify(list.groups[0].items));
  });
}
