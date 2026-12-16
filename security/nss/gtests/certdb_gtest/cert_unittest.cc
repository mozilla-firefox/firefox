/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <vector>

#include "gtest/gtest.h"

#include "cert.h"
#include "certdb.h"
#include "der_cert.h"
#include "nss.h"
#include "nss_scoped_ptrs.h"
#include "pk11pub.h"
#include "secerr.h"

namespace nss_test {

// This is just any X509 certificate. Its contents don't matter.
static unsigned char certDER[] = {
    0x30, 0x82, 0x01, 0xEF, 0x30, 0x82, 0x01, 0x94, 0xA0, 0x03, 0x02, 0x01,
    0x02, 0x02, 0x14, 0x49, 0xC4, 0xC4, 0x4A, 0xB6, 0x86, 0x07, 0xA3, 0x06,
    0xDC, 0x4D, 0xC8, 0xC3, 0xFE, 0xC7, 0x21, 0x3A, 0x2D, 0xE4, 0xDA, 0x30,
    0x0B, 0x06, 0x09, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D, 0x01, 0x01, 0x0B,
    0x30, 0x0F, 0x31, 0x0D, 0x30, 0x0B, 0x06, 0x03, 0x55, 0x04, 0x03, 0x0C,
    0x04, 0x74, 0x65, 0x73, 0x74, 0x30, 0x22, 0x18, 0x0F, 0x32, 0x30, 0x31,
    0x35, 0x31, 0x31, 0x32, 0x38, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, 0x5A,
    0x18, 0x0F, 0x32, 0x30, 0x31, 0x38, 0x30, 0x32, 0x30, 0x35, 0x30, 0x30,
    0x30, 0x30, 0x30, 0x30, 0x5A, 0x30, 0x0F, 0x31, 0x0D, 0x30, 0x0B, 0x06,
    0x03, 0x55, 0x04, 0x03, 0x0C, 0x04, 0x74, 0x65, 0x73, 0x74, 0x30, 0x82,
    0x01, 0x22, 0x30, 0x0D, 0x06, 0x09, 0x2A, 0x86, 0x48, 0x86, 0xF7, 0x0D,
    0x01, 0x01, 0x01, 0x05, 0x00, 0x03, 0x82, 0x01, 0x0F, 0x00, 0x30, 0x82,
    0x01, 0x0A, 0x02, 0x82, 0x01, 0x01, 0x00, 0xBA, 0x88, 0x51, 0xA8, 0x44,
    0x8E, 0x16, 0xD6, 0x41, 0xFD, 0x6E, 0xB6, 0x88, 0x06, 0x36, 0x10, 0x3D,
    0x3C, 0x13, 0xD9, 0xEA, 0xE4, 0x35, 0x4A, 0xB4, 0xEC, 0xF5, 0x68, 0x57,
    0x6C, 0x24, 0x7B, 0xC1, 0xC7, 0x25, 0xA8, 0xE0, 0xD8, 0x1F, 0xBD, 0xB1,
    0x9C, 0x06, 0x9B, 0x6E, 0x1A, 0x86, 0xF2, 0x6B, 0xE2, 0xAF, 0x5A, 0x75,
    0x6B, 0x6A, 0x64, 0x71, 0x08, 0x7A, 0xA5, 0x5A, 0xA7, 0x45, 0x87, 0xF7,
    0x1C, 0xD5, 0x24, 0x9C, 0x02, 0x7E, 0xCD, 0x43, 0xFC, 0x1E, 0x69, 0xD0,
    0x38, 0x20, 0x29, 0x93, 0xAB, 0x20, 0xC3, 0x49, 0xE4, 0xDB, 0xB9, 0x4C,
    0xC2, 0x6B, 0x6C, 0x0E, 0xED, 0x15, 0x82, 0x0F, 0xF1, 0x7E, 0xAD, 0x69,
    0x1A, 0xB1, 0xD3, 0x02, 0x3A, 0x8B, 0x2A, 0x41, 0xEE, 0xA7, 0x70, 0xE0,
    0x0F, 0x0D, 0x8D, 0xFD, 0x66, 0x0B, 0x2B, 0xB0, 0x24, 0x92, 0xA4, 0x7D,
    0xB9, 0x88, 0x61, 0x79, 0x90, 0xB1, 0x57, 0x90, 0x3D, 0xD2, 0x3B, 0xC5,
    0xE0, 0xB8, 0x48, 0x1F, 0xA8, 0x37, 0xD3, 0x88, 0x43, 0xEF, 0x27, 0x16,
    0xD8, 0x55, 0xB7, 0x66, 0x5A, 0xAA, 0x7E, 0x02, 0x90, 0x2F, 0x3A, 0x7B,
    0x10, 0x80, 0x06, 0x24, 0xCC, 0x1C, 0x6C, 0x97, 0xAD, 0x96, 0x61, 0x5B,
    0xB7, 0xE2, 0x96, 0x12, 0xC0, 0x75, 0x31, 0xA3, 0x0C, 0x91, 0xDD, 0xB4,
    0xCA, 0xF7, 0xFC, 0xAD, 0x1D, 0x25, 0xD3, 0x09, 0xEF, 0xB9, 0x17, 0x0E,
    0xA7, 0x68, 0xE1, 0xB3, 0x7B, 0x2F, 0x22, 0x6F, 0x69, 0xE3, 0xB4, 0x8A,
    0x95, 0x61, 0x1D, 0xEE, 0x26, 0xD6, 0x25, 0x9D, 0xAB, 0x91, 0x08, 0x4E,
    0x36, 0xCB, 0x1C, 0x24, 0x04, 0x2C, 0xBF, 0x16, 0x8B, 0x2F, 0xE5, 0xF1,
    0x8F, 0x99, 0x17, 0x31, 0xB8, 0xB3, 0xFE, 0x49, 0x23, 0xFA, 0x72, 0x51,
    0xC4, 0x31, 0xD5, 0x03, 0xAC, 0xDA, 0x18, 0x0A, 0x35, 0xED, 0x8D, 0x02,
    0x03, 0x01, 0x00, 0x01, 0x30, 0x0B, 0x06, 0x09, 0x2A, 0x86, 0x48, 0x86,
    0xF7, 0x0D, 0x01, 0x01, 0x0B, 0x03, 0x48, 0x00, 0x30, 0x45, 0x02, 0x20,
    0x5C, 0x75, 0x51, 0x9F, 0x13, 0x11, 0x50, 0xCD, 0x5D, 0x8A, 0xDE, 0x20,
    0xA3, 0xBC, 0x06, 0x30, 0x91, 0xFF, 0xB2, 0x73, 0x75, 0x5F, 0x31, 0x64,
    0xEC, 0xFD, 0xCB, 0x42, 0x80, 0x0A, 0x70, 0xE6, 0x02, 0x21, 0x00, 0x82,
    0x12, 0xF7, 0xE5, 0xEA, 0x40, 0x27, 0xFD, 0xF7, 0xC0, 0x0E, 0x25, 0xF3,
    0x3E, 0x34, 0x95, 0x80, 0xB9, 0xA3, 0x38, 0xE0, 0x56, 0x68, 0xDA, 0xE5,
    0xC1, 0xF5, 0x37, 0xC7, 0xB5, 0xCE, 0x0D};

class CertTest : public ::testing::Test {};

// Tests CERT_GetCertificateDer for the certs we have.
TEST_F(CertTest, GetCertDer) {
  // Listing all the certs should get us the default trust anchors.
  ScopedCERTCertList certs(PK11_ListCerts(PK11CertListAll, nullptr));
  ASSERT_FALSE(PR_CLIST_IS_EMPTY(&certs->list));

  for (PRCList* cursor = PR_NEXT_LINK(&certs->list); cursor != &certs->list;
       cursor = PR_NEXT_LINK(cursor)) {
    CERTCertListNode* node = (CERTCertListNode*)cursor;
    SECItem der;
    ASSERT_EQ(SECSuccess, CERT_GetCertificateDer(node->cert, &der));
    ASSERT_EQ(0, SECITEM_CompareItem(&der, &node->cert->derCert));
  }
}

TEST_F(CertTest, GetCertDerBad) {
  EXPECT_EQ(SECFailure, CERT_GetCertificateDer(nullptr, nullptr));
  EXPECT_EQ(SEC_ERROR_INVALID_ARGS, PORT_GetError());

  ScopedCERTCertList certs(PK11_ListCerts(PK11CertListAll, nullptr));
  ASSERT_FALSE(PR_CLIST_IS_EMPTY(&certs->list));
  CERTCertListNode* node = (CERTCertListNode*)PR_NEXT_LINK(&certs->list);
  EXPECT_EQ(SECFailure, CERT_GetCertificateDer(node->cert, nullptr));
  EXPECT_EQ(SEC_ERROR_INVALID_ARGS, PORT_GetError());

  SECItem der;
  EXPECT_EQ(SECFailure, CERT_GetCertificateDer(nullptr, &der));
  EXPECT_EQ(SEC_ERROR_INVALID_ARGS, PORT_GetError());
}

TEST_F(CertTest, CertTrust) {
  // Configure the cert/key DB to be able to save information.
  ScopedPK11SlotInfo slot(PK11_GetInternalKeySlot());
  ASSERT_TRUE(slot);
  if (PK11_NeedUserInit(slot.get())) {
    ASSERT_EQ(PK11_InitPin(slot.get(), "", "password"), SECSuccess);
  }

  SECItem certDERItem = {siBuffer, certDER, sizeof(certDER)};
  CERTCertTrust nonExistentTrust = {0, 0, 0};

  // There shouldn't be trust information before we create it.
  SECStatus result = CERT_GetDERCertTrust(&certDERItem, &nonExistentTrust);
  EXPECT_EQ(result, SECFailure);

  // Decode and import the certificate.
  ScopedCERTCertificate cert(CERT_NewTempCertificate(
      CERT_GetDefaultCertDB(), &certDERItem, nullptr, true, true));
  EXPECT_TRUE(cert);
  result =
      PK11_ImportCert(slot.get(), cert.get(), CK_INVALID_HANDLE, "test", false);
  EXPECT_EQ(SECSuccess, result);

  // Set a trust value.
  CERTCertTrust trust = {CERTDB_TRUSTED_CLIENT_CA | CERTDB_NS_TRUSTED_CA |
                             CERTDB_TRUSTED_CA | CERTDB_VALID_CA,
                         0, 0};
  result = CERT_ChangeCertTrust(nullptr, cert.get(), &trust);
  EXPECT_EQ(SECSuccess, result);

  // Release the certificate to ensure we get it from the DB rather than an
  // in-memory cache, below.
  cert = nullptr;

  CERTCertTrust derTrust = {0, 0, 0};
  // Looking up the trust without instantiating a CERTCertificate should work.
  result = CERT_GetDERCertTrust(&certDERItem, &derTrust);
  EXPECT_EQ(result, SECSuccess);
  EXPECT_EQ(trust.sslFlags, derTrust.sslFlags);
  EXPECT_EQ(trust.emailFlags, derTrust.emailFlags);
  EXPECT_EQ(trust.objectSigningFlags, derTrust.objectSigningFlags);

  // Another encoding of the certificate (here, the last byte of the
  // signature differs) has the same issuer and serial number but a different
  // hash. Its trust should be empty.
  std::vector<unsigned char> otherDER(certDER, certDER + sizeof(certDER));
  otherDER.back() ^= 1;
  SECItem otherDERItem = {siBuffer, otherDER.data(),
                          static_cast<unsigned int>(otherDER.size())};
  derTrust = {0, 0, 0};
  result = CERT_GetDERCertTrust(&otherDERItem, &derTrust);
  EXPECT_EQ(result, SECSuccess);
  EXPECT_EQ(0U, derTrust.sslFlags);
  EXPECT_EQ(0U, derTrust.emailFlags);
  EXPECT_EQ(0U, derTrust.objectSigningFlags);

  // Distrust the original certificate for TLS server auth and trust it for
  // email.
  cert.reset(CERT_FindCertByDERCert(CERT_GetDefaultCertDB(), &certDERItem));
  ASSERT_TRUE(cert);
  trust = {CERTDB_TERMINAL_RECORD,
           CERTDB_NS_TRUSTED_CA | CERTDB_TRUSTED_CA | CERTDB_VALID_CA, 0};
  result = CERT_ChangeCertTrust(nullptr, cert.get(), &trust);
  EXPECT_EQ(SECSuccess, result);
  cert = nullptr;

  // Test that CERT_GetDERCertTrust returns the right trust again.
  derTrust = {0, 0, 0};
  result = CERT_GetDERCertTrust(&certDERItem, &derTrust);
  EXPECT_EQ(result, SECSuccess);
  EXPECT_EQ(trust.sslFlags, derTrust.sslFlags);
  EXPECT_EQ(trust.emailFlags, derTrust.emailFlags);
  EXPECT_EQ(trust.objectSigningFlags, derTrust.objectSigningFlags);

  // The TLS server auth distrust applies to the other encoding as well.
  // However, the other encoding should not be trusted for email.
  derTrust = {0, 0, 0};
  result = CERT_GetDERCertTrust(&otherDERItem, &derTrust);
  EXPECT_EQ(result, SECSuccess);
  EXPECT_EQ(trust.sslFlags, derTrust.sslFlags);
  EXPECT_EQ(0U, derTrust.emailFlags);
  EXPECT_EQ(0U, derTrust.objectSigningFlags);
}

TEST_F(CertTest, ChangeTempCertTrust) {
  // Use a different serial number from the certificate CertTrust imports.
  std::vector<unsigned char> der(certDER, certDER + sizeof(certDER));
  der[34] ^= 0x01;
  SECItem certDERItem = {siBuffer, der.data(),
                         static_cast<unsigned int>(der.size())};
  ScopedCERTCertificate cert(CERT_NewTempCertificate(
      CERT_GetDefaultCertDB(), &certDERItem, nullptr, false, true));
  ASSERT_TRUE(cert);

  const CERTCertTrust kNone = {0, 0, 0};
  const CERTCertTrust kTrustedCA = {CERTDB_TRUSTED_CA | CERTDB_VALID_CA, 0, 0};
  const CERTCertTrust kDistrusted = {CERTDB_TERMINAL_RECORD, 0, 0};
  for (const auto& expected : {kTrustedCA, kNone, kDistrusted, kNone, kNone}) {
    CERTCertTrust trust = expected;
    ASSERT_EQ(SECSuccess, CERT_ChangeCertTrust(nullptr, cert.get(), &trust));

    CERTCertTrust current = {~0U, ~0U, ~0U};
    ASSERT_EQ(SECSuccess, CERT_GetCertTrust(cert.get(), &current));
    EXPECT_EQ(expected.sslFlags, current.sslFlags);
    EXPECT_EQ(expected.emailFlags, current.emailFlags);
    EXPECT_EQ(expected.objectSigningFlags, current.objectSigningFlags);

    ScopedCERTCertificate found(
        CERT_FindCertByDERCert(CERT_GetDefaultCertDB(), &certDERItem));
    ASSERT_TRUE(found);
    ASSERT_EQ(SECSuccess, CERT_GetCertTrust(found.get(), &current));
    EXPECT_EQ(expected.sslFlags, current.sslFlags);
  }
}

TEST_F(CertTest, FindCertByDERCertComparesEncoding) {
  Bytes der = MakeTestCert("find by der", 1, {1});
  Bytes otherDER = MakeTestCert("find by der", 1, {2});
  SECItem item = {siBuffer, der.data(), static_cast<unsigned int>(der.size())};
  SECItem otherItem = {siBuffer, otherDER.data(),
                       static_cast<unsigned int>(otherDER.size())};

  ScopedCERTCertificate cert(CERT_NewTempCertificate(
      CERT_GetDefaultCertDB(), &item, nullptr, false, true));
  ASSERT_TRUE(cert);

  ScopedCERTCertificate found(
      CERT_FindCertByDERCert(CERT_GetDefaultCertDB(), &item));
  EXPECT_EQ(cert.get(), found.get());

  found.reset(CERT_FindCertByDERCert(CERT_GetDefaultCertDB(), &otherItem));
  EXPECT_FALSE(found);
  EXPECT_EQ(SEC_ERROR_REUSED_ISSUER_AND_SERIAL, PORT_GetError());
}

// A temporary certificate that collides with a permanent one must not hide it.
TEST_F(CertTest, FindCertByDERCertPermBehindTempCollision) {
  ScopedPK11SlotInfo slot(PK11_GetInternalKeySlot());
  ASSERT_TRUE(slot);
  if (PK11_NeedUserInit(slot.get())) {
    ASSERT_EQ(PK11_InitPin(slot.get(), "", "password"), SECSuccess);
  }

  Bytes der = MakeTestCert("find by der behind temp", 1, {1});
  Bytes otherDER = MakeTestCert("find by der behind temp", 1, {2});
  SECItem item = {siBuffer, der.data(), static_cast<unsigned int>(der.size())};
  SECItem otherItem = {siBuffer, otherDER.data(),
                       static_cast<unsigned int>(otherDER.size())};

  ScopedCERTCertificate cert(CERT_NewTempCertificate(
      CERT_GetDefaultCertDB(), &item, nullptr, true, true));
  ASSERT_TRUE(cert);
  ASSERT_EQ(SECSuccess,
            PK11_ImportCert(slot.get(), cert.get(), CK_INVALID_HANDLE,
                            "find by der", false));
  cert = nullptr;

  // isperm skips the lookup that would find the permanent certificate.
  ScopedCERTCertificate other(CERT_NewTempCertificate(
      CERT_GetDefaultCertDB(), &otherItem, nullptr, true, true));
  ASSERT_TRUE(other);

  ScopedCERTCertificate found(
      CERT_FindCertByDERCert(CERT_GetDefaultCertDB(), &item));
  ASSERT_TRUE(found);
  EXPECT_TRUE(SECITEM_ItemsAreEqual(&item, &found->derCert));

  found.reset(CERT_FindCertByDERCert(CERT_GetDefaultCertDB(), &otherItem));
  EXPECT_EQ(other.get(), found.get());
}
}  // namespace nss_test
