/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const MONITOR_CARD = {
  userMessage: "monitor this page",
  assistantMessage: "Set up a monitor for this page.",
  messageId: "monitor-msg-1",
  toolUIData: {
    toolCallId: "monitor-call-1",
    uiType: "agent-monitor-item",
    properties: {
      agent: {
        monitorName: "Example product",
        url: "https://example.com/product",
        watchUrls: ["https://example.com/product"],
        condition: "the price drops",
        conditionPresets: [],
      },
    },
  },
};

const DISPLAY_MONITOR_CARD = {
  userMessage: "monitor this page",
  assistantMessage: "Watching this page.",
  messageId: "monitor-msg-2",
  toolUIData: {
    toolCallId: "monitor-call-2",
    uiType: "agent-monitor-item",
    properties: {
      mode: "display",
      agent: {
        id: "monitor-id-2",
        monitorName: "Example product",
        url: "https://example.com/product",
        watchUrls: ["https://example.com/product"],
        condition: "the price drops",
        status: { kind: "watching" },
        schedule: { frequency: "daily", time: "09:00", weekday: "1" },
      },
    },
  },
};

useFilePrefs([["browser.smartwindow.agent.enabled", true]]);

describe("Agent monitor card in a Smart Window chat", () => {
  describe("on the full page", () => {
    const page = useSharedAIWindow({ engine: true });
    let aichatBrowser;

    beforeEach(async () => {
      aichatBrowser = await getAichatBrowser(page.browser);
    });

    describe("in create mode", () => {
      beforeEach(async () => {
        await setupConversationWithToolUI(aichatBrowser, MONITOR_CARD);
      });

      it("renders in create mode inside the assistant message bubble", async () => {
        await SpecialPowers.spawn(aichatBrowser, [], async () => {
          const chatContent = content.document.querySelector("ai-chat-content");

          await ContentTaskUtils.waitForMutationCondition(
            chatContent.shadowRoot,
            { childList: true, subtree: true },
            () => chatContent.shadowRoot.querySelector("agent-monitor-item")
          );

          const card =
            chatContent.shadowRoot.querySelector("agent-monitor-item");
          Assert.ok(card, "agent-monitor-item should render");
          Assert.equal(
            card.getAttribute("mode"),
            "create",
            "card is rendered in create mode"
          );

          const parent = card.parentElement.parentElement;
          Assert.ok(
            parent?.classList.contains("chat-bubble-assistant"),
            "card is inside the assistant message bubble"
          );
        });
      });

      it("focuses the task name field", async () => {
        await SpecialPowers.spawn(aichatBrowser, [], async () => {
          const chatContent = content.document.querySelector("ai-chat-content");

          await ContentTaskUtils.waitForMutationCondition(
            chatContent.shadowRoot,
            { childList: true, subtree: true },
            () => chatContent.shadowRoot.querySelector("agent-monitor-item")
          );
          const card =
            chatContent.shadowRoot.querySelector("agent-monitor-item");
          await card.updateComplete;

          // Keyboard users must land on the task name field without a click.
          const nameInput = card.shadowRoot.querySelector(
            ".monitor-name-input"
          );
          if (card.shadowRoot.activeElement !== nameInput) {
            await ContentTaskUtils.waitForEvent(nameInput, "focus");
          }
          Assert.equal(
            card.shadowRoot.activeElement,
            nameInput,
            "The seeded create card focuses the task name field"
          );
        });
      });

      it("dispatches a create-watch update when Create is pressed", async () => {
        await SpecialPowers.spawn(aichatBrowser, [], async () => {
          const chatContent = content.document.querySelector("ai-chat-content");

          await ContentTaskUtils.waitForMutationCondition(
            chatContent.shadowRoot,
            { childList: true, subtree: true },
            () => chatContent.shadowRoot.querySelector("agent-monitor-item")
          );
          const card =
            chatContent.shadowRoot.querySelector("agent-monitor-item");
          await card.updateComplete;

          const updated = ContentTaskUtils.waitForEvent(
            chatContent,
            "AIChatContent:ToolUIUpdate",
            false,
            null,
            true
          );
          const startButton = card.shadowRoot.querySelector(
            'moz-button[data-l10n-id="smartwindow-tasks-form-create-button"]'
          );
          Assert.ok(startButton, "Create alert button exists");

          startButton.click();
          const { detail } = await updated;

          Assert.ok(detail, "AIChatContent:ToolUIUpdate should fire on submit");
          Assert.equal(
            detail.updateType,
            "create-watch",
            "updateType is create-watch"
          );
          Assert.equal(
            detail.messageId,
            "monitor-msg-1",
            "messageId is correlated back"
          );
          Assert.equal(
            detail.toolCallId,
            "monitor-call-1",
            "toolCallId is correlated back"
          );
          Assert.equal(
            detail.updateData?.mode,
            "create",
            "submit payload reports create mode"
          );
          Assert.deepEqual(
            detail.updateData?.watchUrls,
            ["https://example.com/product"],
            "submit payload carries the seeded watch URL"
          );
        });
      });

      it("dispatches a save-watch-draft update with the whole form on an edit", async () => {
        const detail = await SpecialPowers.spawn(
          aichatBrowser,
          [],
          async () => {
            const chatContent =
              content.document.querySelector("ai-chat-content");

            await ContentTaskUtils.waitForMutationCondition(
              chatContent.shadowRoot,
              { childList: true, subtree: true },
              () => chatContent.shadowRoot.querySelector("agent-monitor-item")
            );
            const card =
              chatContent.shadowRoot.querySelector("agent-monitor-item");
            await card.updateComplete;

            const updated = ContentTaskUtils.waitForEvent(
              chatContent,
              "AIChatContent:ToolUIUpdate",
              false,
              null,
              true
            );
            const nameInput = card.shadowRoot.querySelector(
              "moz-input-text.monitor-name-input"
            );
            // value is a Lit property, so it has to be set on the element itself and
            // not on the Xray wrapper, or the card reads it back empty
            const nameInputJS = nameInput.wrappedJSObject || nameInput;
            nameInputJS.value = "Example product";

            nameInput.dispatchEvent(
              new content.Event("change", { bubbles: true })
            );

            return (await updated).detail;
          }
        );

        Assert.ok(detail, "AIChatContent:ToolUIUpdate fires on a form edit");
        Assert.equal(
          detail.updateType,
          "save-watch-draft",
          "updateType is save-watch-draft"
        );
        Assert.equal(
          detail.messageId,
          "monitor-msg-1",
          "messageId is correlated back"
        );
        Assert.equal(
          detail.toolCallId,
          "monitor-call-1",
          "toolCallId is correlated back"
        );
        Assert.equal(
          detail.updateData?.draft?.monitorName,
          "Example product",
          "draft payload carries the edited field"
        );
        Assert.deepEqual(
          detail.updateData?.draft?.watchUrls,
          ["https://example.com/product"],
          "draft payload is a full snapshot of the form, not just the edit"
        );
      });

      it("dispatches a cancel-watch update when Cancel is pressed", async () => {
        await SpecialPowers.spawn(aichatBrowser, [], async () => {
          const chatContent = content.document.querySelector("ai-chat-content");

          await ContentTaskUtils.waitForMutationCondition(
            chatContent.shadowRoot,
            { childList: true, subtree: true },
            () => chatContent.shadowRoot.querySelector("agent-monitor-item")
          );
          const card =
            chatContent.shadowRoot.querySelector("agent-monitor-item");
          await card.updateComplete;

          const updated = ContentTaskUtils.waitForEvent(
            chatContent,
            "AIChatContent:ToolUIUpdate",
            false,
            null,
            true
          );
          const cancelButton = card.shadowRoot.querySelector(
            "#cancel-create-button"
          );
          Assert.ok(cancelButton, "Cancel button exists");

          cancelButton.click();
          const { detail } = await updated;

          Assert.ok(detail, "AIChatContent:ToolUIUpdate should fire on cancel");
          Assert.equal(
            detail.updateType,
            "cancel-watch",
            "updateType is cancel-watch"
          );
          Assert.equal(
            detail.messageId,
            "monitor-msg-1",
            "messageId is correlated back"
          );
        });
      });
    });

    describe("in display mode", () => {
      beforeEach(async () => {
        await setupConversationWithToolUI(aichatBrowser, DISPLAY_MONITOR_CARD);
      });

      it("dispatches an update-watch update when an edit is saved", async () => {
        const detail = await getDisplayCardActionDetail(
          aichatBrowser,
          'moz-button[data-l10n-id="smartwindow-tasks-form-save-button"]',
          {
            edit: true,
          }
        );

        Assert.ok(detail, "ToolUIUpdate fires when saving an edit");
        Assert.equal(
          detail.updateType,
          "update-watch",
          "saving a display card routes to update-watch, not create"
        );
        Assert.equal(
          detail.updateData?.mode,
          "display",
          "submit reports display mode"
        );
        Assert.equal(
          detail.updateData?.id,
          "monitor-id-2",
          "submit carries the id"
        );
      });

      it("dispatches a delete-watch update when Delete is pressed", async () => {
        const detail = await getDisplayCardActionDetail(
          aichatBrowser,
          'moz-button[data-l10n-id="smartwindow-tasks-delete-button"]'
        );

        Assert.ok(detail, "ToolUIUpdate fires on delete");
        Assert.equal(
          detail.updateType,
          "delete-watch",
          "updateType is delete-watch"
        );
        Assert.deepEqual(
          detail.updateData,
          { id: "monitor-id-2" },
          "delete carries the monitor id"
        );
      });

      it("dispatches a pause-watch update when Pause is pressed", async () => {
        const detail = await getDisplayCardActionDetail(
          aichatBrowser,
          'moz-button[data-l10n-id="smartwindow-tasks-pause-button"]'
        );

        Assert.ok(detail, "ToolUIUpdate fires on pause");
        Assert.equal(
          detail.updateType,
          "pause-watch",
          "updateType is pause-watch"
        );
        Assert.deepEqual(
          detail.updateData,
          { id: "monitor-id-2", paused: true },
          "pause carries the id and desired paused state"
        );
      });

      it("dispatches a check-watch update when Check now is pressed", async () => {
        const detail = await getDisplayCardActionDetail(
          aichatBrowser,
          'moz-button[data-l10n-id="smartwindow-tasks-check-now-button"]',
          {}
        );

        Assert.ok(detail, "ToolUIUpdate fires on check now");
        Assert.equal(
          detail.updateType,
          "check-watch",
          "updateType is check-watch"
        );
        Assert.deepEqual(
          detail.updateData,
          { id: "monitor-id-2" },
          "check now carries the monitor id"
        );
      });

      it("asks to open the watched page in an open tab when its chip is clicked", async () => {
        const detail = await getDisplayCardActionDetail(
          aichatBrowser,
          "smartwindow-chip",
          {
            eventType: "AIChatContent:OpenLink",
            innerSelector: ".chip",
          }
        );

        Assert.ok(detail, "OpenLink fires when a watched page chip is clicked");
        Assert.equal(
          detail.url,
          "https://example.com/product",
          "OpenLink carries the full watched page URL"
        );
        Assert.ok(
          detail.preferSwitchToTab,
          "A watched page prefers an already open tab"
        );
      });
    });

    describe("with a watched page open in a tab", () => {
      const OPEN_URL =
        "https://example.com/browser/browser/components/aiwindow/ui/test/browser/smartbar/test_context_url_page.html";
      const CLOSED_URL = "https://example.org/not-open";
      let pageTab;

      beforeEach(async () => {
        pageTab = await useTabs().open(OPEN_URL);
      });

      it("labels the open page's chip with its tab title and others with the hostname", async () => {
        const openTitle = pageTab.linkedBrowser.contentTitle;
        Assert.ok(openTitle, "The open test page has a title");

        await setupConversationWithToolUI(aichatBrowser, {
          ...MONITOR_CARD,
          toolUIData: {
            ...MONITOR_CARD.toolUIData,
            properties: {
              agent: {
                ...MONITOR_CARD.toolUIData.properties.agent,
                url: OPEN_URL,
                watchUrls: [OPEN_URL, CLOSED_URL],
              },
            },
          },
        });

        await SpecialPowers.spawn(aichatBrowser, [openTitle], async title => {
          const chatContent = content.document.querySelector("ai-chat-content");
          await ContentTaskUtils.waitForMutationCondition(
            chatContent.shadowRoot,
            { childList: true, subtree: true },
            () => chatContent.shadowRoot.querySelector("agent-monitor-item")
          );
          const card =
            chatContent.shadowRoot.querySelector("agent-monitor-item");
          const chipLabels = () =>
            [
              ...card.shadowRoot.querySelectorAll(
                ".page-pills-row smartwindow-chip"
              ),
            ].map(chip => chip.getAttribute("label"));

          await ContentTaskUtils.waitForMutationCondition(
            card.shadowRoot,
            {
              attributes: true,
              attributeFilter: ["label"],
              childList: true,
              subtree: true,
            },
            () => chipLabels()[0] === title
          );
          Assert.deepEqual(
            chipLabels(),
            [title, "example.org"],
            "An open page is labelled with its tab title, others keep the hostname"
          );
        });
      });
    });
  });

  // The sidebar's chat header lives in chrome and floats over the chat document,
  // so a dropdown placed against the top of the viewport is painted over and the
  // header's buttons take the clicks meant for its first row (bug 2073461).
  describe("in the sidebar, with the time dropdown open", () => {
    const sidebarWin = useAIWindowPerTest({ engine: true });
    let sidebarBrowser;
    let aichatBrowser;

    beforeEach(async () => {
      ({ sidebarBrowser } = await openAIWindowSidebar(sidebarWin.win));
      aichatBrowser = await getAichatBrowser(sidebarBrowser);
      await setupConversationWithToolUI(aichatBrowser, MONITOR_CARD);
    });

    it("keeps a list opening up clear of the header", async () => {
      const headerBottom = getHeaderBottom(sidebarBrowser, aichatBrowser);
      Assert.greater(headerBottom, 0, "The chat header floats over the chat");

      const { valign, placed, corrected } = await showTimeDropdown(
        aichatBrowser,
        "bottom"
      );

      Assert.equal(valign, "top", "The list opens above the time field");
      Assert.greaterOrEqual(
        corrected.top,
        headerBottom,
        "The list starts below the header floating over the chat"
      );
      Assert.greater(
        corrected.top,
        placed.top,
        "The list was moved out of the header's strip"
      );
      // Moving the list down has to cost it height, not slide it down over the
      // field it belongs to.
      Assert.lessOrEqual(
        Math.round(corrected.bottom),
        Math.round(placed.bottom),
        "The list still ends where it did, at the time field"
      );
    });

    // A field scrolled up under the header would otherwise have its list open
    // downwards from underneath it.
    it("keeps a list opening down clear of the header", async () => {
      const headerBottom = getHeaderBottom(sidebarBrowser, aichatBrowser);

      const { valign, corrected, viewportHeight } = await showTimeDropdown(
        aichatBrowser,
        "top"
      );

      Assert.equal(valign, "bottom", "The list opens below the time field");
      Assert.greaterOrEqual(
        corrected.top,
        headerBottom,
        "The list starts below the header floating over the chat"
      );
      Assert.lessOrEqual(
        Math.round(corrected.bottom),
        Math.round(viewportHeight),
        "Moving the list down keeps it inside the viewport"
      );
    });
  });
});

