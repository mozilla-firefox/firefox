/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

const { topChromeWindow } = window.browsingContext;

const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);
const lazy = XPCOMUtils.declareLazy({
  AboutWelcomeParent: "resource:///actors/AboutWelcomeParent.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  getModelIconSrc: "chrome://browser/content/aiwindow/modules/ModelIcons.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  Region: "resource://gre/modules/Region.sys.mjs",
});
const MODEL_PREF = "browser.smartwindow.firstrun.modelChoice";
const AUTO_ADVANCE_PREF = "browser.smartwindow.firstrun.autoAdvanceMS";
const FIRST_RUN_COMPLETE_PREF = "browser.smartwindow.firstrun.hasCompleted";
const EXPLAINER_PAGE_PREF = "browser.smartwindow.firstrun.explainerURL";
const EXPLAINER_PAGE_DEFAULT_URL =
  "http://www.firefox.com/smart-window/?v=product";
const MEMORIES_FROM_CONVERSATION_PREF =
  "browser.smartwindow.memories.generateFromConversation";
const MEMORIES_FROM_HISTORY_PREF =
  "browser.smartwindow.memories.generateFromHistory";
const IS_DEFAULT_WINDOW_PREF = "browser.smartwindow.isDefaultWindow";
const MEMORIES_CHATS_CHECKBOX_ID = "memories-chats";
const MEMORIES_BROWSING_CHECKBOX_ID = "memories-browsing";
const SET_DEFAULT_CHECKBOX_ID = "set-default-window";
// Set by the Smart Window about:welcome screen, which already welcomed the user.
const SKIP_INTRO_PREF = "messaging-system-action.smartwindow.skipFirstRunIntro";
// Screens that must always be shown during first run and cannot be hidden via
// the hiddenOnboardingScreenIds Nimbus variable.
const NON_REMOVABLE_SCREEN_IDS = new Set([
  "AI_WINDOW_CHOOSE_MODEL",
  "AI_WINDOW_MEMORIES",
]);
const {
  AUTO_MODEL_CHOICE_ID,
  getAllModelsData,
  getModelDisplayOrder,
  isAutoModelEnabled,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs"
);

const autoAdvanceMS = Services.prefs.getIntPref(AUTO_ADVANCE_PREF);
const PROMOTED_BRAND_NAME = "Mistral";

/**
 * Model card content is keyed by the model's labelId.
 * Full l10n IDs are inlined so they stay greppable in the codebase.
 * Card display order comes from getModelDisplayOrder().
 */
const MODEL_CARDS = {
  1: {
    label: "aiwindow-firstrun-model-fast-label-v2",
    body: "aiwindow-firstrun-model-fast-body-v2",
  },
  2: {
    label: "aiwindow-firstrun-model-flexible-label",
    body: "aiwindow-firstrun-model-flexible-body",
  },
  3: {
    label: "aiwindow-firstrun-model-personal-label-v2",
    body: "aiwindow-firstrun-model-personal-body-v2",
  },
};

// EEA member regions (EU27 + Iceland, Liechtenstein, Norway), matched against
// Region.home to gate the promoted Mistral onboarding treatment.
const EEA_REGIONS = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
  "IS",
  "LI",
  "NO",
]);

/**
 * Whether the user is in a region eligible for the promoted Mistral treatment.
 * Region.home derives from the browser.search.region pref, which QA and tests
 * can set to an EEA code to exercise this path.
 *
 * @returns {boolean}
 */
function isEuropePromotionRegion() {
  return (
    EEA_REGIONS.has(lazy.Region.home) || EEA_REGIONS.has(lazy.Region.current)
  );
}

function getPromotedChoiceId(modelData) {
  if (!isEuropePromotionRegion()) {
    return null;
  }
  return (
    getModelDisplayOrder().find(
      id => (modelData[id] ?? {}).brandName === PROMOTED_BRAND_NAME
    ) ?? null
  );
}

