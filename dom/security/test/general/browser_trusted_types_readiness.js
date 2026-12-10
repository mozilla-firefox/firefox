"use strict";

const PAGE =
  getRootDirectory(gTestPath).replace(
    "chrome://mochitests/content",
    "https://example.com"
  ) + "file_trusted_types_readiness.sjs";

const PREF = "dom.security.trusted_types.readiness_telemetry.enabled";

function snapshot() {
  const labels = Glean.security.trustedTypesReadiness.testGetValue() ?? {};
  return {
    labels,
    destroyed: Glean.useCounter.contentDocumentsDestroyed.testGetValue() ?? 0,
  };
}

function loadAndDestroy(query, expectedLabel, expectedDocuments = 1) {
  return loadURLAndDestroy(
    `${PAGE}?${query}`,
    expectedLabel,
    expectedDocuments
  );
}

async function loadURLAndDestroy(url, expectedLabel, expectedDocuments = 1) {
  await Services.fog.testFlushAllChildren();
  const before = snapshot();
  const tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, url);
  await BrowserTestUtils.removeTab(tab);
  let after;
  const delta = label =>
    (after.labels[label] ?? 0) - (before.labels[label] ?? 0);
  // Document destruction, where reporting happens, lags the tab removal. Wait
  // on the specific label this case expects rather than on the shared
  // contentDocumentsDestroyed counter, which an unrelated document could bump
  // before our page's report is flushed. Cases that expect no label (the
  // pref-off case) fall back to waiting on the destroyed counter.
  await TestUtils.waitForCondition(async () => {
    await Services.fog.testFlushAllChildren();
    after = snapshot();
    return (
      after.destroyed - before.destroyed >= expectedDocuments &&
      (!expectedLabel || delta(expectedLabel) >= 1)
    );
  }, "Waiting for the document to be destroyed and counted");
  const total = Object.keys(after.labels).reduce((s, l) => s + delta(l), 0);
  Assert.lessOrEqual(
    total,
    after.destroyed - before.destroyed,
    "At most one label per destroyed document"
  );
  Assert.equal(delta("__other__"), 0, "No invalid label recorded");
  delta.labels = Object.keys(after.labels);
  return delta;
}

add_task(async function test_pref_off() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF, false]] });
  const delta = await loadAndDestroy("csp=none&script=innerhtml", null);
  Assert.equal(
    delta(
      "doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1"
    ),
    0,
    "Nothing recorded with the pref off"
  );
  await SpecialPowers.popPrefEnv();
});

add_task(async function test_readiness() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF, true]] });
  for (const [query, label] of [
    [
      "csp=none&script=plain",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0",
    ],
    [
      "csp=none&script=plain&handler=1",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1",
    ],
    [
      "csp=none&script=empty",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0",
    ],
    [
      "csp=none&script=innerhtml",
      "doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1",
    ],
    ...[
      "sethtmlunsafe",
      "shadow_sethtmlunsafe",
      "parsehtmlunsafe",
      "execcommand",
      "contextualfragment",
      "domparser",
      "srcdoc_property",
      "srcdoc_attribute",
      "data_document",
    ].map(script => [
      `csp=none&script=${script}`,
      "doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1",
    ]),
    [
      "csp=none&script=execcommand_trusted",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&script=innerhtml&module=1",
      "doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1",
    ],
    [
      "csp=none&script=trusted_html&module=1",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=enforce&script=write_default",
      "doc-top_htmlsink-none_writesink-string_ttcsp-enforce_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=report&script=policy_only",
      "doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-none_created-1_used-0_lib-0_js-1",
    ],
    [
      "csp=none&script=create_html",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&script=trusted_html",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&script=write_noargs",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1",
    ],
    [
      "csp=none&script=mixed_write",
      "doc-top_htmlsink-trusted_writesink-string_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&strict=enforce&script=plain",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-enforce_created-0_used-0_lib-0_js-0",
    ],
    [
      "csp=enforce&strict=enforce&script=trusted_html",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-enforce_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&strict=report&script=innerhtml",
      "doc-top_htmlsink-string_writesink-none_ttcsp-none_strictcsp-report_created-0_used-0_lib-0_js-1",
    ],
    [
      "csp=none&strict=nobase&script=create_html",
      "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&strict=self&script=trusted_html",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-enforce_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=none&strict=selfplus&script=trusted_html",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-none_strictcsp-none_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=enforce&strict=report&script=trusted_html",
      "doc-top_htmlsink-trusted_writesink-none_ttcsp-enforce_strictcsp-report_created-1_used-1_lib-0_js-1",
    ],
    [
      "csp=report&strict=enforce&script=policy_only",
      "doc-top_htmlsink-none_writesink-none_ttcsp-report_strictcsp-enforce_created-1_used-0_lib-0_js-1",
    ],
  ]) {
    const delta = await loadAndDestroy(query, label);
    Assert.greaterOrEqual(delta(label), 1, `${query} records ${label}`);
  }
  await SpecialPowers.popPrefEnv();
});

// A frame's document is labeled doc-sub, its parent doc-top.
add_task(async function test_subdocument() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF, true]] });
  const top =
    "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0";
  const sub =
    "doc-sub_htmlsink-string_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-1";
  const delta = await loadAndDestroy(
    "csp=none&script=plain&frame=innerhtml",
    sub,
    2
  );
  Assert.greaterOrEqual(
    delta(top),
    1,
    "The top-level document records doc-top"
  );
  Assert.greaterOrEqual(delta(sub), 1, "The frame's document records doc-sub");
  await SpecialPowers.popPrefEnv();
});

// Documents that are not web pages only record an excluded- label, unless
// document.open() made an initial about:blank a regular document.
add_task(async function test_excluded_documents() {
  await SpecialPowers.pushPrefEnv({ set: [[PREF, true]] });
  const top =
    "doc-top_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0";
  let delta = await loadAndDestroy(
    "csp=none&script=plain&blankframe=1",
    top,
    2
  );
  Assert.greaterOrEqual(delta(top), 1, "The top-level document is labeled");
  Assert.greaterOrEqual(
    delta("excluded-sub_initial"),
    1,
    "The blank frame is excluded as initial"
  );

  const sub =
    "doc-sub_htmlsink-none_writesink-none_ttcsp-none_strictcsp-none_created-0_used-0_lib-0_js-0";
  delta = await loadAndDestroy(
    "csp=none&script=blank_write&blankframe=1",
    sub,
    2
  );
  Assert.greaterOrEqual(delta(sub), 1, "An opened frame is labeled doc-sub");

  for (const url of [
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "data:text/plain,Plain text",
    `view-source:${PAGE}?csp=none&script=plain`,
  ]) {
    delta = await loadURLAndDestroy(url, "excluded-top_other");
    Assert.greaterOrEqual(delta("excluded-top_other"), 1, `${url} is excluded`);
    Assert.equal(
      delta.labels
        .filter(l => l.startsWith("doc-"))
        .reduce((sum, l) => sum + delta(l), 0),
      0,
      `${url} records no doc- label`
    );
  }
  await SpecialPowers.popPrefEnv();
});
