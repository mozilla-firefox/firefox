/*
 * This file contains tests for the Preferences search bar.
 */

/**
 * Test for searching for the "Allowed Sites - Add-ons Installation" subdialog.
 */
add_task(async function () {
  await openPreferencesViaOpenPreferencesAPI("paneSync", {
    leaveOpen: true,
  });
  await evaluateSearchResults("allowed to install add-ons", "permissions");
  BrowserTestUtils.removeTab(gBrowser.selectedTab);
});

/**
 * Test for searching for the "Certificate Manager" subdialog.
 */
add_task(async function () {
  await openPreferencesViaOpenPreferencesAPI("paneSync", {
    leaveOpen: true,
  });
  await evaluateSearchResults(
    "identify these certificate authorities",
    "certificates"
  );
  BrowserTestUtils.removeTab(gBrowser.selectedTab);
});
