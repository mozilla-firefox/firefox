# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Password prompts

# Variables:
#   $tokenName (String) - The name of the PKCS#11 security device (token)
#   requesting authentication (e.g. "OS Client Cert Token (Modern)").
pipnss-security-device-authentication-prompt = Please authenticate to the security device ({ $tokenName }).

pipnss-primary-password-prompt = Please enter your Primary Password.

## Names of the built-in PKCS#11 module, slots and tokens, displayed in the
## Device Manager.

pipnss-root-cert-module-name = Builtin Roots Module
pipnss-manufacturer-id = Mozilla.org
pipnss-token-description = Generic Crypto Services
pipnss-private-token-description = Software Security Device
pipnss-slot-description = PSM Internal Cryptographic Services
pipnss-private-slot-description = PSM Private Keys
pipnss-fips140-token-description = Software Security Device (FIPS)
pipnss-fips140-slot-description = FIPS 140 Cryptographic, Key and Certificate Services

## Certificates

# Default nickname of a certificate imported without one.
# Variables:
#   $commonName (String) - The common name from the certificate (e.g. "Mozilla").
#   $caName (String) - The name of the certificate authority (e.g. "VeriSign").
pipnss-cert-nickname = { $commonName }’s { $caName } ID

pipnss-p12-default-nickname = Imported Certificate
pipnss-cert-no-email-address = (no email address)
pipnss-cert-org-unknown = (Unknown)
pipnss-cert-not-stored = (Not Stored)

## Certificate import alerts

pipnss-ca-cert-exists = This certificate is already installed as a certificate authority.
pipnss-not-a-ca-cert = This is not a certificate authority certificate, so it can’t be imported into the certificate authority list.
pipnss-user-cert-ignored-no-private-key = This personal certificate can’t be installed because you do not own the corresponding private key which was created when the certificate was requested.
pipnss-user-cert-imported = Your personal certificate has been installed. You should keep a backup copy of this certificate.
