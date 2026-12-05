// Licensed under the Apache License, Version 2.0 <LICENSE-APACHE or
// http://www.apache.org/licenses/LICENSE-2.0> or the MIT license
// <LICENSE-MIT or http://opensource.org/licenses/MIT>, at your
// option. This file may not be copied, modified, or distributed
// except according to those terms.

#![cfg(not(feature = "disable-encryption"))]

use nss_rs::{
    Mode, RecordProtection, RecordProtectionOps as _, SymKey,
    constants::{
        Cipher, TLS_AES_128_GCM_SHA256, TLS_AES_256_GCM_SHA384, TLS_CHACHA20_POLY1305_SHA256,
        TLS_VERSION_1_3,
    },
};
use test_fixture::fixture_init;

mod common;

const AAD: &[u8] = &[
    0xc1, 0xff, 0x00, 0x00, 0x12, 0x05, 0xf0, 0x67, 0xa5, 0x50, 0x2a, 0x42, 0x62, 0xb5, 0x00, 0x40,
    0x74, 0x00, 0x01,
];
const PLAINTEXT: &[u8] = &[
    0x0d, 0x00, 0x00, 0x00, 0x00, 0x18, 0x41, 0x0a, 0x02, 0x00, 0x00, 0x56, 0x03, 0x03, 0xee, 0xfc,
    0xe7, 0xf7, 0xb3, 0x7b, 0xa1, 0xd1, 0x63, 0x2e, 0x96, 0x67, 0x78, 0x25, 0xdd, 0xf7, 0x39, 0x88,
    0xcf, 0xc7, 0x98, 0x25, 0xdf, 0x56, 0x6d, 0xc5, 0x43, 0x0b, 0x9a, 0x04, 0x5a, 0x12, 0x00, 0x13,
    0x01, 0x00, 0x00, 0x2e, 0x00, 0x33, 0x00, 0x24, 0x00, 0x1d, 0x00, 0x20, 0x9d, 0x3c, 0x94, 0x0d,
    0x89, 0x69, 0x0b, 0x84, 0xd0, 0x8a, 0x60, 0x99, 0x3c, 0x14, 0x4e, 0xca, 0x68, 0x4d, 0x10, 0x81,
    0x28, 0x7c, 0x83, 0x4d, 0x53, 0x11, 0xbc, 0xf3, 0x2b, 0xb9, 0xda, 0x1a, 0x00, 0x2b, 0x00, 0x02,
    0x03, 0x04,
];

fn make_secret() -> SymKey {
    fixture_init();
    common::import_secret()
}

fn make_aead(secret: &SymKey, cipher: Cipher, mode: Mode) -> RecordProtection {
    RecordProtection::new(TLS_VERSION_1_3, cipher, secret, "quic ", mode) // QUICv1 label prefix; note the trailing space here.
        .expect("can make an AEAD")
}

