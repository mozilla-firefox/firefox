/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// javascript: URIs don't enter session history anymore. Restoring them from
// old session store data could hit assertions, see bug 2055693.

const PAGE = "https://example.com/";
const JS_PAGE = "javascript:'x'";
const JS_FRAME_PAGE = `data:text/html,<iframe src="${JS_PAGE}"></iframe>`;

async function restoreState(state) {
  let tab = BrowserTestUtils.addTab(gBrowser, "about:blank");
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, {
    wantLoad: "about:blank",
  });
  await promiseTabState(tab, state);
  return tab;
}

add_task(async function test_toplevel_javascript_uri() {
  let tab = await restoreState({
    entries: [
      { url: JS_PAGE, triggeringPrincipal_base64 },
      { url: PAGE, triggeringPrincipal_base64 },
    ],
    index: 2,
  });

  let history = tab.linkedBrowser.browsingContext.sessionHistory;
  is(history.count, 1, "javascript: entry was skipped");
  is(history.getEntryAtIndex(0).URI.spec, PAGE, "Other entry was restored");

  BrowserTestUtils.removeTab(tab);
});

add_task(async function test_subframe_javascript_uri() {
  let tab = await restoreState({
    entries: [
      {
        url: JS_FRAME_PAGE,
        triggeringPrincipal_base64,
        children: [{ url: JS_PAGE, triggeringPrincipal_base64 }],
      },
    ],
  });

  let history = tab.linkedBrowser.browsingContext.sessionHistory;
  is(history.count, 1, "Top-level entry was restored");
  let entry = history.getEntryAtIndex(0);
  is(entry.URI.spec, JS_FRAME_PAGE, "Top-level entry has the right URI");
  for (let i = 0; i < entry.childCount; i++) {
    ok(
      !entry.GetChildAt(i)?.URI.schemeIs("javascript"),
      `javascript: child entry was skipped ${entry.GetChildAt(i)?.URI.spec}`
    );
  }

  BrowserTestUtils.removeTab(tab);
});
