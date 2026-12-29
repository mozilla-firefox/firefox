/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SUGGESTION_TIMEOUT_MS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/models/agents/MonitorSetup.sys.mjs"
);

// The spinner the button shows while it waits
const LOADING_ICON = "chrome://global/skin/icons/loading.svg";
const GENERATING_L10N_ID = "smartwindow-tasks-form-suggest-generating-button";
const FAILED_L10N_ID = "smartwindow-tasks-form-error-suggestion-failed";

const SUGGESTION_PAGE = "https://example.com/trail-runner";
const OTHER_PAGE = "https://example.com/trail-runner-3";

const FIRST = { title: "First name", condition: "First thing" };
const SECOND = { title: "Second name", condition: "Second thing" };
const LATE = { title: "Late name", condition: "Late thing" };
const NOTHING = { title: "", condition: "" };
const PARTIAL = { title: "", condition: SECOND.condition };
const NAME_3 = { title: "Name 3", condition: "Thing 3" };
const NAME_4 = { title: "Name 4", condition: "Thing 4" };
const NAME_5 = { title: "Name 5", condition: "Thing 5" };
const NAME_6 = { title: "Name 6", condition: "Thing 6" };

describe("Write it for me on a create card", () => {
  let browser;

  beforeEach(async () => {
    const tab = await useTabs().open(TEST_PAGE);
    browser = tab.linkedBrowser;
    await SpecialPowers.spawn(browser, [], async () => {
      await content.customElements.whenDefined("agent-monitor-item");
    });
  });

  describe("with a page to watch", () => {
    let card;
    let prefsPushed = 0;

    beforeEach(async () => {
      card = await seedCreateCard(browser);
    });

    afterEach(async () => {
      for (; prefsPushed; prefsPushed--) {
        await SpecialPowers.popPrefEnv();
      }
    });

    it("should ask once and fill the form with the answer", async () => {
      const { el, win, requests, field } = card;
      const firstId = card.labelId();
      const fieldErrors = () =>
        el.shadowRoot.querySelectorAll(
          ".field .error-message, .monitor-name-field .error-message"
        ).length;

      // Submitting the blank form marks the name and the condition as missing
      await card.click('moz-button[type="primary"]');
      Assert.equal(
        fieldErrors(),
        2,
        "The blank name and condition are flagged"
      );

      // The form's only debounce is the one its draft waits out after typing
      const drafted = BrowserTestUtils.waitForEvent(
        el,
        "agent-monitor-item:draft-change"
      );
      card.type(".monitor-name-input", "My running shoes");
      await drafted;
      await card.addPage(OTHER_PAGE);
      Assert.equal(
        requests.length,
        0,
        "Opening and editing the form asks for nothing"
      );

      await card.press();
      Assert.deepEqual(
        requests,
        [
          {
            requestId: requests[0]?.requestId,
            watchUrls: [SUGGESTION_PAGE, OTHER_PAGE],
            previousDrafts: [],
          },
        ],
        "A press asks once, for the pages in the form, with nothing the user typed and no earlier drafts"
      );
      const button = card.button();
      Assert.ok(card.isBusy(), "The button shows a spinner while it waits");
      Assert.ok(
        button.disabled && button.shadowRoot.querySelector("button").disabled,
        "and is disabled, down to the button inside it"
      );
      const busyId = card.labelId();
      Assert.notEqual(busyId, firstId, "While it waits the button reads busy");
      // A screen reader reads the live region's resolved text, so that is
      // what these compare
      const [generating, failed] = await win.document.l10n.formatValues([
        { id: GENERATING_L10N_ID },
        { id: FAILED_L10N_ID },
      ]);
      await card.announces(generating);
      Assert.equal(
        field(".suggest-status").getBoundingClientRect().height,
        0,
        "What the live region says while it waits takes no room on screen"
      );

      await SpecialPowers.pushPrefEnv({
        set: [["ui.prefersReducedMotion", 0]],
      });
      prefsPushed++;
      Assert.equal(
        win.getComputedStyle(button).animationName,
        "pulse",
        "The waiting button pulses"
      );
      await SpecialPowers.pushPrefEnv({
        set: [["ui.prefersReducedMotion", 1]],
      });
      prefsPushed++;
      Assert.equal(
        win.getComputedStyle(button).animationName,
        "none",
        "but not for a user who asked for less motion"
      );

      await card.press();
      Assert.equal(requests.length, 1, "A second press while busy is ignored");

      await card.answer(FIRST);
      Assert.ok(
        !card.isBusy() && !button.disabled,
        "The answer ends the busy state"
      );
      Assert.deepEqual(
        { title: card.name(), condition: card.condition() },
        FIRST,
        "The suggestion replaces what the user typed"
      );
      Assert.equal(fieldErrors(), 0, "Filling the fields clears their errors");
      Assert.ok(!card.error(), "No error is shown for an answer that arrived");
      await card.announces("");
      Assert.ok(
        ![firstId, busyId].includes(card.labelId()),
        "After a draft the button offers another one"
      );

      await card.pressAndAnswer(PARTIAL);
      await card.pressAndAnswer({ title: SECOND.title, condition: "" });
      Assert.deepEqual(
        { title: card.name(), condition: card.condition() },
        SECOND,
        "An answer missing the title or the condition leaves that field as it is"
      );

      await card.pressAndAnswer(NOTHING);
      await card.announces(failed);
    });

    it("should drop stale and late answers", async () => {
      const { el, requests } = card;
      const firstId = card.labelId();
      const assertDropped = async message => {
        await card.answer(LATE);
        Assert.equal(card.name(), FIRST.title, message);
      };

      await card.pressAndAnswer(FIRST);
      await card.press();
      Assert.notEqual(
        requests[1].requestId,
        requests[0].requestId,
        "Each press has its own id"
      );
      await card.answer(LATE, requests[0]);
      Assert.equal(card.name(), FIRST.title, "An older answer is dropped");
      Assert.ok(card.isBusy(), "and the button keeps waiting for the current");

      await card.click("#cancel-create-button");
      Assert.ok(!card.isBusy(), "Cancelling ends the busy state");
      Assert.equal(card.labelId(), firstId, "and resets the button's label");
      await assertDropped("An answer that arrives after cancelling is dropped");

      await card.press();
      el.mode = "display";
      await el.updateComplete;
      el.mode = "create";
      await el.updateComplete;
      Assert.ok(!card.isBusy(), "Leaving the create form ends the busy state");
      await assertDropped("and drops the answer");

      await card.press();
      await card.removePages();
      Assert.ok(!card.button(), "The button leaves with the last page");
      await assertDropped("which drops the answer to a request in flight");
      await card.addPage(SUGGESTION_PAGE);
      Assert.ok(
        !card.isBusy() && !card.button().disabled && !card.error(),
        "The button comes back ready to be pressed, without an error"
      );

      await card.press();
      el.canSuggest = false;
      await el.updateComplete;
      el.canSuggest = true;
      await el.updateComplete;
      Assert.ok(!card.isBusy(), "A host turning the button off ends the wait");
      await assertDropped("and drops the answer");
    });

    it("should show the error when no answer comes in time", async () => {
      const { el, win } = card;

      // Hold on to the timer the press sets, so the wait can be ended from here
      const realSetTimeout = win.setTimeout;
      const giveUps = [];
      win.setTimeout = (callback, delay, ...args) => {
        if (delay > SUGGESTION_TIMEOUT_MS) {
          giveUps.push(callback);
          return realSetTimeout.call(win, () => {}, 0);
        }
        return realSetTimeout.call(win, callback, delay, ...args);
      };
      try {
        await card.press();
      } finally {
        win.setTimeout = realSetTimeout;
      }
      Assert.equal(
        giveUps.length,
        1,
        "The card waits a little longer than the model call is given"
      );

      giveUps[0]();
      await el.updateComplete;
      Assert.ok(card.error(), "With no answer in time, the error is shown");
      Assert.ok(
        !card.isBusy() && !card.button().disabled,
        "and the button can be pressed again"
      );
      await card.answer(LATE);
      Assert.equal(card.name(), "", "An answer after the limit is dropped");
    });

    it("should clear the error once the user moves on", async () => {
      const { el, field } = card;
      const fail = async () => {
        await card.pressAndAnswer(NOTHING);
        Assert.ok(card.error(), "A failed press shows the error");
      };

      await fail();
      field(".monitor-name-input").focus();
      await el.updateComplete;
      Assert.ok(!card.error(), "Focusing a field of the form clears the error");

      await fail();
      card.type(".monitor-condition-input", "The price drops");
      await el.updateComplete;
      Assert.ok(!card.error(), "Editing a field clears it");

      // The blank name is what gets flagged, and it already has focus, so
      // nothing but the submit itself is left to clear the error
      await fail();
      await card.click('moz-button[type="primary"]');
      Assert.ok(
        field(".monitor-name-field .error-message"),
        "Submitting flags the blank name"
      );
      Assert.ok(!card.error(), "and clears the error of the failed suggestion");
    });

    it("should send no earlier drafts on the first press", async () => {
      await card.pressAndAnswer(FIRST);

      Assert.deepEqual(
        sentDrafts(card),
        [],
        "The first press sends no earlier drafts"
      );
    });

    it("should send the draft that was written on a retry, not what the user typed over it", async () => {
      await card.pressAndAnswer(FIRST);
      card.type(".monitor-name-input", "My own name");

      await card.pressAndAnswer(PARTIAL);

      Assert.deepEqual(
        sentDrafts(card),
        [FIRST],
        "A retry sends the draft that was written, not what the user typed over it"
      );
    });

    it("should add no draft for a failed press", async () => {
      await pressAndAnswerEach(card, [FIRST, PARTIAL, NOTHING]);

      await card.press();

      Assert.deepEqual(
        sentDrafts(card),
        [FIRST, PARTIAL],
        "Press 3 sends the drafts so far, and a failed press added none"
      );
    });

    it("should send only the three newest drafts, oldest first", async () => {
      await pressAndAnswerEach(card, [FIRST, PARTIAL, NOTHING, NAME_3]);

      await card.press();
      Assert.deepEqual(
        sentDrafts(card),
        [FIRST, PARTIAL, NAME_3],
        "Press 4 sends the drafts so far, and a failed press added none"
      );
      await card.answer(NAME_4);

      await card.press();
      Assert.deepEqual(
        sentDrafts(card),
        [PARTIAL, NAME_3, NAME_4],
        "Press 5 sends the drafts so far, and a failed press added none"
      );
      await card.answer(NAME_5);

      await card.press();
      Assert.deepEqual(
        sentDrafts(card),
        [NAME_3, NAME_4, NAME_5],
        "Press 6 sends the drafts so far, and a failed press added none"
      );
      Assert.less(sentDrafts(card).length, 5, "The oldest are let go");
    });

    it("should hand the earlier drafts to the host with the form's draft", async () => {
      let draft;
      card.el.addEventListener(
        "agent-monitor-item:draft-change",
        event => (draft = event.detail?.draft)
      );

      await pressAndAnswerEach(card, [
        FIRST,
        PARTIAL,
        NOTHING,
        NAME_3,
        NAME_4,
        NAME_5,
        NAME_6,
      ]);

      Assert.deepEqual(
        draft.previousDrafts.map(({ title, condition }) => ({
          title,
          condition,
        })),
        [NAME_4, NAME_5, NAME_6],
        "The drafts travel with the form's draft, the newest one included"
      );
    });

    it("should forget the drafts when the form is cancelled", async () => {
      await pressAndAnswerEach(card, [FIRST, SECOND]);

      await card.click("#cancel-create-button");

      await card.pressAndAnswer(FIRST);
      Assert.deepEqual(
        sentDrafts(card),
        [],
        "Cancelling the form forgets its drafts"
      );
    });

    it("should reset and forget the drafts when the form is seeded again", async () => {
      await card.pressAndAnswer(FIRST);

      card.el.draft = null;
      await reseedCard(card);

      Assert.equal(
        card.labelId(),
        SUGGEST_L10N_IDS.first,
        "Seeding the form again resets it"
      );
      await card.pressAndAnswer(SECOND);
      Assert.deepEqual(sentDrafts(card), [], "and forgets its drafts");
    });

    it("should reset and forget the drafts when the form is submitted", async () => {
      await card.pressAndAnswer(SECOND);
      const submitted = BrowserTestUtils.waitForEvent(
        card.el,
        "agent-monitor-item:submit"
      );

      await card.click('moz-button[type="primary"]');
      await submitted;
      await card.el.updateComplete;

      Assert.equal(
        card.labelId(),
        SUGGEST_L10N_IDS.first,
        "Submitting the form resets it"
      );
      await card.pressAndAnswer(FIRST);
      Assert.deepEqual(sentDrafts(card), [], "and forgets its drafts");
    });

    // A host that rebuilds the card hands the drafts back with the draft
    it("should offer a retry with the earlier drafts of a restored draft", async () => {
      card.el.draft = { suggested: true, previousDrafts: [FIRST, SECOND] };

      await reseedCard(card);

      Assert.equal(
        card.labelId(),
        SUGGEST_L10N_IDS.retry,
        "A restored draft that was suggested comes back offering a retry"
      );
      await card.press();
      Assert.deepEqual(
        sentDrafts(card),
        [FIRST, SECOND],
        "with its earlier drafts"
      );
    });

    it("should keep keyboard focus on the button", async () => {
      const { el, win } = card;
      const doc = win.document;
      const button = card.button();
      const innerButton = button.shadowRoot.querySelector("button");
      // The element that has focus, however many shadow roots down it is
      const focused = () => {
        let active = doc.activeElement;
        while (active?.shadowRoot?.activeElement) {
          active = active.shadowRoot.activeElement;
        }
        return active;
      };
      const pressAndLoseFocus = async () => {
        const blurred = BrowserTestUtils.waitForEvent(innerButton, "blur");
        await card.press();
        await blurred;
        Assert.equal(
          focused(),
          doc.body,
          "Disabling the button moves focus back to the page"
        );
      };
      const answerAndSettle = async suggestion => {
        await card.answer(suggestion);
        await new Promise(resolve => win.requestAnimationFrame(resolve));
      };

      button.focus();
      Assert.equal(focused(), innerButton, "The button has keyboard focus");
      await pressAndLoseFocus();
      let refocused = BrowserTestUtils.waitForEvent(innerButton, "focus");
      await card.answer(FIRST);
      await refocused;
      Assert.ok(
        !innerButton.disabled,
        "The answer puts focus back on a button that can be pressed"
      );

      await pressAndLoseFocus();
      refocused = BrowserTestUtils.waitForEvent(innerButton, "focus");
      await card.answer(NOTHING);
      await refocused;
      Assert.equal(focused(), innerButton, "A failure puts focus back too");
      Assert.ok(
        card.error(),
        "which leaves the error up: the button is no field"
      );

      await pressAndLoseFocus();
      el.shadowRoot.querySelector(".monitor-name-input").focus();
      const nameFocus = focused();
      Assert.notEqual(nameFocus, doc.body, "The user moved on to the name");
      await answerAndSettle(SECOND);
      Assert.equal(
        focused(),
        nameFocus,
        "Focus the user moved while waiting is left where it is"
      );

      nameFocus.blur();
      await card.press();
      await answerAndSettle(FIRST);
      Assert.equal(
        focused(),
        doc.body,
        "A press that did not come from a focused button gives it no focus"
      );
    });

    // The card's widths in the chat sidebar at 412, 340, 280 and 216 px, with
    // every label the button gets, with and without the error line
    describe("with the create header at narrow widths", () => {
      it("should put the error line on a row of its own under the header", () => {
        const header = card.field(".create-header");
        const status = card.field(".suggest-status");

        Assert.ok(
          !header.contains(status) && header.nextElementSibling === status,
          "The error line is a row of its own under the header, not part of it"
        );
      });

      it("should fit the header in a 360px card before a press", async () => {
        await assertHeaderFits(card, 360, "before a press");
      });

      it("should fit the header in a 288px card before a press", async () => {
        await assertHeaderFits(card, 288, "before a press");
      });

      it("should fit the header in a 228px card before a press", async () => {
        await assertHeaderFits(card, 228, "before a press");
      });

      it("should fit the header in a 164px card before a press", async () => {
        await assertHeaderFits(card, 164, "before a press");
      });

      it("should fit the header in a 360px card while waiting", async () => {
        await assertHeaderFits(card, 360, "while waiting");
      });

      it("should fit the header in a 288px card while waiting", async () => {
        await assertHeaderFits(card, 288, "while waiting");
      });

      it("should fit the header in a 228px card while waiting", async () => {
        await assertHeaderFits(card, 228, "while waiting");
      });

      it("should fit the header in a 164px card while waiting", async () => {
        await assertHeaderFits(card, 164, "while waiting");
      });

      it("should fit the header and its error in a 360px card after a failed press", async () => {
        await assertHeaderFits(card, 360, "after a failed press");
      });

      it("should fit the header and its error in a 288px card after a failed press", async () => {
        await assertHeaderFits(card, 288, "after a failed press");
      });

      it("should fit the header and its error in a 228px card after a failed press", async () => {
        await assertHeaderFits(card, 228, "after a failed press");
      });

      it("should fit the header and its error in a 164px card after a failed press", async () => {
        await assertHeaderFits(card, 164, "after a failed press");
      });

      it("should fit the header in a 360px card after a draft", async () => {
        await assertHeaderFits(card, 360, "after a draft");
      });

      it("should fit the header in a 288px card after a draft", async () => {
        await assertHeaderFits(card, 288, "after a draft");
      });

      it("should fit the header in a 228px card after a draft", async () => {
        await assertHeaderFits(card, 228, "after a draft");
      });

      it("should fit the header in a 164px card after a draft", async () => {
        await assertHeaderFits(card, 164, "after a draft");
      });

      it("should fit the header and its error in a 360px card after a failed retry", async () => {
        await assertHeaderFits(card, 360, "after a failed retry");
      });

      it("should fit the header and its error in a 288px card after a failed retry", async () => {
        await assertHeaderFits(card, 288, "after a failed retry");
      });

      it("should fit the header and its error in a 228px card after a failed retry", async () => {
        await assertHeaderFits(card, 228, "after a failed retry");
      });

      it("should fit the header and its error in a 164px card after a failed retry", async () => {
        await assertHeaderFits(card, 164, "after a failed retry");
      });
    });
  });

  it("should only show the button with a page or chat to go on", async () => {
    const card = await seedCreateCard(browser, {});
    const { el, requests, field } = card;
    Assert.ok(!card.button(), "A blank form with no chat has no button");
    Assert.ok(
      field(".create-header .monitor-card-state-title"),
      "The form still has its title"
    );

    await card.addPage(SUGGESTION_PAGE);
    await card.pressAndAnswer(NOTHING);
    Assert.ok(card.error(), "With a page the button is there, and can fail");
    await card.removePages();
    Assert.ok(
      !card.button() && !card.error(),
      "The button and its error go away with the last page"
    );
    await card.addPage(SUGGESTION_PAGE);
    Assert.ok(
      card.button() && !card.error(),
      "The error does not come back with the button"
    );
    await card.removePages();

    el.hasChatContext = true;
    await el.updateComplete;
    await card.pressAndAnswer(FIRST);
    Assert.deepEqual(
      requests.at(-1).watchUrls,
      [],
      "Chat to draw on is enough: the card asks with no pages"
    );
    Assert.equal(card.name(), FIRST.title, "and fills the form");

    el.canSuggest = false;
    await card.addPage(SUGGESTION_PAGE);
    Assert.ok(
      !field(".suggest-button, .suggest-status"),
      "A host that turned suggestions off gets no button, with a page and with chat"
    );
    Assert.ok(
      field(".create-header .monitor-card-state-title"),
      "The form still has its title"
    );

    el.selfContained = false;
    await el.updateComplete;
    Assert.ok(
      !field(".create-top, .create-header"),
      "A host with its own title gets no empty header row"
    );
  });

  it("should not show the button on the edit form", async () => {
    const el = browser.contentDocument.getElementById(
      "test-agent-monitor-item"
    );
    let requests = 0;
    el.addEventListener(
      "agent-monitor-item:request-suggestion",
      () => requests++
    );
    el.agent = {
      id: "agent-1",
      monitorName: "Trail Runner 2 price",
      watchUrls: [SUGGESTION_PAGE],
      condition: "the price drops",
      status: { label: "Active", kind: "watching" },
    };
    el.mode = "display";
    el.expanded = true;
    el.editing = true;
    await el.updateComplete;
    Assert.ok(
      el.shadowRoot.querySelector(".monitor-condition-input"),
      "The edit form is open"
    );
    Assert.ok(
      !el.shadowRoot.querySelector(".suggest-button"),
      "Only the create form has the button"
    );
    Assert.equal(requests, 0, "and nothing is asked for");
  });
});

