/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <cstring>
#include <map>
#include <optional>
#include <vector>

#include "pkcs11t.h"

namespace nss_test {

static const char MockLibraryDescription[] = "Mock PK11 Library";
static const char MockManufacturerID[] = "Mock PK11 Manufacturer ID";
static const char MockSlotDescription[] = "Mock PK11 Slot";
static const char MockTokenLabel[] = "Mock PK11 Token Label";
static const char MockTokenModel[] = "Mock PK11 Model";

template <size_t DestSize, size_t SrcSize>
void CopyString(unsigned char (&dest)[DestSize], const char (&src)[SrcSize]) {
  static_assert(DestSize >= SrcSize - 1, "DestSize >= SrcSize - 1");
  memcpy(dest, src, SrcSize - 1);
  memset(dest + SrcSize - 1, ' ', DestSize - SrcSize + 1);
}

struct CryptokiAttribute {
  CK_ATTRIBUTE_TYPE type;
  std::vector<uint8_t> value;

  static CryptokiAttribute FromULong(CK_ATTRIBUTE_TYPE type, CK_ULONG value) {
    CryptokiAttribute attribute;
    attribute.type = type;
    attribute.value.resize(sizeof(CK_ULONG));
    std::memcpy(attribute.value.data(), &value, sizeof(CK_ULONG));
    return attribute;
  }

  static CryptokiAttribute FromByte(CK_ATTRIBUTE_TYPE type, CK_BYTE value) {
    CryptokiAttribute attribute;
    attribute.type = type;
    attribute.value.push_back(value);
    return attribute;
  }

  static CryptokiAttribute FromBytes(CK_ATTRIBUTE_TYPE type,
                                     const std::vector<uint8_t>& value) {
    CryptokiAttribute attribute;
    attribute.type = type;
    attribute.value = value;
    return attribute;
  }

  bool Equals(CK_ATTRIBUTE* attribute) {
    if (attribute->type != type) {
      return false;
    }
    if (attribute->ulValueLen != value.size()) {
      return false;
    }
    return std::memcmp(value.data(), attribute->pValue, value.size()) == 0;
  }

  void GetValue(CK_ATTRIBUTE* attribute) {
    if (attribute->pValue != nullptr) {
      std::memcpy(attribute->pValue, value.data(), value.size());
    }
    attribute->ulValueLen = value.size();
  }
};

struct CryptokiObject {
  std::map<CK_ATTRIBUTE_TYPE, CryptokiAttribute> attributes;

  static CryptokiObject Trust(
      CK_OBJECT_CLASS trustType, const std::vector<uint8_t>& issuer,
      const std::vector<uint8_t>& serial,
      const std::vector<std::pair<CK_ATTRIBUTE_TYPE, CK_TRUST>>& trusts,
      CK_ATTRIBUTE_TYPE hashAttribute, const std::vector<uint8_t>& hash,
      std::optional<CK_MECHANISM_TYPE> hashAlgorithm) {
    CryptokiObject trustObject;
    trustObject.attributes[CKA_CLASS] =
        CryptokiAttribute::FromULong(CKA_CLASS, trustType);
    trustObject.attributes[CKA_TOKEN] =
        CryptokiAttribute::FromByte(CKA_TOKEN, CK_TRUE);
    trustObject.attributes[CKA_ISSUER] =
        CryptokiAttribute::FromBytes(CKA_ISSUER, issuer);
    trustObject.attributes[CKA_SERIAL_NUMBER] =
        CryptokiAttribute::FromBytes(CKA_SERIAL_NUMBER, serial);
    trustObject.attributes[hashAttribute] =
        CryptokiAttribute::FromBytes(hashAttribute, hash);
    for (const auto& trust : trusts) {
      trustObject.attributes[trust.first] =
          CryptokiAttribute::FromULong(trust.first, trust.second);
    }
    if (hashAlgorithm.has_value()) {
      trustObject.attributes[CKA_NAME_HASH_ALGORITHM] =
          CryptokiAttribute::FromULong(CKA_NAME_HASH_ALGORITHM, *hashAlgorithm);
    }
    return trustObject;
  }

  bool Matches(CK_ATTRIBUTE* pTemplate, size_t count) {
    for (size_t i = 0; i < count; i++) {
      if (auto search = attributes.find(pTemplate[i].type);
          search != attributes.end()) {
        if (!search->second.Equals(pTemplate + i)) {
          return false;
        }
      } else {
        return false;
      }
    }
    return true;
  }

