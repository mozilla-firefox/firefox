/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <memory>

#include "cert.h"
#include "certdb.h"
#include "databuffer.h"
#include "gtest/gtest.h"
#include "nspr.h"
#include "nss.h"
#include "nss_scoped_ptrs.h"
#include "pk11_import.h"
#include "pk11_module_mock.h"
#include "pk11pub.h"
#include "prerror.h"
#include "prsystem.h"
#include "secasn1.h"
#include "secoid.h"

#if defined(_WIN32)
#include <windows.h>
#endif

namespace nss_test {

class Pkcs11ModuleTest : public ::testing::Test {
 public:
  Pkcs11ModuleTest() {}

  void SetUp() override {
    ASSERT_EQ(SECSuccess, SECMOD_AddNewModule(
                              "Pkcs11ModuleTest",
                              DLL_PREFIX "pkcs11testmodule." DLL_SUFFIX, 0, 0))
        << PORT_ErrorToName(PORT_GetError());
  }

  void TearDown() override {
    int type;

#ifndef NSS_FIPS_DISABLED
    /* restore non-fips if we assert out of the FIPS test */
    if (PK11_IsFIPS() && !SECMOD_GetSystemFIPSEnabled()) {
      char* internal_name =
          PR_smprintf("%s", SECMOD_GetInternalModule()->commonName);
      ASSERT_EQ(SECSuccess, SECMOD_DeleteInternalModule(internal_name))
          << PORT_ErrorToName(PORT_GetError());
      PR_smprintf_free(internal_name);
    }
#endif
    ASSERT_EQ(!!SECMOD_GetSystemFIPSEnabled(), PK11_IsFIPS());
    ASSERT_EQ(SECSuccess, SECMOD_DeleteModule("Pkcs11ModuleTest", &type));
    ASSERT_EQ(SECMOD_EXTERNAL, type);
  }
};

TEST_F(Pkcs11ModuleTest, LoadUnload) {
  ScopedSECMODModule module(SECMOD_FindModule("Pkcs11ModuleTest"));
  EXPECT_NE(nullptr, module);
}

TEST_F(Pkcs11ModuleTest, ListSlots) {
  ScopedPK11SlotList slots(
      PK11_GetAllTokens(CKM_INVALID_MECHANISM, PR_FALSE, PR_FALSE, nullptr));
  ASSERT_NE(nullptr, slots);

  PK11SlotListElement* element = PK11_GetFirstSafe(slots.get());
  ASSERT_NE(nullptr, element);

  // These tokens are always present. In FIPS mode one internal slot does
  // both jobs.
  std::vector<std::string> kSlotsWithToken = {
      "NSS Internal Cryptographic Services",
      "NSS User Private Key and Certificate Services", "Test PKCS11 Auth Slot",
      "Test PKCS11 Public Certs Slot", "Test PKCS11 Slot 二"};
  if (PK11_IsFIPS()) {
    kSlotsWithToken = {"NSS FIPS 140-2 User Private Key Services",
                       "Test PKCS11 Auth Slot", "Test PKCS11 Public Certs Slot",
                       "Test PKCS11 Slot 二"};
  }
  std::vector<std::string> foundSlots;

  do {
    std::string name = PK11_GetSlotName(element->slot);
    foundSlots.push_back(name);
    std::cerr << "loaded slot: " << name << std::endl;
  } while ((element = PK11_GetNextSafe(slots.get(), element, PR_FALSE)) !=
           nullptr);

  std::sort(foundSlots.begin(), foundSlots.end());
  EXPECT_TRUE(std::equal(kSlotsWithToken.begin(), kSlotsWithToken.end(),
                         foundSlots.begin()));
}

TEST_F(Pkcs11ModuleTest, UnwrapPrivateKey) {
  if (PK11_IsFIPS()) {
    GTEST_SKIP() << "FIPS tokens won't hand a private key to another token";
  }
  // test unwrapping a priate key using
  // softoken to do the unwrap and then
  // importing it into a token. Test that
  // this automatically happens through
  // the PK11_Unwrap interface
  const std::string kPublicCertificatesToken = "Test PKCS11 Public Certs Token";
  ScopedPK11SlotInfo targetSlot(
      PK11_FindSlotByName(kPublicCertificatesToken.c_str()));
  ASSERT_NE(nullptr, targetSlot);
  ScopedPK11SlotInfo sourceSlot(PK11_GetInternalSlot());
  ASSERT_NE(nullptr, sourceSlot);

  /* test encrypted key with wrapping key and IV */
  const unsigned char raw_aes_key[] = {
      0x06, 0xd7, 0xb7, 0xd2, 0xbc, 0x84, 0x17, 0xc3, 0x28, 0x42, 0xc4, 0x93,
      0x68, 0xe9, 0xcd, 0x0b, 0xdd, 0x56, 0xf9, 0xab, 0xb1, 0x18, 0x13, 0xbd,
  };
  const unsigned char raw_iv[] = {
      0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a,
      0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15,
      0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f,
  };
  const unsigned char raw_encrypted_key[] = {
      0x88, 0xaa, 0x71, 0x82, 0x5e, 0x29, 0xd9, 0x06, 0x53, 0xae, 0xf7, 0xc6,
      0xe9, 0x38, 0xef, 0x96, 0x3a, 0x19, 0xc6, 0x0e, 0x27, 0x30, 0xff, 0xe4,
      0xb3, 0xff, 0x2f, 0x32, 0x68, 0xd6, 0x0b, 0xc2, 0x8b, 0xce, 0xd3, 0xdc,
      0x46, 0x0f, 0x46, 0x34, 0xa7, 0x00, 0x8f, 0xf6, 0x3d, 0x87, 0xf2, 0x06,
      0x95, 0x7b, 0x2b, 0xf5, 0xc0, 0x5d, 0xcc, 0x79, 0xb7, 0xee, 0x34, 0x77,
      0xa1, 0x72, 0x19, 0xea, 0x70, 0x4f, 0x02, 0xd3, 0x3c, 0x2c, 0xc5, 0x3c,
      0x8a, 0x0b, 0xb8, 0xe1, 0x05, 0x8f, 0x56, 0xf4, 0xcd, 0xd8, 0x88, 0x29,
      0x66, 0x74, 0x15, 0x20, 0xbb, 0xa6, 0xd2, 0x5c, 0xe9, 0x8a, 0xd6, 0x7e,
      0xb4, 0xdd, 0x04, 0xb7, 0xf9, 0x58, 0x8a, 0x13, 0xd1, 0x3f, 0x2b, 0x4b,
      0x35, 0x1c, 0x4b, 0x97, 0x0b, 0xa0, 0xd3, 0xe5, 0x59, 0x3e, 0x61, 0xcc,
      0xaa, 0x51, 0xb6, 0xa6, 0x59, 0x22, 0x98, 0xaa, 0x5a, 0xc2, 0x03, 0xed,
      0xe1, 0xba, 0xbd, 0xfa, 0x7b, 0xe3, 0x82, 0x3f, 0x18, 0x8b, 0xc9, 0xac,
      0x8e, 0x02, 0x72, 0xa0, 0x77, 0x5d, 0xb2, 0x6b, 0xe1, 0x45, 0xe6, 0x66,
      0xbf, 0x37, 0xbc, 0x34, 0x4b, 0xb8, 0xcc, 0x64, 0xdc, 0x89, 0x65, 0xa5,
      0x45, 0x59, 0x22, 0x4b, 0xdc, 0x5e, 0xfe, 0xdc, 0x4a, 0xd6, 0xba, 0x50,
      0xa9, 0x40, 0x87, 0xa3, 0x2c, 0x4f, 0x9e, 0xda, 0x3c, 0xfc, 0x70, 0x1c,
      0x70, 0xc7, 0x63, 0xe4, 0x9b, 0x5f, 0x76, 0x69, 0x02, 0x5a, 0xd0, 0xc2,
      0x04, 0x6a, 0x75, 0x2a, 0x72, 0x92, 0xad, 0x5d, 0x36, 0x1d, 0xa8, 0x9e,
      0x6c, 0xa8, 0xa6, 0xce, 0x34, 0xc4, 0xc9, 0xae, 0xf9, 0x53, 0x95, 0x71,
      0x8a, 0x66, 0xd4, 0xd7, 0x10, 0x7d, 0x90, 0xf7, 0xd6, 0xd2, 0x8e, 0xbd,
      0x94, 0x90, 0xeb, 0x58, 0x72, 0x1a, 0x2a, 0xfd, 0xb2, 0xcb, 0x0d, 0xf6,
      0xf7, 0xcd, 0x4f, 0xdb, 0xfe, 0x32, 0x2f, 0x9a, 0xfd, 0x0f, 0x0e, 0x62,
      0x02, 0x94, 0x19, 0xc6, 0xdf, 0xb1, 0x3d, 0x38, 0x0e, 0x90, 0x81, 0x61,
      0x7e, 0xbc, 0x9e, 0x88, 0xcf, 0xd9, 0x54, 0xdc, 0xf8, 0xf0, 0x91, 0x26,
      0x0e, 0x6b, 0x01, 0xff, 0x7a, 0xf0, 0x4a, 0x1f, 0x04, 0xdd, 0x7d, 0x48,
      0x06, 0xcf, 0x37, 0x2e, 0x9c, 0xec, 0x4f, 0x6c, 0x3c, 0x22, 0x63, 0xf1,
      0xc1, 0xd5, 0xf8, 0x82, 0x83, 0x9a, 0x53, 0x57, 0xa8, 0x62, 0x2e, 0x94,
      0xeb, 0x74, 0x07, 0x95, 0x56, 0xa5, 0xae, 0xba, 0x88, 0x19, 0x9f, 0x78,
      0x9b, 0x47, 0x3d, 0xbd, 0xcc, 0xb5, 0x63, 0x8d, 0xc9, 0xfd, 0x79, 0x66,
      0x07, 0x94, 0xbc, 0x25, 0xb0, 0x31, 0xf1, 0x5c, 0xa4, 0x75, 0xd1, 0x77,
      0xf6, 0xd7, 0x35, 0x94, 0x54, 0x82, 0x13, 0x94, 0x10, 0xba, 0xb8, 0x54,
      0x2b, 0x63, 0x01, 0x44, 0xb1, 0xdd, 0x25, 0xcd, 0xe4, 0x90, 0x3f, 0x43,
      0x8e, 0x28, 0x48, 0x35, 0x7b, 0x9c, 0x6f, 0xdb, 0xdf, 0xce, 0xda, 0xa7,
      0x80, 0xe1, 0xb9, 0x54, 0xaa, 0x16, 0x2a, 0x01, 0xdf, 0x5b, 0x2c, 0xd4,
      0x6d, 0x19, 0xd6, 0x5f, 0x9f, 0x1c, 0xdd, 0x03, 0xe8, 0xbd, 0x45, 0x90,
      0xe9, 0x65, 0x44, 0x3b, 0xde, 0x8f, 0xd9, 0x61, 0x5e, 0x83, 0x06, 0x3c,
      0x59, 0x71, 0x52, 0xd8, 0x81, 0x1e, 0x49, 0x93, 0x4e, 0x47, 0xc2, 0x93,
      0xf6, 0x50, 0x91, 0x94, 0x70, 0x56, 0x68, 0x9d, 0x0f, 0x44, 0x8a, 0x93,
      0xc4, 0x8e, 0x84, 0x42, 0x14, 0x87, 0x56, 0x04, 0x58, 0x36, 0x27, 0x94,
      0x22, 0xfa, 0x8d, 0xe7, 0x21, 0x23, 0xdb, 0x44, 0x7d, 0xe3, 0xae, 0x9c,
      0x67, 0x6c, 0x38, 0xa1, 0x40, 0x1c, 0xf4, 0xb0, 0x23, 0x1a, 0xf3, 0xb8,
      0x01, 0xf6, 0x8b, 0x6b, 0xcb, 0xfa, 0xd9, 0xbf, 0x17, 0x12, 0xcb, 0x5b,
      0x75, 0x37, 0x2b, 0x23, 0x8e, 0xbc, 0xf5, 0xcc, 0xff, 0xc8, 0x87, 0x45,
      0x51, 0x6c, 0xd0, 0xaa, 0x5b, 0x62, 0x58, 0x36, 0x2d, 0x46, 0x1d, 0xb7,
      0x47, 0x9c, 0x08, 0x63, 0xb2, 0xcf, 0x0b, 0xb2, 0x77, 0x2e, 0x43, 0x3d,
      0xfb, 0x50, 0x9c, 0x75, 0xd6, 0xfe, 0x6b, 0x36, 0xee, 0x1c, 0xb5, 0xed,
      0xcb, 0x94, 0xa8, 0xb8, 0xea, 0xb4, 0x3c, 0x71, 0x6c, 0x3b, 0x98, 0x2c,
      0xdf, 0x4d, 0x00, 0xdc, 0x52, 0x0d, 0xce, 0xde, 0x72, 0x70, 0x81, 0x85,
      0x56, 0xbb, 0x2d, 0x28, 0xca, 0xf7, 0x32, 0x0b, 0xda, 0xb8, 0x5b, 0x9f,
      0x31, 0x09, 0x32, 0x33, 0x0e, 0x28, 0x5b, 0x38, 0xa6, 0x55, 0xc4, 0x3a,
      0xce, 0xa5, 0x03, 0x77, 0xce, 0x40, 0x64, 0xb7, 0xc7, 0x99, 0x87, 0x80,
      0x3c, 0x48, 0xcf, 0xcf, 0x40, 0xc2, 0x26, 0xe6, 0xaf, 0xe6, 0x71, 0xf9,
      0x16, 0xa1, 0xcc, 0x2d, 0x61, 0x47, 0xea, 0xd2, 0xfb, 0x47, 0x08, 0xdb,
      0x65, 0x70, 0xbc, 0x6f,
  };
  SECItem aes_key = {siBuffer, (unsigned char*)raw_aes_key,
                     sizeof(raw_aes_key)};
  SECItem encrypted_key = {siBuffer, (unsigned char*)raw_encrypted_key,
                           sizeof(raw_encrypted_key)};
  SECItem iv = {siBuffer, (unsigned char*)raw_iv, sizeof(raw_iv)};

  ScopedPK11SymKey wrappingKey(
      nss_test::ImportSymKey(sourceSlot.get(), CKM_AES_CBC_PAD,
                             PK11_OriginUnwrap, CKA_UNWRAP, &aes_key, NULL));
  ASSERT_NE(nullptr, wrappingKey);

  ScopedSECKEYPrivateKey privKey(PK11_UnwrapPrivKey(
      targetSlot.get(), wrappingKey.get(), CKM_AES_CBC_PAD, &iv, &encrypted_key,
      NULL, NULL, PR_TRUE, PR_TRUE, CKK_RSA, NULL, 0, NULL));
  EXPECT_NE(nullptr, privKey) << PORT_ErrorToName(PORT_GetError()) << ": "
                              << PORT_ErrorToString(PORT_GetError());
}

TEST_F(Pkcs11ModuleTest, PublicCertificatesToken) {
  const std::string kRegularToken = "Test PKCS11 Tokeñ 2 Label";
  const std::string kPublicCertificatesToken = "Test PKCS11 Public Certs Token";

  ScopedPK11SlotInfo slot1(PK11_FindSlotByName(kRegularToken.c_str()));
  ASSERT_NE(nullptr, slot1);
  EXPECT_FALSE(PK11_IsFriendly(slot1.get()));

  ScopedPK11SlotInfo slot2(
      PK11_FindSlotByName(kPublicCertificatesToken.c_str()));
  ASSERT_NE(nullptr, slot2);
  EXPECT_TRUE(PK11_IsFriendly(slot2.get()));
}

TEST_F(Pkcs11ModuleTest, PublicCertificatesTokenLookup) {
  const std::string kCertUrl =
      "pkcs11:id=%10%11%12%13%14%15%16%17%18%19%1a%1b%1c%1d%1e%1f";

  ScopedCERTCertList certsByUrl(
      PK11_FindCertsFromURI(kCertUrl.c_str(), nullptr));
  EXPECT_NE(nullptr, certsByUrl.get());

  size_t count = 0;
  CERTCertificate* certByUrl = nullptr;
  for (CERTCertListNode* node = CERT_LIST_HEAD(certsByUrl);
       !CERT_LIST_END(node, certsByUrl); node = CERT_LIST_NEXT(node)) {
    if (count == 0) {
      certByUrl = node->cert;
    }
    count++;
  }
  EXPECT_EQ(1UL, count);
  EXPECT_NE(nullptr, certByUrl);

  EXPECT_EQ(
      0, strcmp(certByUrl->nickname, "Test PKCS11 Public Certs Token:cert2"));
}

TEST_F(Pkcs11ModuleTest, PublicCertificatesTokenLookupNoMatch) {
  const std::string kCertUrl =
      "pkcs11:id=%00%01%02%03%04%05%06%07%08%09%0a%0b%0c%0d%0e%0e";

  ScopedCERTCertList certsByUrl(
      PK11_FindCertsFromURI(kCertUrl.c_str(), nullptr));
  EXPECT_EQ(nullptr, certsByUrl.get());
}

TEST_F(Pkcs11ModuleTest, PK11_UnwrapTestFIPS) {
#ifndef NSS_FIPS_DISABLED
  // fips mode, unless the system already forces it
  char* internal_name;
  bool toggleFips = !SECMOD_GetSystemFIPSEnabled();
  if (toggleFips) {
    ASSERT_FALSE(PK11_IsFIPS());
    internal_name = PR_smprintf("%s", SECMOD_GetInternalModule()->commonName);
    ASSERT_EQ(SECSuccess, SECMOD_DeleteInternalModule(internal_name))
        << PORT_ErrorToName(PORT_GetError());
    PR_smprintf_free(internal_name);
    internal_name = NULL;
  }
  ASSERT_TRUE(PK11_IsFIPS());
#endif

  const std::string kCertUrl =
      "pkcs11:id=%10%11%12%13%14%15%16%17%18%19%1a%1b%1c%1d%1e%1f";

  ScopedCERTCertList certsByUrl(
      PK11_FindCertsFromURI(kCertUrl.c_str(), nullptr));
  EXPECT_NE(nullptr, certsByUrl.get());

  size_t count = 0;
  CERTCertificate* certByUrl = nullptr;
  for (CERTCertListNode* node = CERT_LIST_HEAD(certsByUrl);
       !CERT_LIST_END(node, certsByUrl); node = CERT_LIST_NEXT(node)) {
    if (count == 0) {
      certByUrl = node->cert;
    }
    count++;
  }
  EXPECT_EQ(1UL, count);
  ASSERT_NE(nullptr, certByUrl);

  /* get private key */
  ScopedSECKEYPrivateKey privkey(
      PK11_FindPrivateKeyFromCert(certByUrl->slot, certByUrl, NULL));
  ASSERT_NE(nullptr, privkey.get()) << PORT_ErrorToName(PORT_GetError());

  /* symkey = PK11 Unwrap */
  unsigned char wrappedKeyData[1024] = {0};
  SECItem wrapppedKey = {siBuffer, wrappedKeyData, sizeof(wrappedKeyData)};
  ScopedPK11SymKey symkey(PK11_PubUnwrapSymKey(privkey.get(), &wrapppedKey,
                                               CKM_AES_ECB, CKA_ENCRYPT, 0));
  /* verify symkey is in the slot */
  ASSERT_NE(nullptr, symkey.get()) << PORT_ErrorToName(PORT_GetError());
  ScopedPK11SlotInfo slot(PK11_GetSlotFromKey(symkey.get()));
  ASSERT_NE(nullptr, slot);
  EXPECT_TRUE(PK11_IsInternal(slot.get()));

  /* encrypt a sample date with the key to verify unwrap operated correctly */
#define DATA_SIZE 32
  unsigned char expectedDataOut[DATA_SIZE] = {
      0x4c, 0x60, 0x97, 0x79, 0xd6, 0xfe, 0x9e, 0x36, 0xda, 0x3a, 0xbe,
      0x85, 0x9a, 0xaf, 0x7f, 0xfa, 0x5f, 0x4e, 0xb9, 0x3e, 0x2e, 0x0d,
      0xe5, 0xc4, 0x6a, 0xf7, 0x22, 0xf7, 0x4c, 0xaf, 0xa6, 0x50,
  };
  unsigned int expectedDataOutLen = sizeof(expectedDataOut);
  unsigned char dataIn[DATA_SIZE] = {
      0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a,
      0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15,
      0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e, 0x1f,
  };
  unsigned char dataOut[DATA_SIZE];
  unsigned int dataOutLen;
  SECItem param = {siBuffer, nullptr, 0};

  SECStatus rv =
      PK11_Encrypt(symkey.get(), CKM_AES_ECB, &param, dataOut, &dataOutLen,
                   sizeof(dataOut), dataIn, sizeof(dataIn));
  ASSERT_EQ(SECSuccess, rv) << PORT_ErrorToName(PORT_GetError());
  ASSERT_EQ(expectedDataOutLen, dataOutLen) << "dataOutlen =" << dataOutLen;
  EXPECT_EQ(0, PORT_Memcmp(dataOut, expectedDataOut, expectedDataOutLen));

#ifndef NSS_FIPS_DISABLED
  ASSERT_TRUE(PK11_IsFIPS());
  if (toggleFips) {
    internal_name = PR_smprintf("%s", SECMOD_GetInternalModule()->commonName);
    ASSERT_EQ(SECSuccess, SECMOD_DeleteInternalModule(internal_name))
        << PORT_ErrorToName(PORT_GetError());
    PR_smprintf_free(internal_name);
    internal_name = NULL;
    ASSERT_FALSE(PK11_IsFIPS());
  }
#endif
}

#if defined(_WIN32)

class Pkcs11NonAsciiTest : public ::testing::Test {
  WCHAR nonAsciiModuleName[MAX_PATH];

