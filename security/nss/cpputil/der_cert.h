/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef der_cert_h__
#define der_cert_h__

#include <cstdint>
#include <string>

#include "der_encode.h"

namespace nss_test {

// Returns a correctly-encoded, self-issued X.509 certificate for CN=<name>
// with a P-256 key. `signature` is used as the signature value as is, so the
// certificate does not necessarily verify. Certificates that differ only in
// `signature` have the same issuer and serial number but different encodings.
inline Bytes MakeTestCert(const std::string& name, uint8_t serial,
                          const Bytes& signature = {0}) {
  static const uint8_t kEcdsaWithSha256[] = {0x2a, 0x86, 0x48, 0xce,
                                             0x3d, 0x04, 0x03, 0x02};
  static const uint8_t kIdEcPublicKey[] = {0x2a, 0x86, 0x48, 0xce,
                                           0x3d, 0x02, 0x01};
  static const uint8_t kSecp256r1[] = {0x2a, 0x86, 0x48, 0xce,
                                       0x3d, 0x03, 0x01, 0x07};
  static const uint8_t kCommonName[] = {0x55, 0x04, 0x03};
  // The P-256 base point.
  static const uint8_t kPublicKey[] = {
      0x04, 0x6b, 0x17, 0xd1, 0xf2, 0xe1, 0x2c, 0x42, 0x47, 0xf8, 0xbc,
      0xe6, 0xe5, 0x63, 0xa4, 0x40, 0xf2, 0x77, 0x03, 0x7d, 0x81, 0x2d,
      0xeb, 0x33, 0xa0, 0xf4, 0xa1, 0x39, 0x45, 0xd8, 0x98, 0xc2, 0x96,
      0x4f, 0xe3, 0x42, 0xe2, 0xfe, 0x1a, 0x7f, 0x9b, 0x8e, 0xe7, 0xeb,
      0x4a, 0x7c, 0x0f, 0x9e, 0x16, 0x2b, 0xce, 0x33, 0x57, 0x6b, 0x31,
      0x5e, 0xce, 0xcb, 0xb6, 0x40, 0x68, 0x37, 0xbf, 0x51, 0xf5};

  Bytes serialNumber = {serial};
  if (serial & 0x80) {
    serialNumber.insert(serialNumber.begin(), 0);
  }
  Bytes algorithm = Seq(OidVal(kEcdsaWithSha256, sizeof(kEcdsaWithSha256)));
  Bytes dn = Seq(DerTagged(
      0x31, Seq(Cat({OidVal(kCommonName, sizeof(kCommonName)),
                     DerTagged(0x0c, Bytes(name.begin(), name.end()))}))));
  std::string notBefore = "20250101000000Z";
  std::string notAfter = "20350101000000Z";
  Bytes validity =
      Seq(Cat({DerTagged(0x18, Bytes(notBefore.begin(), notBefore.end())),
               DerTagged(0x18, Bytes(notAfter.begin(), notAfter.end()))}));
  Bytes spki = Seq(Cat(
      {Seq(Cat({OidVal(kIdEcPublicKey, sizeof(kIdEcPublicKey)),
                OidVal(kSecp256r1, sizeof(kSecp256r1))})),
       DerTagged(0x03,
                 Cat({Bytes{0},
                      Bytes(kPublicKey, kPublicKey + sizeof(kPublicKey))}))}));
  Bytes tbs =
      Seq(Cat({Ctx0(DerTagged(0x02, {2})), DerTagged(0x02, serialNumber),
               algorithm, dn, validity, dn, spki}));
  return Seq(
      Cat({tbs, algorithm, DerTagged(0x03, Cat({Bytes{0}, signature}))}));
}

}  // namespace nss_test

#endif  // der_cert_h__
