/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

ChromeUtils.defineESModuleGetters(this, {
  AppConstants: "resource://gre/modules/AppConstants.sys.mjs",
});

const gBrowserExe = Services.dirsvc.get("XREExeF", Ci.nsIFile).path;

/* exported countFakeXdgSettingsRuns, gnomeShellService, setUpDefaultHandlers,
            setUpFakeSnap, setFakeXdgSettingsAnswer */

// Not a top-level constant: the shell service reads MOZ_APP_LAUNCHER when it's
// created, so it must not be created before setUpDefaultHandlers().
function gnomeShellService() {
  return Cc["@mozilla.org/browser/shell-service;1"].getService(
    Ci.nsIGNOMEShellService
  );
}

/**
 * Points GLib at a temporary XDG configuration in which the default handler
 * for each scheme in aDefaults is either "us" (a desktop entry that launches
 * this binary) or "other" (one that launches something else).
 *
 * GLib caches what it reads for the life of the process, so call this once per
 * test file, before anything looks up a handler.
 */
async function setUpDefaultHandlers(aDefaults) {
  const root = await IOUtils.createUniqueDirectory(
    Services.dirsvc.get("TmpD", Ci.nsIFile).path,
    "gtkDefaultBrowserTest"
  );
  registerCleanupFunction(() => IOUtils.remove(root, { recursive: true }));

  const configHome = PathUtils.join(root, "config");
  const dataHome = PathUtils.join(root, "data");
  const applications = PathUtils.join(dataHome, "applications");
  await IOUtils.makeDirectory(configHome, { createAncestors: true });
  await IOUtils.makeDirectory(applications, { createAncestors: true });

  // Only use our configuration, not the machine's.
  Services.env.set("XDG_CONFIG_HOME", configHome);
  Services.env.set("XDG_CONFIG_DIRS", configHome);
  Services.env.set("XDG_DATA_HOME", dataHome);
  Services.env.set("XDG_DATA_DIRS", dataHome);

  // The shell service matches handlers against MOZ_APP_LAUNCHER if it's set,
  // so make that this binary.
  Services.env.set("MOZ_APP_LAUNCHER", gBrowserExe);

  // GLib ignores desktop entries whose Exec binary doesn't exist, so "other"
  // has to launch a real one.
  const entry = (name, exec) => `[Desktop Entry]
Type=Application
Name=${name}
Exec=${exec} %u
MimeType=x-scheme-handler/http;x-scheme-handler/https;
`;
  await IOUtils.writeUTF8(
    PathUtils.join(applications, "test-us.desktop"),
    entry("Us", `"${gBrowserExe}"`)
  );
  await IOUtils.writeUTF8(
    PathUtils.join(applications, "test-other.desktop"),
    entry("Other", "/bin/sh")
  );

  const defaults = Object.entries(aDefaults)
    .map(([scheme, who]) => `x-scheme-handler/${scheme}=test-${who}.desktop`)
    .join("\n");
  const mimeapps = `[Default Applications]\n${defaults}\n`;
  // Write both the current and the older location, in case GLib already
  // resolved one of the directories before we changed the environment.
  await IOUtils.writeUTF8(
    PathUtils.join(configHome, "mimeapps.list"),
    mimeapps
  );
  await IOUtils.writeUTF8(
    PathUtils.join(applications, "mimeapps.list"),
    mimeapps
  );
}

let gFakeXdgSettingsDir;

/**
 * Writes a fake xdg-settings shell script and puts its directory first in PATH,
 * for tests that run as if under Snap, where the shell service asks
 * xdg-settings whether we're the default browser. It answers what
 * setFakeXdgSettingsAnswer() says, and appends its arguments to a "runs" file
 * in gFakeXdgSettingsDir (see countFakeXdgSettingsRuns()).
 *
 * The test's manifest must set SNAP_NAME, so that Snap detection, which is
 * cached for the life of the process, sees it from the start.
 */
async function setUpFakeSnap() {
  gFakeXdgSettingsDir = await IOUtils.createUniqueDirectory(
    Services.dirsvc.get("TmpD", Ci.nsIFile).path,
    "fakeXdgSettings"
  );
  registerCleanupFunction(() =>
    IOUtils.remove(gFakeXdgSettingsDir, { recursive: true })
  );

  const script = PathUtils.join(gFakeXdgSettingsDir, "xdg-settings");
  await IOUtils.writeUTF8(
    script,
    `#!/bin/sh
dir=$(dirname "$0")
echo "$*" >> "$dir/runs"
[ "$*" = "check default-web-browser ${AppConstants.MOZ_APP_NAME}.desktop" ] || exit 1
cat "$dir/answer"
`
  );
  await IOUtils.setPermissions(script, 0o755);
  await setFakeXdgSettingsAnswer("no");

  Assert.equal(
    Services.env.get("SNAP_NAME"),
    AppConstants.MOZ_APP_NAME,
    "The manifest sets SNAP_NAME"
  );
  Services.env.set(
    "PATH",
    `${gFakeXdgSettingsDir}:${Services.env.get("PATH")}`
  );
}

async function setFakeXdgSettingsAnswer(aAnswer) {
  await IOUtils.writeUTF8(
    PathUtils.join(gFakeXdgSettingsDir, "answer"),
    `${aAnswer}\n`
  );
}

/**
 * Counts the runs of the fake xdg-settings for aCommand, with the arguments
 * that the shell service is expected to pass.
 */
async function countFakeXdgSettingsRuns(aCommand = "check") {
  const runs = PathUtils.join(gFakeXdgSettingsDir, "runs");
  if (!(await IOUtils.exists(runs))) {
    return 0;
  }
  const expected = `${aCommand} default-web-browser ${AppConstants.MOZ_APP_NAME}.desktop`;
  return (await IOUtils.readUTF8(runs))
    .split("\n")
    .filter(run => run == expected).length;
}