 public:
  Pkcs11NonAsciiTest() {}

  void SetUp() override {
    WCHAR originalModuleName[MAX_PATH];
    LPWSTR filePart;
    DWORD count = SearchPathW(NULL, L"pkcs11testmodule.dll", NULL, MAX_PATH,
                              nonAsciiModuleName, &filePart);
    ASSERT_TRUE(count);
    wcscpy(originalModuleName, nonAsciiModuleName);
    wcscpy(filePart, L"pkcs11testmodule\u2665.dll");
    BOOL result = CopyFileW(originalModuleName, nonAsciiModuleName, TRUE);
    ASSERT_TRUE(result);
    ASSERT_EQ(SECSuccess,
              SECMOD_AddNewModule(
                  "Pkcs11NonAsciiTest",
                  DLL_PREFIX "pkcs11testmodule\xE2\x99\xA5." DLL_SUFFIX, 0, 0))
        << PORT_ErrorToName(PORT_GetError());
  }

  void TearDown() override {
    int type;
    ASSERT_EQ(SECSuccess, SECMOD_DeleteModule("Pkcs11NonAsciiTest", &type));
    ASSERT_EQ(SECMOD_EXTERNAL, type);
    BOOL result = DeleteFileW(nonAsciiModuleName);
    ASSERT_TRUE(result);
  }
};

TEST_F(Pkcs11NonAsciiTest, LoadUnload) {
  ScopedSECMODModule module(SECMOD_FindModule("Pkcs11NonAsciiTest"));
  EXPECT_NE(nullptr, module);
}
#endif  // defined(_WIN32)

class Pkcs11ModuleLoadFunctionTest : public ::testing::Test {
 public:
  Pkcs11ModuleLoadFunctionTest() { library = NULL; };