function buildModelCards(modelData, promotedChoiceId) {
  const choiceIds = getModelDisplayOrder().filter(id => id in MODEL_CARDS);
  return choiceIds.map(choiceId => {
    const model = modelData[choiceId] ?? {};
    const cardContent = MODEL_CARDS[choiceId] ?? {};
    const card = {
      id: `model_${choiceId}`,
      flair:
        choiceId === promotedChoiceId
          ? { text: { string_id: "aiwindow-firstrun-model-recommended" } }
          : undefined,
      label: {
        string_id: cardContent.label,
        fontSize: "17px",
        fontWeight: 590,
      },
      icon: {
        background: `var(--card-icon-bg) center / calc(100% - var(--space-medium)) calc(100% - var(--space-medium)) no-repeat url("${lazy.getModelIconSrc(choiceId)}")`,
      },
      body: { string_id: cardContent.body },
      action: {
        type: "SET_PREF",
        data: { pref: { name: MODEL_PREF, value: choiceId } },
      },
    };
    card.label.args = model;
    return card;
  });
}

/**
 * Reads the comma-separated screen ids that should be hidden during first run
 * onboarding from the smartWindow Nimbus feature, falling back to the
 * browser.smartwindow.firstrun.hiddenOnboardingScreenIds pref for dev testing.
 *
 * @returns {Set<string>} The set of screen ids to hide.
 */
function getHiddenOnboardingScreenIds() {
  const value =
    lazy.NimbusFeatures.smartWindow.getVariable("hiddenOnboardingScreenIds") ??
    "";
  return new Set(
    value
      .split(",")
      .map(id => id.trim())
      .filter(Boolean)
  );
}

