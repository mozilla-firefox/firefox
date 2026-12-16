/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <climits>
#include <cstdlib>
#include <memory>
#include <vector>

#include "gtest/gtest.h"
#include "nss_scoped_ptrs.h"

#include "pk11pub.h"
#include "secmodi.h"
#include "secmodti.h"

namespace nss_test {

// Softoken must reject any caller-supplied length of 2^31 or more before it
// reaches code that would truncate it to 32 bits. The buffers passed alongside
// these lengths are small: they must never be read.
class Pkcs11LengthTest : public ::testing::Test {
 protected:
  void SetUp() override {
    slot_.reset(PK11_GetInternalSlot());
    ASSERT_NE(nullptr, slot_);
    fn_ = PK11_GETTAB(slot_.get());
    ASSERT_EQ(CKR_OK, fn_->C_OpenSession(slot_->slotID, CKF_SERIAL_SESSION,
                                         nullptr, nullptr, &session_));
  }

  void TearDown() override {
    if (session_ != CK_INVALID_HANDLE) {
      fn_->C_CloseSession(session_);
    }
  }

  static std::vector<CK_ULONG> TooLarge() {
    std::vector<CK_ULONG> lens = {static_cast<CK_ULONG>(0x80000000UL),
                                  ~static_cast<CK_ULONG>(0)};
// CK_ULONG is unsigned long. Use the preprocessor, as MSVC warns about the
// truncated constant even in a branch that can't run.
#if ULONG_MAX > 0xffffffffUL
    // Truncates to 16 in 32-bit arithmetic.
    lens.push_back(static_cast<CK_ULONG>((1ULL << 32) + 16));
#endif
    return lens;
  }

  CK_OBJECT_HANDLE GenerateKey(CK_MECHANISM_TYPE mech, CK_ULONG len,
                               const char* label = "") {
    CK_BBOOL ck_true = CK_TRUE;
    CK_ATTRIBUTE tmpl[] = {
        {CKA_VALUE_LEN, &len, sizeof(len)},
        {CKA_ENCRYPT, &ck_true, sizeof(ck_true)},
        {CKA_DECRYPT, &ck_true, sizeof(ck_true)},
        {CKA_SIGN, &ck_true, sizeof(ck_true)},
        {CKA_VERIFY, &ck_true, sizeof(ck_true)},
        {CKA_UNWRAP, &ck_true, sizeof(ck_true)},
        {CKA_DERIVE, &ck_true, sizeof(ck_true)},
        {CKA_LABEL, const_cast<char*>(label),
         static_cast<CK_ULONG>(strlen(label))},
    };
    CK_MECHANISM m = {mech, nullptr, 0};
    CK_OBJECT_HANDLE key = CK_INVALID_HANDLE;
    EXPECT_EQ(CKR_OK, fn_->C_GenerateKey(session_, &m, tmpl,
                                         PR_ARRAY_SIZE(tmpl), &key));
    return key;
  }

  ScopedPK11SlotInfo slot_;
  CK_FUNCTION_LIST_3_2_PTR fn_ = nullptr;
  CK_SESSION_HANDLE session_ = CK_INVALID_HANDLE;
};

// A rejected length also terminates the operation, so a caller that ignores
// the error cannot go on to finish an operation that skipped part of its input.
TEST_F(Pkcs11LengthTest, Digest) {
  CK_MECHANISM mech = {CKM_SHA256, nullptr, 0};
  uint8_t data[16] = {0};
  uint8_t out[64];
  CK_ULONG outLen;

  for (CK_ULONG len : TooLarge()) {
    ASSERT_EQ(CKR_OK, fn_->C_DigestInit(session_, &mech));
    EXPECT_EQ(CKR_DATA_LEN_RANGE, fn_->C_DigestUpdate(session_, data, len));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_DigestFinal(session_, out, &outLen));

    ASSERT_EQ(CKR_OK, fn_->C_DigestInit(session_, &mech));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_DATA_LEN_RANGE,
              fn_->C_Digest(session_, data, len, out, &outLen));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_DigestFinal(session_, out, &outLen));
  }
}

