/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The new document of a cross-document view transition is scrolled to a
// fragment, and scroll anchoring adjusts the scroll position during the
// transition. After the transition, APZ and layout must have the same scroll
// position.

const BASE = getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content",
  "https://example.com"
);
const PAGE1 = BASE + "file_vt_scroll_anchoring_page1.html";

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["dom.viewTransitions.cross-document.enabled", true],
      ["layout.css.scroll-anchoring.enabled", true],
    ],
  });
});

add_task(async function test_scroll_position_after_cross_doc_vt() {
  await BrowserTestUtils.withNewTab({ gBrowser, url: PAGE1 }, async browser => {
    const loaded = BrowserTestUtils.browserLoaded(browser, false, u =>
      u.includes("file_vt_scroll_anchoring_page2.html")
    );
    await SpecialPowers.spawn(browser, [], () => {
      content.scrollTo(0, content.document.body.scrollHeight);
      content.document.getElementById("next").click();
    });
    await loaded;

    const result = await SpecialPowers.spawn(browser, [], async () => {
      const win = content;
      if (!win.wrappedJSObject.vtDone) {
        const vt = await new Promise(resolve => {
          win.addEventListener("vtfinished", () => resolve(true), {
            once: true,
          });
          win.addEventListener("vtnone", () => resolve(false), { once: true });
        });
        if (!vt) {
          return { noVT: true };
        }
      }
      // Paint the latest layout changes, then make APZ send its pending repaint
      // requests, which contain its scroll position.
      await new Promise(r =>
        win.requestAnimationFrame(() => win.requestAnimationFrame(r))
      );
      await new Promise(resolve => {
        const onFlushed = () => {
          Services.obs.removeObserver(onFlushed, "apz-repaints-flushed");
          resolve();
        };
        Services.obs.addObserver(onFlushed, "apz-repaints-flushed");
        if (!win.windowUtils.flushApzRepaints()) {
          onFlushed();
        }
      });
      return {
        targetTop: win.document.getElementById("target").getBoundingClientRect()
          .top,
        scrollY: win.scrollY,
        visualTop: win.visualViewport.pageTop,
      };
    });

    if (result.noVT) {
      todo(false, "The navigation did not start a view transition");
      return;
    }
    info(JSON.stringify(result));
    Assert.lessOrEqual(
      Math.abs(result.targetTop),
      5,
      "The fragment target is at the top of the viewport"
    );
    Assert.lessOrEqual(
      Math.abs(result.scrollY - result.visualTop),
      1,
      "The layout and visual scroll positions are the same"
    );
  });
});
