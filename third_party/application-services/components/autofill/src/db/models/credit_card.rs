/* This Source Code Form is subject to the terms of the Mozilla Public
* License, v. 2.0. If a copy of the MPL was not distributed with this
* file, You can obtain one at http://mozilla.org/MPL/2.0/.
*/

use super::Metadata;
use crate::error::{Error, Result};
use db_crypto::EncryptorDecryptor;
use rusqlite::Row;
use sync_guid::Guid;
use types::Timestamp;

#[derive(Debug, Clone, Default)]
pub struct UpdatableCreditCardFields {
    pub cc_name: String,
    pub cc_number: String,
    pub cc_cvv: Option<String>,
    pub cc_label: Option<String>,
    pub cc_exp_month: i64,
    pub cc_exp_year: i64,
    // Credit card types are a fixed set of strings as defined in the link below
    // (https://searchfox.org/mozilla-central/rev/7ef5cefd0468b8f509efe38e0212de2398f4c8b3/toolkit/modules/CreditCard.jsm#9-22)
    pub cc_type: String,
}

/// Metadata fields managed internally by the library: the guid, timestamps and
/// local sync state. These are automatically set on `add_credit_card` and
/// updated on operations like `touch` and `update_credit_card`. Not included in
/// `UpdatableCreditCardFields`; use `add_credit_card_with_meta` when importing
/// records that already have metadata.
#[derive(Debug, Clone, Default)]
pub struct CreditCardMeta {
    pub guid: String,
    pub time_created: i64,
    pub time_last_used: Option<i64>,
    pub time_last_modified: i64,
    pub times_used: i64,
    /// Local changes not yet uploaded; 0 means it matches what was last synced.
    pub sync_change_counter: i64,
}

/// A tombstone for a record deleted locally but not yet uploaded, supplied to
/// `add_many_credit_card_tombstones` when migrating from another store.
#[derive(Debug, Clone, Default)]
pub struct CreditCardTombstone {
    pub guid: String,
    pub time_deleted: i64,
}

/// Per-record result of `add_many_credit_card_tombstones`.
#[derive(Debug)]
pub enum CreditCardBulkTombstoneResultEntry {
    Success { guid: String },
    Error { message: String },
}

/// A credit card together with its metadata, passed to
/// `add_credit_card_with_meta` and `update_credit_card_with_meta` when importing
/// a record from another store.
#[derive(Debug, Clone, Default)]
pub struct UpdatableCreditCardFieldsWithMeta {
    pub fields: UpdatableCreditCardFields,
    pub meta: CreditCardMeta,
}

/// A bulk insert result entry, returned per input record by
/// `add_many_credit_cards_with_meta` so that one record failing does not abort
/// the batch. Note that although the success case is much larger than the error
/// case, this is negligible in real life, as we expect a very small
/// success/error ratio.
#[allow(clippy::large_enum_variant)]
#[derive(Debug)]
pub enum CreditCardBulkResultEntry {
    Success { credit_card: CreditCard },
    Error { message: String },
}

#[derive(Debug, Clone, Default)]
pub struct CreditCard {
    pub guid: String,
    pub cc_name: String,
    pub cc_number: String,
    pub cc_cvv: Option<String>,
    pub cc_label: Option<String>,
    pub cc_number_last_4: String,
    pub cc_exp_month: i64,
    pub cc_exp_year: i64,

    // Credit card types are a fixed set of strings as defined in the link below
    // (https://searchfox.org/mozilla-central/rev/7ef5cefd0468b8f509efe38e0212de2398f4c8b3/toolkit/modules/CreditCard.jsm#9-22)
    pub cc_type: String,

    // The metadata
    pub time_created: i64,
    pub time_last_used: Option<i64>,
    pub time_last_modified: i64,
    pub times_used: i64,
}

/// A credit card stored in the database, minus the encrypted fields.
///
/// Getting one of these never needs the encryption key, so callers listing
/// cards by name, last four digits and expiry can do so without forcing the
/// user to authenticate. Once they know which card they want,
/// `Store::get_credit_card()` decrypts just that one.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CreditCardCandidate {
    pub guid: String,
    pub cc_name: String,
    pub cc_number_last_4: String,
    /// Whether a CVV is stored, from the ciphertext being non-empty.
    pub has_cvv: bool,
    pub cc_label: Option<String>,
    pub cc_exp_month: i64,
    pub cc_exp_year: i64,
    pub cc_type: String,

    pub time_created: i64,
    pub time_last_used: Option<i64>,
    pub time_last_modified: i64,
    pub times_used: i64,
}

impl From<InternalCreditCard> for CreditCardCandidate {
    fn from(card: InternalCreditCard) -> Self {
        // The ciphertexts are dropped unread; only whether a CVV exists is kept.
        Self {
            guid: card.guid.to_string(),
            cc_name: card.cc_name,
            cc_number_last_4: card.cc_number_last_4,
            has_cvv: !card.cc_cvv_enc.is_empty(),
            cc_label: optional_str(card.cc_label),
            cc_exp_month: card.cc_exp_month,
            cc_exp_year: card.cc_exp_year,
            cc_type: card.cc_type,
            time_created: u64::from(card.metadata.time_created) as i64,
            time_last_used: if card.metadata.time_last_used.0 == 0 {
                None
            } else {
                Some(card.metadata.time_last_used.0 as i64)
            },
            time_last_modified: u64::from(card.metadata.time_last_modified) as i64,
            times_used: card.metadata.times_used,
        }
    }
}