  void TearDown() override {
    if (library != NULL) {
      PR_UnloadLibrary(library);
    }
  }
  PRLibrary* library;
};

CK_RV NotSuppoted_GetFunctionList(CK_FUNCTION_LIST_PTR_PTR ppFunctionList) {
  return CKR_FUNCTION_NOT_SUPPORTED;
}

CK_RV SupportedButNull(CK_FUNCTION_LIST_PTR_PTR ppFunctionList) {
  ppFunctionList = NULL;
  return CKR_OK;
}

TEST_F(Pkcs11ModuleLoadFunctionTest, LoadModuleWithNullFunc) {
  ScopedSECMODModule userModule(
      SECMOD_LoadUserModuleWithFunction("LoadFunctionModule", NULL));
  EXPECT_NE(userModule, nullptr);
  EXPECT_FALSE(userModule->loaded);
}

TEST_F(Pkcs11ModuleLoadFunctionTest, LoadModuleWithUnsupportedFunc) {
  ScopedSECMODModule userModule(SECMOD_LoadUserModuleWithFunction(
      "LoadFunctionModule", &NotSuppoted_GetFunctionList));
  EXPECT_FALSE(userModule->loaded);
}

TEST_F(Pkcs11ModuleLoadFunctionTest, LoadModuleWithEmptyFunctionList) {
  ScopedSECMODModule userModule(SECMOD_LoadUserModuleWithFunction(
      "LoadFunctionModule", &SupportedButNull));
  EXPECT_NE(userModule, nullptr);
  EXPECT_FALSE(userModule->loaded);
}

TEST_F(Pkcs11ModuleLoadFunctionTest, SuccessLoadModuleWithFunction) {
  library = PR_LoadLibrary(DLL_PREFIX "pkcs11testmodule." DLL_SUFFIX);
  EXPECT_NE(nullptr, library);

  CK_C_GetFunctionList fentry = NULL;
  fentry = (CK_C_GetFunctionList)PR_FindSymbol(library, "C_GetFunctionList");
  EXPECT_NE(nullptr, fentry);

  ScopedSECMODModule userModule(
      SECMOD_LoadUserModuleWithFunction("LoadFunctionModule", fentry));
  EXPECT_NE(nullptr, userModule);
  EXPECT_EQ(userModule->loaded, PR_TRUE);

  /* We can find the module*/
  ScopedSECMODModule module(SECMOD_FindModule("LoadFunctionModule"));
  EXPECT_NE(nullptr, module);

  CK_INFO info;
  EXPECT_EQ(SECSuccess, PK11_GetModInfo(userModule.get(), &info));
  /* See pkcs11testmodule.cpp */
  CK_VERSION expectedCryptokiVersion = {2, 2};
  CK_VERSION expectedLibraryVersion = {0, 0};
  EXPECT_EQ(info.cryptokiVersion.minor, expectedCryptokiVersion.minor);
  EXPECT_EQ(info.cryptokiVersion.major, expectedCryptokiVersion.major);

  EXPECT_EQ(
      0, PORT_Memcmp((char*)info.manufacturerID, "Test PKCS11 Manufacturer ID",
                     sizeof("Test PKCS11 Manufacturer ID") - 1));
  // EXPECT_EQ takes its arguments by reference, and on Windows, where the
  // PKCS#11 structures are packed, info.flags is misaligned. Copy it.
  EXPECT_EQ(static_cast<CK_FLAGS>(info.flags), 0UL);

  EXPECT_EQ(0,
            PORT_Memcmp((char*)info.libraryDescription, "Test PKCS11 Library",
                        sizeof("Test PKCS11 Library") - 1));
  EXPECT_EQ(info.libraryVersion.minor, expectedLibraryVersion.minor);
  EXPECT_EQ(info.libraryVersion.major, expectedLibraryVersion.major);

  EXPECT_EQ(SECSuccess, SECMOD_UnloadUserModule(userModule.get()));
}

// The bytes of a certificate generated with the specification:
// issuer:Test CA
// subject:Test Intermediate
// extension:basicConstraints:cA,
// extension:keyUsage:cRLSign,keyCertSign
uint8_t kCertDER[] = {
    0x30, 0x82, 0x02, 0xdd, 0x30, 0x82, 0x01, 0xc5, 0xa0, 0x03, 0x02, 0x01,
    0x02, 0x02, 0x14, 0x65, 0x2b, 0x8d, 0x4d, 0x5e, 0x4d, 0x82, 0x2d, 0x40,
    0xe5, 0x14, 0xa4, 0x0a, 0x40, 0x91, 0x77, 0xa7, 0xd9, 0xde, 0xc3, 0x30,
    0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b,
    0x05, 0x00, 0x30, 0x12, 0x31, 0x10, 0x30, 0x0e, 0x06, 0x03, 0x55, 0x04,
    0x03, 0x0c, 0x07, 0x54, 0x65, 0x73, 0x74, 0x20, 0x43, 0x41, 0x30, 0x22,
    0x18, 0x0f, 0x32, 0x30, 0x32, 0x34, 0x31, 0x31, 0x32, 0x37, 0x30, 0x30,
    0x30, 0x30, 0x30, 0x30, 0x5a, 0x18, 0x0f, 0x32, 0x30, 0x32, 0x37, 0x30,
    0x32, 0x30, 0x35, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, 0x5a, 0x30, 0x1c,
    0x31, 0x1a, 0x30, 0x18, 0x06, 0x03, 0x55, 0x04, 0x03, 0x0c, 0x11, 0x54,
    0x65, 0x73, 0x74, 0x20, 0x49, 0x6e, 0x74, 0x65, 0x72, 0x6d, 0x65, 0x64,
    0x69, 0x61, 0x74, 0x65, 0x30, 0x82, 0x01, 0x22, 0x30, 0x0d, 0x06, 0x09,
    0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00, 0x03,
    0x82, 0x01, 0x0f, 0x00, 0x30, 0x82, 0x01, 0x0a, 0x02, 0x82, 0x01, 0x01,
    0x00, 0xba, 0x88, 0x51, 0xa8, 0x44, 0x8e, 0x16, 0xd6, 0x41, 0xfd, 0x6e,
    0xb6, 0x88, 0x06, 0x36, 0x10, 0x3d, 0x3c, 0x13, 0xd9, 0xea, 0xe4, 0x35,
    0x4a, 0xb4, 0xec, 0xf5, 0x68, 0x57, 0x6c, 0x24, 0x7b, 0xc1, 0xc7, 0x25,
    0xa8, 0xe0, 0xd8, 0x1f, 0xbd, 0xb1, 0x9c, 0x06, 0x9b, 0x6e, 0x1a, 0x86,
    0xf2, 0x6b, 0xe2, 0xaf, 0x5a, 0x75, 0x6b, 0x6a, 0x64, 0x71, 0x08, 0x7a,
    0xa5, 0x5a, 0xa7, 0x45, 0x87, 0xf7, 0x1c, 0xd5, 0x24, 0x9c, 0x02, 0x7e,
    0xcd, 0x43, 0xfc, 0x1e, 0x69, 0xd0, 0x38, 0x20, 0x29, 0x93, 0xab, 0x20,
    0xc3, 0x49, 0xe4, 0xdb, 0xb9, 0x4c, 0xc2, 0x6b, 0x6c, 0x0e, 0xed, 0x15,
    0x82, 0x0f, 0xf1, 0x7e, 0xad, 0x69, 0x1a, 0xb1, 0xd3, 0x02, 0x3a, 0x8b,
    0x2a, 0x41, 0xee, 0xa7, 0x70, 0xe0, 0x0f, 0x0d, 0x8d, 0xfd, 0x66, 0x0b,
    0x2b, 0xb0, 0x24, 0x92, 0xa4, 0x7d, 0xb9, 0x88, 0x61, 0x79, 0x90, 0xb1,
    0x57, 0x90, 0x3d, 0xd2, 0x3b, 0xc5, 0xe0, 0xb8, 0x48, 0x1f, 0xa8, 0x37,
    0xd3, 0x88, 0x43, 0xef, 0x27, 0x16, 0xd8, 0x55, 0xb7, 0x66, 0x5a, 0xaa,
    0x7e, 0x02, 0x90, 0x2f, 0x3a, 0x7b, 0x10, 0x80, 0x06, 0x24, 0xcc, 0x1c,
    0x6c, 0x97, 0xad, 0x96, 0x61, 0x5b, 0xb7, 0xe2, 0x96, 0x12, 0xc0, 0x75,
    0x31, 0xa3, 0x0c, 0x91, 0xdd, 0xb4, 0xca, 0xf7, 0xfc, 0xad, 0x1d, 0x25,
    0xd3, 0x09, 0xef, 0xb9, 0x17, 0x0e, 0xa7, 0x68, 0xe1, 0xb3, 0x7b, 0x2f,
    0x22, 0x6f, 0x69, 0xe3, 0xb4, 0x8a, 0x95, 0x61, 0x1d, 0xee, 0x26, 0xd6,
    0x25, 0x9d, 0xab, 0x91, 0x08, 0x4e, 0x36, 0xcb, 0x1c, 0x24, 0x04, 0x2c,
    0xbf, 0x16, 0x8b, 0x2f, 0xe5, 0xf1, 0x8f, 0x99, 0x17, 0x31, 0xb8, 0xb3,
    0xfe, 0x49, 0x23, 0xfa, 0x72, 0x51, 0xc4, 0x31, 0xd5, 0x03, 0xac, 0xda,
    0x18, 0x0a, 0x35, 0xed, 0x8d, 0x02, 0x03, 0x01, 0x00, 0x01, 0xa3, 0x1d,
    0x30, 0x1b, 0x30, 0x0c, 0x06, 0x03, 0x55, 0x1d, 0x13, 0x04, 0x05, 0x30,
    0x03, 0x01, 0x01, 0xff, 0x30, 0x0b, 0x06, 0x03, 0x55, 0x1d, 0x0f, 0x04,
    0x04, 0x03, 0x02, 0x01, 0x06, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48,
    0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b, 0x05, 0x00, 0x03, 0x82, 0x01, 0x01,
    0x00, 0x28, 0xb0, 0x10, 0xd0, 0xe6, 0xc2, 0x08, 0x76, 0x29, 0x4c, 0xaf,
    0xba, 0x14, 0x6d, 0x2d, 0xa0, 0x61, 0x7f, 0x24, 0x5f, 0x77, 0x92, 0x1a,
    0x02, 0x3b, 0x81, 0x70, 0x88, 0xde, 0xc4, 0x76, 0x2a, 0x35, 0x06, 0x1b,
    0x7d, 0xd8, 0x98, 0x25, 0xf6, 0x53, 0x16, 0x27, 0x11, 0x63, 0xa2, 0x30,
    0xd7, 0xb6, 0x6d, 0xf7, 0xbc, 0x2c, 0x9e, 0x2e, 0x96, 0x13, 0x5d, 0x40,
    0xde, 0xef, 0xce, 0x72, 0xdc, 0x39, 0xd7, 0xb3, 0x45, 0xe9, 0x50, 0xfc,
    0xbe, 0xe7, 0x32, 0x40, 0x09, 0x71, 0x79, 0x26, 0x18, 0x30, 0xad, 0x03,
    0x2f, 0x0d, 0x1e, 0x02, 0x77, 0x1e, 0xb7, 0x7c, 0x73, 0xc0, 0x51, 0xf0,
    0x3d, 0xbb, 0x40, 0x64, 0x84, 0x1c, 0xbe, 0x6e, 0x06, 0x1b, 0xf9, 0xd1,
    0xff, 0xd4, 0x23, 0x7f, 0xea, 0x91, 0x4d, 0xfc, 0x71, 0x2a, 0xf0, 0xca,
    0x1f, 0x85, 0x7d, 0x92, 0x1f, 0xa3, 0xe4, 0x75, 0x32, 0xb9, 0x23, 0xc5,
    0x32, 0xf4, 0xf3, 0xe2, 0x71, 0x97, 0x54, 0x27, 0x8e, 0xd4, 0x13, 0x38,
    0xb6, 0x5c, 0xa1, 0x48, 0xab, 0x46, 0x12, 0xa7, 0xa4, 0x94, 0xd3, 0xa0,
    0x7a, 0xfc, 0x01, 0x4a, 0xdd, 0x4c, 0xb7, 0x90, 0x8b, 0x8c, 0x64, 0x26,
    0xb8, 0xe1, 0xd1, 0xd5, 0x23, 0x3b, 0xa6, 0xd3, 0x60, 0x9f, 0xb9, 0x71,
    0x15, 0x25, 0xf7, 0xed, 0xd6, 0xc0, 0x10, 0x24, 0xd7, 0xfc, 0xdf, 0x39,
    0x08, 0x36, 0xc6, 0x5c, 0xa2, 0xf2, 0x25, 0x0c, 0x25, 0xac, 0x81, 0xab,
    0xbd, 0xf1, 0x82, 0x93, 0x7f, 0xe2, 0x90, 0x54, 0x6d, 0x84, 0xb6, 0xfb,
    0xf2, 0xf4, 0x79, 0x85, 0x27, 0xcb, 0xb7, 0xb8, 0x1a, 0x51, 0x2e, 0x8c,
    0x77, 0x49, 0x0e, 0xe7, 0xab, 0x7d, 0x79, 0x80, 0x44, 0x16, 0xe0, 0xc3,
    0xa2, 0x08, 0x03, 0x54, 0x73, 0x9e, 0x11, 0x8e, 0xb1, 0x62, 0x09, 0xb5,
    0xf6, 0x72, 0xdc, 0xc2, 0xa0};

const SEC_ASN1Template SkipTemplate[] = {{SEC_ASN1_SKIP}};

const SEC_ASN1Template CertIssuerTemplate[] = {
    {SEC_ASN1_SEQUENCE, 0, NULL, sizeof(SECItem)},
    {SEC_ASN1_EXPLICIT | SEC_ASN1_OPTIONAL | SEC_ASN1_CONSTRUCTED |
         SEC_ASN1_CONTEXT_SPECIFIC,
     0, SkipTemplate},       /* version */
    {SEC_ASN1_SKIP},         /* serial number */
    {SEC_ASN1_SKIP},         /* signature algorithm */
    {SEC_ASN1_ANY, 0, NULL}, /* issuer */
    {SEC_ASN1_SKIP_REST},
    {0}};

const SEC_ASN1Template CertSerialNumberTemplate[] = {
    {SEC_ASN1_SEQUENCE, 0, NULL, sizeof(SECItem)},
    {SEC_ASN1_EXPLICIT | SEC_ASN1_OPTIONAL | SEC_ASN1_CONSTRUCTED |
         SEC_ASN1_CONTEXT_SPECIFIC,
     0, SkipTemplate},       /* version */
    {SEC_ASN1_ANY, 0, NULL}, /* serial number */
    {SEC_ASN1_SKIP_REST},
    {0}};

const SEC_ASN1Template AlgorithmIDTemplate[] = {
    {SEC_ASN1_SEQUENCE, 0, NULL, sizeof(SECAlgorithmID)},
    {SEC_ASN1_OBJECT_ID, offsetof(SECAlgorithmID, algorithm)},
    {SEC_ASN1_OPTIONAL | SEC_ASN1_ANY, offsetof(SECAlgorithmID, parameters)},
    {0}};

const SEC_ASN1Template SignedDataTemplate[] = {
    {SEC_ASN1_SEQUENCE, 0, NULL, sizeof(CERTSignedData)},
    {SEC_ASN1_ANY, offsetof(CERTSignedData, data)},
    {SEC_ASN1_INLINE, offsetof(CERTSignedData, signatureAlgorithm),
     AlgorithmIDTemplate},
    {SEC_ASN1_BIT_STRING, offsetof(CERTSignedData, signature)},
    {0}};

void GetCertIssuerAndSerialNumber(SECItem* certDER,
                                  std::vector<uint8_t>& issuer,
                                  std::vector<uint8_t>& serialNumber) {
  ScopedPLArenaPool arena(PORT_NewArena(1024));
  CERTSignedData signedData;
  std::memset(&signedData, 0, sizeof(CERTSignedData));
  SECStatus rv = SEC_QuickDERDecodeItem(arena.get(), &signedData,
                                        SignedDataTemplate, certDER);
  ASSERT_EQ(rv, SECSuccess);

  SECItem derName = {};
  rv = SEC_QuickDERDecodeItem(arena.get(), &derName, CertIssuerTemplate,
                              &signedData.data);
  ASSERT_EQ(rv, SECSuccess);
  issuer.assign(derName.data, derName.data + derName.len);

  SECItem derSerialNumber = {};
  rv = SEC_QuickDERDecodeItem(arena.get(), &derSerialNumber,
                              CertSerialNumberTemplate, &signedData.data);
  ASSERT_EQ(rv, SECSuccess);
  serialNumber.assign(derSerialNumber.data,
                      derSerialNumber.data + derSerialNumber.len);
}

struct TrustTestcase {
  CK_OBJECT_CLASS trustType;
  bool matchHash;
  CK_ATTRIBUTE_TYPE hashType;
  CK_MECHANISM_TYPE hashAlg;
  std::optional<CK_MECHANISM_TYPE> identifiedHashAlg;
  std::vector<std::pair<CK_ATTRIBUTE_TYPE, CK_TRUST>> trustAttributes;
  CERTCertTrust expectedTrust;
};

const unsigned int kTrustAnchorFlags =
    CERTDB_VALID_CA | CERTDB_TRUSTED_CA | CERTDB_NS_TRUSTED_CA;

static const TrustTestcase TRUST_TESTCASES[] = {
    // For trust other than CKT_NOT_TRUSTED, the hash must match (hash mismatch
    // cases).
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CLIENT_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_EMAIL_PROTECTION, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},