TEST_F(Pkcs11LengthTest, EncryptDecrypt) {
  CK_OBJECT_HANDLE key = GenerateKey(CKM_AES_KEY_GEN, 16);
  ASSERT_NE(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), key);
  uint8_t iv[16] = {0};
  CK_MECHANISM mech = {CKM_AES_CBC, iv, sizeof(iv)};
  uint8_t in[16] = {0};
  uint8_t out[64];
  CK_ULONG outLen;

  for (CK_ULONG len : TooLarge()) {
    ASSERT_EQ(CKR_OK, fn_->C_EncryptInit(session_, &mech, key));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_DATA_LEN_RANGE,
              fn_->C_EncryptUpdate(session_, in, len, out, &outLen));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_EncryptFinal(session_, out, &outLen));

    ASSERT_EQ(CKR_OK, fn_->C_EncryptInit(session_, &mech, key));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_DATA_LEN_RANGE,
              fn_->C_Encrypt(session_, in, len, out, &outLen));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_EncryptFinal(session_, out, &outLen));

    ASSERT_EQ(CKR_OK, fn_->C_DecryptInit(session_, &mech, key));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_ENCRYPTED_DATA_LEN_RANGE,
              fn_->C_DecryptUpdate(session_, in, len, out, &outLen));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_DecryptFinal(session_, out, &outLen));

    ASSERT_EQ(CKR_OK, fn_->C_DecryptInit(session_, &mech, key));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_ENCRYPTED_DATA_LEN_RANGE,
              fn_->C_Decrypt(session_, in, len, out, &outLen));
    outLen = sizeof(out);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_DecryptFinal(session_, out, &outLen));
  }
}

TEST_F(Pkcs11LengthTest, SignVerify) {
  CK_OBJECT_HANDLE key = GenerateKey(CKM_GENERIC_SECRET_KEY_GEN, 32);
  ASSERT_NE(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), key);
  CK_MECHANISM mech = {CKM_SHA256_HMAC, nullptr, 0};
  uint8_t data[16] = {0};
  uint8_t mac[64];
  CK_ULONG macLen = sizeof(mac);

  ASSERT_EQ(CKR_OK, fn_->C_SignInit(session_, &mech, key));
  ASSERT_EQ(CKR_OK, fn_->C_Sign(session_, data, 0, mac, &macLen));

  for (CK_ULONG len : TooLarge()) {
    CK_ULONG outLen;

    ASSERT_EQ(CKR_OK, fn_->C_SignInit(session_, &mech, key));
    EXPECT_EQ(CKR_DATA_LEN_RANGE, fn_->C_SignUpdate(session_, data, len));
    outLen = sizeof(mac);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_SignFinal(session_, mac, &outLen));

    ASSERT_EQ(CKR_OK, fn_->C_SignInit(session_, &mech, key));
    outLen = sizeof(mac);
    EXPECT_EQ(CKR_DATA_LEN_RANGE,
              fn_->C_Sign(session_, data, len, mac, &outLen));
    outLen = sizeof(mac);
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_SignFinal(session_, mac, &outLen));

    ASSERT_EQ(CKR_OK, fn_->C_VerifyInit(session_, &mech, key));
    EXPECT_EQ(CKR_DATA_LEN_RANGE, fn_->C_VerifyUpdate(session_, data, len));
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_VerifyFinal(session_, mac, macLen));

    ASSERT_EQ(CKR_OK, fn_->C_VerifyInit(session_, &mech, key));
    EXPECT_EQ(CKR_DATA_LEN_RANGE,
              fn_->C_Verify(session_, data, len, mac, macLen));
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_VerifyFinal(session_, mac, macLen));

    ASSERT_EQ(CKR_OK, fn_->C_VerifyInit(session_, &mech, key));
    EXPECT_EQ(CKR_SIGNATURE_LEN_RANGE,
              fn_->C_Verify(session_, data, 0, mac, len));
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_VerifyFinal(session_, mac, macLen));

    ASSERT_EQ(CKR_OK, fn_->C_VerifyInit(session_, &mech, key));
    EXPECT_EQ(CKR_SIGNATURE_LEN_RANGE, fn_->C_VerifyFinal(session_, mac, len));
    EXPECT_EQ(CKR_OPERATION_NOT_INITIALIZED,
              fn_->C_VerifyFinal(session_, mac, macLen));

    EXPECT_EQ(CKR_SIGNATURE_LEN_RANGE,
              fn_->C_VerifySignatureInit(session_, &mech, key, mac, len));
    EXPECT_EQ(CKR_SIGNATURE_LEN_RANGE,
              fn_->C_VerifyRecover(session_, mac, len, data, &outLen));
  }

  // The operations above all ended; a fresh one still verifies.
  ASSERT_EQ(CKR_OK, fn_->C_VerifyInit(session_, &mech, key));
  EXPECT_EQ(CKR_OK, fn_->C_Verify(session_, data, 0, mac, macLen));
}

