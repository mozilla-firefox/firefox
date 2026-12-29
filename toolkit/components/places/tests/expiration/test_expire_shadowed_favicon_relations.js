/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

// After the migration, expiration removes the icon relations that can't be
// returned, because the page has a more recent icon of the same width and
// richness.

const PAGE_URL = "https://www.mozilla.org/";
const OTHER_PAGE_URL = "https://www.mozilla.org/other";
const HOLDER_URL = "https://www.mozilla.org/holder";
const ORPHAN_HOLDER_URL = "https://www.mozilla.org/orphan-holder";
const ICON_V0 = PAGE_URL + "favicon.png?v=0";
const ICON_V1 = PAGE_URL + "favicon.png?v=1";
const ICON_V2 = PAGE_URL + "favicon.png?v=2";
const ICON_SVG = PAGE_URL + "favicon.svg";
const ICON_RICH = PAGE_URL + "rich.png";
const META_KEY_REMOVE_SHADOWED_RELATIONS = "favicons/remove_shadowed_relations";

add_setup(async function () {
  // Set interval to a large value so we don't expire on it.
  setInterval(3600);
});

async function addVersionedIcons() {
  await PlacesTestUtils.addVisits([
    PAGE_URL,
    OTHER_PAGE_URL,
    HOLDER_URL,
    ORPHAN_HOLDER_URL,
  ]);
  await PlacesTestUtils.setFaviconForPage(
    ORPHAN_HOLDER_URL,
    ICON_V0,
    SMALLPNG_DATA_URI
  );
  await PlacesTestUtils.setFaviconForPage(
    HOLDER_URL,
    ICON_V1,
    SMALLPNG_DATA_URI
  );
  await PlacesTestUtils.setFaviconForPage(PAGE_URL, ICON_V2, SMALLPNG_DATA_URI);
  await PlacesTestUtils.setFaviconForPage(
    PAGE_URL,
    ICON_SVG,
    SMALLSVG_DATA_URI
  );
  await PlacesTestUtils.setFaviconForPage(
    OTHER_PAGE_URL,
    ICON_V2,
    SMALLPNG_DATA_URI
  );
  await PlacesTestUtils.setFaviconForPage(
    OTHER_PAGE_URL,
    ICON_RICH,
    SMALLPNG_DATA_URI,
    0,
    true
  );

  info("Add relations to old versions, as left by copies in previous versions");
  await PlacesTestUtils.addIconRelations(PAGE_URL, [ICON_V0, ICON_V1]);
  // Leave the oldest version only related to the bloated page.
  await PlacesTestUtils.removeIconRelations(ORPHAN_HOLDER_URL);
  Assert.deepEqual(
    await PlacesTestUtils.getIconUrlsForPage(PAGE_URL),
    [ICON_V0, ICON_V1, ICON_V2, ICON_SVG],
    "The page should have all the versions"
  );
}

async function checkShadowedRelationsRemoved() {
  Assert.deepEqual(
    await PlacesTestUtils.getIconUrlsForPage(PAGE_URL),
    [ICON_V2, ICON_SVG],
    "Only the most recent icon of each width should be left"
  );
  Assert.deepEqual(
    await PlacesTestUtils.getIconUrlsForPage(OTHER_PAGE_URL),
    [ICON_V2, ICON_RICH],
    "Icons of the same width but different richness should be kept"
  );
  Assert.deepEqual(
    await PlacesTestUtils.getIconUrlsForPage(HOLDER_URL),
    [ICON_V1],
    "Other pages using an old version should keep it"
  );
  Assert.ok(
    await PlacesTestUtils.getFaviconDataURLFromDB(ICON_V1),
    "The old version should still exist"
  );
  Assert.ok(
    !(await PlacesTestUtils.getFaviconDataURLFromDB(ICON_V0)),
    "The old version left orphan should have been removed"
  );
}

async function removeShadowedRelations() {
  await PlacesUtils.metadata.set(META_KEY_REMOVE_SHADOWED_RELATIONS, 1);
  Cc["@mozilla.org/places/expiration;1"]
    .getService(Ci.nsIObserver)
    .observe(null, "places-debug-remove-shadowed-favicon-relations", null);
  await TestUtils.waitForCondition(
    async () =>
      !(await PlacesUtils.metadata.get(META_KEY_REMOVE_SHADOWED_RELATIONS, 0)),
    "The request should be cleared once nothing is left to remove"
  );
}

add_task(async function test_remove_after_migration() {
  await addVersionedIcons();
  await removeShadowedRelations();
  await checkShadowedRelationsRemoved();
  await PlacesTestUtils.clearFavicons();
  await PlacesUtils.history.clear();
});

add_task(async function test_remove_in_several_batches() {
  // More pages than a single batch handles.
  let pageURLs = Array.from(
    { length: 61 },
    (_, i) => `https://www.mozilla.org/page${i}`
  );
  await PlacesTestUtils.addVisits([HOLDER_URL, ...pageURLs]);
  await PlacesTestUtils.setFaviconForPage(
    HOLDER_URL,
    ICON_V1,
    SMALLPNG_DATA_URI
  );
  for (let url of pageURLs) {
    await PlacesTestUtils.setFaviconForPage(url, ICON_V2, SMALLPNG_DATA_URI);
    await PlacesTestUtils.addIconRelations(url, [ICON_V1]);
  }

  await removeShadowedRelations();
  for (let url of pageURLs) {
    Assert.deepEqual(
      await PlacesTestUtils.getIconUrlsForPage(url),
      [ICON_V2],
      `Only the most recent version should be left for ${url}`
    );
  }

  info("A later removal should start again from the first page");
  await PlacesTestUtils.addIconRelations(pageURLs[0], [ICON_V1]);
  await removeShadowedRelations();
  Assert.deepEqual(
    await PlacesTestUtils.getIconUrlsForPage(pageURLs[0]),
    [ICON_V2],
    "The first page should have been cleaned again"
  );

  await PlacesTestUtils.clearFavicons();
  await PlacesUtils.history.clear();
});