/**
 * Clicks an action in the expanded display card and returns the detail of the
 * event it makes the chat dispatch.
 *
 * @param {MozBrowser} aichatBrowser - The chat holding the display card
 * @param {string} selector - Action to click, inside the card's shadow root
 * @param {object} [options]
 * @param {string} [options.matchText]
 * @param {boolean} [options.edit] - Open edit mode before clicking
 * @param {string} [options.eventType] - Event to capture on ai-chat-content
 * @param {string} [options.innerSelector] - Click this inside the action's own
 *  shadow root instead of the action itself, for nested components like chips
 * @returns {Promise<object|null>} The captured event detail
 */
function getDisplayCardActionDetail(
  aichatBrowser,
  selector,
  {
    matchText,
    edit = false,
    eventType = "AIChatContent:ToolUIUpdate",
    innerSelector = "",
  } = {}
) {
  return SpecialPowers.spawn(
    aichatBrowser,
    [{ selector, matchText, edit, eventType, innerSelector }],
    async args => {
      const chatContent = content.document.querySelector("ai-chat-content");
      await ContentTaskUtils.waitForMutationCondition(
        chatContent.shadowRoot,
        { childList: true, subtree: true },
        () => chatContent.shadowRoot.querySelector("agent-monitor-item")
      );
      const card = chatContent.shadowRoot.querySelector("agent-monitor-item");
      await card.updateComplete;
      Assert.equal(
        card.getAttribute("mode"),
        "display",
        "card renders in display mode"
      );

      card.shadowRoot.querySelector(".chev").click();
      await ContentTaskUtils.waitForMutationCondition(
        card.shadowRoot,
        { childList: true, subtree: true },
        () => card.shadowRoot?.querySelector(".watch-expand")
      );

      if (args.edit) {
        card.shadowRoot.querySelector("#edit-button").click();
        await ContentTaskUtils.waitForMutationCondition(
          card.shadowRoot,
          {
            attributes: true,
            attributeFilter: ["data-l10n-id"],
            childList: true,
            subtree: true,
          },
          () =>
            card.shadowRoot?.querySelector(
              'moz-button[data-l10n-id="smartwindow-tasks-form-save-button"]'
            )
        );
      }

      const dispatched = ContentTaskUtils.waitForEvent(
        chatContent,
        args.eventType,
        false,
        null,
        true
      );
      const action = card.shadowRoot.querySelector(args.selector);
      Assert.ok(action, `Action (${args.selector}) exists`);
      let button = action;
      if (args.innerSelector) {
        button = action.shadowRoot.querySelector(args.innerSelector);
        Assert.ok(button, `Action target (${args.innerSelector}) exists`);
      }
      button.click();
      return (await dispatched).detail;
    }
  );
}

