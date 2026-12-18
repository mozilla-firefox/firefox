/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const {
  DYNAMIC_SLOT,
  MAX_SIDEBAR_STARTERS,
  STARTER_LAYOUTS,
  STARTER_SOURCE,
  fillStarterSlots,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/StarterSlots.sys.mjs"
);

const chat = text => ({ text, type: "chat" });
const resume = id => ({
  text: `Pick up ${id}`,
  type: "resume",
  memory: { id },
});
const texts = starters => starters.map(s => s.text ?? s.type);

describe("fillStarterSlots", () => {
  describe("the sidebar layout", () => {
    it("replaces static starters with model starters", () => {
      const { starters, settled } = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.SIDEBAR_LLM]: { items: [chat("a"), chat("b")] },
        [STARTER_SOURCE.STATIC]: { items: [chat("x"), chat("y"), chat("z")] },
      });
      Assert.deepEqual(texts(starters), ["a", "b"]);
      Assert.ok(settled);
    });

    it("falls back to static starters", () => {
      const { starters } = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.SIDEBAR_LLM]: { items: [] },
        [STARTER_SOURCE.STATIC]: { items: [chat("x"), chat("y"), chat("z")] },
      });
      Assert.deepEqual(texts(starters), ["x", "y", "z"]);
    });

    it("puts a resume starter in the reserved slot", () => {
      const { starters } = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.RESUME]: { items: [resume("m1"), resume("m2")] },
        [STARTER_SOURCE.SIDEBAR_LLM]: { items: [chat("a"), chat("b")] },
      });
      Assert.deepEqual(texts(starters), ["Pick up m1", "a", "b"]);

      const withStatic = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.RESUME]: { items: [resume("m1")] },
        [STARTER_SOURCE.STATIC]: { items: [chat("x"), chat("y"), chat("z")] },
      });
      Assert.deepEqual(texts(withStatic.starters), ["Pick up m1", "x", "y"]);
      Assert.equal(
        withStatic.starters.length,
        MAX_SIDEBAR_STARTERS,
        "The row is capped"
      );
    });
  });

  describe("pending sources", () => {
    it("holds a reserved slot only for a likely source", () => {
      const likely = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.RESUME]: { pending: true, likely: true },
        [STARTER_SOURCE.SIDEBAR_LLM]: { items: [chat("a"), chat("b")] },
      });
      Assert.deepEqual(texts(likely.starters), ["skeleton", "a", "b"]);
      Assert.ok(!likely.settled, "Not settled while a source is pending");

      const unlikely = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.RESUME]: { pending: true },
        [STARTER_SOURCE.SIDEBAR_LLM]: { items: [chat("a"), chat("b")] },
      });
      Assert.deepEqual(
        texts(unlikely.starters),
        ["a", "b"],
        "A pending source that is not likely collapses its slot"
      );
    });

    it("blocks lower-priority dynamic sources", () => {
      const { starters, settled } = fillStarterSlots(STARTER_LAYOUTS.sidebar, {
        [STARTER_SOURCE.RESUME]: { items: [resume("m1")] },
        [STARTER_SOURCE.SIDEBAR_LLM]: { pending: true },
        [STARTER_SOURCE.STATIC]: { items: [chat("x")] },
      });
      Assert.deepEqual(
        texts(starters),
        ["Pick up m1"],
        "Lower-priority dynamic sources wait for pending higher-priority ones"
      );
      Assert.ok(!settled);
    });
  });

  describe("reserved slots", () => {
    it("fall back to dynamic starters unless they collapse", () => {
      const layout = {
        maxItems: 3,
        slots: [
          { reserved: [STARTER_SOURCE.RESUME] },
          DYNAMIC_SLOT,
          DYNAMIC_SLOT,
        ],
        dynamic: { sources: [STARTER_SOURCE.STATIC] },
      };
      const { starters } = fillStarterSlots(layout, {
        [STARTER_SOURCE.STATIC]: { items: [chat("x"), chat("y"), chat("z")] },
      });
      Assert.deepEqual(texts(starters), ["x", "y", "z"]);
    });

    it("take the first source with starters", () => {
      const layout = {
        maxItems: 2,
        slots: [{ reserved: ["action", STARTER_SOURCE.RESUME] }, DYNAMIC_SLOT],
        dynamic: { sources: [STARTER_SOURCE.STATIC] },
      };
      const { starters } = fillStarterSlots(layout, {
        [STARTER_SOURCE.RESUME]: { items: [resume("m1")] },
        [STARTER_SOURCE.STATIC]: { items: [chat("x")] },
      });
      Assert.deepEqual(
        texts(starters),
        ["Pick up m1", "x"],
        "An empty higher-priority source yields to the next reserved source"
      );
    });
  });

  describe("the fullpage layout", () => {
    it("shows duplicate starters once", () => {
      const { starters } = fillStarterSlots(STARTER_LAYOUTS.fullpage, {
        [STARTER_SOURCE.RESUME]: { items: [resume("m1"), resume("m1")] },
        [STARTER_SOURCE.STATIC]: {
          items: [chat("Hello"), chat(" hello "), chat("x")],
        },
      });
      Assert.deepEqual(texts(starters), ["Pick up m1", "Hello", "x"]);
    });

    it("puts resume starters before static ones", () => {
      const staticItems = [chat("x"), chat("y"), chat("z")];
      const { starters } = fillStarterSlots(STARTER_LAYOUTS.fullpage, {
        [STARTER_SOURCE.RESUME]: {
          items: ["m1", "m2", "m3", "m4"].map(resume),
        },
        [STARTER_SOURCE.STATIC]: { items: staticItems },
      });
      Assert.deepEqual(texts(starters), [
        "Pick up m1",
        "Pick up m2",
        "Pick up m3",
        "x",
        "y",
        "z",
      ]);

      const noResume = fillStarterSlots(STARTER_LAYOUTS.fullpage, {
        [STARTER_SOURCE.STATIC]: { items: staticItems },
      });
      Assert.deepEqual(noResume.starters, staticItems);
    });
  });
});
