/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Implements Elliptic-Curve Diffie-Hellman for JWE - specifically, the
//! "Ephemeral-Static direct key agreement" mode described in
//! https://tools.ietf.org/html/rfc7518#section-4.6

use crate::{
    aes,
    error::{JwCryptoError, Result},
    Algorithm, CompactJwe, EncryptionAlgorithm, JweHeader, Jwk, JwkKeyParameters,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rc_crypto::{
    agreement::{self, EphemeralKeyPair, InputKeyMaterial, UnparsedPublicKey},
    digest,
};
use serde_derive::{Deserialize, Serialize};

/// Key params specific to ECDH encryption.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq)]
pub struct ECKeysParameters {
    pub crv: String,
    pub x: String,
    pub y: String,
}

/// A curve supported for ECDH-ES.
struct SupportedCurve {
    /// The JWK "crv" value.
    crv: &'static str,
    alg: &'static agreement::Algorithm,
    /// The length in bytes of each of the x and y coordinates.
    coordinate_len: usize,
}

static SUPPORTED_CURVES: [SupportedCurve; 2] = [
    SupportedCurve {
        crv: "P-256",
        alg: &agreement::ECDH_P256,
        coordinate_len: 32,
    },
    SupportedCurve {
        crv: "P-384",
        alg: &agreement::ECDH_P384,
        coordinate_len: 48,
    },
];

fn curve_for_crv(crv: &str) -> Result<&'static SupportedCurve> {
    SUPPORTED_CURVES
        .iter()
        .find(|c| c.crv == crv)
        .ok_or(JwCryptoError::PartialImplementation(
            "Only P-256 and P-384 curves are supported.",
        ))
}

fn curve_for_algorithm(alg: &agreement::Algorithm) -> Result<&'static SupportedCurve> {
    SUPPORTED_CURVES
        .iter()
        .find(|c| c.alg == alg)
        .ok_or(JwCryptoError::PartialImplementation(
            "Only P-256 and P-384 curves are supported.",
        ))
}

/// The ECDH helper that takes the cleartext and key, creates the appropriate
/// header, then calls the `aes` module to do the actual encryption.
/// The ephemeral key is generated on the peer key's curve.
pub(crate) fn encrypt_to_jwe(
    data: &[u8],
    enc: EncryptionAlgorithm,
    peer_jwk: &Jwk,
) -> Result<CompactJwe> {
    let ec_key_params = match peer_jwk.key_parameters {
        JwkKeyParameters::EC(ref params) => params,
        _ => return Err(JwCryptoError::IllegalState("Not an EC key")),
    };
    let curve = curve_for_crv(&ec_key_params.crv)?;
    let local_key_pair = EphemeralKeyPair::generate(curve.alg)?;
    let local_public_key = extract_pub_key_jwk(&local_key_pair)?;
    let protected_header = JweHeader {
        kid: peer_jwk.kid.clone(),
        alg: Algorithm::ECDH_ES,
        enc,
        epk: Some(local_public_key),
        apu: None,
        apv: None,
    };
    let secret = derive_shared_secret(&protected_header, local_key_pair, ec_key_params)?;
    match protected_header.enc {
        EncryptionAlgorithm::A256GCM => {
            aes::aes_gcm_encrypt(data, protected_header, secret.as_ref())
        }
    }
}

/// The ECDH helper that takes the ciphertext in the form of a CompactJwe,
/// and the keys, creates the appropriate header, then calls the `aes` module to
/// do the actual decryption.
pub(crate) fn decrypt_jwe(jwe: &CompactJwe, local_key_pair: EphemeralKeyPair) -> Result<String> {
    // Part 0: Validate inputs.
    let protected_header = jwe.protected_header()?.ok_or(JwCryptoError::IllegalState(
        "protected_header must be present.",
    ))?;
    if protected_header.alg != Algorithm::ECDH_ES {
        return Err(JwCryptoError::IllegalState("alg mismatch."));
    }
    // `alg="ECDH-ES"` mandates no encrypted key.
    if jwe.encrypted_key()?.is_some() {
        return Err(JwCryptoError::IllegalState(
            "The Encrypted Key must be empty.",
        ));
    }

    // Part 1: Reconstruct the secret.
    let peer_jwk = protected_header
        .epk
        .as_ref()
        .ok_or(JwCryptoError::IllegalState("epk not present"))?;

    let ec_key_params = match peer_jwk.key_parameters {
        JwkKeyParameters::EC(ref params) => params,
        _ => return Err(JwCryptoError::IllegalState("Not an EC key")),
    };

    let secret = derive_shared_secret(&protected_header, local_key_pair, ec_key_params)?;

    // Part 2: decrypt the payload
    match protected_header.enc {
        EncryptionAlgorithm::A256GCM => aes::aes_gcm_decrypt(jwe, secret.as_ref()),
    }
}

