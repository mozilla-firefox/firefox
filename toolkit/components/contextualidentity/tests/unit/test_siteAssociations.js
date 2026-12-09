"use strict";

const profileDir = do_get_profile();

const { ContextualIdentityService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs"
);

const TOPIC = "contextual-identity-site-association-changed";
const MAX_USER_CONTEXT_ID = -1 >>> 0;

let gCounter = 0;
function freshService() {
  let path = PathUtils.join(
    profileDir.path,
    `test-site-associations-${gCounter++}.json`
  );
  return {
    cis: ContextualIdentityService.createNewInstanceForTesting(path),
    path,
  };
}

function recordNotifications(callback) {
  let observed = [];
  let observer = subject => observed.push(subject.wrappedJSObject);
  Services.obs.addObserver(observer, TOPIC);
  try {
    callback();
  } finally {
    Services.obs.removeObserver(observer, TOPIC);
  }
  return observed;
}

// set / get / remove and their notifications.
add_task(function basic() {
  let { cis } = freshService();

  equal(cis.getSiteAssociation("example.com"), 0, "No association by default");

  let added = recordNotifications(() =>
    cis.setSiteAssociation("example.com", 2)
  );
  equal(cis.getSiteAssociation("example.com"), 2, "Association was set");
  equal(added.length, 1, "One notification on set");
  equal(added[0].site, "example.com", "Notified host matches");
  equal(added[0].userContextId, 2, "Notified userContextId matches");

  let noop = recordNotifications(() =>
    cis.setSiteAssociation("example.com", 2)
  );
  equal(noop.length, 0, "Re-setting the same association is a no-op");

  let removed = recordNotifications(() =>
    cis.removeSiteAssociation("example.com")
  );
  equal(cis.getSiteAssociation("example.com"), 0, "Association was removed");
  equal(removed.length, 1, "One notification on remove");
  equal(removed[0].site, "example.com", "Notified host matches");
  equal(removed[0].userContextId, null, "userContextId is null on removal");
  equal(
    removed[0].includeSubdomains,
    null,
    "includeSubdomains is null on removal"
  );

  let missing = recordNotifications(() =>
    cis.removeSiteAssociation("example.com")
  );
  equal(missing.length, 0, "Removing a missing association notifies nothing");
});

// A host belongs to a single container: re-associating moves it.
add_task(function oneToOne() {
  let { cis } = freshService();

  cis.setSiteAssociation("example.com", 2);
  cis.setSiteAssociation("example.com", 3);

  equal(cis.getSiteAssociation("example.com"), 3, "Association moved to 3");
  Assert.deepEqual(
    cis.getSiteAssociations(2),
    [],
    "Container 2 no longer has the host"
  );
  Assert.deepEqual(
    cis.getSiteAssociations(3),
    [{ site: "example.com", userContextId: 3, includeSubdomains: false }],
    "Container 3 owns the host"
  );
});

// Hosts are normalized: lowercased and IDN-encoded.
add_task(function normalization() {
  let { cis } = freshService();

  cis.setSiteAssociation("EXAMPLE.COM", 2);
  equal(cis.getSiteAssociation("example.com"), 2, "Case is normalized");

  cis.setSiteAssociation("bücher.example", 3);
  let stored = cis.getSiteAssociations(3);
  equal(stored.length, 1, "IDN host stored");
  ok(stored[0].site.includes("xn--"), "IDN host stored as punycode");
  equal(
    cis.getSiteAssociation("BÜCHER.example"),
    3,
    "IDN lookup matches regardless of case"
  );

  Assert.throws(
    () => cis.setSiteAssociation("", 2),
    /Invalid site/,
    "Empty site is rejected"
  );

  Assert.throws(
    () => cis.setSiteAssociation("  example.com  ", 2),
    /Invalid site/,
    "Site with whitespace is rejected"
  );

  equal(
    cis.getSiteAssociation("example .com"),
    0,
    "Lookup of a site with whitespace does not match"
  );

  equal(
    recordNotifications(() => cis.removeSiteAssociation("  example.com  "))
      .length,
    0,
    "Removal of a site with whitespace is a no-op"
  );

  for (let invalid of [
    "example.com:8080",
    "example.com/path",
    "user@example.com",
    "exa%mple.com",
    "[::1]",
    "*",
    "*.example.com",
  ]) {
    Assert.throws(
      () => cis.setSiteAssociation(invalid, 2),
      /Invalid site/,
      `${invalid} is not a valid host`
    );
    equal(
      cis.getSiteAssociation(invalid),
      0,
      `Lookup of ${invalid} does not match`
    );
    equal(
      recordNotifications(() => cis.removeSiteAssociation(invalid)).length,
      0,
      `Removal of ${invalid} is a no-op`
    );
    equal(cis.normalizeSite(invalid), null, `normalizeSite rejects ${invalid}`);
  }

  equal(
    cis.normalizeSite("EXAMPLE.com"),
    "example.com",
    "normalizeSite lowercases a host"
  );
  equal(
    cis.normalizeSite("BÜCHER.example"),
    "xn--bcher-kva.example",
    "normalizeSite encodes an IDN host"
  );
});