  void GetAttributeValues(CK_ATTRIBUTE* pTemplate, size_t count) {
    for (size_t i = 0; i < count; i++) {
      if (auto search = attributes.find(pTemplate[i].type);
          search != attributes.end()) {
        search->second.GetValue(pTemplate + i);
      } else {
        pTemplate[i].ulValueLen = CK_UNAVAILABLE_INFORMATION;
      }
    }
  }
};

// PK11ModuleMock is a test utility class that implements a small portion of
// the pkcs11 specification. Its purpose is to enable loading multiple pkcs11
// modules that may contain different objects to test NSS' behavior.
// To instantiate such a test module, a concrete class must be declared:
//
//   struct Instantiation;
//
// The instantiation's `objects` and `matches` must also be declared:
//
//   template <>
//   std::vector<CryptokiObject> PK11ModuleMock<Instantiation>::objects = {};
//   template <>
//   std::vector<CK_OBJECT_HANDLE> PK11ModuleMock<Instantiation>::matches = {};
//
// The module can then be loaded:
//
//   SECMOD_LoadUserModuleWithFunction(
//       "Instantiation", PK11ModuleMock<Instantiation>::C_GetFunctionList);
//
// PK11ModuleMock supports trust objects that can be installed like so:
//
//   std::vector<uint8_t> issuer(GetIssuerBytes(...));
//   std::vector<uint8_t> serial(GetSerialNumber(...));
//   std::vector<std::pair<CK_ATTRIBUTE_TYPE, CK_TRUST>> attributes =
//         {{CKA_PKCS_TRUST_SERVER_AUTH, CKT_TRUST_ANCHOR}};
//   std::vector<uint8_t> hash(HashCertificate(...));
//   CryptokiObject trustRecord(
//       CryptokiObject::Trust(
//           CKO_TRUST, issuer, serial, attributes, CKA_HASH_OF_CERTIFICATE,
//           hash, CKM_SHA256));
//   PK11ModuleMock<Instantiation>::objects = {trustRecord};
//
// At that point, NSS should be able to find the trust record for the described
// certificate in the test module. To produce trust objects of the original,
// NSS-specific trust type, use CKO_NSS_TRUST instead of CKO_TRUST and
// CKA_NSS_CERT_SHA1_HASH instead of CKA_HASH_OF_CERTIFICATE. For such trust
// objects, only CKM_SHA_1 is supported.
template <class T>
struct PK11ModuleMock {
  static std::vector<CryptokiObject> objects;
  static std::vector<CK_OBJECT_HANDLE> matches;

  static CK_RV C_Finalize(CK_VOID_PTR) { return CKR_OK; }
  static CK_RV C_Initialize(CK_VOID_PTR) { return CKR_OK; }

  static CK_RV C_GetInfo(CK_INFO_PTR pInfo) {
    pInfo->cryptokiVersion = {2, 2};
    CopyString(pInfo->manufacturerID, MockManufacturerID);
    pInfo->flags = 0;
    CopyString(pInfo->libraryDescription, MockLibraryDescription);
    pInfo->libraryVersion = {0, 0};
    return CKR_OK;
  }

  static CK_RV C_GetSlotList(CK_BBOOL limitToTokensPresent,
                             CK_SLOT_ID_PTR pSlotList, CK_ULONG_PTR pulCount) {
    *pulCount = 1;
    if (pSlotList) {
      pSlotList[0] = 1;
    }
    return CKR_OK;
  }

  static CK_RV C_GetSlotInfo(CK_SLOT_ID slotID, CK_SLOT_INFO_PTR pInfo) {
    if (slotID != 1) {
      return CKR_ARGUMENTS_BAD;
    }
    CopyString(pInfo->slotDescription, MockSlotDescription);
    pInfo->flags = CKF_TOKEN_PRESENT;
    CopyString(pInfo->manufacturerID, MockManufacturerID);
    pInfo->hardwareVersion = {0, 0};
    pInfo->firmwareVersion = {0, 0};
    return CKR_OK;
  }

