// Temporary test for an experimental new localization API.
// See bug 1402069 for details.
add_task(async function () {
  // The string is used only when `browserTabsRemoteAutostart` is true
  if (!Services.appinfo.browserTabsRemoteAutostart) {
    ok(true, "fake test to avoid harness complaining");
    return;
  }

  let doc;
  let tab = await openPrefsTab("");
  doc = tab.linkedBrowser.contentDocument;
  await doc.l10n.ready;

  let [msg] = await doc.l10n.formatMessages([{ id: "settings-page-title" }]);

  ok(msg.value, "settings-page-title message has a value");
  Assert.equal(msg.attributes, null, "settings-page-title has no attributes");

  BrowserTestUtils.removeTab(gBrowser.selectedTab);
});