// Associating to an unknown or non-public container is rejected.
add_task(function unknownContainer() {
  let { cis } = freshService();

  Assert.throws(
    () => cis.setSiteAssociation("example.com", 99999),
    /unknown container/,
    "Unknown container is rejected"
  );
  equal(
    cis.getSiteAssociation("example.com"),
    0,
    "Nothing was stored for the rejected call"
  );

  let thumbnailId = cis.getPrivateIdentity(
    "userContextIdInternal.thumbnail"
  ).userContextId;
  for (let internalId of [MAX_USER_CONTEXT_ID, thumbnailId]) {
    Assert.throws(
      () => cis.setSiteAssociation("example.com", internalId),
      /unknown container/,
      `Internal container ${internalId} is rejected`
    );
    equal(
      cis.getSiteAssociation("example.com"),
      0,
      `Nothing was stored for internal container ${internalId}`
    );
  }

  for (let invalid of ["2", 2.5, NaN, null, undefined]) {
    Assert.throws(
      () => cis.setSiteAssociation("example.com", invalid),
      /Invalid container id/,
      `${invalid} is not a valid container id`
    );
    equal(
      cis.getSiteAssociation("example.com"),
      0,
      `Nothing was stored for container id ${invalid}`
    );
  }
});

// getSiteAssociations with and without a filter.
add_task(function query() {
  let { cis } = freshService();

  cis.setSiteAssociation("a.example", 2);
  cis.setSiteAssociation("b.example", 2);
  cis.setSiteAssociation("c.example", 3);

  equal(cis.getSiteAssociations().length, 3, "All associations returned");
  equal(
    cis.getSiteAssociations(2).length,
    2,
    "Filtered associations for container 2"
  );
  equal(
    cis.getSiteAssociations(3).length,
    1,
    "Filtered associations for container 3"
  );
});

// Removing a container purges its associations and notifies once per host.
add_task(function purgeOnContainerRemoval() {
  let { cis } = freshService();

  cis.setSiteAssociation("a.example", 2);
  cis.setSiteAssociation("b.example", 2);
  cis.setSiteAssociation("c.example", 3);

  let removed = recordNotifications(() => cis.remove(2));

  equal(cis.getSiteAssociation("a.example"), 0, "a.example purged");
  equal(cis.getSiteAssociation("b.example"), 0, "b.example purged");
  equal(cis.getSiteAssociation("c.example"), 3, "Other container untouched");

  equal(removed.length, 2, "One notification per purged host");
  Assert.deepEqual(
    removed.map(r => r.site).sort(),
    ["a.example", "b.example"],
    "Purged hosts were notified"
  );
  ok(
    removed.every(r => r.userContextId === null),
    "Purge notifications carry a null userContextId"
  );
});