pub(crate) fn encrypt_str(encdec: &dyn EncryptorDecryptor, cleartext: &str) -> Result<String> {
    let ciphertext = encdec.encrypt(cleartext.as_bytes().to_vec())?;
    String::from_utf8(ciphertext).map_err(|e| Error::CryptoNotUtf8(format!("encrypting: {e}")))
}

pub(crate) fn decrypt_str(encdec: &dyn EncryptorDecryptor, ciphertext: &str) -> Result<String> {
    let cleartext = encdec.decrypt(ciphertext.as_bytes().to_vec())?;
    String::from_utf8(cleartext).map_err(|e| Error::CryptoNotUtf8(format!("decrypting: {e}")))
}

pub(crate) fn encrypt_optional_str(
    encdec: &dyn EncryptorDecryptor,
    cleartext: Option<&str>,
) -> Result<String> {
    match cleartext {
        Some(value) if !value.is_empty() => encrypt_str(encdec, value),
        _ => Ok(String::new()),
    }
}

pub(crate) fn decrypt_optional_str(
    encdec: &dyn EncryptorDecryptor,
    ciphertext: &str,
) -> Result<Option<String>> {
    if ciphertext.is_empty() {
        Ok(None)
    } else {
        Ok(Some(decrypt_str(encdec, ciphertext)?))
    }
}

pub(crate) fn optional_str(value: String) -> Option<String> {
    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}

// Wow - strings are hard! we need the last 4 chars of a string.
pub(crate) fn get_last_4(v: &str) -> String {
    v.chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect::<String>()
}

// This is used to "externalize" a credit-card, suitable for handing back to
// consumers.
impl InternalCreditCard {
    pub(crate) fn into_external(self, encdec: &dyn EncryptorDecryptor) -> Result<CreditCard> {
        // A scrubbed card has an empty ciphertext and stays empty; anything
        // else the key cannot read fails the read.
        let cc_number = if self.cc_number_enc.is_empty() {
            String::new()
        } else {
            decrypt_str(encdec, &self.cc_number_enc)?
        };
        let cc_cvv = decrypt_optional_str(encdec, &self.cc_cvv_enc)?;
        Ok(CreditCard {
            guid: self.guid.to_string(),
            cc_name: self.cc_name,
            cc_number,
            cc_cvv,
            cc_label: optional_str(self.cc_label),
            cc_number_last_4: self.cc_number_last_4,
            cc_exp_month: self.cc_exp_month,
            cc_exp_year: self.cc_exp_year,
            cc_type: self.cc_type,
            // note we can't use u64 in uniffi
            time_created: u64::from(self.metadata.time_created) as i64,
            time_last_used: if self.metadata.time_last_used.0 == 0 {
                None
            } else {
                Some(self.metadata.time_last_used.0 as i64)
            },
            time_last_modified: u64::from(self.metadata.time_last_modified) as i64,
            times_used: self.metadata.times_used,
        })
    }
}

// NOTE: No `PartialEq` here because the same card number will encrypt to a
// different value each time it is encrypted, making it meaningless to compare.
#[derive(Debug, Clone, Default)]
pub struct InternalCreditCard {
    pub guid: Guid,
    pub cc_name: String,
    pub cc_number_enc: String,
    /// Empty when no CVV is stored, like a scrubbed number.
    pub cc_cvv_enc: String,
    /// Empty when no label is set.
    pub cc_label: String,
    pub cc_number_last_4: String,
    pub cc_exp_month: i64,
    pub cc_exp_year: i64,
    // Credit card types are a fixed set of strings as defined in the link below
    // (https://searchfox.org/mozilla-central/rev/7ef5cefd0468b8f509efe38e0212de2398f4c8b3/toolkit/modules/CreditCard.jsm#9-22)
    pub cc_type: String,
    pub metadata: Metadata,
}

impl InternalCreditCard {
    pub fn from_row(row: &Row<'_>) -> std::result::Result<InternalCreditCard, rusqlite::Error> {
        Ok(Self {
            guid: Guid::from_string(row.get("guid")?),
            cc_name: row.get("cc_name")?,
            cc_number_enc: row.get("cc_number_enc")?,
            cc_cvv_enc: row.get("cc_cvv_enc")?,
            cc_label: row.get("cc_label")?,
            cc_number_last_4: row.get("cc_number_last_4")?,
            cc_exp_month: row.get("cc_exp_month")?,
            cc_exp_year: row.get("cc_exp_year")?,
            cc_type: row.get("cc_type")?,
            metadata: Metadata {
                time_created: row.get::<_, Timestamp>("time_created")?.sanitized(),
                time_last_used: row.get::<_, Timestamp>("time_last_used")?.sanitized(),
                time_last_modified: row.get::<_, Timestamp>("time_last_modified")?.sanitized(),
                times_used: row.get("times_used")?,
                sync_change_counter: row.get("sync_change_counter")?,
            },
        })
    }

    pub fn has_scrubbed_data(&self) -> bool {
        self.cc_number_enc.is_empty()
    }
}