/**
 * Opens the create card's time dropdown with the field pinned to an edge of
 * the chat viewport, so the list has to open in a known direction.
 *
 * @param {MozBrowser} aichatBrowser
 * @param {"top"|"bottom"} pinTo - Viewport edge to pin the time field to
 * @returns {Promise<object>} Where the list was placed and where it ended up
 */
function showTimeDropdown(aichatBrowser, pinTo) {
  return SpecialPowers.spawn(aichatBrowser, [pinTo], async edge => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector("agent-monitor-item")
    );
    const cardEl = chatContent.shadowRoot.querySelector("agent-monitor-item");
    const card = cardEl.wrappedJSObject || cardEl;
    await card.updateComplete;

    // The time field is the last of the scheduler's selects.
    const selects = cardEl.shadowRoot.querySelectorAll("moz-select");
    const timeSelectEl = selects[selects.length - 1];
    const timeSelect = timeSelectEl.wrappedJSObject || timeSelectEl;
    timeSelectEl.style.position = "fixed";
    timeSelectEl.style.insetInlineStart = "10px";
    timeSelectEl.style[edge === "top" ? "insetBlockStart" : "insetBlockEnd"] =
      "0px";
    await timeSelect.updateComplete;

    const panel = timeSelect.panelList;
    Assert.ok(panel, "The time field opens a panel-list");

    // panel-list dispatches "shown" at its own target before the event bubbles
    // to the chat, so this records where the list was placed before the chat
    // corrects it.
    let placed;
    panel.addEventListener(
      "shown",
      () => {
        const rect = panel.getBoundingClientRect();
        placed = { top: rect.top, bottom: rect.bottom };
      },
      { once: true }
    );
    const shown = new Promise(resolve =>
      panel.addEventListener("shown", resolve, { once: true })
    );
    timeSelect.panelTrigger.click();
    await shown;

    const rect = panel.getBoundingClientRect();
    return {
      valign: panel.getAttribute("valign"),
      placed,
      corrected: { top: rect.top, bottom: rect.bottom },
      viewportHeight: content.innerHeight,
    };
  });
}

/**
 * How far the floating chat header reaches into the chat document.
 *
 * @param {MozBrowser} sidebarBrowser
 * @param {MozBrowser} aichatBrowser
 * @returns {number}
 */
function getHeaderBottom(sidebarBrowser, aichatBrowser) {
  const aiWindow = sidebarBrowser.contentDocument.querySelector("ai-window");
  const header = aiWindow.shadowRoot.querySelector(".sidebar-header");
  return (
    header.getBoundingClientRect().bottom -
    aichatBrowser.getBoundingClientRect().top
  );
}
