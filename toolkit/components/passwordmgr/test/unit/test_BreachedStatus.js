/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { RemoteSettings } = ChromeUtils.importESModule(
  "resource://services-settings/remote-settings.sys.mjs"
);
const { getBreachedStatus } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/passwordmgr/BreachedStatus.sys.mjs"
);
const { BreachAlertStorage } = ChromeUtils.importESModule(
  "resource://gre/modules/BreachAlertStore.sys.mjs"
);
const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);
const { getFxAccountsSingleton } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccounts.sys.mjs"
);
const { FX_MONITOR_OAUTH_CLIENT_ID } = ChromeUtils.importESModule(
  "resource://gre/modules/FxAccountsCommon.sys.mjs"
);

const BREACH_ALERTS_PREF = "browser.urlbar.trustPanel.breachAlerts";
const MONITOR_GATE_PREF = "browser.urlbar.trustPanel.monitorAlerts.featureGate";
const MONITOR_API_PREF = "browser.urlbar.trustPanel.monitorAlerts.apiBase";

function isoDateDaysAgo(days) {
  return Temporal.Now.plainDateISO().subtract({ days }).toString();
}

const RECENT_BREACH = {
  Name: "RecentBreach",
  Domain: "breached.example",
  BreachDate: isoDateDaysAgo(1),
  AddedDate: new Date().toISOString(),
  DataClasses: ["Email addresses", "Passwords"],
  id: "breach-recent",
};

const OTHER_RECENT_BREACH = {
  Name: "OtherRecentBreach",
  Domain: "other.example",
  BreachDate: isoDateDaysAgo(2),
  AddedDate: new Date().toISOString(),
  DataClasses: ["Email addresses"],
  id: "breach-other",
};

const OLD_BREACH = {
  Name: "OldBreach",
  Domain: "old.example",
  BreachDate: isoDateDaysAgo(400),
  AddedDate: new Date().toISOString(),
  DataClasses: ["Passwords"],
  id: "breach-old",
};

const MIXED_RESOLVED_BREACH = {
  Name: "MixedResolved",
  Domain: "mixed.example",
  BreachDate: isoDateDaysAgo(3),
  AddedDate: new Date().toISOString(),
  DataClasses: ["Passwords"],
  id: "breach-mixed-resolved",
};

const MIXED_UNRESOLVED_BREACH = {
  Name: "MixedUnresolved",
  Domain: "mixed.example",
  BreachDate: isoDateDaysAgo(4),
  AddedDate: new Date().toISOString(),
  DataClasses: ["Passwords"],
  id: "breach-mixed-unresolved",
};

const PASSWORDLESS_RECENT_BREACH = {
  Name: "PasswordlessRecentBreach",
  Domain: "passwordless.example",
  BreachDate: isoDateDaysAgo(1),
  AddedDate: new Date().toISOString(),
  DataClasses: ["Email addresses"],
  id: "breach-passwordless-recent",
};

const BREACHES = [
  RECENT_BREACH,
  OTHER_RECENT_BREACH,
  OLD_BREACH,
  MIXED_RESOLVED_BREACH,
  MIXED_UNRESOLVED_BREACH,
  PASSWORDLESS_RECENT_BREACH,
];

const UNBREACHED_SITE = "safe.example";

let gHttpServer;
let gBreachesResponse = [];
let gResponseStatus = 200;
let gRequestCount = 0;
let gStorage;
let gSandbox;
let gBreachedStatus;

/**
 * @param {object[]} breaches The GET /user/breaches response body.
 * @param {number} [status] The HTTP status to respond with.
 */
function setServerResponse(breaches, status = 200) {
  gBreachesResponse = breaches;
  gResponseStatus = status;
}

function stubSignedInUser(sandbox, { hasMonitor }) {
  const fxAccounts = getFxAccountsSingleton();
  sandbox.stub(fxAccounts, "getSignedInUser").resolves({
    uid: "test-uid",
    verified: true,
  });
  sandbox
    .stub(fxAccounts, "listAttachedOAuthClients")
    .resolves(hasMonitor ? [{ id: FX_MONITOR_OAUTH_CLIENT_ID }] : []);
  sandbox.stub(fxAccounts, "getOAuthToken").resolves("access-token");
}