// How each state the button can be in is reached, and whether it shows the
// error line
const HEADER_STATES = {
  "before a press": { reach: () => {}, hasError: false },
  "while waiting": { reach: card => card.press(), hasError: false },
  "after a failed press": {
    reach: card => card.pressAndAnswer(NOTHING),
    hasError: true,
  },
  "after a draft": {
    reach: card => card.pressAndAnswer(FIRST),
    hasError: false,
  },
  "after a failed retry": {
    reach: card => pressAndAnswerEach(card, [FIRST, NOTHING]),
    hasError: true,
  },
};

/**
 * Checks that the button and its error line fit the create header of a card
 * of the given width, against how far the form overflows without the button.
 *
 * @param {object} card - The card seedCreateCard returned
 * @param {number} width - The card's width in px
 * @param {string} state - A key of HEADER_STATES to put the button in
 */
async function assertHeaderFits(card, width, state) {
  const { el, field } = card;
  const { reach, hasError } = HEADER_STATES[state];
  const header = field(".create-header");
  const title = field(".monitor-card-state-title");
  const status = () => field(".suggest-status");
  const rect = node => node.getBoundingClientRect();
  await settleCard(card);
  const oneLine = rect(title).height;
  const titleWidth = rect(title.parentNode).width;
  Assert.greater(oneLine, 0, "The title is laid out");
  // How far the rest of the form overflows without the button. At the
  // narrowest the form's own buttons already do.
  el.canSuggest = false;
  el.style.width = `${width}px`;
  await el.updateComplete;
  const withoutButton = cardOverflow(card);
  el.canSuggest = true;
  await settleCard(card);

  await reach(card);
  await settleCard(card);

  const where = `${width}px ${state}`;
  const button = card.button();
  // Checks the resolved text: an empty label would hide an overflow
  Assert.ok(button.textContent.trim(), `The button has a label at ${where}`);
  Assert.lessOrEqual(
    header.scrollWidth,
    header.clientWidth,
    `Nothing overflows the header at ${where}`
  );
  Assert.lessOrEqual(
    cardOverflow(card),
    withoutButton,
    `The button adds no overflow to the card at ${where}`
  );
  Assert.ok(
    Math.round(rect(button).right) <= Math.round(rect(header).right) &&
      Math.round(rect(button).left) >= Math.round(rect(header).left),
    `The button sits inside the card at ${where}`
  );
  if (titleWidth <= header.clientWidth) {
    Assert.equal(
      rect(title).height,
      oneLine,
      `The title stays on one line at ${where}`
    );
  }
  Assert.equal(
    !!card.error(),
    hasError,
    `The error shows only when there is one at ${where}`
  );
  if (hasError) {
    Assert.greaterOrEqual(
      Math.round(rect(status()).top),
      Math.round(rect(header).bottom),
      `The error sits under the header at ${where}`
    );
    Assert.equal(
      Math.round(rect(status()).width),
      Math.round(rect(header).width),
      `on a row as wide as the header at ${where}`
    );
  }
}