// The TLS PRF keeps all of its input in one buffer. Each update here is below
// 2^31, but together they would make the 32-bit size of that buffer wrap, so
// the operation has to fail.
TEST_F(Pkcs11LengthTest, TlsPrfAccumulatedInput) {
  if (sizeof(void*) < 8) {
    GTEST_SKIP() << "needs a 64-bit address space";
  }
  const CK_ULONG kKeyLen = 48;
  const CK_ULONG kMax = 0x7fffffffUL;
  std::unique_ptr<uint8_t, decltype(&free)> buf(
      static_cast<uint8_t*>(calloc(kMax, 1)), &free);
  if (!buf) {
    GTEST_SKIP() << "couldn't allocate 2 GiB";
  }
  CK_OBJECT_HANDLE key = GenerateKey(CKM_GENERIC_SECRET_KEY_GEN, kKeyLen);
  ASSERT_NE(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), key);
  CK_MECHANISM mech = {CKM_NSS_TLS_PRF_GENERAL_SHA256, nullptr, 0};

  ASSERT_EQ(CKR_OK, fn_->C_SignInit(session_, &mech, key));
  // The buffer grows to the key, this input and 512 spare bytes: kMax, the
  // most PORT_Alloc allows. If softoken can't allocate it, the rest of the
  // operation fails anyway.
  ASSERT_EQ(CKR_OK,
            fn_->C_SignUpdate(session_, buf.get(), kMax - kKeyLen - 512));
  // Fill the spare bytes, so the buffer holds kMax bytes.
  ASSERT_EQ(CKR_OK, fn_->C_SignUpdate(session_, buf.get(), 512));
  // kMax + kMax + 512 is 510 in 32 bits.
  ASSERT_EQ(CKR_OK, fn_->C_SignUpdate(session_, buf.get(), kMax));
  uint8_t out[32];
  CK_ULONG outLen = sizeof(out);
  EXPECT_NE(CKR_OK, fn_->C_SignFinal(session_, out, &outLen));
}

// sftk_CheckMechanismLengths asserts that it has a case for every mechanism
// softoken supports, so in a debug build this aborts if one was added without
// deciding which of its parameter's lengths to check.
TEST_F(Pkcs11LengthTest, EveryMechanismClassified) {
  CK_ULONG count = 0;
  ASSERT_EQ(CKR_OK, fn_->C_GetMechanismList(slot_->slotID, nullptr, &count));
  std::vector<CK_MECHANISM_TYPE> mechs(count);
  ASSERT_EQ(CKR_OK,
            fn_->C_GetMechanismList(slot_->slotID, mechs.data(), &count));
  ASSERT_LT(0U, count);
  for (CK_MECHANISM_TYPE type : mechs) {
    CK_MECHANISM mech = {type, nullptr, 0};
    // The length check runs before the key handle is looked up.
    EXPECT_NE(CKR_OK, fn_->C_EncryptInit(session_, &mech, CK_INVALID_HANDLE))
        << "mechanism " << type;
  }
}