/**
 * @param {object} [options]
 * @param {boolean} [options.hasMonitor] Whether the stubbed signed-in user has used Monitor
 * @returns {Promise<BreachedStatus>}
 */
async function getBlankBreachedStatus({ hasMonitor } = {}) {
  gBreachedStatus = getBreachedStatus();
  gBreachedStatus.resetForTests();
  gSandbox?.restore();
  gSandbox = null;

  setServerResponse([]);
  await Services.logins.removeAllLoginsAsync();
  await gStorage.clearAllBreachAlertDismissals();

  gSandbox = sinon.createSandbox();
  if (hasMonitor !== undefined) {
    stubSignedInUser(gSandbox, { hasMonitor });
  }

  gRequestCount = 0;
  // At startup, `BreachedStatus.init` starts loading the data needed to
  // determine the user's breached status, so do that here too.
  await gBreachedStatus.refresh();
  return gBreachedStatus;
}

add_setup(async function setup() {
  gStorage = new BreachAlertStorage();
  await gStorage.initialize();

  const db = RemoteSettings("fxmonitor-breaches").db;
  await db.clear();
  for (const breach of BREACHES) {
    await db.create(breach, { useRecordId: true });
  }
  await db.importChanges({}, Date.now());

  gHttpServer = new HttpServer();
  gHttpServer.registerPathHandler("/api/user/breaches", (request, response) => {
    gRequestCount++;
    response.setStatusLine(
      request.httpVersion,
      gResponseStatus,
      gResponseStatus === 200 ? "OK" : "Error"
    );
    response.write(JSON.stringify(gBreachesResponse));
  });
  gHttpServer.start(-1);

  Services.prefs.setStringPref(
    MONITOR_API_PREF,
    `http://localhost:${gHttpServer.identity.primaryPort}/api`
  );
  Services.prefs.setBoolPref(BREACH_ALERTS_PREF, true);
  Services.prefs.setBoolPref(MONITOR_GATE_PREF, true);

  registerCleanupFunction(async () => {
    gSandbox?.restore();
    Services.prefs.clearUserPref(BREACH_ALERTS_PREF);
    Services.prefs.clearUserPref(MONITOR_GATE_PREF);
    Services.prefs.clearUserPref(MONITOR_API_PREF);
    await Services.logins.removeAllLoginsAsync();
    await gStorage.clearAllBreachAlertDismissals();
    await gHttpServer.stop();
  });
});

add_task(
  {
    pref_set: [[BREACH_ALERTS_PREF, false]],
  },
  async function test_disabled_when_breach_alerts_pref_off() {
    const status = await getBlankBreachedStatus();

    Assert.deepEqual(await status.getForSite(RECENT_BREACH.Domain), {
      status: "disabled",
    });
  }
);

add_task(async function test_not_breached_for_unlisted_site() {
  const status = await getBlankBreachedStatus();

  Assert.deepEqual(await status.getForSite(UNBREACHED_SITE), {
    status: "not-breached",
  });
  Assert.deepEqual(await status.getForSite(null), {
    status: "not-breached",
  });
});

add_task(async function test_breached_for_recent_breach() {
  const status = await getBlankBreachedStatus();

  const result = await status.getForSite(RECENT_BREACH.Domain);
  Assert.equal(result.status, "breached");
  Assert.deepEqual(
    result.applicableBreaches.map(breach => breach.Name),
    [RECENT_BREACH.Name]
  );
});

add_task(async function test_subdomain_matches_breach() {
  const status = await getBlankBreachedStatus();

  const result = await status.getForSite(`www.${RECENT_BREACH.Domain}`);
  Assert.equal(result.status, "breached");
});

add_task(async function test_old_breach_is_ignored() {
  const status = await getBlankBreachedStatus();

  Assert.deepEqual(await status.getForSite(OLD_BREACH.Domain), {
    status: "not-breached",
  });
});

add_task(async function test_breach_without_passwords_is_ignored() {
  const status = await getBlankBreachedStatus();

  Assert.deepEqual(
    await status.getForSite(PASSWORDLESS_RECENT_BREACH.Domain),
    { status: "not-breached" },
    "A breach that didn't expose passwords is not reported"
  );
});