#[test]
fn aead_encrypt_decrypt() {
    const TOGGLE: u8 = 77;
    let secret = make_secret();
    let enc = make_aead(&secret, TLS_AES_128_GCM_SHA256, Mode::Encrypt);
    let dec = make_aead(&secret, TLS_AES_128_GCM_SHA256, Mode::Decrypt);
    let ciphertext_buf = &mut [0; 1024]; // Can't use PLAINTEXT.len() here.
    let ciphertext = enc
        .encrypt(1, AAD, PLAINTEXT, ciphertext_buf)
        .expect("encrypt should work");
    let expected_ciphertext: &[u8] = &[
        0x5f, 0x01, 0xc4, 0xc2, 0xa2, 0x30, 0x3d, 0x29, 0x7e, 0x3c, 0x51, 0x9b, 0xf6, 0xb2, 0x23,
        0x86, 0xe3, 0xd0, 0xbd, 0x6d, 0xfc, 0x66, 0x12, 0x16, 0x77, 0x29, 0x80, 0x31, 0x04, 0x1b,
        0xb9, 0xa7, 0x9c, 0x9f, 0x0f, 0x9d, 0x4c, 0x58, 0x77, 0x27, 0x0a, 0x66, 0x0f, 0x5d, 0xa3,
        0x62, 0x07, 0xd9, 0x8b, 0x73, 0x83, 0x9b, 0x2f, 0xdf, 0x2e, 0xf8, 0xe7, 0xdf, 0x5a, 0x51,
        0xb1, 0x7b, 0x8c, 0x68, 0xd8, 0x64, 0xfd, 0x3e, 0x70, 0x8c, 0x6c, 0x1b, 0x71, 0xa9, 0x8a,
        0x33, 0x18, 0x15, 0x59, 0x9e, 0xf5, 0x01, 0x4e, 0xa3, 0x8c, 0x44, 0xbd, 0xfd, 0x38, 0x7c,
        0x03, 0xb5, 0x27, 0x5c, 0x35, 0xe0, 0x09, 0xb6, 0x23, 0x8f, 0x83, 0x14, 0x20, 0x04, 0x7c,
        0x72, 0x71, 0x28, 0x1c, 0xcb, 0x54, 0xdf, 0x78, 0x84,
    ];
    assert_eq!(ciphertext, expected_ciphertext);

    let plaintext_buf = &mut [0; 1024]; // Can't use PLAINTEXT.len() here.
    let plaintext = dec
        .decrypt(1, AAD, ciphertext, plaintext_buf)
        .expect("decrypt should also work");
    assert_eq!(plaintext, PLAINTEXT);

    // Decryption failures...
    // Different counter.
    let res = dec.decrypt(2, AAD, ciphertext, plaintext_buf);
    assert!(res.is_err());

    // Front-truncate ciphertext.
    let res = dec.decrypt(1, AAD, &ciphertext[1..], plaintext_buf);
    assert!(res.is_err());

    // End-truncate ciphertext.
    let ciphertext_last = ciphertext.len() - 1;
    let res = dec.decrypt(1, AAD, &ciphertext[..ciphertext_last], plaintext_buf);
    assert!(res.is_err());

    // Mess with the buffer.
    let mut scratch = Vec::new();
    scratch.extend_from_slice(ciphertext);

    // Toggle first octet.
    scratch[0] ^= TOGGLE;
    let res = dec.decrypt(1, AAD, &scratch[..], plaintext_buf);
    assert!(res.is_err());

    // Toggle the auth tag.
    scratch[0] ^= TOGGLE;
    scratch[ciphertext_last] ^= TOGGLE;
    let res = dec.decrypt(1, AAD, &scratch[..], plaintext_buf);
    assert!(res.is_err());

    // Mess with the AAD.
    scratch.clear();
    scratch.extend_from_slice(AAD);

    // Front-truncate.
    let res = dec.decrypt(1, &scratch[1..], ciphertext, plaintext_buf);
    assert!(res.is_err());

    // End-truncate.
    let aad_last = AAD.len() - 1;
    let res = dec.decrypt(1, &scratch[..aad_last], ciphertext, plaintext_buf);
    assert!(res.is_err());

    scratch[0] ^= TOGGLE;
    let res = dec.decrypt(1, &scratch[..], ciphertext, plaintext_buf);
    assert!(res.is_err());
}

#[test]
fn aead_encrypt_in_place_too_small_buffer() {
    let aead = make_aead(&make_secret(), TLS_AES_128_GCM_SHA256, Mode::Encrypt);

    // Create a buffer that's smaller than the expansion size
    let mut small_buffer = vec![0u8; aead.expansion() - 1];

    let result = aead.encrypt_in_place(1, AAD, &mut small_buffer);
    assert!(result.is_err());
}

#[test]
fn aead_decrypt_in_place_too_small_buffer() {
    let aead = make_aead(&make_secret(), TLS_AES_128_GCM_SHA256, Mode::Decrypt);
    let mut small_buffer = vec![0u8; aead.expansion() - 1];
    assert!(aead.decrypt_in_place(1, AAD, &mut small_buffer).is_err());
}

#[test]
fn aead_decrypt_in_place_bad_tag() {
    let secret = make_secret();
    let enc = make_aead(&secret, TLS_AES_128_GCM_SHA256, Mode::Encrypt);
    let dec = make_aead(&secret, TLS_AES_128_GCM_SHA256, Mode::Decrypt);
    let mut buf = Vec::from(PLAINTEXT);
    buf.resize(PLAINTEXT.len() + enc.expansion(), 0);
    enc.encrypt_in_place(1, AAD, &mut buf)
        .expect("encrypt_in_place should work");
    *buf.last_mut().unwrap() ^= 1;
    assert!(dec.decrypt_in_place(1, AAD, &mut buf).is_err());
}

#[test]
fn roundtrip_aes128() {
    common::roundtrip(&make_secret(), TLS_AES_128_GCM_SHA256);
}

#[test]
fn roundtrip_aes256() {
    common::roundtrip(&make_secret(), TLS_AES_256_GCM_SHA384);
}

#[test]
fn roundtrip_chacha20() {
    common::roundtrip(&make_secret(), TLS_CHACHA20_POLY1305_SHA256);
}