// The length checks on mechanism parameters run before the key is looked up,
// so an invalid key handle is enough for most of these.
TEST_F(Pkcs11LengthTest, MechanismParameters) {
  CK_OBJECT_HANDLE key = GenerateKey(CKM_AES_KEY_GEN, 16);
  ASSERT_NE(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), key);
  uint8_t buf[16] = {0};
  CK_OBJECT_HANDLE derived = CK_INVALID_HANDLE;

  for (CK_ULONG len : TooLarge()) {
    CK_MECHANISM cbc = {CKM_AES_CBC, buf, len};
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_EncryptInit(session_, &cbc, key));
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_DecryptInit(session_, &cbc, key));

    CK_GCM_PARAMS_V3 gcm = {buf, 12, 96, buf, len, 128};
    CK_MECHANISM gcmMech = {CKM_AES_GCM, &gcm, sizeof(gcm)};
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_EncryptInit(session_, &gcmMech, key));
    gcm.ulAADLen = sizeof(buf);
    gcm.ulIvLen = len;
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_DecryptInit(session_, &gcmMech, key));

    CK_HKDF_PARAMS hkdf = {
        CK_TRUE,           CK_TRUE, CKM_SHA256, CKF_HKDF_SALT_NULL, nullptr, 0,
        CK_INVALID_HANDLE, buf,     len};
    CK_MECHANISM hkdfMech = {CKM_HKDF_DERIVE, &hkdf, sizeof(hkdf)};
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_DeriveKey(session_, &hkdfMech, key, nullptr, 0, &derived));

    CK_ECDH1_DERIVE_PARAMS ecdh = {CKD_NULL, 0, nullptr, len, buf};
    CK_MECHANISM ecdhMech = {CKM_ECDH1_DERIVE, &ecdh, sizeof(ecdh)};
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_DeriveKey(session_, &ecdhMech, CK_INVALID_HANDLE, nullptr,
                               0, &derived));

    CK_SIGN_ADDITIONAL_CONTEXT mldsa = {CKH_HEDGE_PREFERRED, buf, len};
    CK_MECHANISM mldsaMech = {CKM_ML_DSA, &mldsa, sizeof(mldsa)};
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_SignInit(session_, &mldsaMech, CK_INVALID_HANDLE));
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_VerifyInit(session_, &mldsaMech, CK_INVALID_HANDLE));

    CK_PBE_PARAMS pbe = {nullptr, buf, len, buf, 8, 1};
    CK_MECHANISM pbeMech = {CKM_PBE_SHA1_DES3_EDE_CBC, &pbe, sizeof(pbe)};
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_GenerateKey(session_, &pbeMech, nullptr, 0, &derived));
  }
  EXPECT_EQ(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), derived);
}

