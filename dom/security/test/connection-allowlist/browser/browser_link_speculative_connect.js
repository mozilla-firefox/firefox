"use strict";

const TEST_PATH = getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content",
  "https://example.com"
);

// Speculative connections are skipped for proxied URLs, so the links point to
// hosts that the mochitest proxy doesn't know about. The page allows
// "https://127.0.0.1/", "https://127.0.0.4/some/*" and "https://127.0.0.5/*".
// Unlike <link rel=preconnect>, the full link URL is matched, because that is
// what the navigation will be checked against.
const ALLOWED = "https://127.0.0.1";
const BLOCKED = "https://127.0.0.4";
const LAST = "https://127.0.0.5";
const ALLOWED_HOST_PORT = "127.0.0.1:443";
const BLOCKED_HOST_PORT = "127.0.0.4:443";
const LAST_HOST_PORT = "127.0.0.5:443";
const LINKS = ["#link0", "#link1", "#link2"];

// Dispatches |type| mouse events at the page's links in order. Resolves with
// the connection hash keys of every speculative connection seen until the one
// to the last link, and the first batch of Connection-Allowlist reports.
async function speculativeConnectLinks(browser, type) {
  const seen = [];
  const done = new Promise(resolve => {
    const observer = {
      QueryInterface: ChromeUtils.generateQI(["nsIObserver"]),
      observe(aSubject, aTopic, aData) {
        info(`Speculative connection: ${aData}`);
        seen.push(aData);
        if (aData.includes(LAST_HOST_PORT)) {
          Services.obs.removeObserver(observer, "speculative-connect-request");
          resolve();
        }
      },
    };
    Services.obs.addObserver(observer, "speculative-connect-request");
  });

  await SpecialPowers.spawn(browser, [], () => {
    // Stay on the page, which holds the ReportingObserver.
    content.document.addEventListener("click", e => e.preventDefault());
    content.reportsPromise = new Promise(resolve => {
      const observer = new content.ReportingObserver(
        aReports => {
          observer.disconnect();
          resolve(JSON.stringify(aReports));
        },
        { types: ["connection-allowlist"] }
      );
      observer.observe();
    });
  });

  // A click is a mousedown followed by a mouseup. Releasing the button is
  // needed, otherwise the next mousedown starts a drag.
  const event = type == "click" ? { button: 0 } : { type, button: 0 };
  for (const link of LINKS) {
    await BrowserTestUtils.synthesizeMouseAtCenter(link, event, browser);
  }

  await done;

  const reports = await SpecialPowers.spawn(
    browser,
    [],
    () => content.reportsPromise
  );
  return { seen, reports: JSON.parse(reports) };
}

// A click's mousedown also hovers the link, so it can lead to two speculative
// connections, and thus reports, for the same link.
function checkReports(reports, disposition) {
  Assert.greater(reports.length, 0, "The not-allow-listed link is reported");
  for (const { type, body } of reports) {
    is(type, "connection-allowlist", "Report type");
    is(
      body.connection,
      `${BLOCKED}/other`,
      "Only the not-allow-listed link is reported"
    );
    is(body.disposition, disposition, "Report disposition");
  }
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["network.http.debug-observations", true],
      ["network.predictor.enable-hover-on-ssl", true],
    ],
  });
});

for (const type of ["click", "mousemove"]) {
  add_task(async function test_enforce() {
    info(`Testing ${type}`);
    await BrowserTestUtils.withNewTab(
      TEST_PATH + "file_link_speculative_connect.html",
      async browser => {
        const { seen, reports } = await speculativeConnectLinks(browser, type);
        ok(
          seen.some(key => key.includes(ALLOWED_HOST_PORT)),
          `Speculative connection to the allowed link, saw ${seen}`
        );
        ok(
          !seen.some(key => key.includes(BLOCKED_HOST_PORT)),
          `No speculative connection to the blocked link, saw ${seen}`
        );
        checkReports(reports, "enforce");
      }
    );
  });

  add_task(async function test_report_only() {
    info(`Testing ${type}`);
    await BrowserTestUtils.withNewTab(
      TEST_PATH + "file_link_speculative_connect_report_only.html",
      async browser => {
        const { seen, reports } = await speculativeConnectLinks(browser, type);
        ok(
          seen.some(key => key.includes(BLOCKED_HOST_PORT)),
          `Report-only does not block, saw ${seen}`
        );
        checkReports(reports, "report");
      }
    );
  });
}
