/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TWO_MEMORIES = [
  { memory_summary: "User is vegan" },
  { memory_summary: "User has a cat" },
];
const ONE_MEMORY = [{ memory_summary: "User is vegan" }];

let browser;

add_setup(async function () {
  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    new URL("test_applied_memories_page.html", getRootDirectory(gTestPath)).href
  );
  registerCleanupFunction(() =>
    BrowserTestUtils.removeTab(tab, { skipSessionStore: true })
  );
  browser = tab.linkedBrowser;
});

describe("applied-memories-button", () => {
  describe("with two memories", () => {
    beforeEach(async () => {
      await resetAppliedMemoriesButton(browser, { memories: TWO_MEMORIES });
    });

    it("starts with the popover closed and inert", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const button = content.document.getElementById("test-button");

        const popover = button.shadowRoot.querySelector(".popover");

        Assert.ok(popover, "Popover element exists");
        Assert.ok(
          !popover.classList.contains("open"),
          "Popover is initially closed"
        );
        Assert.ok(popover.inert, "Popover is inert when closed");
      });
    });

    it("opens the popover from the trigger", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const button = content.document.getElementById("test-button");
        const trigger = button.shadowRoot.querySelector(
          "moz-button.memories-trigger"
        );
        Assert.ok(trigger, "Found memories trigger");

        trigger.click();
        await button.updateComplete;

        const popover = button.shadowRoot.querySelector(".popover");
        Assert.ok(
          popover.classList.contains("open"),
          "Popover opens after trigger click"
        );
        Assert.ok(!popover.inert, "Popover is not inert when open");
        Assert.equal(
          button.shadowRoot.querySelectorAll(".memories-list-item").length,
          2,
          "Two memories rendered initially"
        );
      });
    });

    describe("with the popover open", () => {
      beforeEach(async () => {
        await SpecialPowers.spawn(browser, [], async () => {
          const button = content.document.getElementById("test-button");
          button.shadowRoot
            .querySelector("moz-button.memories-trigger")
            .click();
          await button.updateComplete;
        });
      });

      it("fires remove-applied-memory from a remove button", async () => {
        await SpecialPowers.spawn(browser, [], async () => {
          const button = content.document.getElementById("test-button");
          const removeButton = button.shadowRoot.querySelector(
            ".memories-list-item .memories-remove-button"
          );
          Assert.ok(removeButton, "Found remove button for first memory");
          let removeEventDetail = null;
          button.addEventListener(
            "remove-applied-memory",
            evt => {
              removeEventDetail = evt.detail;
            },
            { once: true }
          );

          removeButton.click();
          button.appliedMemories = [{ memory_summary: "User has a cat" }];
          await button.updateComplete;

          Assert.equal(
            button.shadowRoot.querySelectorAll(".memories-list-item").length,
            1,
            "One memory remains after removal"
          );
          Assert.ok(removeEventDetail, "remove-applied-memory event fired");
          Assert.equal(
            removeEventDetail.messageId,
            "msg-1",
            "Event includes messageId"
          );
          Assert.equal(
            removeEventDetail.memory.memory_summary,
            "User is vegan",
            "Event includes memory"
          );
        });
      });

      it("fires retry-without-memories from its button", async () => {
        await SpecialPowers.spawn(browser, [], async () => {
          const button = content.document.getElementById("test-button");
          const retryWithoutMemoriesButton = button.shadowRoot.querySelector(
            ".retry-without-memories-button"
          );
          Assert.ok(
            retryWithoutMemoriesButton,
            "Found retry-without-memories button"
          );
          let retryEventDetail = null;
          button.addEventListener(
            "retry-without-memories",
            evt => {
              retryEventDetail = evt.detail;
            },
            { once: true }
          );

          retryWithoutMemoriesButton.click();

          Assert.ok(retryEventDetail, "retry-without-memories event fired");
          Assert.equal(
            retryEventDetail.messageId,
            "msg-1",
            "Event includes messageId"
          );
        });
      });

      describe("on an outside click", () => {
        beforeEach(() => {
          // We intentionally turn off this a11y check, because the following
          // click is sent on an arbitrary web content that is not expected to
          // be tested by itself with the browser mochitests, therefore this
          // rule check shall be ignored by a11y-checks suite.
          AccessibilityUtils.setEnv({ mustHaveAccessibleRule: false });
        });

        afterEach(() => {
          AccessibilityUtils.resetEnv();
        });

        it("closes the popover", async () => {
          await SpecialPowers.spawn(browser, [], async () => {
            const button = content.document.getElementById("test-button");

            content.document.body.click();
            await button.updateComplete;

            Assert.ok(
              !button.shadowRoot
                .querySelector(".popover")
                .classList.contains("open"),
              "Popover closes on outside click"
            );
          });
        });
      });

      describe("from the keyboard", () => {
        it("focuses the first delete button on open", async () => {
          const { count, focused } = await getDeleteButtonFocus(browser);

          Assert.equal(count, 2, "Two remove buttons rendered");
          Assert.equal(focused, 0, "First delete button focused on open");
        });

        it("moves to the next delete button on ArrowDown", async () => {
          await pressKey(browser, "ArrowDown", ".memories-remove-button", 0);

          const { focused } = await getDeleteButtonFocus(browser);
          Assert.equal(focused, 1, "ArrowDown moves to second delete button");
        });

        it("wraps ArrowDown from the last delete button to the first", async () => {
          await focusDeleteButton(browser, 1);

          await pressKey(browser, "ArrowDown", ".memories-remove-button", 1);

          const { focused } = await getDeleteButtonFocus(browser);
          Assert.equal(focused, 0, "ArrowDown wraps to first delete button");
        });

        it("wraps ArrowUp from the first delete button to the last", async () => {
          await pressKey(browser, "ArrowUp", ".memories-remove-button", 0);

          const { focused } = await getDeleteButtonFocus(browser);
          Assert.equal(focused, 1, "ArrowUp wraps to last delete button");
        });

        it("jumps to the first delete button on Home", async () => {
          await focusDeleteButton(browser, 1);

          await pressKey(browser, "Home", ".memories-remove-button", 1);

          const { focused } = await getDeleteButtonFocus(browser);
          Assert.equal(focused, 0, "Home jumps to first delete button");
        });

        it("jumps to the last delete button on End", async () => {
          await pressKey(browser, "End", ".memories-remove-button", 0);

          const { focused } = await getDeleteButtonFocus(browser);
          Assert.equal(focused, 1, "End jumps to last delete button");
        });

        it("closes the popover on Tab from the retry button", async () => {
          await SpecialPowers.spawn(browser, [], async () => {
            content.document
              .getElementById("test-button")
              .shadowRoot.querySelector(".retry-without-memories-button")
              .focus();
          });

          await pressKey(browser, "Tab", ".retry-without-memories-button");

          await SpecialPowers.spawn(browser, [], async () => {
            Assert.ok(
              !content.document.getElementById("test-button").open,
              "Tab from retry button closes popover"
            );
          });
        });

        it("closes the popover on Escape and focuses the trigger", async () => {
          await pressKey(browser, "Escape", ".memories-remove-button", 0);

          await SpecialPowers.spawn(browser, [], async () => {
            const button = content.document.getElementById("test-button");
            const root = button.shadowRoot;
            Assert.ok(!button.open, "Escape closes popover");
            Assert.equal(
              root.activeElement,
              root.querySelector("moz-button.memories-trigger"),
              "Escape returns focus to trigger"
            );
            Assert.ok(
              root.querySelector(".popover").inert,
              "Popover is inert after Escape"
            );
          });
        });
      });
    });
  });

  describe("with one memory", () => {
    beforeEach(async () => {
      await resetAppliedMemoriesButton(browser, { memories: ONE_MEMORY });
    });

    it("opens the popover with the callout once showCallout is set", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const button = content.document.getElementById("test-button");
        let toggleEventDetail = null;
        button.addEventListener(
          "toggle-applied-memories",
          evt => {
            toggleEventDetail = evt.detail;
          },
          { once: true }
        );

        button.showCallout = true;
        await button.updateComplete;

        Assert.ok(button.open, "Popover auto-opens when showCallout is set");
        Assert.ok(
          button.shadowRoot
            .querySelector(".popover")
            .classList.contains("open"),
          "Popover has open class"
        );
        Assert.ok(toggleEventDetail, "toggle-applied-memories event fired");
        Assert.equal(
          toggleEventDetail.open,
          true,
          "Event detail indicates open"
        );
        Assert.ok(
          button.shadowRoot.querySelector(".memories-callout"),
          "Callout element is rendered"
        );
      });
    });
  });

  describe("with one memory and the callout shown", () => {
    beforeEach(async () => {
      await resetAppliedMemoriesButton(browser, {
        memories: ONE_MEMORY,
        showCallout: true,
      });
    });

    it("fires manage-memories from the manage button", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        const button = content.document.getElementById("test-button");
        const manageButton = button.shadowRoot.querySelector(
          ".manage-memories-button"
        );
        Assert.ok(manageButton, "Found manage memories button");
        let manageEventFired = false;
        button.addEventListener(
          "manage-memories",
          () => {
            manageEventFired = true;
          },
          { once: true }
        );

        manageButton.click();

        Assert.ok(manageEventFired, "manage-memories event fired");
      });
    });
  });
});