  static CK_RV C_GetTokenInfo(CK_SLOT_ID slotID, CK_TOKEN_INFO_PTR pInfo) {
    if (slotID != 1) {
      return CKR_ARGUMENTS_BAD;
    }
    CopyString(pInfo->label, MockTokenLabel);
    pInfo->flags = CKF_TOKEN_INITIALIZED;
    CopyString(pInfo->manufacturerID, MockManufacturerID);
    CopyString(pInfo->model, MockTokenModel);
    memset(pInfo->serialNumber, 0, sizeof(pInfo->serialNumber));
    pInfo->ulMaxSessionCount = 1;
    pInfo->ulSessionCount = 0;
    pInfo->ulMaxRwSessionCount = 1;
    pInfo->ulRwSessionCount = 0;
    pInfo->ulMaxPinLen = 256;
    pInfo->ulMinPinLen = 1;
    pInfo->ulTotalPublicMemory = 1024;
    pInfo->ulFreePublicMemory = 1024;
    pInfo->ulTotalPrivateMemory = 1024;
    pInfo->ulFreePrivateMemory = 1024;
    pInfo->hardwareVersion = {0, 0};
    pInfo->firmwareVersion = {0, 0};
    memset(pInfo->utcTime, 0, sizeof(pInfo->utcTime));
    return CKR_OK;
  }

  static CK_RV C_GetMechanismList(CK_SLOT_ID slotID, CK_MECHANISM_TYPE_PTR mech,
                                  CK_ULONG_PTR pulCount) {
    *pulCount = 0;
    return CKR_OK;
  }

  static CK_RV C_GetMechanismInfo(CK_SLOT_ID slotID, CK_MECHANISM_TYPE type,
                                  CK_MECHANISM_INFO_PTR mechInfoPtr) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_InitToken(CK_SLOT_ID, CK_UTF8CHAR_PTR, CK_ULONG,
                           CK_UTF8CHAR_PTR) {
    return CKR_OK;
  }

  static CK_RV C_InitPIN(CK_SESSION_HANDLE hSession, CK_UTF8CHAR_PTR pPin,
                         CK_ULONG ulPinLen) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SetPIN(CK_SESSION_HANDLE hSession, CK_UTF8CHAR_PTR pOldPin,
                        CK_ULONG ulOldLen, CK_UTF8CHAR_PTR pNewPin,
                        CK_ULONG ulNewLen) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_OpenSession(CK_SLOT_ID slotID, CK_FLAGS, CK_VOID_PTR,
                             CK_NOTIFY, CK_SESSION_HANDLE_PTR phSession) {
    if (slotID != 1) {
      return CKR_ARGUMENTS_BAD;
    }
    *phSession = 1;
    return CKR_OK;
  }

  static CK_RV C_CloseSession(CK_SESSION_HANDLE hSession) { return CKR_OK; }

  static CK_RV C_CloseAllSessions(CK_SLOT_ID) { return CKR_OK; }

  static CK_RV C_GetSessionInfo(CK_SESSION_HANDLE hSession,
                                CK_SESSION_INFO_PTR pInfo) {
    if (hSession != 1) {
      return CKR_ARGUMENTS_BAD;
    }
    pInfo->slotID = 1;
    pInfo->state = CKS_RO_PUBLIC_SESSION;
    pInfo->flags = CKF_SERIAL_SESSION;
    return CKR_OK;
  }