function getScreens(modelData, promotedChoiceId) {
  return [
    {
      id: "AI_WINDOW_INTRO",
      auto_advance: {
        actionEl: "primary_button",
        actionTimeMS: autoAdvanceMS,
      },
      force_hide_steps_indicator: true,
      content: {
        fullscreen: true,
        hide_secondary_section: "responsive",
        position: "center",
        paddingBottom: "0px",
        background: "transparent",
        screen_style: {
          overflow: "hidden",
          width: "100%",
        },
        title: {
          fontWeight: 350,
          fontSize: "39px",
          letterSpacing: 0,
          lineHeight: "56px",
          textAlign: "center",
          string_id: "aiwindow-firstrun-title",
        },
        primary_button: {
          label: "",
          action: {
            navigate: true,
          },
        },
      },
    },
    {
      id: "AI_WINDOW_CHOOSE_MODEL",
      force_hide_steps_indicator: true,
      content: {
        position: "center",
        background: "transparent",
        screen_style: {
          width: "100%",
        },
        title: {
          string_id: "aiwindow-firstrun-model-title-v2",
          fontSize: "40px",
          fontWeight: "350",
          letterSpacing: 0,
          lineHeight: "normal",
        },
        subtitle: {
          string_id: "aiwindow-firstrun-model-subtitle-v2",
          fontSize: "17px",
          fontWeight: 320,
        },
        tiles: {
          type: "single-select",
          selected: promotedChoiceId ? `model_${promotedChoiceId}` : "none",
          autoTrigger: false,
          action: {
            picker: "<event>",
          },
          data: buildModelCards(modelData, promotedChoiceId),
        },
        primary_button: {
          disabled: "hasActiveSingleSelect",
          label: {
            string_id: "aiwindow-firstrun-next-button",
          },
          action: {
            navigate: true,
          },
        },
      },
    },
    {
      id: "AI_WINDOW_MEMORIES",
      force_hide_steps_indicator: true,
      content: {
        position: "center",
        background: "transparent",
        screen_style: {
          width: "100%",
        },
        title: {
          fontWeight: 350,
          string_id: "aiwindow-firstrun-memories-title",
        },
        subtitle: {
          fontWeight: 320,
          string_id: "aiwindow-firstrun-memories-subtitle",
          width: "100%",
        },
        primary_button: {
          label: {
            string_id: "aiwindow-firstrun-back-button",
          },
          style: "secondary",
          flow: "row",
          action: {
            goBack: true,
            navigate: true,
          },
        },
        additional_button: {
          label: {
            string_id: "aiwindow-firstrun-next-button",
          },
          flow: "row",
          action: {
            type: "MULTI_ACTION",
            collectSelect: true,
            navigate: true,
            data: {
              actions: [],
            },
          },
        },
        tiles: [
          {
            type: "confirmation-checklist",
            data: {
              inert: true,
              items: [
                {
                  icon: {
                    background:
                      "center / contain no-repeat url('chrome://browser/content/aiwindow/assets/new-chat.svg')",
                    height: "20px",
                    width: "20px",
                  },
                  text: {
                    string_id: "aiwindow-firstrun-memories-conversation-title",
                    fontWeight: "600",
                  },
                  subtext: {
                    string_id: "aiwindow-firstrun-memories-conversation-body",
                  },
                },
                {
                  icon: {
                    background:
                      "center / contain no-repeat url('chrome://global/skin/icons/settings.svg')",
                    height: "20px",
                    width: "20px",
                  },
                  text: {
                    string_id: "aiwindow-firstrun-memories-relevance-title",
                    fontWeight: "600",
                  },
                  subtext: {
                    string_id: "aiwindow-firstrun-memories-relevance-body",
                  },
                },
                {
                  icon: {
                    background:
                      "center / contain no-repeat url('chrome://global/skin/icons/security.svg')",
                    height: "20px",
                    width: "20px",
                  },
                  text: {
                    string_id: "aiwindow-firstrun-memories-privacy-title",
                    fontWeight: "600",
                  },
                  subtext: {
                    string_id: "aiwindow-firstrun-memories-privacy-body",
                  },
                },
              ],
            },
          },
          {
            type: "multiselect",
            label: {
              string_id: "aiwindow-firstrun-memories-choose-label",
            },
            footer: {
              unCheckAllLabel: {
                string_id: "aiwindow-firstrun-memories-no-create",
              },
              checkedLabel: {
                string_id: "aiwindow-firstrun-memories-update-settings",
              },
            },
            data: [
              {
                id: MEMORIES_CHATS_CHECKBOX_ID,
                defaultValue: true,
                label: {
                  string_id: "aiwindow-firstrun-memories-checkbox-chats",
                },
                action: {
                  type: "SET_PREF",
                  data: {
                    pref: {
                      name: MEMORIES_FROM_CONVERSATION_PREF,
                      value: true,
                    },
                  },
                },
                uncheckedAction: {
                  type: "SET_PREF",
                  data: {
                    pref: {
                      name: MEMORIES_FROM_CONVERSATION_PREF,
                      value: false,
                    },
                  },
                },
              },
              {
                id: MEMORIES_BROWSING_CHECKBOX_ID,
                defaultValue: true,
                label: {
                  string_id: "aiwindow-firstrun-memories-checkbox-browsing",
                },
                action: {
                  type: "SET_PREF",
                  data: {
                    pref: {
                      name: MEMORIES_FROM_HISTORY_PREF,
                      value: true,
                    },
                  },
                },
                uncheckedAction: {
                  type: "SET_PREF",
                  data: {
                    pref: {
                      name: MEMORIES_FROM_HISTORY_PREF,
                      value: false,
                    },
                  },
                },
              },
            ],
          },
        ],
      },
    },
    {
      id: "AI_WINDOW_SET_DEFAULT",
      force_hide_steps_indicator: true,
      content: {
        position: "center",
        background: "transparent",
        screen_style: {
          width: "100%",
        },
        title: {
          fontWeight: 350,
          string_id: "aiwindow-firstrun-default-title",
        },
        subtitle: {
          fontWeight: 320,
          string_id: "aiwindow-firstrun-default-subtitle",
          width: "100%",
        },
        primary_button: {
          label: {
            string_id: "aiwindow-firstrun-back-button",
          },
          style: "secondary",
          flow: "row",
          action: {
            goBack: true,
            navigate: true,
          },
        },
        additional_button: {
          label: {
            string_id: "aiwindow-firstrun-button",
          },
          flow: "row",
          action: {
            type: "MULTI_ACTION",
            collectSelect: true,
            navigate: true,
            data: {
              actions: [
                {
                  type: "SET_PREF",
                  data: {
                    pref: {
                      name: FIRST_RUN_COMPLETE_PREF,
                      value: true,
                    },
                  },
                },
              ],
            },
          },
        },
        tiles: {
          type: "multiselect",
          data: [
            {
              id: SET_DEFAULT_CHECKBOX_ID,
              defaultValue: true,
              label: {
                string_id: "aiwindow-firstrun-default-checkbox-label",
              },
              description: {
                string_id: "aiwindow-firstrun-default-checkbox-description",
              },
              action: {
                type: "SET_PREF",
                data: {
                  pref: {
                    name: IS_DEFAULT_WINDOW_PREF,
                    value: true,
                  },
                },
              },
              uncheckedAction: {
                type: "SET_PREF",
                data: {
                  pref: {
                    name: IS_DEFAULT_WINDOW_PREF,
                    value: false,
                  },
                },
              },
            },
          ],
        },
      },
    },
  ];
}