// Associations survive a save/load round-trip via containers.json.
add_task(async function persistence() {
  let { cis, path } = freshService();

  cis.setSiteAssociation("example.com", 2);
  cis.setSiteAssociation("work.example", 2);
  await cis._saver.finalize();

  let reloaded = ContextualIdentityService.createNewInstanceForTesting(path);
  equal(reloaded.getSiteAssociation("example.com"), 2, "example.com reloaded");
  equal(
    reloaded.getSiteAssociation("work.example"),
    2,
    "work.example reloaded"
  );

  let raw = await IOUtils.readJSON(path);
  Assert.deepEqual(
    raw.siteAssociations,
    {
      "example.com": { userContextId: 2, includeSubdomains: false },
      "work.example": { userContextId: 2, includeSubdomains: false },
    },
    "siteAssociations stored as a top-level host->association map"
  );
});

// A profile predating site associations loads with no associations.
add_task(async function backwardCompatibility() {
  let path = PathUtils.join(
    profileDir.path,
    "test-site-associations-legacy.json"
  );
  await IOUtils.writeJSON(path, {
    version: 5,
    lastUserContextId: 4,
    identities: [
      { userContextId: 2, public: true, icon: "briefcase", color: "orange" },
    ],
  });

  let cis = ContextualIdentityService.createNewInstanceForTesting(path);
  Assert.deepEqual(
    cis.getSiteAssociations(),
    [],
    "Legacy file without siteAssociations loads with no associations"
  );

  cis.setSiteAssociation("example.com", 2);
  equal(
    cis.getSiteAssociation("example.com"),
    2,
    "Associations can still be added to a legacy profile"
  );
});

// The nsISiteContainerService XPCOM facet is backed by the same singleton.
add_task(function nativeInterface() {
  let svc = Cc["@mozilla.org/site-container-service;1"].getService(
    Ci.nsISiteContainerService
  );

  ContextualIdentityService.setSiteAssociation("native.example", 2);

  equal(svc.lookup("native.example"), 2, "lookup reflects CIS state");
  equal(svc.lookup("NATIVE.EXAMPLE"), 2, "lookup normalizes the host");
  equal(svc.lookup("missing.example"), 0, "Unknown host returns 0");

  let uri = Services.io.newURI("https://native.example/some/path?q=1");
  equal(
    svc.containerForNavigation(uri, 7),
    2,
    "containerForNavigation returns the association"
  );

  let other = Services.io.newURI("https://missing.example/");
  equal(
    svc.containerForNavigation(other, 7),
    7,
    "containerForNavigation falls back to the baseline"
  );

  ContextualIdentityService.removeSiteAssociation("native.example");
  equal(svc.lookup("native.example"), 0, "Association removed via CIS is gone");
});

// An association that includes subdomains also routes their navigations.
add_task(function includeSubdomains() {
  let { cis } = freshService();
  let navigate = host =>
    cis.containerForNavigation(Services.io.newURI(`https://${host}/`), 0);

  cis.setSiteAssociation("example.com", 2, true);
  equal(navigate("example.com"), 2, "The host itself is routed");
  equal(navigate("www.example.com"), 2, "A subdomain is routed");
  equal(navigate("a.b.example.com"), 2, "A deeper subdomain is routed");
  equal(navigate("notexample.com"), 0, "A sibling domain is not routed");
  equal(
    cis.getSiteAssociation("www.example.com"),
    0,
    "getSiteAssociation stays an exact match"
  );

  cis.setSiteAssociation("www.example.com", 3);
  equal(navigate("www.example.com"), 3, "An exact association wins");
  equal(
    navigate("cdn.www.example.com"),
    2,
    "An exact association without subdomains does not cover them"
  );

  cis.setSiteAssociation("only.example", 2);
  equal(
    navigate("www.only.example"),
    0,
    "Subdomains are not covered by default"
  );
});

