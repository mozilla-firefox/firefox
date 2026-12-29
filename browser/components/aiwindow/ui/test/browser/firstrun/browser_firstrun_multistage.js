/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Multi-stage onboarding", () => {
  let openLinkIn;
  let explainerOpened;

  usePrefs([
    ["browser.smartwindow.firstrun.singlePageWithAutoModel", false],
    ["browser.smartwindow.firstrun.autoAdvanceMS", 0],
    ["browser.smartwindow.firstrun.modelChoice", ""],
    ["browser.smartwindow.firstrun.hasCompleted", false],
    ["browser.smartwindow.isDefaultWindow", false],
  ]);

  const sandbox = useSandbox();

  beforeEach(() => {
    const { promise, resolve } = Promise.withResolvers();
    explainerOpened = promise;
    openLinkIn = sandbox.stub(window, "openLinkIn").callsFake(() => {
      resolve();
      return null;
    });
  });

  useTelemetry();

  describe("in Europe", () => {
    useHomeRegion("DE");

    it("promotes and preselects Mistral in Europe", async () => {
      const tab = await openFirstrunPage();
      const doc = tab.linkedBrowser.contentDocument;

      await waitForChange(
        doc.documentElement,
        () => doc.querySelector(".screen.AI_WINDOW_CHOOSE_MODEL"),
        "The model choice screen is shown"
      );

      const firstItem = doc.querySelectorAll(".select-item")[0];
      Assert.ok(firstItem, "First model card exists");

      await waitForChange(
        firstItem,
        () => firstItem.querySelector(".flair"),
        "The first model card gets its flair"
      );
      Assert.ok(
        firstItem.querySelector(".flair"),
        "First card has the Recommended flair badge"
      );

      const radio = firstItem.querySelector(".input");
      await waitForAttribute(
        firstItem,
        "class",
        () => firstItem.classList.contains("selected") && radio.checked,
        "First (Mistral) card is preselected by default"
      );
      Assert.ok(radio.checked, "First card is the default selection");

      Assert.equal(
        Services.prefs.getStringPref(
          "browser.smartwindow.firstrun.modelChoice",
          ""
        ),
        "3",
        "Promoted Mistral model is committed as the default choice"
      );
    });
  });

  describe("outside Europe", () => {
    // "US" is outside the EEA, so there should be no promoted treatment.
    useHomeRegion("US");

    it("doesn't promote or preselect a model outside Europe", async () => {
      const tab = await openFirstrunPage();
      const doc = tab.linkedBrowser.contentDocument;

      await waitForChange(
        doc.documentElement,
        () => doc.querySelector(".screen.AI_WINDOW_CHOOSE_MODEL"),
        "The model choice screen is shown"
      );

      const items = [...doc.querySelectorAll(".select-item")];
      Assert.ok(items.length, "Model cards exist");
      Assert.ok(
        !items.some(item => item.querySelector(".flair")),
        "No Recommended badge is shown outside Europe"
      );
      Assert.ok(
        !items.some(item => item.querySelector(".input").checked),
        "No model is preselected outside Europe"
      );

      Assert.equal(
        Services.prefs.getStringPref(
          "browser.smartwindow.firstrun.modelChoice",
          ""
        ),
        "",
        "No default model is committed outside Europe"
      );
    });
  });

  describe("with the default auto-advance", () => {
    let prefsPushed = false;

    // The default auto-advance keeps the intro up long enough to be seen. The
    // other tests reach the model choice screen through the intro advancing.
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({
        clear: [["browser.smartwindow.firstrun.autoAdvanceMS"]],
      });
      prefsPushed = true;
    });

    afterEach(async () => {
      if (prefsPushed) {
        prefsPushed = false;
        await SpecialPowers.popPrefEnv();
      }
    });

    it("starts on the intro screen", async () => {
      const tab = await openFirstrunPage();
      const doc = tab.linkedBrowser.contentDocument;

      await waitForChange(
        doc.documentElement,
        () => doc.querySelector(".screen.AI_WINDOW_INTRO"),
        "The intro screen is shown"
      );

      Assert.ok(
        doc.querySelector(".screen.AI_WINDOW_INTRO"),
        "The intro screen with class 'screen AI_WINDOW_INTRO' should be present"
      );
    });
  });

  it("records each screen's choices in telemetry", async () => {
    const tab = await openFirstrunPage();

    await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
      const root = content.document.documentElement;

      await ContentTaskUtils.waitForMutationCondition(
        root,
        { childList: true, subtree: true, attributes: true },
        () =>
          content.document.querySelector(
            ".screen.AI_WINDOW_CHOOSE_MODEL .select-item:has(input[value='model_2'])"
          )
      );
      const model2Box = content.document.querySelector(
        ".screen.AI_WINDOW_CHOOSE_MODEL .select-item:has(input[value='model_2'])"
      );
      const nextButton = content.document.querySelector(
        ".action-buttons > button"
      );

      Assert.ok(model2Box, "Model 2 box exists");
      Assert.ok(nextButton, "Next button exists");

      EventUtils.synthesizeMouseAtCenter(model2Box, {}, content);
      EventUtils.synthesizeMouseAtCenter(nextButton, {}, content);

      await ContentTaskUtils.waitForMutationCondition(
        root,
        { childList: true, subtree: true, attributes: true },
        () =>
          content.document.querySelector(
            ".screen.AI_WINDOW_MEMORIES #additional_button"
          )
      );
      const memoriesNextButton = content.document.querySelector(
        ".screen.AI_WINDOW_MEMORIES #additional_button"
      );
      Assert.ok(memoriesNextButton, "Next button exists on memories screen");

      EventUtils.synthesizeMouseAtCenter(memoriesNextButton, {}, content);

      await ContentTaskUtils.waitForMutationCondition(
        root,
        { childList: true, subtree: true, attributes: true },
        () =>
          content.document.querySelector(
            ".screen.AI_WINDOW_SET_DEFAULT #additional_button"
          )
      );
      const letsGoButton = content.document.querySelector(
        ".screen.AI_WINDOW_SET_DEFAULT #additional_button"
      );
      Assert.ok(letsGoButton, "Let's go button exists on set default screen");

      EventUtils.synthesizeMouseAtCenter(letsGoButton, {}, content);
    });

    await explainerOpened;

    const impressionEvents =
      Glean.smartWindow.onboardingScreenImpression.testGetValue();
    Assert.equal(
      impressionEvents?.length,
      4,
      "Four screen impression events were recorded"
    );
    Assert.ok(
      impressionEvents[0].extra.message_id.includes("AI_WINDOW_INTRO"),
      "First impression is for AI_WINDOW_INTRO"
    );
    Assert.ok(
      impressionEvents[1].extra.message_id.includes("AI_WINDOW_CHOOSE_MODEL"),
      "Second impression is for AI_WINDOW_CHOOSE_MODEL"
    );
    Assert.ok(
      impressionEvents[2].extra.message_id.includes("AI_WINDOW_MEMORIES"),
      "Third impression is for AI_WINDOW_MEMORIES"
    );
    Assert.ok(
      impressionEvents[3].extra.message_id.includes("AI_WINDOW_SET_DEFAULT"),
      "Fourth impression is for AI_WINDOW_SET_DEFAULT"
    );

    const modelSelectedEvents =
      Glean.smartWindow.onboardingModelSelected.testGetValue();
    Assert.equal(
      modelSelectedEvents?.length,
      1,
      "One model selected event was recorded"
    );
    Assert.equal(
      modelSelectedEvents[0].extra.model,
      "2",
      "Model selected event records 2 for model 2"
    );

    const modelNavigateEvents =
      Glean.smartWindow.onboardingModelNavigate.testGetValue();
    Assert.equal(
      modelNavigateEvents?.length,
      1,
      "One model navigate event was recorded"
    );
    Assert.equal(
      modelNavigateEvents[0].extra.model,
      "2",
      "Model navigate event records 2 for model 2"
    );

    const memoriesNavigateEvents =
      Glean.smartWindow.onboardingMemoriesNavigate.testGetValue();
    Assert.equal(
      memoriesNavigateEvents?.length,
      1,
      "One memories navigate event was recorded"
    );
    Assert.equal(
      memoriesNavigateEvents[0].extra.source,
      "memories-chats,memories-browsing",
      "Memories navigate event records both default-checked checkbox ids"
    );

    const memoriesSettingsEvents =
      Glean.smartWindow.onboardingMemoriesSettings.testGetValue();
    Assert.equal(
      memoriesSettingsEvents?.length,
      1,
      "One memories settings event was recorded"
    );
    Assert.equal(
      memoriesSettingsEvents[0].extra.source,
      "memories-chats,memories-browsing",
      "Memories settings event records both default-checked checkbox ids"
    );

    const setdefaultNavigateEvents =
      Glean.smartWindow.onboardingSetdefaultNavigate.testGetValue();
    Assert.equal(
      setdefaultNavigateEvents?.length,
      1,
      "One set default navigate event was recorded"
    );
    Assert.equal(
      setdefaultNavigateEvents[0].extra.source,
      "set-default-window",
      "Set default navigate event records the default-checked checkbox id"
    );

    const setdefaultSettingsEvents =
      Glean.smartWindow.onboardingSetdefaultSettings.testGetValue();
    Assert.equal(
      setdefaultSettingsEvents?.length,
      1,
      "One set default settings event was recorded"
    );
    Assert.equal(
      setdefaultSettingsEvents[0].extra.source,
      "set-default-window",
      "Set default settings event records the default-checked checkbox id"
    );

    const completeEvents = Glean.smartWindow.onboardingComplete.testGetValue();
    Assert.equal(
      completeEvents?.length,
      1,
      "One onboarding complete event was recorded"
    );
    Assert.equal(
      completeEvents[0].extra.model,
      "2",
      "Onboarding complete event records the final selected model"
    );
    Assert.equal(
      completeEvents[0].extra.memory_source,
      "memories-chats,memories-browsing",
      "Onboarding complete event records the final memories selection"
    );
    Assert.equal(
      completeEvents[0].extra.setdefault_source,
      "set-default-window",
      "Onboarding complete event records the final set default selection"
    );
  });

  describe("with memories on", () => {
    usePrefs([
      ["browser.smartwindow.memories.generateFromHistory", true],
      ["browser.smartwindow.memories.generateFromConversation", true],
    ]);

    it("records deselected choices as empty sources", async () => {
      const tab = await openFirstrunPage();

      await SpecialPowers.spawn(tab.linkedBrowser, [], async () => {
        const root = content.document.documentElement;

        await ContentTaskUtils.waitForMutationCondition(
          root,
          { childList: true, subtree: true, attributes: true },
          () =>
            content.document.querySelector(
              ".screen.AI_WINDOW_CHOOSE_MODEL .select-item:has(input[value='model_2'])"
            )
        );
        const model2Box = content.document.querySelector(
          ".screen.AI_WINDOW_CHOOSE_MODEL .select-item:has(input[value='model_2'])"
        );
        const nextButton = content.document.querySelector(
          ".action-buttons > button"
        );

        Assert.ok(model2Box, "Model 2 box exists");
        Assert.ok(nextButton, "Next button exists");

        EventUtils.synthesizeMouseAtCenter(model2Box, {}, content);
        EventUtils.synthesizeMouseAtCenter(nextButton, {}, content);

        await ContentTaskUtils.waitForMutationCondition(
          root,
          { childList: true, subtree: true, attributes: true },
          () =>
            content.document.querySelector(
              ".screen.AI_WINDOW_MEMORIES #memories-browsing"
            )
        );

        // Uncheck both default-checked memories checkboxes.
        const memoriesChats = content.document.getElementById("memories-chats");
        const memoriesBrowsing =
          content.document.getElementById("memories-browsing");
        Assert.ok(memoriesChats, "Memories chats checkbox exists");
        Assert.ok(memoriesBrowsing, "Memories browsing checkbox exists");

        const screen = memoriesChats.closest(".screen");
        const footerShows = id =>
          screen.querySelector("#multi-stage-multi-select-footer-label")
            ?.dataset.l10nId === id;
        const options = { childList: true, attributes: true, subtree: true };
        // The MultiSelect component applies its default-checked state in a mount
        // effect, so wait for both checkboxes to be checked before clicking to
        // uncheck them, otherwise the click can be undone by the initial state.
        await ContentTaskUtils.waitForMutationCondition(
          root,
          options,
          () =>
            !screen.closest(".transition-in") &&
            footerShows("aiwindow-firstrun-memories-update-settings") &&
            memoriesChats.checked &&
            memoriesBrowsing.checked
        );

        EventUtils.synthesizeMouseAtCenter(memoriesChats, {}, content);
        Assert.ok(
          !memoriesChats.checked,
          "Memories chats checkbox is unchecked"
        );
        EventUtils.synthesizeMouseAtCenter(memoriesBrowsing, {}, content);
        await ContentTaskUtils.waitForMutationCondition(screen, options, () =>
          footerShows("aiwindow-firstrun-memories-no-create")
        );
        Assert.ok(
          !memoriesBrowsing.checked,
          "Memories browsing checkbox is unchecked"
        );

        const memoriesNextButton =
          content.document.getElementById("additional_button");
        Assert.ok(memoriesNextButton, "Next button exists on memories screen");
        EventUtils.synthesizeMouseAtCenter(memoriesNextButton, {}, content);

        // Uncheck the default-checked set default checkbox.
        await ContentTaskUtils.waitForMutationCondition(
          root,
          { childList: true, subtree: true, attributes: true },
          () =>
            content.document.querySelector(
              ".screen.AI_WINDOW_SET_DEFAULT #set-default-window"
            )
        );
        const setDefault = content.document.querySelector(
          ".screen.AI_WINDOW_SET_DEFAULT #set-default-window"
        );
        Assert.ok(setDefault, "Set default checkbox exists");
        await ContentTaskUtils.waitForCondition(
          () => setDefault.checked,
          "Set default checkbox is checked by default"
        );
        setDefault.click();
        Assert.ok(!setDefault.checked, "Set default checkbox is unchecked");

        const letsGoButton = content.document.querySelector(
          ".screen.AI_WINDOW_SET_DEFAULT #additional_button"
        );
        Assert.ok(letsGoButton, "Let's go button exists on set default screen");
        EventUtils.synthesizeMouseAtCenter(letsGoButton, {}, content);
      });

      await explainerOpened;

      const memoriesNavigateEvents =
        Glean.smartWindow.onboardingMemoriesNavigate.testGetValue();
      Assert.equal(
        memoriesNavigateEvents?.length,
        1,
        "One memories navigate event was recorded"
      );
      Assert.equal(
        memoriesNavigateEvents[0].extra.source,
        "",
        "Memories navigate event records an empty source when all are deselected"
      );

      const memoriesSettingsEvents =
        Glean.smartWindow.onboardingMemoriesSettings.testGetValue();
      Assert.equal(
        memoriesSettingsEvents[0].extra.source,
        "",
        "Memories settings event records an empty source when all are deselected"
      );

      const setdefaultNavigateEvents =
        Glean.smartWindow.onboardingSetdefaultNavigate.testGetValue();
      Assert.equal(
        setdefaultNavigateEvents?.length,
        1,
        "One set default navigate event was recorded"
      );
      Assert.equal(
        setdefaultNavigateEvents[0].extra.source,
        "",
        "Set default navigate event records an empty source when deselected"
      );

      const setdefaultSettingsEvents =
        Glean.smartWindow.onboardingSetdefaultSettings.testGetValue();
      Assert.equal(
        setdefaultSettingsEvents[0].extra.source,
        "",
        "Set default settings event records an empty source when deselected"
      );

      const completeEvents =
        Glean.smartWindow.onboardingComplete.testGetValue();
      Assert.equal(
        completeEvents?.length,
        1,
        "One onboarding complete event was recorded"
      );
      Assert.equal(
        completeEvents[0].extra.memory_source,
        "",
        "Onboarding complete event records an empty memories selection"
      );
      Assert.equal(
        completeEvents[0].extra.setdefault_source,
        "",
        "Onboarding complete event records an empty set default selection"
      );
    });
  });

  describe("with hidden screens", () => {
    describe("with set default hidden", () => {
      usePrefs([
        [
          "browser.smartwindow.firstrun.hiddenOnboardingScreenIds",
          "AI_WINDOW_SET_DEFAULT",
        ],
      ]);

      it("finishes on the memories screen when set default is hidden", async () => {
        const tab = await openFirstrunPage();
        const browser = tab.linkedBrowser;
        const doc = browser.contentDocument;
        const root = doc.documentElement;
        const pageWindow = browser.contentWindow;

        const modelBox = await waitForChange(
          root,
          () =>
            doc.querySelector(".screen.AI_WINDOW_CHOOSE_MODEL .select-item"),
          "A model card is shown"
        );
        const nextButton = doc.querySelector(".action-buttons > button");
        EventUtils.synthesizeMouseAtCenter(modelBox, {}, pageWindow);
        EventUtils.synthesizeMouseAtCenter(nextButton, {}, pageWindow);

        // Memories is now the terminal screen, so its advance button finishes
        // onboarding instead of navigating to the hidden set default screen.
        const finishButton = await waitForChange(
          root,
          () =>
            doc.querySelector(".screen.AI_WINDOW_MEMORIES #additional_button"),
          "The memories screen's advance button is shown"
        );
        Assert.ok(finishButton, "Advance button exists on the memories screen");
        EventUtils.synthesizeMouseAtCenter(finishButton, {}, pageWindow);

        await explainerOpened;
        Assert.ok(
          Services.prefs.getBoolPref(
            "browser.smartwindow.firstrun.hasCompleted"
          ),
          "First run is marked complete by the relabeled memories button"
        );

        const impressionEvents =
          Glean.smartWindow.onboardingScreenImpression.testGetValue();
        Assert.equal(
          impressionEvents?.length,
          3,
          "Only three screens are shown when the set default screen is hidden"
        );
        Assert.ok(
          !impressionEvents.some(event =>
            event.extra.message_id.includes("AI_WINDOW_SET_DEFAULT")
          ),
          "The hidden set default screen is never shown"
        );
      });
    });

    describe("with model choice and memories hidden", () => {
      usePrefs([
        [
          "browser.smartwindow.firstrun.hiddenOnboardingScreenIds",
          "AI_WINDOW_CHOOSE_MODEL,AI_WINDOW_MEMORIES",
        ],
      ]);

      it("still shows the non-removable screens", async () => {
        const tab = await openFirstrunPage();
        const browser = tab.linkedBrowser;
        const doc = browser.contentDocument;
        const root = doc.documentElement;
        const pageWindow = browser.contentWindow;

        // The model choice screen is non-removable, so it renders despite being
        // listed in hiddenOnboardingScreenIds.
        const modelBox = await waitForChange(
          root,
          () =>
            doc.querySelector(".screen.AI_WINDOW_CHOOSE_MODEL .select-item"),
          "A model card is shown"
        );
        Assert.ok(
          doc.querySelector(".screen.AI_WINDOW_CHOOSE_MODEL"),
          "The non-removable model choice screen is shown"
        );

        const nextButton = doc.querySelector(".action-buttons > button");
        EventUtils.synthesizeMouseAtCenter(modelBox, {}, pageWindow);
        EventUtils.synthesizeMouseAtCenter(nextButton, {}, pageWindow);

        // The memories screen is non-removable too, so navigation reaches it.
        await waitForChange(
          root,
          () => doc.querySelector(".screen.AI_WINDOW_MEMORIES"),
          "The memories screen is shown"
        );
        Assert.ok(
          doc.querySelector(".screen.AI_WINDOW_MEMORIES"),
          "The non-removable memories screen is shown"
        );
      });
    });
  });

  describe("when launched in a Smart Window", () => {
    useSkipSignIn();

    afterEach(() => {
      AIWindow.toggleAIWindow(window, false);
    });

    describe("with the explainer URL set", () => {
      const explainerURL = "https://example.com/";

      usePrefs([["browser.smartwindow.firstrun.explainerURL", explainerURL]]);

      it("opens the explainer page in a tab when finished", async () => {
        const tab = await useTabs().open("about:blank");

        const firstrunLoaded = BrowserTestUtils.browserLoaded(
          tab.linkedBrowser,
          false,
          FIRSTRUN_URL
        );
        await AIWindow.launchWindow(tab.linkedBrowser, false, "other", {
          where: "current",
        });
        await firstrunLoaded;

        const browser = tab.linkedBrowser;
        const doc = browser.contentDocument;
        const root = doc.documentElement;
        const pageWindow = browser.contentWindow;

        const model1Box = await waitForChange(
          root,
          () =>
            doc.querySelector(".screen.AI_WINDOW_CHOOSE_MODEL .select-item"),
          "A model card is shown"
        );
        const nextButton = doc.querySelector(".action-buttons > button");

        Assert.ok(model1Box, "Model 1 box exists");
        Assert.ok(nextButton, "Next button exists");

        EventUtils.synthesizeMouseAtCenter(model1Box, {}, pageWindow);
        EventUtils.synthesizeMouseAtCenter(nextButton, {}, pageWindow);

        const memoriesNextButton = await waitForChange(
          root,
          () =>
            doc.querySelector(".screen.AI_WINDOW_MEMORIES #additional_button"),
          "The memories screen's next button is shown"
        );
        Assert.ok(memoriesNextButton, "Next button exists on memories screen");

        EventUtils.synthesizeMouseAtCenter(memoriesNextButton, {}, pageWindow);

        const letsGoButton = await waitForChange(
          root,
          () =>
            doc.querySelector(
              ".screen.AI_WINDOW_SET_DEFAULT #additional_button"
            ),
          "The set default screen's let's go button is shown"
        );
        Assert.ok(letsGoButton, "Let's go button exists on set default screen");

        EventUtils.synthesizeMouseAtCenter(letsGoButton, {}, pageWindow);

        await explainerOpened;
        const [url, where] = openLinkIn.firstCall.args;
        Assert.ok(
          url.includes(explainerURL),
          "openLinkIn function was called with the explainer URL"
        );
        Assert.equal(where, "tab", "openLinkIn function opened in a tab");
      });
    });
  });
});