fn derive_shared_secret(
    protected_header: &JweHeader,
    local_key_pair: EphemeralKeyPair,
    peer_key: &ECKeysParameters,
) -> Result<digest::Digest> {
    let curve = curve_for_algorithm(local_key_pair.private_key().algorithm())?;
    if peer_key.crv != curve.crv {
        return Err(JwCryptoError::IllegalState(
            "Peer key curve does not match local key.",
        ));
    }
    let (private_key, _) = local_key_pair.split();
    let peer_public_key_raw_bytes = public_key_from_ec_params(peer_key, curve)?;
    let peer_public_key = UnparsedPublicKey::new(curve.alg, &peer_public_key_raw_bytes);
    // Note: We don't support key-wrapping, but if we did `algorithm_id` would be `alg` instead.
    let algorithm_id = protected_header.enc.algorithm_id();
    let ikm = private_key.agree(&peer_public_key)?;
    let apu = protected_header.apu.as_deref().unwrap_or_default();
    let apv = protected_header.apv.as_deref().unwrap_or_default();
    get_secret_from_ikm(ikm, apu, apv, algorithm_id)
}

fn public_key_from_ec_params(jwk: &ECKeysParameters, curve: &SupportedCurve) -> Result<Vec<u8>> {
    let x = URL_SAFE_NO_PAD.decode(&jwk.x)?;
    let y = URL_SAFE_NO_PAD.decode(&jwk.y)?;
    if x.len() != curve.coordinate_len {
        return Err(JwCryptoError::IllegalState(
            "X has the wrong length for the curve.",
        ));
    }
    if y.len() != curve.coordinate_len {
        return Err(JwCryptoError::IllegalState(
            "Y has the wrong length for the curve.",
        ));
    }
    let mut peer_pub_key: Vec<u8> = vec![0x04];
    peer_pub_key.extend_from_slice(&x);
    peer_pub_key.extend_from_slice(&y);
    Ok(peer_pub_key)
}

fn get_secret_from_ikm(
    ikm: InputKeyMaterial,
    apu: &str,
    apv: &str,
    alg: &str,
) -> Result<digest::Digest> {
    let secret = ikm.derive(|z| {
        let mut buf: Vec<u8> = vec![];
        // ConcatKDF (1 iteration since keyLen <= hashLen).
        // See rfc7518 section 4.6 for reference.
        buf.extend_from_slice(&1u32.to_be_bytes());
        buf.extend_from_slice(z);
        // otherinfo
        buf.extend_from_slice(&(alg.len() as u32).to_be_bytes());
        buf.extend_from_slice(alg.as_bytes());
        buf.extend_from_slice(&(apu.len() as u32).to_be_bytes());
        buf.extend_from_slice(apu.as_bytes());
        buf.extend_from_slice(&(apv.len() as u32).to_be_bytes());
        buf.extend_from_slice(apv.as_bytes());
        buf.extend_from_slice(&256u32.to_be_bytes());
        digest::digest(&digest::SHA256, &buf)
    })?;
    Ok(secret)
}

/// Extracts the public key from an [EphemeralKeyPair] as a [Jwk].
pub fn extract_pub_key_jwk(key_pair: &EphemeralKeyPair) -> Result<Jwk> {
    let curve = curve_for_algorithm(key_pair.public_key().algorithm())?;
    let pub_key_bytes = key_pair.public_key().to_bytes()?;
    // Uncompressed form (see SECG SEC1 section 2.3.3).
    // First byte is 4, then the x coordinate, then the y coordinate.
    if pub_key_bytes.len() != 1 + 2 * curve.coordinate_len || pub_key_bytes[0] != 0x04 {
        return Err(JwCryptoError::IllegalState(
            "Public key is not in uncompressed form.",
        ));
    }
    let (x, y) = pub_key_bytes[1..].split_at(curve.coordinate_len);
    let x = URL_SAFE_NO_PAD.encode(x);
    let y = URL_SAFE_NO_PAD.encode(y);
    Ok(Jwk {
        kid: None,
        key_parameters: JwkKeyParameters::EC(ECKeysParameters {
            crv: curve.crv.to_owned(),
            x,
            y,
        }),
    })
}

#[test]
fn test_encrypt_decrypt_jwe_ecdh_es() {
    use super::{decrypt_jwe, encrypt_to_jwe, DecryptionParameters, EncryptionParameters};
    use nss_as::ensure_initialized;

    ensure_initialized();

    for curve in &SUPPORTED_CURVES {
        let key_pair = EphemeralKeyPair::generate(curve.alg).unwrap();
        let jwk = extract_pub_key_jwk(&key_pair).unwrap();
        let data = b"The big brown fox jumped over... What?";
        let encrypted = encrypt_to_jwe(
            data,
            EncryptionParameters::ECDH_ES {
                enc: EncryptionAlgorithm::A256GCM,
                peer_jwk: &jwk,
            },
        )
        .unwrap();
        let header = encrypted
            .parse::<CompactJwe>()
            .unwrap()
            .protected_header()
            .unwrap()
            .unwrap();
        match header.epk.unwrap().key_parameters {
            JwkKeyParameters::EC(params) => assert_eq!(params.crv, curve.crv),
            _ => panic!("epk is not an EC key"),
        }
        let decrypted = decrypt_jwe(
            &encrypted,
            DecryptionParameters::ECDH_ES {
                local_key_pair: key_pair,
            },
        )
        .unwrap();
        assert_eq!(decrypted, std::str::from_utf8(data).unwrap());
    }
}