    // For trust other than CKT_NOT_TRUSTED, the hash must match (hash match
    // cases).
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, 0}},
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CLIENT_AUTH, CKT_TRUST_ANCHOR}},
     {CERTDB_VALID_CA | CERTDB_TRUSTED_CLIENT_CA, 0, 0}},
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {0, 0, kTrustAnchorFlags}},
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_EMAIL_PROTECTION, CKT_TRUST_ANCHOR}},
     {0, kTrustAnchorFlags, 0}},
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_NOT_TRUSTED}},
     {CERTDB_TERMINAL_RECORD, 0, 0}},

    // SHA-1 is the default hash algorithm if one is not specified, so if
    // another is specified, it must be the right one.
    // The actual hash used is SHA-1:
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     CKM_SHA256,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    // SHA-256 is used, but no hash algorithm is specified:
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA256,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    // SHA-256 is used and specified:
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA256,
     CKM_SHA256,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, 0}},

    // For CKT_NOT_TRUSTED, the hash does not need to match...
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_NOT_TRUSTED}},
     {CERTDB_TERMINAL_RECORD, 0, 0}},
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CLIENT_AUTH, CKT_NOT_TRUSTED}},
     {CERTDB_TERMINAL_RECORD, 0, 0}},
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_NOT_TRUSTED}},
     {0, 0, CERTDB_TERMINAL_RECORD}},
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_EMAIL_PROTECTION, CKT_NOT_TRUSTED}},
     {0, CERTDB_TERMINAL_RECORD, 0}},
    // ... but other non-CKT_NOT_TRUSTED trusts from that same object must not
    // be used.
    {CKO_TRUST,
     false,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_NOT_TRUSTED},
      {CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {CERTDB_TERMINAL_RECORD, 0, 0}},

    // For CKT_NOT_TRUSTED, the hash can match.
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CLIENT_AUTH, CKT_NOT_TRUSTED}},
     {CERTDB_TERMINAL_RECORD, 0, 0}},
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_NOT_TRUSTED}},
     {0, 0, CERTDB_TERMINAL_RECORD}},
    {CKO_TRUST,
     true,
     CKA_HASH_OF_CERTIFICATE,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_EMAIL_PROTECTION, CKT_NOT_TRUSTED}},
     {0, CERTDB_TERMINAL_RECORD, 0}},

    // The NSS trust attributes should work the same way.
    {CKO_NSS_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_NSS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, 0}},
    {CKO_NSS_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_NSS_TRUST_CLIENT_AUTH, CKT_TRUST_ANCHOR}},
     {CERTDB_VALID_CA | CERTDB_TRUSTED_CLIENT_CA, 0, 0}},
    {CKO_NSS_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_NSS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {0, 0, kTrustAnchorFlags}},
    {CKO_NSS_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_NSS_TRUST_EMAIL_PROTECTION, CKT_TRUST_ANCHOR}},
     {0, kTrustAnchorFlags, 0}},

    // Putting pkcs11 trust in an NSS trust object doesn't work.
    {CKO_NSS_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    // Putting NSS trust in a pkcs11 trust object doesn't work.
    {CKO_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA_1,
     std::nullopt,
     {{CKA_NSS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
    // NSS trust doesn't support SHA-256
    {CKO_NSS_TRUST,
     true,
     CKA_NSS_CERT_SHA1_HASH,
     CKM_SHA256,
     CKM_SHA256,
     {{CKA_NSS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {0, 0, 0}},
};

class Pkcs11ModuleTrustTest
    : public ::testing::Test,
      public ::testing::WithParamInterface<TrustTestcase> {};

void HashBytes(const uint8_t* bytes, size_t length, std::vector<uint8_t>& dest,
               CK_MECHANISM_TYPE hashAlg) {
  EXPECT_TRUE(hashAlg == CKM_SHA_1 || hashAlg == CKM_SHA256);
  unsigned int hashLength;
  SECOidTag hashOidTag;
  if (hashAlg == CKM_SHA_1) {
    hashLength = SHA1_LENGTH;
    hashOidTag = SEC_OID_SHA1;
  } else {
    hashLength = SHA256_LENGTH;
    hashOidTag = SEC_OID_SHA256;
  }
  dest.resize(hashLength, 0);
  ScopedPK11Context digest(PK11_CreateDigestContext(hashOidTag));
  EXPECT_NE(digest, nullptr);
  SECStatus rv = PK11_DigestOp(digest.get(), bytes, (unsigned int)length);
  EXPECT_EQ(rv, SECSuccess);
  unsigned int outLength = 0;
  rv = PK11_DigestFinal(digest.get(), dest.data(), &outLength, hashLength);
  EXPECT_EQ(rv, SECSuccess);
  EXPECT_EQ(outLength, hashLength);
}

struct TrustA;
template <>
std::vector<CryptokiObject> PK11ModuleMock<TrustA>::objects = {};
template <>
std::vector<CK_OBJECT_HANDLE> PK11ModuleMock<TrustA>::matches = {};

TEST_P(Pkcs11ModuleTrustTest, TestTrust) {
  const TrustTestcase& param(GetParam());

  SECItem certDER = {siBuffer, kCertDER, sizeof(kCertDER)};
  std::vector<uint8_t> issuer;
  std::vector<uint8_t> serialNumber;
  GetCertIssuerAndSerialNumber(&certDER, issuer, serialNumber);
  std::vector<uint8_t> hash(SHA1_LENGTH, 55);
  if (param.matchHash) {
    HashBytes(kCertDER, sizeof(kCertDER), hash, param.hashAlg);
  }
  CryptokiObject trustRecord(CryptokiObject::Trust(
      param.trustType, std::move(issuer), std::move(serialNumber),
      param.trustAttributes, param.hashType, std::move(hash),
      param.identifiedHashAlg));
  PK11ModuleMock<TrustA>::objects = {trustRecord};
  ScopedSECMODModule trustModuleA(SECMOD_LoadUserModuleWithFunction(
      "Trust Module A", PK11ModuleMock<TrustA>::C_GetFunctionList));
  EXPECT_NE(trustModuleA, nullptr);
  EXPECT_TRUE(trustModuleA->loaded);

  CERTCertTrust trust = {};
  SECStatus rv = CERT_GetDERCertTrust(&certDER, &trust);
  EXPECT_EQ(rv, SECSuccess);
  EXPECT_EQ(trust.sslFlags, param.expectedTrust.sslFlags);
  EXPECT_EQ(trust.emailFlags, param.expectedTrust.emailFlags);
  EXPECT_EQ(trust.objectSigningFlags, param.expectedTrust.objectSigningFlags);

  EXPECT_EQ(SECSuccess, SECMOD_UnloadUserModule(trustModuleA.get()));
}

INSTANTIATE_TEST_SUITE_P(Pkcs11ModuleTrustTest, Pkcs11ModuleTrustTest,
                         ::testing::ValuesIn(TRUST_TESTCASES));

struct MultipleModulesTrustTestcase {
  bool matchHashA;
  CK_MECHANISM_TYPE hashAlgA;
  std::vector<std::pair<CK_ATTRIBUTE_TYPE, CK_TRUST>> trustAttributesA;
  bool matchHashB;
  CK_MECHANISM_TYPE hashAlgB;
  std::vector<std::pair<CK_ATTRIBUTE_TYPE, CK_TRUST>> trustAttributesB;
  CERTCertTrust expectedTrust;
};

static const MultipleModulesTrustTestcase MULTIPLE_MODULES_TRUST_TESTCASES[] = {
    // Module A has higher priority, so its (dis)trust record is used.
    {false,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_NOT_TRUSTED}},
     true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     {CERTDB_TERMINAL_RECORD, 0, 0}},
    // This time, the trust record is used.
    {true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     false,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_NOT_TRUSTED}},
     {kTrustAnchorFlags, 0, 0}},
    // Trust records from multiple modules are combined if they affect distinct
    // attributes.
    {true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, kTrustAnchorFlags}},
    // Test SHA-256 support.
    {true,
     CKM_SHA256,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, kTrustAnchorFlags}},
    {true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     true,
     CKM_SHA256,
     {{CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, kTrustAnchorFlags}},
    // CKT_TRUST_ANCHOR takes precedence over CKT_TRUST_UNKNOWN.
    {true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
     true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_UNKNOWN},
      {CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {kTrustAnchorFlags, 0, kTrustAnchorFlags}},
    // CKT_NOT_TRUSTED takes precedence over CKT_TRUST_UNKNOWN.
    {true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_NOT_TRUSTED}},
     true,
     CKM_SHA_1,
     {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_UNKNOWN},
      {CKA_PKCS_TRUST_CODE_SIGNING, CKT_TRUST_ANCHOR}},
     {CERTDB_TERMINAL_RECORD, 0, kTrustAnchorFlags}},
};