/**
 * Replaces the page's applied-memories-button with a new one for message
 * "msg-1", so no state carries over from the previous test.
 *
 * @param {MozBrowser} pageBrowser
 * @param {object} options
 * @param {Array<{memory_summary: string}>} options.memories - Applied memories
 * @param {boolean} [options.showCallout]
 */
async function resetAppliedMemoriesButton(
  pageBrowser,
  { memories, showCallout = false }
) {
  await SpecialPowers.spawn(
    pageBrowser,
    [memories, showCallout],
    async (appliedMemories, callout) => {
      await content.customElements.whenDefined("applied-memories-button");
      const button = content.document.createElement("applied-memories-button");
      button.id = "test-button";
      button.messageId = "msg-1";
      button.appliedMemories = appliedMemories;
      button.showCallout = callout;
      content.document.getElementById("test-button").replaceWith(button);
      await button.updateComplete;
    }
  );
}

/**
 * Dispatches a keydown on an element in the button's shadow root.
 *
 * @param {MozBrowser} pageBrowser
 * @param {string} key
 * @param {string} selector - Selects the elements to pick the target from
 * @param {number} [index] - Which of the matching elements gets the keydown
 */
async function pressKey(pageBrowser, key, selector, index = 0) {
  await SpecialPowers.spawn(
    pageBrowser,
    [key, selector, index],
    async (pressedKey, targetSelector, targetIndex) => {
      const button = content.document.getElementById("test-button");
      button.shadowRoot
        .querySelectorAll(targetSelector)
        [targetIndex].dispatchEvent(
          new content.KeyboardEvent("keydown", {
            key: pressedKey,
            bubbles: true,
            composed: true,
          })
        );
      await button.updateComplete;
    }
  );
}

/**
 * @param {MozBrowser} pageBrowser
 * @param {number} index - The delete button to focus
 */
async function focusDeleteButton(pageBrowser, index) {
  await SpecialPowers.spawn(pageBrowser, [index], async i => {
    const root = content.document.getElementById("test-button").shadowRoot;
    const deleteButton = root.querySelectorAll(".memories-remove-button")[i];
    deleteButton.focus();
    Assert.equal(
      root.activeElement,
      deleteButton,
      `Delete button ${i} has focus`
    );
  });
}

/**
 * @param {MozBrowser} pageBrowser
 * @returns {Promise<{count: number, focused: number}>} How many delete
 *   buttons the popover shows, and the index of the focused one (-1 if none).
 */
function getDeleteButtonFocus(pageBrowser) {
  return SpecialPowers.spawn(pageBrowser, [], () => {
    const root = content.document.getElementById("test-button").shadowRoot;
    const deleteButtons = [...root.querySelectorAll(".memories-remove-button")];
    return {
      count: deleteButtons.length,
      focused: deleteButtons.indexOf(root.activeElement),
    };
  });
}