  static CK_RV C_GetOperationState(CK_SESSION_HANDLE, CK_BYTE_PTR,
                                   CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SetOperationState(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                                   CK_OBJECT_HANDLE, CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Login(CK_SESSION_HANDLE hSession, CK_USER_TYPE userType,
                       CK_UTF8CHAR_PTR pPin, CK_ULONG ulPinLen) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Logout(CK_SESSION_HANDLE hSession) { return CKR_OK; }

  static CK_RV C_CreateObject(CK_SESSION_HANDLE hSession,
                              CK_ATTRIBUTE_PTR pTemplate,
                              CK_ULONG ulTemplateCount,
                              CK_OBJECT_HANDLE_PTR phObjectHandle) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_CopyObject(CK_SESSION_HANDLE, CK_OBJECT_HANDLE,
                            CK_ATTRIBUTE_PTR, CK_ULONG, CK_OBJECT_HANDLE_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DestroyObject(CK_SESSION_HANDLE, CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_GetObjectSize(CK_SESSION_HANDLE, CK_OBJECT_HANDLE,
                               CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_GetAttributeValue(CK_SESSION_HANDLE hSession,
                                   CK_OBJECT_HANDLE hObject,
                                   CK_ATTRIBUTE_PTR pTemplate,
                                   CK_ULONG ulCount) {
    PK11ModuleMock<T>::objects[hObject].GetAttributeValues(pTemplate, ulCount);
    return CKR_OK;
  }

  static CK_RV C_SetAttributeValue(CK_SESSION_HANDLE, CK_OBJECT_HANDLE,
                                   CK_ATTRIBUTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_FindObjectsInit(CK_SESSION_HANDLE hSession,
                                 CK_ATTRIBUTE_PTR pTemplate, CK_ULONG ulCount) {
    PK11ModuleMock<T>::matches.clear();
    for (CK_ULONG i = 0; i < PK11ModuleMock<T>::objects.size(); i++) {
      if (PK11ModuleMock<T>::objects[i].Matches(pTemplate, ulCount)) {
        PK11ModuleMock<T>::matches.push_back(i);
      }
    }
    return CKR_OK;
  }

  static CK_RV C_FindObjects(CK_SESSION_HANDLE hSession,
                             CK_OBJECT_HANDLE_PTR phObject,
                             CK_ULONG ulMaxObjectCount,
                             CK_ULONG_PTR pulObjectCount) {
    CK_ULONG objectCount = 0;
    while (!PK11ModuleMock<T>::matches.empty() &&
           objectCount < ulMaxObjectCount) {
      phObject[objectCount] = PK11ModuleMock<T>::matches.back();
      PK11ModuleMock<T>::matches.pop_back();
      objectCount++;
    }
    *pulObjectCount = objectCount;
    return CKR_OK;
  }

  static CK_RV C_FindObjectsFinal(CK_SESSION_HANDLE hSession) {
    PK11ModuleMock<T>::matches.clear();
    return CKR_OK;
  }

  static CK_RV C_EncryptInit(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                             CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Encrypt(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG, CK_BYTE_PTR,
                         CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_EncryptUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                               CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_EncryptFinal(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DecryptInit(CK_SESSION_HANDLE hSession, CK_MECHANISM_PTR,
                             CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Decrypt(CK_SESSION_HANDLE hSession, CK_BYTE_PTR, CK_ULONG,
                         CK_BYTE_PTR pData, CK_ULONG_PTR pulDataLen) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DecryptUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                               CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DecryptFinal(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DigestInit(CK_SESSION_HANDLE, CK_MECHANISM_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Digest(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG, CK_BYTE_PTR,
                        CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DigestUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DigestKey(CK_SESSION_HANDLE, CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DigestFinal(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SignInit(CK_SESSION_HANDLE hSession, CK_MECHANISM_PTR,
                          CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Sign(CK_SESSION_HANDLE hSession, CK_BYTE_PTR, CK_ULONG,
                      CK_BYTE_PTR pSignature, CK_ULONG_PTR pulSignatureLen) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SignUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SignFinal(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SignRecoverInit(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                                 CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SignRecover(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                             CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_VerifyInit(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                            CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_Verify(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG, CK_BYTE_PTR,
                        CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_VerifyUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_VerifyFinal(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_VerifyRecoverInit(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                                   CK_OBJECT_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_VerifyRecover(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                               CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DigestEncryptUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                                     CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DecryptDigestUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                                     CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SignEncryptUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                                   CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DecryptVerifyUpdate(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG,
                                     CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_GenerateKey(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                             CK_ATTRIBUTE_PTR, CK_ULONG, CK_OBJECT_HANDLE_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_GenerateKeyPair(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                                 CK_ATTRIBUTE_PTR, CK_ULONG, CK_ATTRIBUTE_PTR,
                                 CK_ULONG, CK_OBJECT_HANDLE_PTR,
                                 CK_OBJECT_HANDLE_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_WrapKey(CK_SESSION_HANDLE, CK_MECHANISM_PTR, CK_OBJECT_HANDLE,
                         CK_OBJECT_HANDLE, CK_BYTE_PTR, CK_ULONG_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_UnwrapKey(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                           CK_OBJECT_HANDLE, CK_BYTE_PTR, CK_ULONG,
                           CK_ATTRIBUTE_PTR, CK_ULONG, CK_OBJECT_HANDLE_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_DeriveKey(CK_SESSION_HANDLE, CK_MECHANISM_PTR,
                           CK_OBJECT_HANDLE, CK_ATTRIBUTE_PTR, CK_ULONG,
                           CK_OBJECT_HANDLE_PTR) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_SeedRandom(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_GenerateRandom(CK_SESSION_HANDLE, CK_BYTE_PTR, CK_ULONG) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_GetFunctionStatus(CK_SESSION_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_CancelFunction(CK_SESSION_HANDLE) {
    return CKR_FUNCTION_NOT_SUPPORTED;
  }

  static CK_RV C_WaitForSlotEvent(CK_FLAGS, CK_SLOT_ID_PTR pSlot, CK_VOID_PTR) {
    return CKR_OK;
  }

  static CK_RV C_GetFunctionList(CK_FUNCTION_LIST_PTR_PTR ppFunctionList) {
    static CK_FUNCTION_LIST functionList = {
        {2, 2},
        PK11ModuleMock<T>::C_Initialize,
        PK11ModuleMock<T>::C_Finalize,
        PK11ModuleMock<T>::C_GetInfo,
        PK11ModuleMock<T>::C_GetFunctionList,
        PK11ModuleMock<T>::C_GetSlotList,
        PK11ModuleMock<T>::C_GetSlotInfo,
        PK11ModuleMock<T>::C_GetTokenInfo,
        PK11ModuleMock<T>::C_GetMechanismList,
        PK11ModuleMock<T>::C_GetMechanismInfo,
        PK11ModuleMock<T>::C_InitToken,
        PK11ModuleMock<T>::C_InitPIN,
        PK11ModuleMock<T>::C_SetPIN,
        PK11ModuleMock<T>::C_OpenSession,
        PK11ModuleMock<T>::C_CloseSession,
        PK11ModuleMock<T>::C_CloseAllSessions,
        PK11ModuleMock<T>::C_GetSessionInfo,
        PK11ModuleMock<T>::C_GetOperationState,
        PK11ModuleMock<T>::C_SetOperationState,
        PK11ModuleMock<T>::C_Login,
        PK11ModuleMock<T>::C_Logout,
        PK11ModuleMock<T>::C_CreateObject,
        PK11ModuleMock<T>::C_CopyObject,
        PK11ModuleMock<T>::C_DestroyObject,
        PK11ModuleMock<T>::C_GetObjectSize,
        PK11ModuleMock<T>::C_GetAttributeValue,
        PK11ModuleMock<T>::C_SetAttributeValue,
        PK11ModuleMock<T>::C_FindObjectsInit,
        PK11ModuleMock<T>::C_FindObjects,
        PK11ModuleMock<T>::C_FindObjectsFinal,
        PK11ModuleMock<T>::C_EncryptInit,
        PK11ModuleMock<T>::C_Encrypt,
        PK11ModuleMock<T>::C_EncryptUpdate,
        PK11ModuleMock<T>::C_EncryptFinal,
        PK11ModuleMock<T>::C_DecryptInit,
        PK11ModuleMock<T>::C_Decrypt,
        PK11ModuleMock<T>::C_DecryptUpdate,
        PK11ModuleMock<T>::C_DecryptFinal,
        PK11ModuleMock<T>::C_DigestInit,
        PK11ModuleMock<T>::C_Digest,
        PK11ModuleMock<T>::C_DigestUpdate,
        PK11ModuleMock<T>::C_DigestKey,
        PK11ModuleMock<T>::C_DigestFinal,
        PK11ModuleMock<T>::C_SignInit,
        PK11ModuleMock<T>::C_Sign,
        PK11ModuleMock<T>::C_SignUpdate,
        PK11ModuleMock<T>::C_SignFinal,
        PK11ModuleMock<T>::C_SignRecoverInit,
        PK11ModuleMock<T>::C_SignRecover,
        PK11ModuleMock<T>::C_VerifyInit,
        PK11ModuleMock<T>::C_Verify,
        PK11ModuleMock<T>::C_VerifyUpdate,
        PK11ModuleMock<T>::C_VerifyFinal,
        PK11ModuleMock<T>::C_VerifyRecoverInit,
        PK11ModuleMock<T>::C_VerifyRecover,
        PK11ModuleMock<T>::C_DigestEncryptUpdate,
        PK11ModuleMock<T>::C_DecryptDigestUpdate,
        PK11ModuleMock<T>::C_SignEncryptUpdate,
        PK11ModuleMock<T>::C_DecryptVerifyUpdate,
        PK11ModuleMock<T>::C_GenerateKey,
        PK11ModuleMock<T>::C_GenerateKeyPair,
        PK11ModuleMock<T>::C_WrapKey,
        PK11ModuleMock<T>::C_UnwrapKey,
        PK11ModuleMock<T>::C_DeriveKey,
        PK11ModuleMock<T>::C_SeedRandom,
        PK11ModuleMock<T>::C_GenerateRandom,
        PK11ModuleMock<T>::C_GetFunctionStatus,
        PK11ModuleMock<T>::C_CancelFunction,
        PK11ModuleMock<T>::C_WaitForSlotEvent,
    };
    *ppFunctionList = &functionList;
    return CKR_OK;
  }
};

}  // namespace nss_test