TEST_F(Pkcs11LengthTest, Templates) {
  CK_OBJECT_CLASS cls = CKO_DATA;
  uint8_t value[4] = {0};
  CK_OBJECT_HANDLE obj = CK_INVALID_HANDLE;

  for (CK_ULONG len : TooLarge()) {
    CK_ATTRIBUTE tmpl[] = {{CKA_CLASS, &cls, sizeof(cls)},
                           {CKA_VALUE, value, len}};
    EXPECT_EQ(CKR_ATTRIBUTE_VALUE_INVALID,
              fn_->C_CreateObject(session_, tmpl, PR_ARRAY_SIZE(tmpl), &obj));
    EXPECT_EQ(CKR_ATTRIBUTE_VALUE_INVALID,
              fn_->C_FindObjectsInit(session_, tmpl, PR_ARRAY_SIZE(tmpl)));

    // The count is rejected before the template is read, including by the
    // FIPS token's wrappers, which look for some attributes themselves.
    tmpl[1].ulValueLen = sizeof(value);
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_CreateObject(session_, tmpl, len, &obj));
    EXPECT_EQ(CKR_ARGUMENTS_BAD, fn_->C_FindObjectsInit(session_, tmpl, len));

    CK_MECHANISM aesGen = {CKM_AES_KEY_GEN, nullptr, 0};
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_GenerateKey(session_, &aesGen, tmpl, len, &obj));
    CK_MECHANISM ecGen = {CKM_EC_KEY_PAIR_GEN, nullptr, 0};
    CK_OBJECT_HANDLE pub = CK_INVALID_HANDLE;
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_GenerateKeyPair(session_, &ecGen, tmpl, len, tmpl,
                                     PR_ARRAY_SIZE(tmpl), &pub, &obj));
    EXPECT_EQ(CKR_ARGUMENTS_BAD, fn_->C_GenerateKeyPair(session_, &ecGen, tmpl,
                                                        PR_ARRAY_SIZE(tmpl),
                                                        tmpl, len, &pub, &obj));
    EXPECT_EQ(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), pub);
    uint8_t wrapped[24] = {0};
    CK_MECHANISM wrapMech = {CKM_AES_KEY_WRAP, nullptr, 0};
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_UnwrapKey(session_, &wrapMech, CK_INVALID_HANDLE, wrapped,
                               sizeof(wrapped), tmpl, len, &obj));
    CK_MECHANISM deriveMech = {CKM_SHA256_KEY_DERIVATION, nullptr, 0};
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_DeriveKey(session_, &deriveMech, CK_INVALID_HANDLE, tmpl,
                               len, &obj));
    CK_MECHANISM kemMech = {CKM_ML_KEM, nullptr, 0};
    CK_ULONG ctLen = sizeof(wrapped);
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_EncapsulateKey(session_, &kemMech, CK_INVALID_HANDLE, tmpl,
                                    len, wrapped, &ctLen, &obj));
    EXPECT_EQ(CKR_ARGUMENTS_BAD,
              fn_->C_DecapsulateKey(session_, &kemMech, CK_INVALID_HANDLE, tmpl,
                                    len, wrapped, sizeof(wrapped), &obj));
  }
  EXPECT_EQ(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), obj);
}

TEST_F(Pkcs11LengthTest, FindObjectsLargeMaxCount) {
  const char* label = "Pkcs11LengthTest.FindObjectsLargeMaxCount";
  CK_OBJECT_HANDLE key = GenerateKey(CKM_AES_KEY_GEN, 16, label);
  ASSERT_NE(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), key);
  CK_ATTRIBUTE tmpl[] = {{CKA_LABEL, const_cast<char*>(label),
                          static_cast<CK_ULONG>(strlen(label))}};

  for (CK_ULONG len : TooLarge()) {
    CK_OBJECT_HANDLE found[2] = {CK_INVALID_HANDLE, CK_INVALID_HANDLE};
    CK_ULONG count = 0;
    ASSERT_EQ(CKR_OK,
              fn_->C_FindObjectsInit(session_, tmpl, PR_ARRAY_SIZE(tmpl)));
    EXPECT_EQ(CKR_OK, fn_->C_FindObjects(session_, found, len, &count));
    EXPECT_EQ(1U, count);
    EXPECT_EQ(key, found[0]);
    EXPECT_EQ(CKR_OK, fn_->C_FindObjects(session_, found, len, &count));
    EXPECT_EQ(0U, count);
    EXPECT_EQ(CKR_OK, fn_->C_FindObjectsFinal(session_));
  }
}

