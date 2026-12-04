/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

const { HistorySiteRegistry } = ChromeUtils.importESModule(
  "moz-src:///browser/components/places/history/HistorySiteRegistry.sys.mjs"
);

add_setup(() => {
  Services.prefs.setBoolPref("browser.smartwindow.aitab.enabled", true);
});

registerCleanupFunction(async () => {
  await PlacesUtils.history.clear();
  await PlacesUtils.bookmarks.eraseEverything();
  Services.prefs.clearUserPref("browser.smartwindow.aitab.enabled");
});

/*
 * Discovery returns populated sites in order and leaves their visits unloaded.
 */
add_task(async function test_discover_sites() {
  await PlacesUtils.history.clear();
  await PlacesTestUtils.addVisits([
    {
      uri: "https://z.example/",
      visitDate: new Date(2024, 0, 1),
      transition: PlacesUtils.history.TRANSITION_DOWNLOAD,
    },
    { uri: "https://a.example/", visitDate: new Date(2024, 0, 2) },
    {
      uri: "file:///directory/site-registry.html",
      visitDate: new Date(2024, 0, 3),
      transition: PlacesUtils.history.TRANSITION_DOWNLOAD,
    },
  ]);
  const bookmark = await PlacesUtils.bookmarks.insert({
    parentGuid: PlacesUtils.bookmarks.unfiledGuid,
    url: "https://bookmark-only.example/",
  });

  const registry = await HistorySiteRegistry.create();
  Assert.deepEqual(
    registry.containers.map(({ host }) => host),
    [null, "a.example", "z.example"],
    "Discovery includes download-only sites and local files, but excludes unvisited bookmarks"
  );
  for (const container of registry.containers) {
    Assert.deepEqual(container.children, [], "Discovery does not load pages");
    Assert.ok(!container.isLoaded, "Discovered containers start unloaded");
  }
  await PlacesUtils.bookmarks.remove(bookmark.guid);
});

/*
 * HTTP and HTTPS share a site group. Alternate ports and subdomains go into
 * separate groups.
 */
add_task(async function test_load_site_pages() {
  await PlacesUtils.history.clear();
  const firstURL = "http://example.com/first";
  const secondURL = "https://example.com/second";
  const repeatedURL = "http://example.com/repeated";
  const altPortURL = "https://example.com:8443/port";
  await PlacesTestUtils.addVisits([
    { uri: firstURL, visitDate: new Date(2024, 0, 1, 12) },
    { uri: secondURL, visitDate: new Date(2024, 0, 3, 12) },
    { uri: repeatedURL, visitDate: new Date(2024, 0, 2, 12) },
    { uri: repeatedURL, visitDate: new Date(2024, 0, 4, 12) },
    { uri: altPortURL, visitDate: new Date(2024, 0, 5, 12) },
    {
      uri: "https://sub.example.com/",
      visitDate: new Date(2024, 0, 5, 12),
    },
  ]);

  const registry = await HistorySiteRegistry.create();
  Assert.deepEqual(
    registry.containers.map(({ host }) => host),
    ["example.com", "example.com:8443", "sub.example.com"],
    "A non-default web port and a subdomain get their own containers"
  );

  const [exampleSite, altPortSite] = registry.containers;
  await exampleSite.load();
  Assert.deepEqual(
    exampleSite.children.map(({ url }) => url),
    [repeatedURL, secondURL, firstURL],
    "HTTP and HTTPS pages for the same site are ordered by latest visit"
  );
  exampleSite.unload();
  Assert.deepEqual(
    exampleSite.children,
    [],
    "Unloading clears the site's pages"
  );

  await altPortSite.load();
  Assert.deepEqual(
    altPortSite.children.map(({ url }) => url),
    [altPortURL],
    "The port-specific container loads its page"
  );
});

add_task(async function test_site_grouping_uses_display_host() {
  await PlacesUtils.history.clear();
  const exampleHost = "example.com";
  const apexURL = `https://${exampleHost}/apex`;
  const wwwURL = `https://www.${exampleHost}/www`;
  await PlacesTestUtils.addVisits([
    { uri: apexURL, visitDate: new Date(2024, 0, 1, 12) },
    { uri: wwwURL, visitDate: new Date(2024, 0, 2, 12) },
    { uri: "https://xn--bcher-kva.de/", visitDate: new Date(2024, 0, 3, 12) },
  ]);

  const registry = await HistorySiteRegistry.create();
  Assert.deepEqual(
    registry.containers.map(({ host }) => host),
    ["bücher.de", exampleHost],
    "Site headings display IDNs and group www with the bare domain"
  );

  const exampleSite = registry.containers.find(
    ({ host }) => host === exampleHost
  );
  await exampleSite.load();
  Assert.deepEqual(
    exampleSite.children.map(({ url }) => url),
    [wwwURL, apexURL],
    "Loading the group returns pages from both hosts in latest-visit order"
  );
  exampleSite.unload();
});

add_task(async function test_load_ipv6_site() {
  await PlacesUtils.history.clear();
  const ipv6Url = "http://[::1]:8765/";
  await PlacesTestUtils.addVisits(ipv6Url);

  const registry = await HistorySiteRegistry.create();
  const [site] = registry.containers;
  Assert.equal(site.host, "[::1]:8765", "Discovery formats the IPv6 origin");
  await site.load();
  Assert.deepEqual(
    site.children.map(({ url }) => url),
    [ipv6Url],
    "The IPv6 site loads its page"
  );
});

/*
 * Local files and hostless pages share a container, separate from other sites.
 */
add_task(async function test_local_files_are_separate() {
  await PlacesUtils.history.clear();
  const firstFileURL = "file:///directory/first.html";
  const secondFileURL = "file:///directory/second.html";
  const smartPageURL = "about:smartpage?page=history.html";
  const localhostURL = "http://localhost:8080/";
  await PlacesTestUtils.addVisits([
    { uri: firstFileURL, visitDate: new Date(2024, 0, 1, 12) },
    { uri: secondFileURL, visitDate: new Date(2024, 0, 2, 12) },
    { uri: localhostURL, visitDate: new Date(2024, 0, 3, 12) },
    { uri: "https://example.com/", visitDate: new Date(2024, 0, 4, 12) },
    { uri: smartPageURL, visitDate: new Date(2024, 0, 5, 12) },
  ]);

  const registry = await HistorySiteRegistry.create();
  Assert.deepEqual(
    registry.containers.map(({ host }) => host),
    [null, "example.com", "localhost:8080"],
    "Discovery keeps local files, localhost, and ordinary hosts separate"
  );
  const localFiles = registry.containers.filter(({ host }) => host == null);
  Assert.equal(localFiles.length, 1, "All local files share one container");

  await localFiles[0].load();
  Assert.deepEqual(
    localFiles[0].children.map(({ url }) => url),
    [smartPageURL, secondFileURL, firstFileURL],
    "Hostless pages and local files share one container"
  );

  const localhost = registry.containers.find(
    ({ host }) => host === "localhost:8080"
  );
  await localhost.load();
  Assert.deepEqual(
    localhost.children.map(({ url }) => url),
    [localhostURL],
    "HTTP localhost has its own hostname container"
  );
  registry.unloadAll();
});
