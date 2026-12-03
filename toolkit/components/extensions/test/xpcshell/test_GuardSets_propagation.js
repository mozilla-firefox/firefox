"use strict";

const { setEnterpriseGuards, GuardSets } = ChromeUtils.importESModule(
  "resource://gre/modules/ExtensionPermissions.sys.mjs"
);

const server = createHttpServer({
  hosts: ["guard.example.com", "other.example.com"],
});
server.registerPathHandler("/ok", (req, res) => {
  res.setStatusLine(req.httpVersion, 200, "OK");
  res.write("ok");
});

// Verify that a content process spawned after setEnterpriseGuards picks up the
// guards on initialization, and that a live update propagates to an existing
// content process.
add_task(async function test_content_script_propagation() {
  setEnterpriseGuards({
    "*": {
      runtime_blocked_hosts: ["http://guard.example.com/*"],
      runtime_allowed_hosts: [],
    },
  });

  let extension = ExtensionTestUtils.loadExtension({
    manifest: {
      browser_specific_settings: { gecko: { id: "cs-guard@test" } },
      content_scripts: [
        {
          matches: ["http://other.example.com/*"],
          js: ["cs.js"],
        },
      ],
      host_permissions: [
        "http://guard.example.com/*",
        "http://other.example.com/*",
      ],
    },
    files: {
      "cs.js"() {
        browser.test.onMessage.addListener(async (msg, url) => {
          if (msg === "fetch-blocked") {
            await browser.test.assertRejects(
              fetch(url),
              /NetworkError/,
              `${url} blocked in content process`
            );
            browser.test.sendMessage("done");
          } else if (msg === "fetch-allowed") {
            let r = await fetch(url);
            browser.test.assertTrue(r.ok, `${url} allowed in content process`);
            browser.test.sendMessage("done");
          }
        });
        browser.test.sendMessage("content-script-ready");
      },
    },
  });
  await extension.startup();

  // Verifies that a newly-spawned content process picks up pre-set guards.
  let page = await ExtensionTestUtils.loadContentPage(
    "http://other.example.com/ok"
  );
  await extension.awaitMessage("content-script-ready");

  extension.sendMessage("fetch-blocked", "http://guard.example.com/ok");
  await extension.awaitMessage("done");

  // Verifies that an existing content process receives updated guards.
  setEnterpriseGuards({
    "*": {
      runtime_blocked_hosts: ["http://other.example.com/*"],
      runtime_allowed_hosts: [],
    },
  });

  extension.sendMessage("fetch-allowed", "http://guard.example.com/ok");
  await extension.awaitMessage("done");

  await page.close();
  await extension.unload();
  setEnterpriseGuards({});
});

async function do_guard_blocks_content_scripts(manifest_version) {
  const GUARDED_ID = `guarded-mv${manifest_version}@test`;
  const UNGUARDED_ID = `unguarded-mv${manifest_version}@test`;

  setEnterpriseGuards({
    [GUARDED_ID]: {
      runtime_blocked_hosts: ["http://guard.example.com/*"],
      runtime_allowed_hosts: [],
    },
  });

  function makeExtension(id, run_at, files) {
    return ExtensionTestUtils.loadExtension({
      manifest: {
        manifest_version,
        browser_specific_settings: { gecko: { id } },
        content_scripts: [
          {
            matches: ["http://guard.example.com/*"],
            js: ["cs.js"],
            run_at,
          },
        ],
      },
      files,
    });
  }

  let guarded = makeExtension(GUARDED_ID, "document_start", {
    "cs.js"() {
      browser.test.fail("guarded content script ran on " + location.host);
    },
  });

  let unguarded = makeExtension(UNGUARDED_ID, "document_end", {
    "cs.js"() {
      browser.test.sendMessage("unguarded-ran");
    },
  });

  await guarded.startup();
  await unguarded.startup();

  let page = await ExtensionTestUtils.loadContentPage(
    "http://guard.example.com/ok"
  );

  await unguarded.awaitMessage("unguarded-ran");

  await page.close();
  await guarded.unload();
  await unguarded.unload();
  setEnterpriseGuards({});
}

add_task(async function test_guard_blocks_content_scripts_mv2() {
  await do_guard_blocks_content_scripts(2);
});

add_task(async function test_guard_blocks_content_scripts_mv3() {
  await do_guard_blocks_content_scripts(3);
});

// Verify that the fxa list reaches an existing content process.
add_task(async function test_mozilla_fxa_propagation() {
  Services.prefs.setStringPref("extensions.guards.fxa", "guard.example.com");

  let extension = ExtensionTestUtils.loadExtension({
    manifest: {
      browser_specific_settings: { gecko: { id: "cs-fxa@test" } },
      content_scripts: [
        { matches: ["http://other.example.com/*"], js: ["cs.js"] },
      ],
      host_permissions: [
        "http://guard.example.com/*",
        "http://other.example.com/*",
      ],
    },
    files: {
      "cs.js"() {
        browser.test.onMessage.addListener(async (msg, url) => {
          let ok = await fetch(url).then(
            r => r.ok,
            () => false
          );
          browser.test.assertEq(msg === "fetch-allowed", ok, `${msg} ${url}`);
          browser.test.sendMessage("done");
        });
        browser.test.sendMessage("content-script-ready");
      },
    },
  });
  await extension.startup();
  let page = await ExtensionTestUtils.loadContentPage(
    "http://other.example.com/ok"
  );
  await extension.awaitMessage("content-script-ready");

  let exempt = ExtensionTestUtils.loadExtension({
    isPrivileged: true,
    manifest: { permissions: ["mozillaAddons"] },
  });
  await exempt.startup();
  let guarded = await page.spawn([exempt.id], id => {
    const { WebExtensionPolicy } = Cu.getGlobalForObject(Services);
    return WebExtensionPolicy.getByID(id).checkGuarded(
      Services.io.newURI("http://guard.example.com/ok")
    );
  });
  equal(guarded, null, "mozillaAddons exemption reaches the content process");
  await exempt.unload();

  const url = "http://guard.example.com/ok";
  extension.sendMessage("fetch-blocked", url);
  await extension.awaitMessage("done");

  GuardSets.updateFxaApprovedIds(["cs-fxa@test"]);
  extension.sendMessage("fetch-allowed", url);
  await extension.awaitMessage("done");

  GuardSets.updateFxaApprovedIds([]);
  extension.sendMessage("fetch-blocked", url);
  await extension.awaitMessage("done");

  Services.prefs.setStringPref("extensions.guards.fxa", "");
  extension.sendMessage("fetch-allowed", url);
  await extension.awaitMessage("done");

  await page.close();
  await extension.unload();
  Services.prefs.clearUserPref("extensions.guards.fxa");
});