// Changing only the subdomains flag is a change, and notifies.
add_task(function toggleSubdomains() {
  let { cis } = freshService();
  let navigate = host =>
    cis.containerForNavigation(Services.io.newURI(`https://${host}/`), 0);

  cis.setSiteAssociation("example.com", 2, false);
  let changed = recordNotifications(() =>
    cis.setSiteAssociation("example.com", 2, true)
  );
  equal(changed.length, 1, "Turning subdomains on notifies");
  equal(changed[0].includeSubdomains, true, "The new flag is notified");
  equal(navigate("www.example.com"), 2, "Subdomains are now routed");

  let noop = recordNotifications(() =>
    cis.setSiteAssociation("example.com", 2)
  );
  equal(noop.length, 0, "Omitting the flag keeps the association as it is");
  equal(navigate("www.example.com"), 2, "Subdomains are still routed");

  let moved = recordNotifications(() =>
    cis.setSiteAssociation("example.com", 3)
  );
  equal(
    moved[0].includeSubdomains,
    true,
    "Moving notifies the flag that was kept"
  );
  equal(
    navigate("www.example.com"),
    3,
    "Moving to another container keeps the flag"
  );
});

// lookupSiteAssociation() returns the association navigation picks.
add_task(function lookupSiteAssociation() {
  let { cis } = freshService();
  let navigate = host =>
    cis.containerForNavigation(Services.io.newURI(`https://${host}/`), 0);

  cis.setSiteAssociation("example.com", 2, true);
  cis.setSiteAssociation("www.example.com", 3, false);
  cis.setSiteAssociation("other.example", 4, false);

  const expectations = {
    "example.com": "example.com",
    "EXAMPLE.com": "example.com",
    "www.example.com": "www.example.com",
    "a.www.example.com": "example.com",
    "foo.example.com": "example.com",
    "notexample.com": null,
    "other.example": "other.example",
    "www.other.example": null,
  };
  for (let [host, expected] of Object.entries(expectations)) {
    let association = cis.lookupSiteAssociation(host);
    equal(association?.site ?? null, expected, `${host} resolves`);
    equal(
      association?.userContextId ?? 0,
      navigate(host),
      `${host} resolves to the container navigation picks`
    );
  }

  equal(cis.lookupSiteAssociation(""), null, "An invalid site resolves null");
});

// An IP address has no subdomains, and a public suffix must not cover them.
add_task(function ipAddressSubdomains() {
  let { cis } = freshService();

  ok(cis.siteCanIncludeSubdomains("example.com"), "A domain can");
  ok(cis.siteCanIncludeSubdomains("localhost"), "An unknown suffix can");
  ok(!cis.siteCanIncludeSubdomains("com"), "A TLD cannot");
  ok(!cis.siteCanIncludeSubdomains("co.uk"), "A public suffix cannot");
  ok(!cis.siteCanIncludeSubdomains("CO.UK"), "A non-normalized suffix cannot");
  ok(!cis.siteCanIncludeSubdomains("公司.cn"), "An IDN suffix cannot");
  ok(!cis.siteCanIncludeSubdomains("github.io"), "A private suffix cannot");
  ok(!cis.siteCanIncludeSubdomains("192.168.0.1"), "An IP address cannot");

  cis.setSiteAssociation("192.168.0.1", 2, true);
  Assert.deepEqual(
    cis.getSiteAssociations(2),
    [{ site: "192.168.0.1", userContextId: 2, includeSubdomains: false }],
    "The IP address is associated, but without subdomains"
  );
});

// A fully qualified name is a different site from its dotless counterpart.
add_task(function fullyQualifiedDomainNames() {
  let { cis } = freshService();
  let navigate = host =>
    cis.containerForNavigation(Services.io.newURI(`https://${host}/`), 0);

  cis.setSiteAssociation("example.com.", 2);
  equal(navigate("example.com."), 2, "The FQDN is routed");
  equal(navigate("example.com"), 0, "The dotless host is not routed");

  cis.setSiteAssociation("example.com.", 2, true);
  equal(navigate("www.example.com."), 2, "A subdomain of the FQDN is routed");
  equal(
    navigate("www.example.com"),
    0,
    "A subdomain of the dotless host is not routed"
  );

  ok(!cis.siteCanIncludeSubdomains("com."), "A TLD FQDN cannot");
  cis.setSiteAssociation("com.", 3, true);
  Assert.deepEqual(
    cis.getSiteAssociations(3),
    [{ site: "com.", userContextId: 3, includeSubdomains: false }],
    "The TLD FQDN is associated, but without subdomains"
  );
  equal(navigate("other.com."), 0, "The TLD FQDN does not cover subdomains");
});
