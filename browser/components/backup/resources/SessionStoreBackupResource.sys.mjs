/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

import {
  BackupResource,
  bytesToFuzzyKilobytes,
} from "moz-src:///browser/components/backup/resources/BackupResource.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  TabStateFlusher:
    "moz-src:///browser/components/sessionstore/TabStateFlusher.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "logConsole", function () {
  return console.createInstance({
    logModule: "SessionStoreBackupResource",
    maxLogLevel: Services.prefs.getBoolPref("browser.backup.log", false)
      ? "Debug"
      : "Warn",
  });
});

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "TAB_FLUSH_TIMEOUT",
  "browser.backup.tab-flush-timeout",
  5000
);

// The files in sessionstore-backups that hold a full session state: the
// recovery, recoveryBackup, cleanBackup and upgradeBackup files of
// SessionFile.Paths.
const SESSION_FILE_NAMES = [
  "recovery.jsonlz4",
  "recovery.baklz4",
  "previous.jsonlz4",
];
const UPGRADE_BACKUP_PREFIX = "upgrade.jsonlz4-";

/**
 * Removes sessionStorage from closed tabs, whose tab state is nested under
 * `state`.
 *
 * @param {object[]} [closedTabs]
 */
function removeClosedTabsStorage(closedTabs) {
  closedTabs?.forEach(closedTab => delete closedTab.state?.storage);
}

/**
 * Removes sessionStorage from every tab of a window state, including its
 * closed tabs and the tabs of its saved and closed tab groups. A closed
 * window keeps its tab groups in `groups` as saved tab groups, tabs included.
 *
 * @param {object} win
 */
function removeWindowStorage(win) {
  win.tabs?.forEach(tab => delete tab.storage);
  removeClosedTabsStorage(win._closedTabs);
  for (let groups of [win.groups, win.closedGroups]) {
    groups?.forEach(group => removeClosedTabsStorage(group.tabs));
  }
}

/**
 * Class representing Session store related files within a user profile.
 */
export class SessionStoreBackupResource extends BackupResource {
  // Allow creator to provide a "SessionStore" object, so we can use mocks in
  // testing.  Passing `null` means use the real service.
  constructor(sessionStore = null) {
    super();
    this._sessionStore = sessionStore;
  }

  static get key() {
    return "sessionstore";
  }

  static get requiresEncryption() {
    // Session store data does not require encryption, but if encryption is
    // disabled, then session cookies will be cleared from the backup before
    // writing it to the disk.
    return false;
  }

  /**
   * A deep copy of the current session state. Always use this to avoid mutating
   * real session state.
   *
   * @type {object}
   */
  get #sessionStoreState() {
    let sessionStore = this._sessionStore || lazy.SessionStore;
    return structuredClone(sessionStore.getCurrentState(true));
  }

  /**
   * Removes, in place, the data that must not end up in a backup from a
   * session state: cookies, sessionStorage and private windows. Only ever
   * called on a copy - #sessionStoreState or a state read from a file.
   *
   * @param {object} sessionStoreState
   * @returns {object}
   */
  filterSessionStoreState(sessionStoreState) {
    // SessionStore holds back the previous session in deferredInitialState
    // when it only restores part of it at startup, like pinned tabs, or when
    // the first window is private. Write it as the session, like SessionSaver
    // does.
    if (sessionStoreState.deferredInitialState) {
      sessionStoreState.windows =
        sessionStoreState.deferredInitialState.windows || [];
      delete sessionStoreState.deferredInitialState;
    }

    // A previous session that the user can still restore is a full session
    // state of its own.
    if (sessionStoreState.lastSessionState) {
      this.filterSessionStoreState(sessionStoreState.lastSessionState);
    }

    // Preserving session cookies in a backup used on a different machine
    // may break behavior for websites. So we leave them out of the backup.
    sessionStoreState.cookies = [];

    // Remove session storage.
    if (sessionStoreState.windows) {
      // We don't want to backup private windows
      sessionStoreState.windows = sessionStoreState.windows.filter(
        w => !w?.isPrivate
      );
      sessionStoreState.windows.forEach(removeWindowStorage);
    }
    sessionStoreState._closedWindows?.forEach(removeWindowStorage);
    sessionStoreState.savedGroups?.forEach(group =>
      removeClosedTabsStorage(group.tabs)
    );

    return sessionStoreState;
  }

  async backup(
    stagingPath,
    profilePath = PathUtils.profileDir,
    _isEncrypting = false
  ) {
    // Flush tab state so backups receive the correct url to restore.
    await Promise.race([
      Promise.allSettled(
        lazy.BrowserWindowTracker.orderedWindows.map(
          lazy.TabStateFlusher.flushWindow
        )
      ),
      new Promise((_, reject) =>
        lazy.setTimeout(reject, lazy.TAB_FLUSH_TIMEOUT, { timeout: true })
      ),
    ]).catch(e => {
      if (e?.timeout) {
        lazy.logConsole.warn("Timed out waiting while flushing tab state.");
      } else {
        lazy.logConsole.error(
          "Unrecognized error while flushing tab state.",
          e
        );
      }
    });

    let sessionStorePath = PathUtils.join(stagingPath, "sessionstore.jsonlz4");

    await IOUtils.writeJSON(
      sessionStorePath,
      this.filterSessionStoreState(this.#sessionStoreState),
      {
        compress: true,
      }
    );
    let backupsSrc = PathUtils.join(profilePath, "sessionstore-backups");
    if (await IOUtils.exists(backupsSrc)) {
      let backupsDest = PathUtils.join(stagingPath, "sessionstore-backups");
      await IOUtils.makeDirectory(backupsDest);
      for (let path of await IOUtils.getChildren(backupsSrc)) {
        let name = PathUtils.filename(path);
        if (
          !SESSION_FILE_NAMES.includes(name) &&
          !name.startsWith(UPGRADE_BACKUP_PREFIX)
        ) {
          continue;
        }

        // These files hold session cookies and sessionStorage, so they are
        // filtered before being written to the staging folder.
        try {
          let state = await IOUtils.readJSON(path, { decompress: true });
          await IOUtils.writeJSON(
            PathUtils.join(backupsDest, name),
            this.filterSessionStoreState(state),
            { compress: true }
          );
        } catch (e) {
          lazy.logConsole.error(`Failed to filter ${name}, skipping it.`, e);
        }
      }
    }

    return null;
  }

  async recover(_manifestEntry, recoveryPath, destProfilePath) {
    await BackupResource.copyFiles(recoveryPath, destProfilePath, [
      "sessionstore.jsonlz4",
      "sessionstore-backups",
    ]);

    return null;
  }

  async measure(profilePath = PathUtils.profileDir) {
    // Get the current state of the session store JSON and
    // measure it's uncompressed size.
    let sessionStoreSize = new TextEncoder().encode(
      JSON.stringify(this.#sessionStoreState)
    ).byteLength;
    let sessionStoreNearestTenKb = bytesToFuzzyKilobytes(sessionStoreSize);

    Glean.browserBackup.sessionStoreSize.set(sessionStoreNearestTenKb);

    let sessionStoreBackupsDirectoryPath = PathUtils.join(
      profilePath,
      "sessionstore-backups"
    );
    let sessionStoreBackupsDirectorySize =
      await BackupResource.getDirectorySize(sessionStoreBackupsDirectoryPath);

    Glean.browserBackup.sessionStoreBackupsDirectorySize.set(
      sessionStoreBackupsDirectorySize
    );
  }
}