class Pkcs11MultipleModulesTrustTest
    : public ::testing::Test,
      public ::testing::WithParamInterface<MultipleModulesTrustTestcase> {};

struct TrustB;
template <>
std::vector<CryptokiObject> PK11ModuleMock<TrustB>::objects = {};
template <>
std::vector<CK_OBJECT_HANDLE> PK11ModuleMock<TrustB>::matches = {};

TEST_P(Pkcs11MultipleModulesTrustTest, MultipleModulesTestTrust) {
  const MultipleModulesTrustTestcase& param(GetParam());

  SECItem certDER = {siBuffer, kCertDER, sizeof(kCertDER)};
  std::vector<uint8_t> issuer;
  std::vector<uint8_t> serialNumber;
  GetCertIssuerAndSerialNumber(&certDER, issuer, serialNumber);
  std::vector<uint8_t> hashA(SHA1_LENGTH, 55);
  if (param.matchHashA) {
    HashBytes(kCertDER, sizeof(kCertDER), hashA, param.hashAlgA);
  }
  CryptokiObject trustRecordA(CryptokiObject::Trust(
      CKO_TRUST, issuer, serialNumber, param.trustAttributesA,
      CKA_HASH_OF_CERTIFICATE, hashA, param.hashAlgA));
  PK11ModuleMock<TrustA>::objects = {trustRecordA};
  ScopedSECMODModule trustModuleA(SECMOD_LoadUserModuleWithFunction(
      "Trust Module A", PK11ModuleMock<TrustA>::C_GetFunctionList));
  EXPECT_NE(trustModuleA, nullptr);
  EXPECT_TRUE(trustModuleA->loaded);
  // Give module A a "higher" (lower numerical value) trust priority than
  // module B (which will have the default of NSSUTIL_DEFAULT_TRUST_ORDER).
  trustModuleA->trustOrder--;

  std::vector<uint8_t> hashB(SHA1_LENGTH, 55);
  if (param.matchHashB) {
    HashBytes(kCertDER, sizeof(kCertDER), hashB, param.hashAlgB);
  }
  CryptokiObject trustRecordB(CryptokiObject::Trust(
      CKO_TRUST, issuer, serialNumber, param.trustAttributesB,
      CKA_HASH_OF_CERTIFICATE, hashB, param.hashAlgB));
  PK11ModuleMock<TrustB>::objects = {trustRecordB};
  ScopedSECMODModule trustModuleB(SECMOD_LoadUserModuleWithFunction(
      "Trust Module B", PK11ModuleMock<TrustB>::C_GetFunctionList));
  EXPECT_NE(trustModuleB, nullptr);
  EXPECT_TRUE(trustModuleB->loaded);
  EXPECT_LT(trustModuleA->trustOrder, trustModuleB->trustOrder);

  CERTCertTrust trust = {};
  SECStatus rv = CERT_GetDERCertTrust(&certDER, &trust);
  EXPECT_EQ(rv, SECSuccess);
  EXPECT_EQ(trust.sslFlags, param.expectedTrust.sslFlags);
  EXPECT_EQ(trust.emailFlags, param.expectedTrust.emailFlags);
  EXPECT_EQ(trust.objectSigningFlags, param.expectedTrust.objectSigningFlags);

  EXPECT_EQ(SECSuccess, SECMOD_UnloadUserModule(trustModuleB.get()));
  EXPECT_EQ(SECSuccess, SECMOD_UnloadUserModule(trustModuleA.get()));
}