/**
 * Waits for the card and its button to render, translate and lay out.
 *
 * @param {object} card - The card seedCreateCard returned
 */
async function settleCard(card) {
  await card.el.updateComplete;
  await card.button()?.updateComplete;
  await card.win.document.l10n.translateFragment(card.el.shadowRoot);
  await new Promise(resolve => card.win.requestAnimationFrame(resolve));
}

/**
 * @param {object} card - The card seedCreateCard returned
 * @returns {number} How far the form overflows the card, in px
 */
function cardOverflow(card) {
  const form = card.field(".monitor-card");
  return form.scrollWidth - form.clientWidth;
}

/**
 * Presses "Write it for me" once for each suggestion and answers with it.
 *
 * @param {object} card - The card seedCreateCard returned
 * @param {object[]} suggestions - The answers, in order
 */
async function pressAndAnswerEach(card, suggestions) {
  for (const suggestion of suggestions) {
    await card.pressAndAnswer(suggestion);
  }
}

/**
 * @param {object} card - The card seedCreateCard returned
 * @returns {object[]} The earlier drafts the newest request sent
 */
function sentDrafts(card) {
  return card.requests.at(-1).previousDrafts;
}

/**
 * Seeds the card's form again with the page to watch.
 *
 * @param {object} card - The card seedCreateCard returned
 */
