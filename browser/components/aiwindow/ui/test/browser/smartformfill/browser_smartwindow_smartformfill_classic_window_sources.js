/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  SmartFormFillModel:
    "moz-src:///browser/components/aiwindow/models/SmartFormFillModel.sys.mjs",
});

const SMART_WINDOW_SOURCE_URL = "https://example.net/";
const SMART_WINDOW_COPY = "Smart Window copy";

describe("Smart Form Fill sources in a Classic Window", () => {
  const context = useClassicWindowForm();
  const sandbox = useSandbox();
  let engine;
  let win;

  beforeEach(() => {
    ({ engine, win } = context);
  });

  it("reads source tabs from Classic Windows only", async () => {
    const sourceTab = BrowserTestUtils.addTab(win.gBrowser, SOURCE_URL);
    await BrowserTestUtils.browserLoaded(
      sourceTab.linkedBrowser,
      false,
      SOURCE_URL
    );
    await openSmartWindowWithTab(SMART_WINDOW_SOURCE_URL);
    await SimpleTest.promiseFocus(win);

    const { requestDataBySchema } = await openAutocomplete(
      win,
      "#email",
      engine
    );

    const offeredUrls = getOfferedTabUrls(requestDataBySchema);
    Assert.ok(
      offeredUrls.includes(tokenize(SOURCE_URL)),
      "A Classic Window tab should be offered as a source"
    );
    Assert.ok(
      !offeredUrls.includes(tokenize(SMART_WINDOW_SOURCE_URL)),
      "A Smart Window tab should not be offered as a source"
    );
  });

  it("reads a source tab's text from Classic Windows only", async () => {
    const sourceTab = BrowserTestUtils.addTab(win.gBrowser, SOURCE_URL);
    await BrowserTestUtils.browserLoaded(
      sourceTab.linkedBrowser,
      false,
      SOURCE_URL
    );
    const smartWin = await openSmartWindowWithTab(SOURCE_URL);
    await SpecialPowers.spawn(
      smartWin.gBrowser.selectedBrowser,
      [SMART_WINDOW_COPY],
      text => {
        content.document.body.textContent = text;
      }
    );
    await SimpleTest.promiseFocus(win);
    const generateRequest = new Promise(resolve =>
      sandbox
        .stub(lazy.SmartFormFillModel, "generateFormValues")
        .callsFake(async request => {
          resolve(request);
          return {
            memories_used: [],
            tabs_used: [],
            fields: [],
            batches: { total: 1, failed: 0 },
          };
        })
    );
    const { item } = await openAutocomplete(win, "#email", engine, {
      selectedSourceUrl: SOURCE_URL,
    });

    EventUtils.synthesizeMouseAtCenter(item, {}, win);
    const {
      context: {
        relevantTabs: [source],
      },
    } = await generateRequest;

    Assert.ok(
      source.tabContent,
      "The Classic Window tab's text should be sent"
    );
    Assert.ok(
      !source.tabContent.includes(SMART_WINDOW_COPY),
      "The Smart Window copy of the page should not be read"
    );
  });

  it("offers a window's tabs as sources once it switches to Classic Window", async () => {
    const smartWin = await openSmartWindowWithTab(SMART_WINDOW_SOURCE_URL);
    await SimpleTest.promiseFocus(win);
    const { popup } = await openAutocomplete(win, "#email", engine);

    AIWindow.toggleAIWindow(smartWin, false);

    const { requestDataBySchema } = await waitForMetadataAndUpdatedRow(
      popup,
      engine,
      [RELEVANT_TABS_SCHEMA],
      null,
      []
    );
    Assert.ok(
      getOfferedTabUrls(requestDataBySchema).includes(
        tokenize(SMART_WINDOW_SOURCE_URL)
      ),
      "The switched window's tab should be offered as a source"
    );
  });

  describe("when switching to Smart Window doesn't open the sidebar", () => {
    usePrefs([["browser.smartwindow.sidebar.openByDefault", false]]);

    it("reads source tabs from Smart Windows once its own window switches to Smart Window", async () => {
      await openSmartWindowWithTab(SMART_WINDOW_SOURCE_URL);
      await SimpleTest.promiseFocus(win);
      const { popup } = await openAutocomplete(win, "#email", engine);

      AIWindow.toggleAIWindow(win, true);

      const { requestDataBySchema } = await waitForMetadataAndUpdatedRow(
        popup,
        engine,
        [RELEVANT_TABS_SCHEMA],
        null,
        []
      );
      Assert.ok(
        getOfferedTabUrls(requestDataBySchema).includes(
          tokenize(SMART_WINDOW_SOURCE_URL)
        ),
        "A Smart Window tab should be offered as a source"
      );
    });
  });
});

/**
 * Opens a Smart Window holding only a tab on a page, closed after the test.
 * Without its Smart Window page tab, switching it to Classic Window leaves its
 * tabs unchanged.
 *
 * @param {string} url Page to open in the Smart Window.
 * @returns {Promise<ChromeWindow>} The Smart Window.
 */
async function openSmartWindowWithTab(url) {
  const smartWin = await openAIWindow();
  onTestFinished(() => BrowserTestUtils.closeWindow(smartWin));
  const tabsChanged = waitForTabChange("TabClose", smartWin);
  await openOnlyTab(smartWin, url);
  await tabsChanged;
  return smartWin;
}

/**
 * @param {Map<string, object>} requestDataBySchema Captured request data.
 * @returns {Array<string>} The tokenized urls of the tabs offered as sources.
 */
function getOfferedTabUrls(requestDataBySchema) {
  return requestDataBySchema.get(RELEVANT_TABS_SCHEMA).tabs.map(tab => tab.url);
}

/**
 * @param {string} url
 * @returns {string} The url as the relevant-tabs request sends it.
 */
function tokenize(url) {
  return new UrlTokenizer().encodeToken(url, false);
}