/**
 * Removes the hidden screens from the onboarding flow. When the original final
 * screen is hidden, the new last screen's advance button becomes the Onboarding
 * Complete CTA, so it is relabeled to the finish label and given the action that marks
 * first run complete.
 *
 * @param {object[]} allScreens The full ordered list of onboarding screens.
 * @param {Set<string>} hiddenScreenIds The screen ids that should be hidden.
 * @returns {object[]} The screens that remain visible.
 */
function filterOnboardingScreens(allScreens, hiddenScreenIds) {
  const screens = allScreens.filter(
    screen =>
      NON_REMOVABLE_SCREEN_IDS.has(screen.id) || !hiddenScreenIds.has(screen.id)
  );

  const lastVisible = screens.at(-1);
  if (
    lastVisible &&
    lastVisible !== allScreens.at(-1) &&
    lastVisible.content.additional_button
  ) {
    const button = lastVisible.content.additional_button;
    button.label = { string_id: "aiwindow-firstrun-button" };

    const actions = button.action?.data?.actions;
    if (
      Array.isArray(actions) &&
      !actions.some(
        action => action.data?.pref?.name === FIRST_RUN_COMPLETE_PREF
      )
    ) {
      actions.push({
        type: "SET_PREF",
        data: { pref: { name: FIRST_RUN_COMPLETE_PREF, value: true } },
      });
    }
  }

  return screens;
}

function createAIWindowConfig(modelData) {
  const promotedChoiceId = getPromotedChoiceId(modelData);
  if (promotedChoiceId) {
    Services.prefs.setStringPref(MODEL_PREF, promotedChoiceId);
  }

  const allScreens = getScreens(modelData, promotedChoiceId);
  const hiddenScreenIds = getHiddenOnboardingScreenIds();
  const screens = hiddenScreenIds.size
    ? filterOnboardingScreens(allScreens, hiddenScreenIds)
    : allScreens;

  return {
    id: "AI_WINDOW_WELCOME",
    template: "spotlight",
    transitions: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    modal: "tab",
    backdrop: "transparent",
    screens,
  };
}

// prefs: [generateFromConversation, generateFromHistory] for each memories
// choice; source: the telemetry value shared with the multi-stage flow.
const MEMORIES_CHOICES = {
  both: {
    prefs: [true, true],
    source: `${MEMORIES_CHATS_CHECKBOX_ID},${MEMORIES_BROWSING_CHECKBOX_ID}`,
  },
  chats: { prefs: [true, false], source: MEMORIES_CHATS_CHECKBOX_ID },
  browsing: { prefs: [false, true], source: MEMORIES_BROWSING_CHECKBOX_ID },
  none: { prefs: [false, false], source: "" },
};

const SINGLE_PAGE_MESSAGE_IDS = {
  welcome: "AI_WINDOW_SINGLE_PAGE_0_WELCOME",
  setup: "AI_WINDOW_SINGLE_PAGE_1_SETUP",
};

function setDefaultSource(isDefaultWindow) {
  return isDefaultWindow ? SET_DEFAULT_CHECKBOX_ID : "";
}

function recordSinglePageImpression({ detail }) {
  Glean.smartWindow.onboardingScreenImpression.record({
    message_id: SINGLE_PAGE_MESSAGE_IDS[detail.screen],
  });
}

function recordSinglePageChange({ detail: { field, value } }) {
  switch (field) {
    case "model":
      Glean.smartWindow.onboardingModelSelected.record({ model: value });
      break;
    case "memories":
      Glean.smartWindow.onboardingMemoriesSettings.record({
        source: MEMORIES_CHOICES[value].source,
      });
      break;
    case "defaultWindow":
      Glean.smartWindow.onboardingSetdefaultSettings.record({
        source: setDefaultSource(value),
      });
      break;
  }
}