add_task(
  async function test_passwordless_breach_is_also_ignored_for_monitor_user() {
    const status = await getBlankBreachedStatus({ hasMonitor: true });
    setServerResponse([
      {
        id: PASSWORDLESS_RECENT_BREACH.Name,
        breachedAccounts: [
          { email: "me@example.com", resolvedDataClasses: [] },
        ],
      },
    ]);

    status.invalidateUserBreachesForTests();
    await status.refresh();

    Assert.equal(
      (await status.getForSite(PASSWORDLESS_RECENT_BREACH.Domain)).status,
      "not-breached",
      "Breaches that didn't expose passwords are not reported for Monitor users either"
    );
  }
);

add_task(async function test_dismissed_breach_is_ignored() {
  const status = await getBlankBreachedStatus();

  await status.dismissBreachAlert([RECENT_BREACH.Name]);

  Assert.deepEqual(await status.getForSite(RECENT_BREACH.Domain), {
    status: "not-breached",
  });
});

add_task(async function test_pending_while_refresh_in_progress() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  setServerResponse([
    {
      id: RECENT_BREACH.Name,
      breachedAccounts: [{ email: "me@example.com", resolvedDataClasses: [] }],
    },
  ]);
  status.invalidateUserBreachesForTests();

  const refreshPromise = status.refresh();
  Assert.deepEqual(
    await status.getForSite(RECENT_BREACH.Domain),
    { status: "pending" },
    "A check during a refresh reports a pending status"
  );

  await refreshPromise;
  Assert.equal(
    (await status.getForSite(RECENT_BREACH.Domain)).status,
    "affected",
    "The breached status is available once the refresh completes"
  );
});

add_task(async function test_subscribers_are_notified_when_refresh_completes() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  let notified = 0;
  const unsubscribe = status.subscribe(() => notified++);

  status.invalidateUserBreachesForTests();
  await status.refresh();
  Assert.equal(notified, 1, "Subscribers are notified when a refresh ends");

  unsubscribe();
  status.invalidateUserBreachesForTests();
  await status.refresh();
  Assert.equal(
    notified,
    1,
    "Unsubscribed callbacks are not notified by later refreshes"
  );
});

add_task(
  {
    pref_set: [[MONITOR_GATE_PREF, false]],
  },
  async function test_disabled_for_monitor_user_when_gate_off() {
    const status = await getBlankBreachedStatus({ hasMonitor: true });

    Assert.deepEqual(await status.getForSite(RECENT_BREACH.Domain), {
      status: "disabled",
    });
  }
);

add_task(async function test_monitor_affected() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  setServerResponse([
    {
      id: RECENT_BREACH.Name,
      breachedAccounts: [{ email: "me@example.com", resolvedDataClasses: [] }],
    },
  ]);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  const result = await status.getForSite(RECENT_BREACH.Domain);
  Assert.equal(result.status, "affected");
  Assert.deepEqual(result.affectedEmails, ["me@example.com"]);
  Assert.deepEqual(
    result.applicableBreaches.map(breach => breach.Name),
    [RECENT_BREACH.Name]
  );
});

add_task(async function test_monitor_resolved() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  setServerResponse([
    {
      id: RECENT_BREACH.Name,
      breachedAccounts: [
        { email: "me@example.com", resolvedDataClasses: ["passwords"] },
      ],
    },
  ]);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  const result = await status.getForSite(RECENT_BREACH.Domain);
  Assert.equal(result.status, "resolved");
  Assert.deepEqual(
    result.applicableBreaches.map(breach => breach.Name),
    [RECENT_BREACH.Name]
  );
});

add_task(async function test_monitor_resolved_only_checks_passwords() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  // RECENT_BREACH leaked both email addresses and passwords, but we
  // currently only care about resolving passwords:
  setServerResponse([
    {
      id: RECENT_BREACH.Name,
      breachedAccounts: [
        {
          email: "me@example.com",
          resolvedDataClasses: ["passwords"],
        },
      ],
    },
  ]);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  Assert.equal(
    (await status.getForSite(RECENT_BREACH.Domain)).status,
    "resolved"
  );
});