TEST_F(Pkcs11LengthTest, OtherEntryPoints) {
  CK_OBJECT_HANDLE key = GenerateKey(CKM_AES_KEY_GEN, 16);
  ASSERT_NE(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), key);
  uint8_t buf[64] = {0};
  CK_ULONG outLen;
  CK_OBJECT_HANDLE obj = CK_INVALID_HANDLE;
  CK_KEY_TYPE keyType = CKK_AES;
  CK_ATTRIBUTE tmpl[] = {{CKA_KEY_TYPE, &keyType, sizeof(keyType)}};

  for (CK_ULONG len : TooLarge()) {
    CK_MECHANISM wrapMech = {CKM_AES_KEY_WRAP, nullptr, 0};
    EXPECT_EQ(CKR_WRAPPED_KEY_LEN_RANGE,
              fn_->C_UnwrapKey(session_, &wrapMech, key, buf, len, tmpl,
                               PR_ARRAY_SIZE(tmpl), &obj));

    CK_MECHANISM kemMech = {CKM_ML_KEM, nullptr, 0};
    EXPECT_EQ(CKR_ENCRYPTED_DATA_LEN_RANGE,
              fn_->C_DecapsulateKey(session_, &kemMech, CK_INVALID_HANDLE, tmpl,
                                    0, buf, len, &obj));

    outLen = sizeof(buf);
    EXPECT_EQ(CKR_DATA_LEN_RANGE,
              fn_->C_EncryptMessage(session_, nullptr, 0, buf, len, buf, 16,
                                    buf, &outLen));
    outLen = sizeof(buf);
    EXPECT_EQ(CKR_ENCRYPTED_DATA_LEN_RANGE,
              fn_->C_DecryptMessage(session_, nullptr, 0, buf, 0, buf, len, buf,
                                    &outLen));
    outLen = sizeof(buf);
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_EncryptMessage(session_, buf, len, buf, 0, buf, 16, buf,
                                    &outLen));
    CK_GCM_MESSAGE_PARAMS gcm = {buf, len, 0, CKG_NO_GENERATE, buf, 128};
    outLen = sizeof(buf);
    EXPECT_EQ(CKR_MECHANISM_PARAM_INVALID,
              fn_->C_EncryptMessage(session_, &gcm, sizeof(gcm), buf, 0, buf,
                                    16, buf, &outLen));

    EXPECT_EQ(CKR_ARGUMENTS_BAD, fn_->C_GenerateRandom(session_, buf, len));
    EXPECT_EQ(CKR_ARGUMENTS_BAD, fn_->C_SeedRandom(session_, buf, len));
    EXPECT_EQ(CKR_SAVED_STATE_INVALID,
              fn_->C_SetOperationState(session_, buf, len, CK_INVALID_HANDLE,
                                       CK_INVALID_HANDLE));
  }
  EXPECT_EQ(static_cast<CK_OBJECT_HANDLE>(CK_INVALID_HANDLE), obj);
}

// PK11_DigestOp takes an unsigned int, so it splits inputs that softoken
// would reject.
TEST(Pkcs11DigestOpTest, InputAbove2GiB) {
  if (sizeof(void*) < 8) {
    GTEST_SKIP() << "needs a 64-bit address space";
  }
  const unsigned int kLen = 0x80000010U;
  std::unique_ptr<uint8_t, decltype(&free)> buf(
      static_cast<uint8_t*>(calloc(kLen, 1)), &free);
  if (!buf) {
    GTEST_SKIP() << "couldn't allocate 2 GiB";
  }

  uint8_t whole[32];
  uint8_t pieces[32];
  unsigned int len;

  ScopedPK11Context cx(PK11_CreateDigestContext(SEC_OID_SHA256));
  ASSERT_TRUE(cx);
  ASSERT_EQ(SECSuccess, PK11_DigestBegin(cx.get()));
  ASSERT_EQ(SECSuccess, PK11_DigestOp(cx.get(), buf.get(), kLen));
  ASSERT_EQ(SECSuccess, PK11_DigestFinal(cx.get(), whole, &len, sizeof(whole)));
  ASSERT_EQ(sizeof(whole), len);

  cx.reset(PK11_CreateDigestContext(SEC_OID_SHA256));
  ASSERT_TRUE(cx);
  ASSERT_EQ(SECSuccess, PK11_DigestBegin(cx.get()));
  const unsigned int kPiece = 0x40000000U;
  ASSERT_EQ(SECSuccess, PK11_DigestOp(cx.get(), buf.get(), kPiece));
  ASSERT_EQ(SECSuccess, PK11_DigestOp(cx.get(), buf.get() + kPiece, kPiece));
  ASSERT_EQ(SECSuccess, PK11_DigestOp(cx.get(), buf.get() + 2 * size_t{kPiece},
                                      kLen - 2 * kPiece));
  ASSERT_EQ(SECSuccess,
            PK11_DigestFinal(cx.get(), pieces, &len, sizeof(pieces)));
  ASSERT_EQ(sizeof(pieces), len);

  EXPECT_EQ(0, memcmp(whole, pieces, sizeof(whole)));
}

}  // namespace nss_test