function getMemoriesChoice() {
  const fromConversation = Services.prefs.getBoolPref(
    MEMORIES_FROM_CONVERSATION_PREF,
    false
  );
  const fromHistory = Services.prefs.getBoolPref(
    MEMORIES_FROM_HISTORY_PREF,
    false
  );
  if (fromConversation && fromHistory) {
    return "both";
  }
  if (fromConversation) {
    return "chats";
  }
  return fromHistory ? "browsing" : "none";
}

function saveSinglePageOnboarding({ detail }) {
  const { prefs, source } = MEMORIES_CHOICES[detail.memoriesChoice];
  const [fromConversation, fromHistory] = prefs;
  Services.prefs.setStringPref(MODEL_PREF, detail.modelChoiceId);
  Services.prefs.setBoolPref(MEMORIES_FROM_CONVERSATION_PREF, fromConversation);
  Services.prefs.setBoolPref(MEMORIES_FROM_HISTORY_PREF, fromHistory);
  Services.prefs.setBoolPref(IS_DEFAULT_WINDOW_PREF, detail.isDefaultWindow);
  Services.prefs.setBoolPref(FIRST_RUN_COMPLETE_PREF, true);
  Glean.smartWindow.onboardingComplete.record({
    model: detail.modelChoiceId,
    memory_source: source,
    setdefault_source: setDefaultSource(detail.isDefaultWindow),
  });
  topChromeWindow.openLinkIn(
    Services.urlFormatter.formatURL(
      Services.prefs.getStringPref(
        EXPLAINER_PAGE_PREF,
        EXPLAINER_PAGE_DEFAULT_URL
      )
    ),
    "tab",
    {
      private: false,
      triggeringPrincipal: Services.scriptSecurityManager.createNullPrincipal(
        {}
      ),
    }
  );
  window.location.href = lazy.AIWindow.newTabURL;
}