TEST_F(Pkcs11MultipleModulesTrustTest, TestNSSAndPkcs11Trust) {
  SECItem certDER = {siBuffer, kCertDER, sizeof(kCertDER)};
  std::vector<uint8_t> issuer;
  std::vector<uint8_t> serialNumber;
  GetCertIssuerAndSerialNumber(&certDER, issuer, serialNumber);
  std::vector<uint8_t> hashA;
  HashBytes(kCertDER, sizeof(kCertDER), hashA, CKM_SHA256);
  // Create a pkcs11 trust record for TLS server auth with a sha-256 hash of the
  // certificate.
  CryptokiObject trustRecordA(
      CryptokiObject::Trust(CKO_TRUST, issuer, serialNumber,
                            {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}},
                            CKA_HASH_OF_CERTIFICATE, hashA, CKM_SHA256));
  PK11ModuleMock<TrustA>::objects = {trustRecordA};
  ScopedSECMODModule trustModuleA(SECMOD_LoadUserModuleWithFunction(
      "Trust Module A", PK11ModuleMock<TrustA>::C_GetFunctionList));
  EXPECT_NE(trustModuleA, nullptr);
  EXPECT_TRUE(trustModuleA->loaded);
  // Give module A a "higher" (lower numerical value) trust priority than
  // module B (which will have the default of NSSUTIL_DEFAULT_TRUST_ORDER).
  trustModuleA->trustOrder--;

  std::vector<uint8_t> hashB;
  HashBytes(kCertDER, sizeof(kCertDER), hashB, CKM_SHA_1);
  // Create an NSS trust record for email protection with a sha-1 hash of the
  // certificate.
  CryptokiObject trustRecordB(CryptokiObject::Trust(
      CKO_NSS_TRUST, issuer, serialNumber,
      {{CKA_NSS_TRUST_EMAIL_PROTECTION, CKT_TRUST_ANCHOR}},
      CKA_NSS_CERT_SHA1_HASH, hashB, std::nullopt));
  PK11ModuleMock<TrustB>::objects = {trustRecordB};
  ScopedSECMODModule trustModuleB(SECMOD_LoadUserModuleWithFunction(
      "Trust Module B", PK11ModuleMock<TrustB>::C_GetFunctionList));
  EXPECT_NE(trustModuleB, nullptr);
  EXPECT_TRUE(trustModuleB->loaded);
  EXPECT_LT(trustModuleA->trustOrder, trustModuleB->trustOrder);

  // NSS should combine the trust records and determine the certificate is a
  // trust anchor for TLS server auth and email protection.
  CERTCertTrust trust = {};
  SECStatus rv = CERT_GetDERCertTrust(&certDER, &trust);
  EXPECT_EQ(rv, SECSuccess);
  EXPECT_EQ(trust.sslFlags, kTrustAnchorFlags);
  EXPECT_EQ(trust.emailFlags, kTrustAnchorFlags);
  EXPECT_EQ(trust.objectSigningFlags, 0U);

  EXPECT_EQ(SECSuccess, SECMOD_UnloadUserModule(trustModuleB.get()));
  EXPECT_EQ(SECSuccess, SECMOD_UnloadUserModule(trustModuleA.get()));
}

INSTANTIATE_TEST_SUITE_P(Pkcs11ModuleTrustTest, Pkcs11MultipleModulesTrustTest,
                         ::testing::ValuesIn(MULTIPLE_MODULES_TRUST_TESTCASES));
}  // namespace nss_test