add_task(async function test_monitor_resolving_other_classes_is_affected() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  // Resolving classes other than passwords does not count as resolved.
  setServerResponse([
    {
      id: RECENT_BREACH.Name,
      breachedAccounts: [
        {
          email: "me@example.com",
          resolvedDataClasses: ["email-addresses"],
        },
      ],
    },
  ]);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  Assert.equal(
    (await status.getForSite(RECENT_BREACH.Domain)).status,
    "affected"
  );
});

add_task(async function test_monitor_partially_resolved_stays_affected() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  setServerResponse([
    {
      id: MIXED_RESOLVED_BREACH.Name,
      breachedAccounts: [
        { email: "me@example.com", resolvedDataClasses: ["passwords"] },
      ],
    },
    {
      id: MIXED_UNRESOLVED_BREACH.Name,
      breachedAccounts: [{ email: "me@example.com", resolvedDataClasses: [] }],
    },
  ]);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  const result = await status.getForSite(MIXED_RESOLVED_BREACH.Domain);
  Assert.equal(result.status, "affected");
  Assert.deepEqual(
    result.applicableBreaches.map(breach => breach.Name),
    [MIXED_UNRESOLVED_BREACH.Name],
    "Only the unresolved breach is reported"
  );
});

add_task(async function test_monitor_unaffected() {
  // No user breaches, but RECENT_BREACH is in Remote Settings.
  const status = await getBlankBreachedStatus({ hasMonitor: true });

  const result = await status.getForSite(RECENT_BREACH.Domain);
  Assert.equal(result.status, "unaffected");
});

add_task(async function test_monitor_not_breached() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });

  Assert.deepEqual(await status.getForSite(UNBREACHED_SITE), {
    status: "not-breached",
  });
});

add_task(async function test_monitor_unknown_breach_id_is_ignored() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  // The API can be ahead of Remote Settings, so unknown ids are skipped.
  setServerResponse([
    {
      id: "NotInRemoteSettings",
      breachedAccounts: [{ email: "me@example.com", resolvedDataClasses: [] }],
    },
  ]);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  Assert.deepEqual(await status.getForSite(UNBREACHED_SITE), {
    status: "not-breached",
  });
});

add_task(async function test_monitor_api_failure_disables_breach_alerts() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });
  setServerResponse([], 503);

  status.invalidateUserBreachesForTests();
  await status.refresh();

  // A failed refresh for a Monitor user must not fall back to the anonymous
  // breach alert, which would advertise Monitor to a Monitor user.
  Assert.deepEqual(await status.getForSite(RECENT_BREACH.Domain), {
    status: "disabled",
  });
});

add_task(async function test_get_breached_status_is_shared() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });

  Assert.strictEqual(
    getBreachedStatus(),
    status,
    "Every caller gets the same instance"
  );

  // A second window asking for its status doesn't poll the API again.
  const countBefore = gRequestCount;
  const result = await getBreachedStatus().getForSite(RECENT_BREACH.Domain);

  Assert.equal(gRequestCount, countBefore, "The already-loaded data is reused");
  Assert.equal(result.status, "unaffected");
});

add_task(async function test_monitor_breaches_are_reused_until_they_expire() {
  const status = await getBlankBreachedStatus({ hasMonitor: true });

  setServerResponse([
    {
      id: RECENT_BREACH.Name,
      breachedAccounts: [{ email: "me@example.com", resolvedDataClasses: [] }],
    },
  ]);
  status.invalidateUserBreachesForTests();
  await status.refresh();
  Assert.equal(
    (await status.getForSite(RECENT_BREACH.Domain)).status,
    "affected",
    "The breached data is loaded"
  );

  const countBefore = gRequestCount;
  await status.refresh();
  Assert.equal(
    gRequestCount,
    countBefore,
    "A refresh doesn't fetch breaches that are less than a day old"
  );
  Assert.equal(
    (await status.getForSite(RECENT_BREACH.Domain)).status,
    "affected",
    "The cached breaches are still used"
  );

  setServerResponse([]);
  status.invalidateUserBreachesForTests();
  await status.refresh();
  Assert.equal(
    gRequestCount,
    countBefore + 1,
    "A refresh fetches breaches that are a day old"
  );
  Assert.equal(
    (await status.getForSite(RECENT_BREACH.Domain)).status,
    "unaffected",
    "The fetched breaches replace the expired ones"
  );
});