async function renderFirstRun() {
  const root = document.getElementById("onboarding-root");
  if (isAutoModelEnabled()) {
    let loaded = false;
    try {
      await import("chrome://browser/content/aiwindow/components/smartwindow-onboarding.mjs");
      loaded = true;
    } catch (ex) {
      console.error("Single-page onboarding failed to load", ex);
    }
    if (loaded) {
      const modelData = await getAllModelsData();
      const onboarding = document.createElement("smartwindow-onboarding");
      onboarding.autoAdvanceMS = Services.prefs.getBoolPref(
        SKIP_INTRO_PREF,
        false
      )
        ? 0
        : autoAdvanceMS;
      onboarding.recommendedModelChoiceId =
        getPromotedChoiceId(modelData) ?? AUTO_MODEL_CHOICE_ID;
      onboarding.modelChoiceId = onboarding.recommendedModelChoiceId;
      onboarding.memoriesChoice = getMemoriesChoice();
      onboarding.addEventListener(
        "smartwindow-onboarding:save",
        saveSinglePageOnboarding
      );
      onboarding.addEventListener(
        "smartwindow-onboarding:impression",
        recordSinglePageImpression
      );
      onboarding.addEventListener(
        "smartwindow-onboarding:impression",
        ({ detail }) => {
          if (detail.screen === "setup") {
            Services.prefs.clearUserPref(SKIP_INTRO_PREF);
          }
        }
      );
      onboarding.addEventListener(
        "smartwindow-onboarding:change",
        recordSinglePageChange
      );
      root.appendChild(onboarding);
      return;
    }
  }

  const multiStageRoot = document.createElement("div");
  multiStageRoot.id = "multi-stage-message-root";
  multiStageRoot.className = "welcome-container";
  multiStageRoot.setAttribute("role", "presentation");
  root.appendChild(multiStageRoot);

  // Create config after model data is loaded
  const modelData = await getAllModelsData();
  const AI_WINDOW_CONFIG = createAIWindowConfig(modelData);

  const AWParent = new lazy.AboutWelcomeParent();
  const receive = name => data =>
    AWParent.onContentMessage(
      `AWPage:${name}`,
      data,
      topChromeWindow.gBrowser.selectedBrowser
    );

  window.AWGetFeatureConfig = () => AI_WINDOW_CONFIG;
  window.AWEvaluateScreenTargeting = screens => screens;
  window.AWGetSelectedTheme = () => ({});
  window.AWGetInstalledAddons = () => [];
  window.AWSendToParent = (name, data) => receive(name)(data);

  window.AWSendEventTelemetry = ({
    event,
    message_id,
    event_context: { source },
  }) => {
    switch (event) {
      case "IMPRESSION":
        Glean.smartWindow.onboardingScreenImpression.record({
          message_id,
        });
        break;

      case "CLICK_BUTTON":
        if (["model_1", "model_2", "model_3"].includes(source)) {
          Glean.smartWindow.onboardingModelSelected.record({
            model: source.split("_")[1],
          });
        } else if (
          source === "primary_button" &&
          message_id.includes("AI_WINDOW_CHOOSE_MODEL")
        ) {
          const prefValue = Services.prefs.getStringPref(MODEL_PREF, "");
          Glean.smartWindow.onboardingModelNavigate.record({
            model: prefValue || "",
          });
        } else if (
          source === "primary_button" &&
          (message_id.includes("AI_WINDOW_MEMORIES") ||
            message_id.includes("AI_WINDOW_SET_DEFAULT"))
        ) {
          Glean.smartWindow.onboardingBackNavigate.record({
            message_id,
          });
        }
        break;

      // SELECT_CHECKBOX is emitted when the user clicks the screen's next
      // button, carrying the live checkbox selection. The navigate event is
      // recorded here (rather than on CLICK_BUTTON) because that telemetry
      // fires before the selection is collected and would report stale data.
      case "SELECT_CHECKBOX":
        if (
          message_id.includes("AI_WINDOW_MEMORIES") &&
          Array.isArray(source)
        ) {
          Glean.smartWindow.onboardingMemoriesSettings.record({
            source: source.join(","),
          });
          Glean.smartWindow.onboardingMemoriesNavigate.record({
            source: source.join(","),
          });
        } else if (
          message_id.includes("AI_WINDOW_SET_DEFAULT") &&
          Array.isArray(source)
        ) {
          Glean.smartWindow.onboardingSetdefaultSettings.record({
            source: source.join(","),
          });
          Glean.smartWindow.onboardingSetdefaultNavigate.record({
            source: source.join(","),
          });
        }
        break;
    }
  };

  window.AWFinish = () => {
    window.AWSendToParent("SPECIAL_ACTION", {
      type: "OPEN_URL",
      data: {
        args: Services.prefs.getStringPref(
          EXPLAINER_PAGE_PREF,
          EXPLAINER_PAGE_DEFAULT_URL
        ),
        where: "tab",
      },
    });
    // The checkbox SET_PREF actions have committed by the time onboarding
    // finishes, so the final selections are derived from the backing prefs.
    const memories = [];
    if (Services.prefs.getBoolPref(MEMORIES_FROM_CONVERSATION_PREF, false)) {
      memories.push(MEMORIES_CHATS_CHECKBOX_ID);
    }
    if (Services.prefs.getBoolPref(MEMORIES_FROM_HISTORY_PREF, false)) {
      memories.push(MEMORIES_BROWSING_CHECKBOX_ID);
    }
    const memorySource = memories.join(",");
    const setdefaultSource = Services.prefs.getBoolPref(
      IS_DEFAULT_WINDOW_PREF,
      false
    )
      ? SET_DEFAULT_CHECKBOX_ID
      : "";

    Glean.smartWindow.onboardingComplete.record({
      model: Services.prefs.getStringPref(MODEL_PREF, ""),
      memory_source: memorySource,
      setdefault_source: setdefaultSource,
    });
    window.location.href = lazy.AIWindow.newTabURL;
  };

  window.addEventListener(
    "unload",
    () => {
      AWParent.didDestroy();
    },
    { once: true }
  );

  const script = document.createElement("script");
  script.src = "chrome://browser/content/aboutwelcome/aboutwelcome.bundle.js";
  document.body.appendChild(script);
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    () => renderFirstRun().catch(console.error),
    { once: true }
  );
} else {
  renderFirstRun().catch(console.error);
}