async function reseedCard(card) {
  card.el.agent = { watchUrls: [SUGGESTION_PAGE] };
  await card.el.updateComplete;
}

/**
 * @param {?nsIAccessible} accessible
 * @returns {string} The text a screen reader finds under the accessible
 */
function accessibleText(accessible) {
  if (!accessible) {
    return "";
  }
  if (accessible.role === Ci.nsIAccessibleRole.ROLE_TEXT_LEAF) {
    return accessible.name;
  }
  let text = "";
  for (let index = 0; index < accessible.childCount; index++) {
    text += accessibleText(accessible.getChildAt(index));
  }
  return text;
}

/**
 * Seeds the test page's card as a create form whose host is the test: it
 * records the suggestions the card asks for and answers them by hand. The
 * presses that go through a real host are in
 * browser_aiwindow_monitor_suggest_*.js.
 *
 * @param {MozBrowser} browser - The test page's browser
 * @param {object} [agent] - What the form is seeded with
 * @returns {Promise<object>} The card and ways to read and drive it
 */
async function seedCreateCard(
  browser,
  agent = { watchUrls: [SUGGESTION_PAGE] }
) {
  const win = browser.contentWindow;
  const el = win.document.getElementById("test-agent-monitor-item");
  const requests = [];
  el.addEventListener("agent-monitor-item:request-suggestion", event =>
    requests.push({
      requestId: event.detail.requestId,
      watchUrls: [...event.detail.watchUrls],
      previousDrafts: event.detail.previousDrafts.map(
        ({ title, condition }) => ({ title, condition })
      ),
    })
  );
  el.agent = agent;
  el.mode = "create";
  await el.updateComplete;

  const field = selector => el.shadowRoot.querySelector(selector);
  return {
    win,
    el,
    requests,
    field,
    button: () => field(".suggest-button"),
    labelId: () => field(".suggest-button").dataset.l10nId,
    isBusy: () => field(".suggest-button").iconSrc === LOADING_ICON,
    /**
     * @param {string} text
     * @returns {Promise<void>} Once the status line's live region reads the
     *   text in the accessibility tree
     */
    announces(text) {
      const accService = Cc["@mozilla.org/accessibilityService;1"].getService(
        Ci.nsIAccessibilityService
      );
      const region = field(".suggest-status");
      const isAnnounced = () =>
        accessibleText(accService.getAccessibleFor(region)).trim() === text;
      if (isAnnounced()) {
        return Promise.resolve();
      }
      return TestUtils.topicObserved("accessible-event", subject => {
        const { DOMNode } = subject.QueryInterface(Ci.nsIAccessibleEvent);
        return DOMNode?.ownerDocument === win.document && isAnnounced();
      });
    },
    error: () => field(".suggest-status .error-message"),
    name: () => field(".monitor-name-input").value,
    condition: () => field(".monitor-condition-input").value,
    type(selector, text) {
      const input = field(selector);
      input.value = text;
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
    },
    async click(selector) {
      field(selector).click();
      await el.updateComplete;
      await field(".suggest-button")?.updateComplete;
    },
    press() {
      return this.click(".suggest-button");
    },
    /**
     * @param {object} suggestion
     * @param {object} [request] - The request to answer, the newest if left out
     */
    async answer(suggestion, request = requests.at(-1)) {
      el.dispatchEvent(
        new win.CustomEvent("agent-monitor-item:suggestion", {
          detail: { requestId: request.requestId, ...suggestion },
        })
      );
      await el.updateComplete;
      await field(".suggest-button")?.updateComplete;
    },
    async pressAndAnswer(suggestion) {
      await this.press();
      await this.answer(suggestion);
    },
    async addPage(url) {
      el.pendingUrl = url;
      await el.updateComplete;
      await this.click(".add-page-btn");
    },
    async removePages() {
      for (const chip of el.shadowRoot.querySelectorAll("smartwindow-chip")) {
        chip.dispatchEvent(new win.CustomEvent("smartwindow-chip:remove"));
      }
      await el.updateComplete;
    },
  };
}
