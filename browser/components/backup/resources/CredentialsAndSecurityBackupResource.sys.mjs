/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { BackupResource } from "moz-src:///browser/components/backup/resources/BackupResource.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BackupService: "moz-src:///browser/components/backup/BackupService.sys.mjs",
  OSKeyStore: "resource://gre/modules/OSKeyStore.sys.mjs",
});

ChromeUtils.defineLazyGetter(lazy, "logConsole", function () {
  return console.createInstance({
    logModule: "CredentialsAndSecurityBackupResource",
    maxLogLevel: Services.prefs.getBoolPref("browser.backup.log", false)
      ? "Debug"
      : "Warn",
  });
});

XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "nativeOSKeyStore",
  "@mozilla.org/security/oskeystore;1",
  Ci.nsIOSKeyStore
);

/**
 * Class representing files needed for logins, payment methods and form autofill within a user profile.
 */
export class CredentialsAndSecurityBackupResource extends BackupResource {
  static get key() {
    return "credentials_and_security";
  }

  static get requiresEncryption() {
    return true;
  }

  async backup(
    stagingPath,
    profilePath = PathUtils.profileDir,
    _isEncrypting = false
  ) {
    const simpleCopyFiles = [
      "pkcs11.txt",
      "logins.json",
      "logins-backup.json",
      "autofill-profiles.json",
    ];
    await BackupResource.copyFiles(profilePath, stagingPath, simpleCopyFiles);

    const sqliteDatabases = [
      "cert9.db",
      "key4.db",
      "credentialstate.sqlite",
      "logins.db",
      "autofill.db",
    ];
    await BackupResource.copySqliteDatabases(
      profilePath,
      stagingPath,
      sqliteDatabases
    );

    return null;
  }

  async recover(_manifestEntry, recoveryPath, destProfilePath) {
    // Payment methods would have been encrypted via OSKeyStore, which might
    // have a different OSKeyStore secret than this profile (particularly if
    // we're on a different machine).
    //
    // BackupService created a temporary native OSKeyStore that we can use
    // to decrypt the payment methods using the old secret used at backup
    // time. We should then re-encrypt those with the current OSKeyStore.
    const AUTOFILL_RECORDS_PATH = PathUtils.join(
      recoveryPath,
      "autofill-profiles.json"
    );

    const files = [
      "pkcs11.txt",
      "logins.json",
      "logins-backup.json",
      "cert9.db",
      "key4.db",
      "credentialstate.sqlite",
      "logins.db",
      "autofill.db",
    ];

    if (await IOUtils.exists(AUTOFILL_RECORDS_PATH)) {
      await this.encryptAutofillData(AUTOFILL_RECORDS_PATH);
      files.push("autofill-profiles.json");
    }

    await BackupResource.copyFiles(recoveryPath, destProfilePath, files);

    return null;
  }

  async encryptAutofillData(AUTOFILL_RECORDS_PATH) {
    let autofillRecords = await IOUtils.readJSON(AUTOFILL_RECORDS_PATH);

    let useNativeOSKeyStore = await lazy.nativeOSKeyStore.asyncSecretAvailable(
      lazy.BackupService.RECOVERY_OSKEYSTORE_LABEL
    );

    let keptCards = [];
    for (let creditCard of autofillRecords.creditCards) {
      let oldEncryptedCard = creditCard["cc-number-encrypted"];
      if (!oldEncryptedCard) {
        keptCards.push(creditCard);
        continue;
      }

      let plaintextCard = await this.#decryptBackedUpCard(
        oldEncryptedCard,
        useNativeOSKeyStore
      );

      if (plaintextCard === null) {
        // Something messed up when decrypting, don't recover
        // this card.
        continue;
      }

      // We're accessing the "real" OSKeyStore for this device here, and
      // encrypting the card with it.
      let newEncryptedCard = await lazy.OSKeyStore.encrypt(plaintextCard);
      creditCard["cc-number-encrypted"] = newEncryptedCard;
      keptCards.push(creditCard);
    }
    autofillRecords.creditCards = keptCards;

    await IOUtils.writeJSON(AUTOFILL_RECORDS_PATH, autofillRecords);
  }

  /**
   * Decrypts a credit card number that was encrypted at backup time.
   *
   * @param {string} encryptedCard
   *   The card number, encrypted with the secret used at backup time.
   * @param {boolean} useNativeOSKeyStore
   *   Whether the backup-time secret is available in the native OSKeyStore.
   * @returns {Promise<string|null>}
   *   The plaintext card number, or null if it could not be decrypted.
   */
  async #decryptBackedUpCard(encryptedCard, useNativeOSKeyStore) {
    try {
      // We use the native OSKeyStore backend to decrypt the bytes with the
      // original secret in order to skip authentication dialogs.
      if (useNativeOSKeyStore) {
        let plaintextCardBytes = await lazy.nativeOSKeyStore.asyncDecryptBytes(
          lazy.BackupService.RECOVERY_OSKEYSTORE_LABEL,
          encryptedCard
        );
        return String.fromCharCode.apply(String, plaintextCardBytes);
      }
      return await lazy.OSKeyStore.decrypt(encryptedCard, "backup_cc");
    } catch (error) {
      // The user cancelled the OS unlock prompt. That says nothing about the
      // card, so fail the recovery instead of dropping it.
      if (error.result == Cr.NS_ERROR_ABORT) {
        throw error;
      }
      // The card can't be decrypted, so it would be unusable after recovery.
      lazy.logConsole.error("Dropping undecryptable credit card", error);
      return null;
    }
  }

  async measure(profilePath = PathUtils.profileDir) {
    const securityFiles = ["cert9.db", "pkcs11.txt"];
    let securitySize = 0;

    for (let filePath of securityFiles) {
      let resourcePath = PathUtils.join(profilePath, filePath);
      let resourceSize = await BackupResource.getFileSize(resourcePath);
      if (Number.isInteger(resourceSize)) {
        securitySize += resourceSize;
      }
    }

    Glean.browserBackup.securityDataSize.set(securitySize);

    const credentialsFiles = [
      "key4.db",
      "logins.json",
      "logins-backup.json",
      "autofill-profiles.json",
      "credentialstate.sqlite",
      "logins.db",
      "autofill.db",
    ];
    let credentialsSize = 0;

    for (let filePath of credentialsFiles) {
      let resourcePath = PathUtils.join(profilePath, filePath);
      let resourceSize = await BackupResource.getFileSize(resourcePath);
      if (Number.isInteger(resourceSize)) {
        credentialsSize += resourceSize;
      }
    }

    Glean.browserBackup.credentialsDataSize.set(credentialsSize);
  }
}