#[test]
fn test_extract_pub_key_jwk() {
    nss_as::ensure_initialized();

    for curve in &SUPPORTED_CURVES {
        let key_pair = EphemeralKeyPair::generate(curve.alg).unwrap();
        let jwk = extract_pub_key_jwk(&key_pair).unwrap();
        let params = match jwk.key_parameters {
            JwkKeyParameters::EC(params) => params,
            _ => panic!("Not an EC key"),
        };
        assert_eq!(params.crv, curve.crv);
        assert_eq!(
            URL_SAFE_NO_PAD.decode(&params.x).unwrap().len(),
            curve.coordinate_len
        );
        assert_eq!(
            URL_SAFE_NO_PAD.decode(&params.y).unwrap().len(),
            curve.coordinate_len
        );
    }
}

#[test]
fn test_unsupported_curve() {
    nss_as::ensure_initialized();

    let key_pair = EphemeralKeyPair::generate(&agreement::ECDH_P256).unwrap();
    let mut jwk = extract_pub_key_jwk(&key_pair).unwrap();
    if let JwkKeyParameters::EC(ref mut params) = jwk.key_parameters {
        params.crv = "P-521".to_owned();
    }
    assert!(matches!(
        encrypt_to_jwe(b"data", EncryptionAlgorithm::A256GCM, &jwk),
        Err(JwCryptoError::PartialImplementation(_))
    ));
}

#[test]
fn test_decrypt_rejects_mismatched_epk_curve() {
    nss_as::ensure_initialized();

    let p256_key_pair = EphemeralKeyPair::generate(&agreement::ECDH_P256).unwrap();
    let p384_key_pair = EphemeralKeyPair::generate(&agreement::ECDH_P384).unwrap();
    let jwk = extract_pub_key_jwk(&p256_key_pair).unwrap();
    let jwe = encrypt_to_jwe(b"data", EncryptionAlgorithm::A256GCM, &jwk).unwrap();
    assert!(matches!(
        decrypt_jwe(&jwe, p384_key_pair),
        Err(JwCryptoError::IllegalState(_))
    ));
}

// Derives the content key by following RFC 7518 section 4.6 directly rather
// than via `derive_shared_secret`, because a round trip can't catch a mistake
// made identically when encrypting and decrypting, such as truncating the ECDH
// shared secret.
#[test]
fn test_kdf_uses_full_shared_secret() {
    nss_as::ensure_initialized();

    for curve in &SUPPORTED_CURVES {
        let key_pair = EphemeralKeyPair::generate(curve.alg).unwrap();
        let jwk = extract_pub_key_jwk(&key_pair).unwrap();
        let data = "The big brown fox";
        let jwe = encrypt_to_jwe(data.as_bytes(), EncryptionAlgorithm::A256GCM, &jwk).unwrap();

        let epk = match jwe
            .protected_header()
            .unwrap()
            .unwrap()
            .epk
            .unwrap()
            .key_parameters
        {
            JwkKeyParameters::EC(params) => params,
            _ => panic!("epk is not an EC key"),
        };
        let mut epk_bytes = vec![0x04];
        epk_bytes.extend(URL_SAFE_NO_PAD.decode(&epk.x).unwrap());
        epk_bytes.extend(URL_SAFE_NO_PAD.decode(&epk.y).unwrap());
        let (private_key, _) = key_pair.split();
        let z = private_key
            .agree(&UnparsedPublicKey::new(curve.alg, &epk_bytes))
            .unwrap()
            .derive(|z| z.to_vec());
        assert_eq!(z.len(), curve.coordinate_len);

        let mut kdf_input = vec![0, 0, 0, 1];
        kdf_input.extend(&z);
        kdf_input
            .extend(b"\x00\x00\x00\x07A256GCM\x00\x00\x00\x00\x00\x00\x00\x00\x00\x00\x01\x00");
        let cek = digest::digest(&digest::SHA256, &kdf_input).unwrap();
        assert_eq!(aes::aes_gcm_decrypt(&jwe, cek.as_ref()).unwrap(), data);
    }
}

#[test]
fn test_bad_key_type() {
    use super::{encrypt_to_jwe, EncryptionParameters};
    use crate::error::JwCryptoError;
    use nss_as::ensure_initialized;

    ensure_initialized();

    let key_pair = EphemeralKeyPair::generate(&agreement::ECDH_P256).unwrap();
    let jwk = extract_pub_key_jwk(&key_pair).unwrap();
    let data = b"The big brown fox fell down";
    assert!(matches!(
        encrypt_to_jwe(
            data,
            EncryptionParameters::Direct {
                enc: EncryptionAlgorithm::A256GCM,
                jwk: &jwk
            },
        ),
        Err(JwCryptoError::IllegalState(_))
    ));
}
