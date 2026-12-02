/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "MFCDMParent.h"

#include <mfmediaengine.h>
#include <unknwnbase.h>
#include <wtypes.h>

#include "mozilla/Likely.h"
#define INITGUID  // Enable DEFINE_PROPERTYKEY()
#include <prinrval.h>
#include <propkeydef.h>   // For DEFINE_PROPERTYKEY() definition
#include <propvarutil.h>  // For InitPropVariantFrom*()

#include "GMPUtils.h"
#include "MFCDMProxy.h"
#include "MFMediaEngineUtils.h"
#include "RemoteDecodeUtils.h"       // For GetCurrentSandboxingKind()
#include "SpecialSystemDirectory.h"  // For temp dir
#include "WMFUtils.h"
#include "mozilla/Atomics.h"
#include "mozilla/DataMutex.h"
#include "mozilla/EMEUtils.h"
#include "mozilla/IntegerPrintfMacros.h"
#include "mozilla/KeySystemConfig.h"
#include "mozilla/ProfilerMarkers.h"
#include "mozilla/RandomNum.h"
#include "mozilla/StaticMutex.h"
#include "mozilla/StaticPrefs_media.h"
#include "mozilla/WindowsVersion.h"
#include "mozilla/dom/KeySystemNames.h"
#include "mozilla/dom/MediaKeysBinding.h"
#include "mozilla/dom/Promise.h"
#include "mozilla/gfx/gfxVars.h"
#include "mozilla/ipc/UtilityMediaServiceChild.h"
#include "mozilla/ipc/UtilityProcessManager.h"
#include "mozilla/ipc/UtilityProcessParent.h"
#include "nsFmtString.h"
#include "nsTHashMap.h"
#include "nsTextFormatter.h"

#ifdef MOZ_WMF_CDM_LPAC_SANDBOX
#  include "sandboxBroker.h"
#endif

using Microsoft::WRL::ComPtr;
using Microsoft::WRL::MakeAndInitialize;

namespace mozilla {

// See
// https://source.chromium.org/chromium/chromium/src/+/main:media/cdm/win/media_foundation_cdm_util.cc;l=26-40;drc=503535015a7b373cc6185c69c991e01fda5da571
#ifndef EME_CONTENTDECRYPTIONMODULE_ORIGIN_ID
DEFINE_PROPERTYKEY(EME_CONTENTDECRYPTIONMODULE_ORIGIN_ID, 0x1218a3e2, 0xcfb0,
                   0x4c98, 0x90, 0xe5, 0x5f, 0x58, 0x18, 0xd4, 0xb6, 0x7e,
                   PID_FIRST_USABLE);
#endif

#define MFCDM_PARENT_LOG(msg, ...)                                      \
  EME_LOG("MFCDMParent[{}, Id={}]@{}: " msg, fmt::ptr(this), this->mId, \
          __func__, ##__VA_ARGS__)
#define MFCDM_PARENT_SLOG(msg, ...) \
  EME_LOG("MFCDMParent@{}: " msg, __func__, ##__VA_ARGS__)

#define MFCDM_RETURN_IF_FAILED(x)                   \
  do {                                              \
    HRESULT rv = x;                                 \
    if (MOZ_UNLIKELY(FAILED(rv))) {                 \
      MFCDM_PARENT_SLOG("(" #x ") failed, rv={:x}", \
                        static_cast<uint32_t>(rv)); \
      return rv;                                    \
    }                                               \
  } while (false)

#define MFCDM_RETURN_BOOL_IF_FAILED(x)              \
  do {                                              \
    HRESULT rv = x;                                 \
    if (MOZ_UNLIKELY(FAILED(rv))) {                 \
      MFCDM_PARENT_SLOG("(" #x ") failed, rv={:x}", \
                        static_cast<uint32_t>(rv)); \
      return false;                                 \
    }                                               \
  } while (false)

#define MFCDM_REJECT_IF(pred, rv)                                        \
  do {                                                                   \
    if (MOZ_UNLIKELY(pred)) {                                            \
      MFCDM_PARENT_LOG("reject for [" #pred "], rv={:x}", uint32_t(rv)); \
      aResolver(rv);                                                     \
      return IPC_OK();                                                   \
    }                                                                    \
  } while (false)

#define MFCDM_REJECT_IF_FAILED(op, rv)                           \
  do {                                                           \
    HRESULT hr = op;                                             \
    if (MOZ_UNLIKELY(FAILED(hr))) {                              \
      MFCDM_PARENT_LOG("(" #op ") failed(hr={:x}), rv={:x}",     \
                       static_cast<uint32_t>(hr), uint32_t(rv)); \
      aResolver(rv);                                             \
      return IPC_OK();                                           \
    }                                                            \
  } while (false)

MOZ_RUNINIT static StaticDataMutex<
    nsTHashMap<nsStringHashKey, ComPtr<IMFContentDecryptionModuleFactory>>>
    sFactoryMap("sFactoryMap");
constinit static StaticDataMutex<CopyableTArray<MFCDMCapabilitiesIPDL>>
    sCapabilities("sCapabilities");
MOZ_RUNINIT static StaticDataMutex<ComPtr<IUnknown>> sMediaEngineClassFactory(
    "sMediaEngineClassFactory");

#define ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD() \
  mCDMAccessLock.Target().AssertOnCurrentThread();      \
  mCDMAccessLock.NoteOnTarget();

#define ASSERT_CDM_ACCESS_ON_MANAGER_THREAD() \
  mCDMAccessLock.Target().AssertOnCurrentThread();

// Generate a dummy session ID for resolving the new session promise during
// GenerateRequest() when DRM_E_TEE_INVALID_HWDRM_STATE happens.
// An example of the generated session ID is DUMMY_9F656F4D76BE30D4.
static nsString GenerateDummySessionId() {
  nsString sessionId;
  sessionId.AppendLiteral(u"DUMMY_");
  char buf[17];
  uint64_t randomValue = mozilla::RandomUint64OrDie();
  SprintfLiteral(buf, "%016" PRIX64, randomValue);
  sessionId.AppendASCII(buf);
  return sessionId;
}

// RAIIized PROPVARIANT. See
// third_party/libwebrtc/modules/audio_device/win/core_audio_utility_win.h
class AutoPropVar {
 public:
  AutoPropVar() { PropVariantInit(&mVar); }

  ~AutoPropVar() { Reset(); }

  AutoPropVar(const AutoPropVar&) = delete;
  AutoPropVar& operator=(const AutoPropVar&) = delete;
  bool operator==(const AutoPropVar&) const = delete;
  bool operator!=(const AutoPropVar&) const = delete;

  // Returns a pointer to the underlying PROPVARIANT for use as an out param
  // in a function call.
  PROPVARIANT* Receive() {
    MOZ_ASSERT(mVar.vt == VT_EMPTY);
    return &mVar;
  }

  // Clears the instance to prepare it for re-use (e.g., via Receive).
  void Reset() {
    if (mVar.vt != VT_EMPTY) {
      HRESULT hr = PropVariantClear(&mVar);
      MOZ_ASSERT(SUCCEEDED(hr));
      (void)hr;
    }
  }

  const PROPVARIANT& get() const { return mVar; }
  const PROPVARIANT* ptr() const { return &mVar; }

 private:
  PROPVARIANT mVar;
};

static MF_MEDIAKEYS_REQUIREMENT ToMFRequirement(
    const KeySystemConfig::Requirement aRequirement) {
  switch (aRequirement) {
    case KeySystemConfig::Requirement::NotAllowed:
      return MF_MEDIAKEYS_REQUIREMENT_NOT_ALLOWED;
    case KeySystemConfig::Requirement::Optional:
      return MF_MEDIAKEYS_REQUIREMENT_OPTIONAL;
    case KeySystemConfig::Requirement::Required:
      return MF_MEDIAKEYS_REQUIREMENT_REQUIRED;
  }
};

static inline LPCWSTR InitDataTypeToString(const nsAString& aInitDataType) {
  // The strings are defined in https://www.w3.org/TR/eme-initdata-registry/
  if (aInitDataType.EqualsLiteral("webm")) {
    return L"webm";
  } else if (aInitDataType.EqualsLiteral("cenc")) {
    return L"cenc";
  } else if (aInitDataType.EqualsLiteral("keyids")) {
    return L"keyids";
  } else {
    return L"unknown";
  }
}

static bool RequireClearLead(const nsString& aKeySystem) {
  return aKeySystem.EqualsLiteral(kWidevineExperiment2KeySystemName) ||
         aKeySystem.EqualsLiteral(kPlayReadyHardwareClearLeadKeySystemName);
}

bool MFCDMParent::IsClearLead() const { return RequireClearLead(mKeySystem); }

static void BuildCapabilitiesArray(
    const nsTArray<MFCDMMediaCapability>& aCapabilities,
    AutoPropVar& capabilitiesPropOut) {
  PROPVARIANT* capabilitiesArray = (PROPVARIANT*)CoTaskMemAlloc(
      sizeof(PROPVARIANT) * aCapabilities.Length());
  for (size_t idx = 0; idx < aCapabilities.Length(); idx++) {
    ComPtr<IPropertyStore> capabilitiesProperty;
    RETURN_VOID_IF_FAILED(
        PSCreateMemoryPropertyStore(IID_PPV_ARGS(&capabilitiesProperty)));

    AutoPropVar contentType;
    auto* var = contentType.Receive();
    var->vt = VT_BSTR;
    var->bstrVal = SysAllocString(aCapabilities[idx].contentType().get());
    RETURN_VOID_IF_FAILED(
        capabilitiesProperty->SetValue(MF_EME_CONTENTTYPE, contentType.get()));

    AutoPropVar robustness;
    var = robustness.Receive();
    var->vt = VT_BSTR;
    var->bstrVal = SysAllocString(aCapabilities[idx].robustness().get());
    RETURN_VOID_IF_FAILED(
        capabilitiesProperty->SetValue(MF_EME_ROBUSTNESS, robustness.get()));

    capabilitiesArray[idx].vt = VT_UNKNOWN;
    capabilitiesArray[idx].punkVal = capabilitiesProperty.Detach();
  }
  auto* var = capabilitiesPropOut.Receive();
  var->vt = VT_VARIANT | VT_VECTOR;
  var->capropvar.cElems = aCapabilities.Length();
  var->capropvar.pElems = capabilitiesArray;
}

static HRESULT BuildCDMAccessConfig(const MFCDMInitParamsIPDL& aParams,
                                    ComPtr<IPropertyStore>& aConfig) {
  ComPtr<IPropertyStore> mksc;  // EME MediaKeySystemConfiguration
  MFCDM_RETURN_IF_FAILED(PSCreateMemoryPropertyStore(IID_PPV_ARGS(&mksc)));

  // Init type. If we don't set `MF_EME_INITDATATYPES` then we won't be able
  // to create CDM module on Windows 10, which is not documented officially.
  BSTR* initDataTypeArray =
      (BSTR*)CoTaskMemAlloc(sizeof(BSTR) * aParams.initDataTypes().Length());
  for (size_t i = 0; i < aParams.initDataTypes().Length(); i++) {
    initDataTypeArray[i] =
        SysAllocString(InitDataTypeToString(aParams.initDataTypes()[i]));
  }
  AutoPropVar initDataTypes;
  PROPVARIANT* var = initDataTypes.Receive();
  var->vt = VT_VECTOR | VT_BSTR;
  var->cabstr.cElems = static_cast<ULONG>(aParams.initDataTypes().Length());
  var->cabstr.pElems = initDataTypeArray;
  MFCDM_RETURN_IF_FAILED(
      mksc->SetValue(MF_EME_INITDATATYPES, initDataTypes.get()));

  // Audio capabilities
  AutoPropVar audioCapabilities;
  BuildCapabilitiesArray(aParams.audioCapabilities(), audioCapabilities);
  MFCDM_RETURN_IF_FAILED(
      mksc->SetValue(MF_EME_AUDIOCAPABILITIES, audioCapabilities.get()));

  // Video capabilities
  AutoPropVar videoCapabilities;
  BuildCapabilitiesArray(aParams.videoCapabilities(), videoCapabilities);
  MFCDM_RETURN_IF_FAILED(
      mksc->SetValue(MF_EME_VIDEOCAPABILITIES, videoCapabilities.get()));

  // Persist state
  AutoPropVar persistState;
  InitPropVariantFromUInt32(ToMFRequirement(aParams.persistentState()),
                            persistState.Receive());
  MFCDM_RETURN_IF_FAILED(
      mksc->SetValue(MF_EME_PERSISTEDSTATE, persistState.get()));

  // Distintive Id
  AutoPropVar distinctiveID;
  InitPropVariantFromUInt32(ToMFRequirement(aParams.distinctiveID()),
                            distinctiveID.Receive());
  MFCDM_RETURN_IF_FAILED(
      mksc->SetValue(MF_EME_DISTINCTIVEID, distinctiveID.get()));

  aConfig.Swap(mksc);
  return S_OK;
}

// Returns the path of a store that is shared by every CDM of the installation,
// in the process's temporary directory.
static nsresult GetSharedStorePath(const nsACString& aName, nsAString& aPath) {
  nsCOMPtr<nsIFile> dir;
  nsresult rv =
      GetSpecialSystemDirectory(OS_TemporaryDirectory, getter_AddRefs(dir));
  if (NS_SUCCEEDED(rv)) {
    rv = dir->AppendNative(aName);
  }
  if (NS_SUCCEEDED(rv)) {
    rv = dir->Create(nsIFile::DIRECTORY_TYPE, 0700);
    if (rv == NS_ERROR_FILE_ALREADY_EXISTS) {
      rv = NS_OK;
    }
  }
  if (NS_SUCCEEDED(rv)) {
    rv = dir->GetPath(aPath);
  }
  if (NS_FAILED(rv)) {
    MFCDM_PARENT_SLOG("Failed to get the shared store {}, rv={:x}",
                      PromiseFlatCString(aName).get(),
                      static_cast<uint32_t>(rv));
  }
  return rv;
}

static void AppendRandomHex(nsACString& aOut) {
  aOut.AppendPrintf("%016" PRIx64 "%016" PRIx64, RandomUint64OrDie(),
                    RandomUint64OrDie());
}

// Creates a new, uniquely named directory in aParent.
static nsresult CreateUniqueDir(nsIFile* aParent, const nsACString& aPrefix,
                                nsIFile** aDir) {
  nsCOMPtr<nsIFile> dir;
  nsresult rv = aParent->Clone(getter_AddRefs(dir));
  nsAutoCString name(aPrefix);
  AppendRandomHex(name);
  if (NS_SUCCEEDED(rv)) {
    rv = dir->AppendNative(name);
  }
  if (NS_SUCCEEDED(rv)) {
    rv = dir->Create(nsIFile::DIRECTORY_TYPE, 0700);
  }
  if (NS_FAILED(rv)) {
    MFCDM_PARENT_SLOG("Failed to create a directory in {}, rv={:x}",
                      aParent->HumanReadablePath().get(),
                      static_cast<uint32_t>(rv));
    return rv;
  }
  dir.forget(aDir);
  return NS_OK;
}

// Creates a directory for a throwaway store in the profile's throwaway storage,
// which the parent process empties when it starts, or else in the process's
// temporary directory, with a name that lets the parent process find the
// directories of its profile there.
static nsresult CreateThrowawayStoreDir(const nsAString& aStoreRoot,
                                        nsIFile** aDir) {
  MOZ_ASSERT(!aStoreRoot.IsEmpty());
  nsCOMPtr<nsIFile> parent;
  bool isDir = false;
  if (NS_SUCCEEDED(NS_NewLocalFile(aStoreRoot, getter_AddRefs(parent))) &&
      NS_SUCCEEDED(parent->AppendNative(kMFCDMThrowawayDirName)) &&
      NS_SUCCEEDED(parent->IsDirectory(&isDir)) && isDir &&
      NS_SUCCEEDED(CreateUniqueDir(parent, ""_ns, aDir))) {
    return NS_OK;
  }
  MFCDM_PARENT_SLOG(
      "No throwaway storage in the profile, use the temporary "
      "directory");
  nsresult rv =
      GetSpecialSystemDirectory(OS_TemporaryDirectory, getter_AddRefs(parent));
  if (NS_FAILED(rv)) {
    MFCDM_PARENT_SLOG("No temporary directory, rv={:x}",
                      static_cast<uint32_t>(rv));
    return rv;
  }
  return CreateUniqueDir(parent, MFCDMTempStorePrefix(aStoreRoot), aDir);
}

static void RemoveThrowawayStoreDir(nsIFile* aDir) {
  if (NS_FAILED(aDir->Remove(true))) {
    MFCDM_PARENT_SLOG("Failed to remove {}", aDir->HumanReadablePath().get());
  }
}

static HRESULT BuildCDMProperties(const MFCDMStore& aStore,
                                  ComPtr<IPropertyStore>& aProps) {
  MOZ_ASSERT(!aStore.mOriginId.IsEmpty());
  MOZ_ASSERT(!aStore.mPath.IsEmpty());

  ComPtr<IPropertyStore> props;
  MFCDM_RETURN_IF_FAILED(PSCreateMemoryPropertyStore(IID_PPV_ARGS(&props)));

  AutoPropVar origin;
  MFCDM_RETURN_IF_FAILED(
      InitPropVariantFromString(aStore.mOriginId.get(), origin.Receive()));
  MFCDM_RETURN_IF_FAILED(
      props->SetValue(EME_CONTENTDECRYPTIONMODULE_ORIGIN_ID, origin.get()));

  // TODO: support client token?

  AutoPropVar path;
  MFCDM_RETURN_IF_FAILED(
      InitPropVariantFromString(aStore.mPath.get(), path.Receive()));
  MFCDM_RETURN_IF_FAILED(
      props->SetValue(MF_CONTENTDECRYPTIONMODULE_STOREPATH, path.get()));

  aProps.Swap(props);
  return S_OK;
}

static HRESULT CreateContentDecryptionModule(
    ComPtr<IMFContentDecryptionModuleFactory> aFactory,
    const nsString& aKeySystem, const MFCDMInitParamsIPDL& aParams,
    const MFCDMStore& aStore, ComPtr<IMFContentDecryptionModule>& aCDMOut) {
  // Get access object to CDM.
  ComPtr<IPropertyStore> accessConfig;
  RETURN_IF_FAILED(BuildCDMAccessConfig(aParams, accessConfig));

  AutoTArray<IPropertyStore*, 1> configs = {accessConfig.Get()};
  ComPtr<IMFContentDecryptionModuleAccess> cdmAccess;
  RETURN_IF_FAILED(aFactory->CreateContentDecryptionModuleAccess(
      aKeySystem.get(), configs.Elements(), configs.Length(), &cdmAccess));

  // Get CDM.
  ComPtr<IPropertyStore> cdmProps;
  RETURN_IF_FAILED(BuildCDMProperties(aStore, cdmProps));
  ComPtr<IMFContentDecryptionModule> cdm;
  RETURN_IF_FAILED(
      cdmAccess->CreateContentDecryptionModule(cdmProps.Get(), &cdm));
  aCDMOut.Swap(cdm);
  return S_OK;
}

// Wrapper function for IMFContentDecryptionModuleFactory::IsTypeSupported.
static bool IsTypeSupported(
    const ComPtr<IMFContentDecryptionModuleFactory>& aFactory,
    const nsString& aKeySystem, const nsString* aContentType = nullptr) {
  nsString keySystem;
  // Widevine's factory only takes original key system string.
  if (IsWidevineExperimentKeySystemAndSupported(aKeySystem)) {
    keySystem.AppendLiteral(u"com.widevine.alpha");
  }
  // kPlayReadyHardwareClearLeadKeySystemName is our custom key system name,
  // we should use kPlayReadyKeySystemHardware which is the real key system
  // name.
  else if (aKeySystem.EqualsLiteral(kPlayReadyHardwareClearLeadKeySystemName)) {
    keySystem.AppendLiteral(kPlayReadyKeySystemHardware);
  } else {
    keySystem = aKeySystem;
  }
  return aFactory->IsTypeSupported(
      keySystem.get(), aContentType ? aContentType->get() : nullptr);
}

static nsString MapKeySystem(const nsString& aKeySystem) {
  // When website requests HW secure robustness for video by original Widevine
  // key system name, it would be mapped to this key system which is for HWDRM.
  if (IsWidevineKeySystem(aKeySystem)) {
    return nsString(u"com.widevine.alpha.experiment");
  }
  // kPlayReadyHardwareClearLeadKeySystemName is our custom key system name,
  // we should use kPlayReadyKeySystemHardware which is the real key system
  // name.
  if (aKeySystem.EqualsLiteral(kPlayReadyHardwareClearLeadKeySystemName)) {
    return NS_ConvertUTF8toUTF16(kPlayReadyKeySystemHardware);
  }
  return aKeySystem;
}

static bool IsBeingProfiledOrLogEnabled() {
  return MOZ_LOG_TEST(GetEMELog(), LogLevel::Info) ||
         profiler_thread_is_being_profiled_for_markers();
}

// Returns true if this process runs in an AppContainer, whose temporary
// directory belongs to this installation only.
static bool IsInAppContainer() {
  HANDLE token = nullptr;
  if (!::OpenProcessToken(::GetCurrentProcess(), TOKEN_QUERY, &token)) {
    return false;
  }
  DWORD isAppContainer = 0;
  DWORD length = 0;
  const BOOL ok =
      ::GetTokenInformation(token, TokenIsAppContainer, &isAppContainer,
                            sizeof(isAppContainer), &length);
  ::CloseHandle(token);
  return ok && isAppContainer;
}

// Removes the old shared store. Before each site got its own store, every site
// and profile of an installation used this one, so it holds the identity that
// every site saw. Nothing uses it any more.
static void RemoveLegacySharedStore() {
  nsCOMPtr<nsIFile> dir;
  bool exists = false;
  if (NS_FAILED(GetSpecialSystemDirectory(OS_TemporaryDirectory,
                                          getter_AddRefs(dir))) ||
      NS_FAILED(dir->AppendNative("mfcdm"_ns)) ||
      NS_FAILED(dir->Exists(&exists))) {
    MFCDM_PARENT_SLOG("Failed to look for the legacy shared store");
    return;
  }
  if (!exists) {
    return;
  }
  if (NS_FAILED(dir->Remove(true))) {
    MFCDM_PARENT_SLOG("Failed to remove the legacy shared store");
  }
}

/* static */
void MFCDMParent::SetStoreRoot(const char* aPath) {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_ASSERT(!sStoreRoot);
  sStoreRoot = moz_xstrdup(aPath);
  MFCDM_PARENT_SLOG("Set store root={}", aPath);
}

/* static */
void MFCDMParent::SetWidevineL1Path(const char* aPath) {
  nsAutoCString path(aPath);
  path.AppendLiteral("\\Google.Widevine.CDM.dll");
  sWidevineL1Path = CreateBSTRFromConstChar(path.get());
  MFCDM_PARENT_SLOG("Set Widevine L1 dll path={}\n",
                    NS_ConvertUTF16toUTF8(sWidevineL1Path).get());
}

/* static */
already_AddRefed<MFCDMParent> MFCDMParent::GetCDMById(uint64_t aId) {
  StaticMutexAutoLock lock(sRegistryMutex);
  RefPtr<MFCDMParent> cdm = sRegisteredCDMs.Get(aId);
  return cdm.forget();
}

void MFCDMParent::Register() {
  StaticMutexAutoLock lock(sRegistryMutex);
  MOZ_ASSERT(!sRegisteredCDMs.Contains(this->mId));
  sRegisteredCDMs.InsertOrUpdate(this->mId, this);
  MFCDM_PARENT_LOG("Registered!");
}

void MFCDMParent::Unregister() {
  StaticMutexAutoLock lock(sRegistryMutex);
  if (sRegisteredCDMs.Contains(this->mId)) {
    sRegisteredCDMs.Remove(this->mId);
    MFCDM_PARENT_LOG("Unregistered!");
  }
}

MFCDMParent::MFCDMParent(const nsAString& aKeySystem,
                         RemoteMediaManagerParent* aManager,
                         nsISerialEventTarget* aManagerThread)
    : mKeySystem(aKeySystem),
      mManager(aManager),
      mManagerThread(aManagerThread),
      mId(sNextId++),
      mKeyMessageEvents(aManagerThread),
      mKeyChangeEvents(aManagerThread),
      mExpirationEvents(aManagerThread),
      mClosedEvents(aManagerThread),
      mCDMAccessLock("MFCDMParent", mManagerThread) {
  MOZ_ASSERT(IsPlayReadyKeySystemAndSupported(aKeySystem) ||
             IsWidevineExperimentKeySystemAndSupported(aKeySystem) ||
             IsWidevineKeySystem(mKeySystem) ||
             IsWMFClearKeySystemAndSupported(aKeySystem));
  MOZ_ASSERT(aManager);
  MOZ_ASSERT(aManagerThread);
  MOZ_ASSERT(XRE_IsUtilityProcess());
  MOZ_ASSERT(GetCurrentSandboxingKind() ==
             ipc::SandboxingKind::MF_MEDIA_ENGINE_CDM);

  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("MFCDMParent created for %s",
                        NS_ConvertUTF16toUTF8(aKeySystem).get());
    MFCDM_PARENT_LOG("{}", msg.get());
    PROFILER_MARKER_TEXT("MFCDMParent::Ctor", MEDIA_PLAYBACK, {}, msg);
  }
  Register();

  mKeyMessageListener = mKeyMessageEvents.Connect(
      mManagerThread, this, &MFCDMParent::SendOnSessionKeyMessage);
  mKeyChangeListener = mKeyChangeEvents.Connect(
      mManagerThread, this, &MFCDMParent::SendOnSessionKeyStatusesChanged);
  mExpirationListener = mExpirationEvents.Connect(
      mManagerThread, this, &MFCDMParent::SendOnSessionKeyExpiration);
  mClosedListener = mClosedEvents.Connect(mManagerThread, this,
                                          &MFCDMParent::SendOnSessionClosed);

  RETURN_VOID_IF_FAILED(GetOrCreateFactory(mKeySystem, mFactory));
}

void MFCDMParent::OnHardwareContextReset() {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  MFCDM_PARENT_LOG("OnHardwareContextReset");
  // A hardware context change can change the HDCP status, so drop the cached
  // pre-warm result and invalidate any in-flight query (its result predates the
  // change); the next protected activation re-queries HDCP.
  sHDCPSupported.reset();
  sHDCPPrewarmQuery = nullptr;
  ++sHDCPPrewarmGeneration;
  // The engine actor is torn down and recreated by the recovery, so clear the
  // engine-side readiness; the new engine re-establishes it. The CDM-side
  // conditions persist with this surviving actor.
  mReadinessMonitor.ResetEngineConditions();
  // All CDM sessions are in an invalid state after a hardware context reset.
  // Close them so the content process can re-request keys.
  for (auto& iter : mSessions) {
    iter.second->Close(
        dom::MediaKeySessionClosedReason::Hardware_context_reset);
  }
  mSessions.clear();
  if (MFCDMProxy* proxy = GetMFCDMProxy()) {
    proxy->OnHardwareContextReset();
  }
  // The underlying CDM object is invalidated by the hardware reset. Recreate it
  // so the new MFMediaEngineParent can attach to a valid CDM after recovery.
  if (mInitParams.isSome()) {
    HRESULT rv = RecreateCDM();
    if (FAILED(rv)) {
      MFCDM_PARENT_LOG("Failed to recreate CDM after hardware reset, hr={:x}",
                       rv);
    }
  }
}

HRESULT MFCDMParent::RecreateCDM() {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  MOZ_ASSERT(mInitParams.isSome());
  MFCDM_PARENT_LOG("Recreating CDM");

  MutexAutoLock lock(Mutex());
  mCDMAccessLock.NoteExclusiveAccess();
  if (mCDM) {
    auto rv = mCDM->SetPMPHostApp(nullptr);
    if (FAILED(rv)) {
      MFCDM_PARENT_LOG("Failed to clear PMP Host App, rv={:x}", rv);
    }
  }
  mCDMProxy = nullptr;
  mCDM.Reset();
  mPMPHostWrapper.Reset();

  MOZ_ASSERT(mStore.isSome());
  MFCDM_RETURN_IF_FAILED(CreateContentDecryptionModule(
      mFactory, MapKeySystem(mKeySystem), *mInitParams, *mStore, mCDM));
  if (!mCDM) {
    return E_FAIL;
  }
  mCDMProxy = new MFCDMProxy(mCDM.Get(), mId);

  MFCDM_RETURN_IF_FAILED(SetupPMPHostApp());

  return S_OK;
}

HRESULT MFCDMParent::SetupPMPHostApp() {
  if (!IsPlayReadyKeySystemAndSupported(mKeySystem)) {
    return S_OK;
  }
  ComPtr<IMFPMPHost> pmpHost;
  ComPtr<IMFGetService> cdmService;
  MFCDM_RETURN_IF_FAILED(mCDM.As(&cdmService));
  MFCDM_RETURN_IF_FAILED(cdmService->GetService(
      MF_CONTENTDECRYPTIONMODULE_SERVICE, IID_PPV_ARGS(&pmpHost)));
  MFCDM_RETURN_IF_FAILED(
      SUCCEEDED(MakeAndInitialize<MFPMPHostWrapper>(&mPMPHostWrapper, pmpHost))
          ? S_OK
          : E_FAIL);
  MFCDM_RETURN_IF_FAILED(mCDM->SetPMPHostApp(mPMPHostWrapper.Get()));
  MFCDM_PARENT_LOG("Set PMPHostWrapper on CDM!");
  return S_OK;
}

void MFCDMParent::ShutdownCDM() {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  MutexAutoLock lock(Mutex());
  mCDMAccessLock.NoteExclusiveAccess();
  if (!mCDM) {
    return;
  }
  auto rv = mCDM->SetPMPHostApp(nullptr);
  if (FAILED(rv)) {
    MFCDM_PARENT_LOG("Failed to clear PMP Host App, rv={:x}", rv);
  }
  if (mCDMProxy) {
    mCDMProxy->Shutdown();
    mCDMProxy = nullptr;
  }
  SHUTDOWN_IF_POSSIBLE(mCDM);
  mCDM = nullptr;
  MFCDM_PARENT_LOG("Shutdown CDM completed");
}

void MFCDMParent::ActorDestroy(ActorDestroyReason aWhy) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  PROFILER_MARKER_UNTYPED("MFCDMParent::ActorDestroy", MEDIA_PLAYBACK);
  mKeyMessageEvents.DisconnectAll();
  mKeyChangeEvents.DisconnectAll();
  mExpirationEvents.DisconnectAll();
  mClosedEvents.DisconnectAll();
  mKeyMessageListener.DisconnectIfExists();
  mKeyChangeListener.DisconnectIfExists();
  mExpirationListener.DisconnectIfExists();
  mClosedListener.DisconnectIfExists();
  if (mPMPHostWrapper) {
    mPMPHostWrapper->Shutdown();
    mPMPHostWrapper = nullptr;
  }
  ShutdownCDM();
  mFactory = nullptr;
  for (auto& iter : mSessions) {
    iter.second->Close(dom::MediaKeySessionClosedReason::Closed_by_application);
  }
  mSessions.clear();
  // Remove this CDM's throwaway store as soon as it closes. That works when
  // the CDM has released its files, but PlayReady keeps its store file open
  // until the CDM process exits, so whatever stays is removed when the GMP
  // service next starts.
  if (mThrowawayStoreDir) {
    RemoveThrowawayStoreDir(mThrowawayStoreDir);
    mThrowawayStoreDir = nullptr;
  }
  Unregister();
}

MFCDMParent::~MFCDMParent() {
  MFCDM_PARENT_LOG("MFCDMParent detroyed");
  Unregister();
}

/* static */
LPCWSTR MFCDMParent::GetCDMLibraryName(const nsString& aKeySystem) {
  if (IsWMFClearKeySystemAndSupported(aKeySystem) ||
      StaticPrefs::media_eme_wmf_use_mock_cdm_for_external_cdms()) {
    return L"wmfclearkey.dll";
  }
  // PlayReady is a built-in CDM on Windows, no need to load external library.
  if (IsPlayReadyKeySystemAndSupported(aKeySystem)) {
    return L"";
  }
  if (IsWidevineExperimentKeySystemAndSupported(aKeySystem) ||
      IsWidevineKeySystem(aKeySystem)) {
    return sWidevineL1Path ? sWidevineL1Path : L"L1-not-found";
  }
  return L"Unknown";
}

/* static */
void MFCDMParent::Shutdown() {
  {
    auto factoryMap = sFactoryMap.Lock();
    factoryMap->Clear();
  }
  {
    auto capabilities = sCapabilities.Lock();
    capabilities->Clear();
  }
  {
    auto mediaEngineClassFactory = sMediaEngineClassFactory.Lock();
    mediaEngineClassFactory->Reset();
  }
}

/* static */
HRESULT MFCDMParent::GetOrCreateFactory(
    const nsString& aKeySystem,
    ComPtr<IMFContentDecryptionModuleFactory>& aFactoryOut) {
  auto factoryMap = sFactoryMap.Lock();
  auto rv = factoryMap->MaybeGet(aKeySystem);
  if (!rv) {
    MFCDM_PARENT_SLOG("No factory {}, creating...",
                      NS_ConvertUTF16toUTF8(aKeySystem).get());
    ComPtr<IMFContentDecryptionModuleFactory> factory;
    MFCDM_RETURN_IF_FAILED(LoadFactory(aKeySystem, factory));
    factoryMap->InsertOrUpdate(aKeySystem, factory);
    aFactoryOut.Swap(factory);
  } else {
    aFactoryOut = *rv;
  }
  return S_OK;
}

/* static */
HRESULT MFCDMParent::LoadFactory(
    const nsString& aKeySystem,
    ComPtr<IMFContentDecryptionModuleFactory>& aFactoryOut) {
  LPCWSTR libraryName = GetCDMLibraryName(aKeySystem);
  const bool loadFromPlatform = wcslen(libraryName) == 0;
  MFCDM_PARENT_SLOG("Load factory for {} (libraryName={})",
                    NS_ConvertUTF16toUTF8(aKeySystem).get(),
                    NS_ConvertUTF16toUTF8(libraryName).get());

  MFCDM_PARENT_SLOG("Create factory for {}",
                    NS_ConvertUTF16toUTF8(aKeySystem).get());
  ComPtr<IMFContentDecryptionModuleFactory> cdmFactory;
  if (loadFromPlatform) {
    ComPtr<IMFMediaEngineClassFactory4> clsFactory;
    {
      auto mediaEngineClassFactory = sMediaEngineClassFactory.Lock();
      if (!*mediaEngineClassFactory) {
        MFCDM_RETURN_IF_FAILED(CoCreateInstance(
            CLSID_MFMediaEngineClassFactory, nullptr, CLSCTX_INPROC_SERVER,
            IID_PPV_ARGS(&*mediaEngineClassFactory)));
      }
      MFCDM_RETURN_IF_FAILED((*mediaEngineClassFactory).As(&clsFactory));
    }
    MFCDM_RETURN_IF_FAILED(clsFactory->CreateContentDecryptionModuleFactory(
        MapKeySystem(aKeySystem).get(), IID_PPV_ARGS(&cdmFactory)));
    if (MOZ_UNLIKELY(!cdmFactory)) {
      if (IsBeingProfiledOrLogEnabled()) {
        nsPrintfCString msg(
            "CreateContentDecryptionModuleFactory succeeded, but still no "
            "factory?!");
        MFCDM_PARENT_SLOG("{}", msg.get());
        PROFILER_MARKER_TEXT("MFCDMParent::LoadFactoryFailed", MEDIA_PLAYBACK,
                             {}, msg);
      }
      return E_UNEXPECTED;
    }
    aFactoryOut.Swap(cdmFactory);
    MFCDM_PARENT_SLOG("Created factory for {} from platform!",
                      NS_ConvertUTF16toUTF8(aKeySystem).get());
    return S_OK;
  }

  // The following path is used for testing, loading a clearkey lib. Widevine
  // support will be soon removed.
  HMODULE handle = LoadLibraryW(libraryName);
  if (!handle) {
    MFCDM_PARENT_SLOG("Failed to load library {}! (error={:x})",
                      NS_ConvertUTF16toUTF8(libraryName).get(), GetLastError());
    return E_FAIL;
  }
  MFCDM_PARENT_SLOG("Loaded external library '{}'",
                    NS_ConvertUTF16toUTF8(libraryName).get());

  using DllGetActivationFactoryFunc =
      HRESULT(WINAPI*)(_In_ HSTRING, _COM_Outptr_ IActivationFactory**);
  DllGetActivationFactoryFunc pDllGetActivationFactory =
      (DllGetActivationFactoryFunc)GetProcAddress(handle,
                                                  "DllGetActivationFactory");
  if (!pDllGetActivationFactory) {
    MFCDM_PARENT_SLOG("Failed to get activation function!");
    return E_FAIL;
  }

  // The follow classID format is what Widevine's DLL expects
  // "<key_system>.ContentDecryptionModuleFactory". In addition, when querying
  // factory, need to use original Widevine key system name.
  nsString stringId;
  if (StaticPrefs::media_eme_wmf_use_mock_cdm_for_external_cdms() ||
      IsWMFClearKeySystemAndSupported(aKeySystem)) {
    stringId.AppendLiteral("org.w3.clearkey");
  } else if (IsWidevineExperimentKeySystemAndSupported(aKeySystem) ||
             IsWidevineKeySystem(aKeySystem)) {
    // Widevine's DLL expects "<key_system>.ContentDecryptionModuleFactory" for
    // the class Id.
    stringId.AppendLiteral("com.widevine.alpha.ContentDecryptionModuleFactory");
  }
  MFCDM_PARENT_SLOG("Query factory by classId '{}'",
                    NS_ConvertUTF16toUTF8(stringId).get());
  ScopedHString classId(stringId);
  ComPtr<IActivationFactory> pFactory = NULL;
  MFCDM_RETURN_IF_FAILED(
      pDllGetActivationFactory(classId.Get(), pFactory.GetAddressOf()));

  ComPtr<IInspectable> pInspectable;
  MFCDM_RETURN_IF_FAILED(pFactory->ActivateInstance(&pInspectable));
  MFCDM_RETURN_IF_FAILED(pInspectable.As(&cdmFactory));
  {
    auto mediaEngineClassFactory = sMediaEngineClassFactory.Lock();
    if (!*mediaEngineClassFactory) {
      *mediaEngineClassFactory = pInspectable;
    }
  }
  aFactoryOut.Swap(cdmFactory);
  MFCDM_PARENT_SLOG("Created factory for {} from external library!",
                    NS_ConvertUTF16toUTF8(aKeySystem).get());
  return S_OK;
}

static nsString GetRobustnessStringForKeySystem(const nsString& aKeySystem,
                                                const bool aIsHWSecure,
                                                const bool aIsVideo = true) {
  if (IsPlayReadyKeySystemAndSupported(aKeySystem)) {
    // Audio doesn't support SL3000.
    return aIsHWSecure && aIsVideo ? nsString(u"3000") : nsString(u"2000");
  }
  if (IsWidevineExperimentKeySystemAndSupported(aKeySystem)) {
    return aIsHWSecure ? nsString(u"HW_SECURE_ALL")
                       : nsString(u"SW_SECURE_DECODE");
  }
  return nsString(u"");
}

// Use IMFContentDecryptionModuleFactory::IsTypeSupported() to get DRM
// capabilities. The query string is based on following, they are pretty much
// equivalent.
// https://learn.microsoft.com/en-us/uwp/api/windows.media.protection.protectioncapabilities.istypesupported?view=winrt-22621
// https://learn.microsoft.com/en-us/windows/win32/api/mfmediaengine/nf-mfmediaengine-imfextendeddrmtypesupport-istypesupportedex
static bool FactorySupports(
    ComPtr<IMFContentDecryptionModuleFactory>& aFactory,
    ComPtr<IMFExtendedDRMTypeSupport>& aExtendedDrmTypeSupport,
    const nsString& aKeySystem, const nsCString& aVideoCodec,
    const nsCString& aAudioCodec = nsCString(""),
    const nsString& aAdditionalFeatures = nsString(u""),
    bool aIsHWSecure = false) {
  // Create query string, MP4 is the only container supported.
  nsString contentType(u"video/mp4;codecs=\"");
  MOZ_ASSERT(!aVideoCodec.IsEmpty());
  contentType.AppendASCII(aVideoCodec);
  if (!aAudioCodec.IsEmpty()) {
    contentType.AppendLiteral(u",");
    contentType.AppendASCII(aAudioCodec);
  }
  contentType.AppendLiteral(u"\";features=\"");
  if (IsWidevineExperimentKeySystemAndSupported(aKeySystem) ||
      IsWidevineKeySystem(aKeySystem)) {
    // This decoder subsystem settings are only required by Wivevine.
    contentType.AppendLiteral(
        u"decode-bpc=8,"
        "decode-res-x=1920,decode-res-y=1080,"
        "decode-bitrate=10000000,decode-fps=30,");
    // `encryption-robustness` is for Widevine only.
    if (aIsHWSecure) {
      contentType.AppendLiteral(u"encryption-robustness=HW_SECURE_ALL,");
    } else {
      contentType.AppendLiteral(u"encryption-robustness=SW_SECURE_DECODE,");
    }
  }
  if (!aAdditionalFeatures.IsEmpty()) {
    contentType.Append(aAdditionalFeatures);
  }
  contentType.AppendLiteral(u"\"");
  // End of the query string

  // PlayReady doesn't implement IsTypeSupported properly, so it requires us to
  // use another way to check the capabilities.
  if (IsPlayReadyKeySystemAndSupported(aKeySystem)) {
    MOZ_ASSERT(aExtendedDrmTypeSupport);
    BSTR keySystem = aIsHWSecure
                         ? CreateBSTRFromConstChar(kPlayReadyKeySystemHardware)
                         : CreateBSTRFromConstChar(kPlayReadyKeySystemName);
    MF_MEDIA_ENGINE_CANPLAY canPlay;
    aExtendedDrmTypeSupport->IsTypeSupportedEx(
        SysAllocString(contentType.get()), keySystem, &canPlay);
    bool support =
        canPlay !=
        MF_MEDIA_ENGINE_CANPLAY::MF_MEDIA_ENGINE_CANPLAY_NOT_SUPPORTED;
    MFCDM_PARENT_SLOG(
        "IsTypeSupportedEx={}, canPlay={} (key-system={}, content-type={})",
        support, static_cast<int>(canPlay),
        NS_ConvertUTF16toUTF8(keySystem).get(),
        NS_ConvertUTF16toUTF8(contentType).get());
    if (aIsHWSecure && support) {
      // For HWDRM, `IsTypeSupportedEx` might still return the wrong answer on
      // certain devices, so we need to create a dummy CDM to see if the HWDRM
      // is really usable or not.
      nsTArray<nsString> dummyInitDataType{nsString(u"cenc"),
                                           nsString(u"keyids")};
      nsString mimeType(u"video/mp4;codecs=\"");
      mimeType.AppendASCII(aVideoCodec);
      MFCDMMediaCapability dummyVideoCapability{
          mimeType,
          {CryptoScheme::None},  // No specific scheme
          nsString(u"3000")};
      MFCDMInitParamsIPDL dummyParam{
          ""_ns /* node ID */,
          MFCDMStoreType::Throwaway,
          dummyInitDataType,
          KeySystemConfig::Requirement::Required /* distinctiveID */,
          KeySystemConfig::Requirement::Required /* persistent */,
          {} /* audio capabilities */,
          {dummyVideoCapability} /* video capabilities */,
      };
      // The probe never sends a message to a site, so its identity cannot be
      // seen by one. Sharing its store avoids provisioning for every probe.
      MFCDMStore dummyStore{nsString(u"dummy"), u""_ns};
      nsresult rv = GetSharedStorePath("mfcdm-probe"_ns, dummyStore.mPath);
      ComPtr<IMFContentDecryptionModule> dummyCDM = nullptr;
      if (NS_FAILED(rv) ||
          FAILED(CreateContentDecryptionModule(
              aFactory, MapKeySystem(aKeySystem), dummyParam, dummyStore,
              dummyCDM)) ||
          !dummyCDM) {
        if (IsBeingProfiledOrLogEnabled()) {
          nsPrintfCString msg(
              "HWDRM actually not supported (key-system=%ls, content-type=%s)",
              keySystem, NS_ConvertUTF16toUTF8(contentType).get());
          PROFILER_MARKER_TEXT("MFCDMParent::FailedToUseHWDRM", MEDIA_PLAYBACK,
                               {}, msg);
          MFCDM_PARENT_SLOG("{}", msg.get());
        }
        support = false;
      }
      MFCDM_PARENT_SLOG(
          "After HWDRM creation check, support={} (key-system={}, "
          "content-type={})",
          support, NS_ConvertUTF16toUTF8(keySystem).get(),
          NS_ConvertUTF16toUTF8(contentType).get());
      if (dummyCDM) {
        SHUTDOWN_IF_POSSIBLE(dummyCDM);
      }
    }
    return support;
  }

  // Checking capabilies from CDM's IsTypeSupported. Widevine implements this
  // method well.
  bool support = IsTypeSupported(aFactory, aKeySystem, &contentType);
  MFCDM_PARENT_SLOG("IsTypeSupport={} (key-system={}, content-type={})",
                    support, NS_ConvertUTF16toUTF8(aKeySystem).get(),
                    NS_ConvertUTF16toUTF8(contentType).get());
  return support;
}

static MF_MEDIA_ENGINE_CANPLAY RunHDCPSupportCheck(
    const nsString& aKeySystem, const dom::HDCPVersion& aMinHdcpVersion) {
  const auto getHDCPPolicyValue = [](const dom::HDCPVersion& aMinHdcpVersion) {
    // The HDCP value follows the feature value in
    // https://docs.microsoft.com/en-us/uwp/api/windows.media.protection.protectioncapabilities.istypesupported?view=winrt-19041
    // - 1 (on without HDCP 2.2 Type 1 restriction)
    // - 2 (on with HDCP 2.2 Type 1 restriction)
    return (aMinHdcpVersion == dom::HDCPVersion::_2_2 ||
            aMinHdcpVersion == dom::HDCPVersion::_2_3)
               ? 2
               : 1;
  };

  // HDCP is indenpendent with codec usage, so we just use H264 in mp4.
  const char16_t* kFmt = u"video/mp4;codecs=\"avc1\";features=\"hdcp=%d\"";
  nsAutoString contentType;
  nsTextFormatter::ssprintf(contentType, kFmt,
                            getHDCPPolicyValue(aMinHdcpVersion));
  MOZ_ASSERT(!contentType.IsEmpty());
  ComPtr<IMFExtendedDRMTypeSupport> spDrmTypeSupport;
  auto mediaEngineClassFactory = sMediaEngineClassFactory.Lock();
  if (!*mediaEngineClassFactory ||
      FAILED((*mediaEngineClassFactory).As(&spDrmTypeSupport))) {
    MFCDM_PARENT_SLOG("Failed to get IMFExtendedDRMTypeSupport!");
    return MF_MEDIA_ENGINE_CANPLAY_NOT_SUPPORTED;
  }

  // Remove clearlead postfix if needed.
  nsCString keySystemWithoutPostfix =
      NS_ConvertUTF16toUTF8(MapKeySystem(aKeySystem));
  BSTR keySystem = CreateBSTRFromConstChar(keySystemWithoutPostfix.get());
  MF_MEDIA_ENGINE_CANPLAY canPlay;
  spDrmTypeSupport->IsTypeSupportedEx(SysAllocString(contentType.get()),
                                      keySystem, &canPlay);
  MFCDM_PARENT_SLOG(
      "IsTypeSupportedEx for HDCP, canplay={} (key-system={}, "
      "content-type={})",
      static_cast<int32_t>(canPlay), NS_ConvertUTF16toUTF8(keySystem).get(),
      NS_ConvertUTF16toUTF8(contentType).get());
  return canPlay;
}

// Only one HDCP check should run at a time; otherwise, the request response
// may become invalid.
StaticMutex sHDCPMutex;

static nsresult IsHDCPVersionSupported(const nsString& aKeySystem,
                                       const dom::HDCPVersion& aMinHdcpVersion,
                                       nsISerialEventTarget* aManagerThread) {
  MOZ_ASSERT(!aManagerThread->IsOnCurrentThread(),
             "Should not block the manager thread!");

  StaticMutexAutoLock lock(sHDCPMutex);
  // https://learn.microsoft.com/en-us/windows/win32/api/mfmediaengine/nf-mfmediaengine-imfextendeddrmtypesupport-istypesupportedex/
  // HDCP query may initially return Maybe. It resolves to Probably or
  // NotSupported within ~10s, where 10s is the maximum timeout (worst-case)
  // rather than a common value. Microsoft recommends a minimum retry interval
  // of 500ms.
  constexpr auto kPollIntervalMs = 500;
  constexpr auto kMaxWaitSec = 10;
  const TimeStamp start = TimeStamp::Now();
  while ((TimeStamp::Now() - start) < TimeDuration::FromSeconds(kMaxWaitSec)) {
    MF_MEDIA_ENGINE_CANPLAY canplay =
        RunHDCPSupportCheck(aKeySystem, aMinHdcpVersion);
    if (canplay != MF_MEDIA_ENGINE_CANPLAY_MAYBE) {
      return canplay == MF_MEDIA_ENGINE_CANPLAY_PROBABLY
                 ? NS_OK
                 : NS_ERROR_DOM_MEDIA_CDM_HDCP_NOT_SUPPORT;
    }
    MFCDM_PARENT_SLOG("HDCP support is MAYBE, waiting to check it again...");
    PR_Sleep(PR_MillisecondsToInterval(kPollIntervalMs));
  }
  return NS_ERROR_DOM_MEDIA_CDM_HDCP_NOT_SUPPORT;
}

static bool IsKeySystemHWSecure(
    const nsAString& aKeySystem,
    const nsTArray<MFCDMMediaCapability>& aCapabilities) {
  if (IsPlayReadyKeySystemAndSupported(aKeySystem)) {
    if (aKeySystem.EqualsLiteral(kPlayReadyKeySystemHardware) ||
        aKeySystem.EqualsLiteral(kPlayReadyHardwareClearLeadKeySystemName)) {
      return true;
    }
    for (const auto& capabilities : aCapabilities) {
      if (capabilities.robustness().EqualsLiteral("3000")) {
        return true;
      }
    }
  }
  if (IsWidevineExperimentKeySystemAndSupported(aKeySystem) ||
      IsWidevineKeySystem(aKeySystem)) {
    // We only support Widevine HWDRM.
    return true;
  }
  return false;
}

/* static */
RefPtr<MFCDMParent::CapabilitiesPromise>
MFCDMParent::GetAllKeySystemsCapabilities() {
  MOZ_ASSERT(NS_IsMainThread());
  nsCOMPtr<nsISerialEventTarget> backgroundTaskQueue;
  if (NS_FAILED(NS_CreateBackgroundTaskQueue(
          __func__, getter_AddRefs(backgroundTaskQueue)))) {
    MFCDM_PARENT_SLOG(
        "Failed to create task queue for all key systems capabilities!");
    return CapabilitiesPromise::CreateAndReject(NS_ERROR_DOM_MEDIA_FATAL_ERR,
                                                __func__);
  }

  RefPtr<CapabilitiesPromise::Private> p =
      new CapabilitiesPromise::Private(__func__);
  (void)backgroundTaskQueue->Dispatch(NS_NewRunnableFunction(__func__, [p] {
    MFCDM_PARENT_SLOG("GetAllKeySystemsCapabilities");
    enum SecureLevel : bool {
      Software = false,
      Hardware = true,
    };
    const nsTArray<std::pair<nsString, SecureLevel>> kKeySystems{
        std::pair<nsString, SecureLevel>(
            NS_ConvertUTF8toUTF16(kPlayReadyKeySystemName),
            SecureLevel::Software),
        std::pair<nsString, SecureLevel>(
            NS_ConvertUTF8toUTF16(kPlayReadyKeySystemHardware),
            SecureLevel::Hardware),
        std::pair<nsString, SecureLevel>(
            NS_ConvertUTF8toUTF16(kPlayReadyHardwareClearLeadKeySystemName),
            SecureLevel::Hardware),
        std::pair<nsString, SecureLevel>(
            NS_ConvertUTF8toUTF16(kWidevineExperimentKeySystemName),
            SecureLevel::Hardware),
        std::pair<nsString, SecureLevel>(
            NS_ConvertUTF8toUTF16(kWidevineExperiment2KeySystemName),
            SecureLevel::Hardware),
    };

    CopyableTArray<MFCDMCapabilitiesIPDL> capabilitiesArr;
    for (const auto& keySystem : kKeySystems) {
      // Only check the capabilites if the relative prefs for the key system
      // are ON.
      if (IsPlayReadyKeySystemAndSupported(keySystem.first) ||
          IsWidevineExperimentKeySystemAndSupported(keySystem.first)) {
        MFCDMCapabilitiesIPDL* c = capabilitiesArr.AppendElement();
        CapabilitesFlagSet flags;
        if (keySystem.second == SecureLevel::Hardware) {
          flags += CapabilitesFlag::HarewareDecryption;
        }
        if (RequireClearLead(keySystem.first)) {
          flags += CapabilitesFlag::NeedClearLeadCheck;
        }
        GetCapabilities(keySystem.first, flags, nullptr, *c);
      }
    }

    p->Resolve(std::move(capabilitiesArr), __func__);
  }));
  return p;
}

/* static */
void MFCDMParent::GetCapabilities(const nsString& aKeySystem,
                                  const CapabilitesFlagSet& aFlags,
                                  IMFContentDecryptionModuleFactory* aFactory,
                                  MFCDMCapabilitiesIPDL& aCapabilitiesOut) {
  aCapabilitiesOut.keySystem() = aKeySystem;
  // WMF CDMs usually require these. See
  // https://source.chromium.org/chromium/chromium/src/+/main:media/cdm/win/media_foundation_cdm_factory.cc;l=69-73;drc=b3ca5c09fa0aa07b7f9921501f75e43d80f3ba48
  aCapabilitiesOut.persistentState() = KeySystemConfig::Requirement::Required;
  aCapabilitiesOut.distinctiveID() = KeySystemConfig::Requirement::Required;

  const bool isHardwareDecryption =
      aFlags.contains(CapabilitesFlag::HarewareDecryption);
  aCapabilitiesOut.isHardwareDecryption() = isHardwareDecryption;
  // Return empty capabilites for SWDRM on Windows 10 because it has the process
  // leaking problem.
  if (!IsWin11OrLater() && !isHardwareDecryption) {
    return;
  }

  // HWDRM is blocked by gfx downloadable blocklist. Skip the check when using
  // the mock CDM for testing, since the blocklist doesn't apply there.
  if (isHardwareDecryption && gfx::gfxVars::IsInitialized() &&
      !gfx::gfxVars::UseWMFHWDWM() &&
      !StaticPrefs::media_eme_wmf_use_mock_cdm_for_external_cdms()) {
    MFCDM_PARENT_SLOG("Block HWDRM for {}",
                      NS_ConvertUTF16toUTF8(aKeySystem).get());
    return;
  }

  // MFCDM requires persistent storage, and can't use in-memory storage, it
  // can't be used in private browsing.
  if (aFlags.contains(CapabilitesFlag::IsPrivateBrowsing)) {
    return;
  }

  auto capabilitiesUnlocked = sCapabilities.Lock();
  for (auto& capabilities : *capabilitiesUnlocked) {
    if (capabilities.keySystem().Equals(aKeySystem) &&
        capabilities.isHardwareDecryption() == isHardwareDecryption) {
      MFCDM_PARENT_SLOG(
          "Return cached capabilities for {} (hardwareDecryption={})",
          NS_ConvertUTF16toUTF8(aKeySystem).get(), isHardwareDecryption);
      aCapabilitiesOut = capabilities;
      return;
    }
  }

  MFCDM_PARENT_SLOG(
      "Query capabilities for {} from the factory (hardwareDecryption={})",
      NS_ConvertUTF16toUTF8(aKeySystem).get(), isHardwareDecryption);

  ComPtr<IMFContentDecryptionModuleFactory> factory = aFactory;
  if (!factory) {
    RETURN_VOID_IF_FAILED(GetOrCreateFactory(aKeySystem, factory));
  }

  ComPtr<IMFExtendedDRMTypeSupport> spDrmTypeSupport;
  auto mediaEngineClassFactory = sMediaEngineClassFactory.Lock();
  if (!*mediaEngineClassFactory ||
      FAILED((*mediaEngineClassFactory).As(&spDrmTypeSupport))) {
    MFCDM_PARENT_SLOG("Failed to get IMFExtendedDRMTypeSupport!");
    return;
  }

  // Widevine requires codec type to be four CC, PlayReady is fine with both.
  static auto convertCodecToFourCC =
      [](const KeySystemConfig::EMECodecString& aCodec) {
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_H264)) {
          return "avc1"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_VP8)) {
          return "vp80"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_VP9)) {
          return "vp09"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_HEVC)) {
          return "hev1"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_AV1)) {
          return "av01"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_AAC)) {
          return "mp4a"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_OPUS)) {
          return "Opus"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_VORBIS)) {
          return "vrbs"_ns;
        }
        if (aCodec.Equals(KeySystemConfig::EME_CODEC_FLAC)) {
          return "fLaC"_ns;
        }
        MOZ_ASSERT_UNREACHABLE("Unsupported codec");
        return "none"_ns;
      };

  static nsTArray<KeySystemConfig::EMECodecString> kVideoCodecs(
      {KeySystemConfig::EME_CODEC_H264, KeySystemConfig::EME_CODEC_VP8,
       KeySystemConfig::EME_CODEC_VP9, KeySystemConfig::EME_CODEC_HEVC,
       KeySystemConfig::EME_CODEC_AV1});

  // Collect schemes supported by all video codecs.
  static nsTArray<CryptoScheme> kSchemes({
      CryptoScheme::Cenc,
      CryptoScheme::Cbcs,
  });

  // Remember supported video codecs, which will be used when collecting audio
  // codec support.
  nsTArray<KeySystemConfig::EMECodecString> supportedVideoCodecs;

  if (aFlags.contains(CapabilitesFlag::NeedClearLeadCheck)) {
    for (const auto& codec : kVideoCodecs) {
      if (codec == KeySystemConfig::EME_CODEC_HEVC &&
          !StaticPrefs::media_hevc_enabled()) {
        continue;
      }
      CryptoSchemeSet supportedScheme;
      for (const auto& scheme : kSchemes) {
        nsAutoString additionalFeature(u"encryption-type=");
        // If we don't specify 'encryption-iv-size', it would use 8 bytes IV as
        // default [1]. If it's not supported, then we will try 16 bytes later.
        // Since PlayReady 4.0 [2], 8 and 16 bytes IV are both supported. But
        // We're not sure if Widevine supports both or not.
        // [1]
        // https://learn.microsoft.com/en-us/windows/win32/api/mfmediaengine/nf-mfmediaengine-imfextendeddrmtypesupport-istypesupportedex
        // [2]
        // https://learn.microsoft.com/en-us/playready/packaging/content-encryption-modes#initialization-vectors-ivs
        if (scheme == CryptoScheme::Cenc) {
          additionalFeature.AppendLiteral(u"cenc-clearlead,");
        } else {
          additionalFeature.AppendLiteral(u"cbcs-clearlead,");
        }
        bool rv = FactorySupports(factory, spDrmTypeSupport, aKeySystem,
                                  convertCodecToFourCC(codec), nsCString(""),
                                  additionalFeature, isHardwareDecryption);
        MFCDM_PARENT_SLOG("clearlead {} IV 8 bytes {} {}",
                          EnumValueToString(scheme), codec.get(),
                          rv ? "supported" : "not supported");
        if (rv) {
          supportedScheme += scheme;
          continue;
        }
        // Try 16 bytes IV.
        additionalFeature.AppendLiteral(u"encryption-iv-size=16,");
        rv = FactorySupports(factory, spDrmTypeSupport, aKeySystem,
                             convertCodecToFourCC(codec), nsCString(""),
                             additionalFeature, isHardwareDecryption);
        MFCDM_PARENT_SLOG("clearlead {} IV 16 bytes {} {}",
                          EnumValueToString(scheme), codec.get(),
                          rv ? "supported" : "not supported");

        if (rv) {
          supportedScheme += scheme;
          continue;
        }
      }
      // Add a capability if supported scheme exists
      if (!supportedScheme.isEmpty()) {
        MFCDMMediaCapability* c =
            aCapabilitiesOut.videoCapabilities().AppendElement();
        c->contentType() = NS_ConvertUTF8toUTF16(codec);
        c->robustness() =
            GetRobustnessStringForKeySystem(aKeySystem, isHardwareDecryption);
        if (supportedScheme.contains(CryptoScheme::Cenc)) {
          c->encryptionSchemes().AppendElement(CryptoScheme::Cenc);
          MFCDM_PARENT_SLOG("{}: +video:{} (cenc)", __func__, codec.get());
        }
        if (supportedScheme.contains(CryptoScheme::Cbcs)) {
          c->encryptionSchemes().AppendElement(CryptoScheme::Cbcs);
          MFCDM_PARENT_SLOG("{}: +video:{} (cbcs)", __func__, codec.get());
        }
        supportedVideoCodecs.AppendElement(codec);
      }
    }
  } else {
    // Non clearlead situation for video codecs
    for (const auto& codec : kVideoCodecs) {
      if (codec == KeySystemConfig::EME_CODEC_HEVC &&
          !StaticPrefs::media_hevc_enabled()) {
        continue;
      }
      if (FactorySupports(factory, spDrmTypeSupport, aKeySystem,
                          convertCodecToFourCC(codec),
                          KeySystemConfig::EMECodecString(""), nsString(u""),
                          isHardwareDecryption)) {
        MFCDMMediaCapability* c =
            aCapabilitiesOut.videoCapabilities().AppendElement();
        c->contentType() = NS_ConvertUTF8toUTF16(codec);
        c->robustness() =
            GetRobustnessStringForKeySystem(aKeySystem, isHardwareDecryption);
        // 'If value is unspecified, default value of "cenc" is used.' See
        // https://learn.microsoft.com/en-us/windows/win32/api/mfmediaengine/nf-mfmediaengine-imfextendeddrmtypesupport-istypesupportedex
        c->encryptionSchemes().AppendElement(CryptoScheme::Cenc);
        MFCDM_PARENT_SLOG("{}: +video:{} (cenc)", __func__, codec.get());
        // Check cbcs scheme support
        if (FactorySupports(
                factory, spDrmTypeSupport, aKeySystem,
                convertCodecToFourCC(codec),
                KeySystemConfig::EMECodecString(""),
                nsString(u"encryption-type=cbcs,encryption-iv-size=16,"),
                isHardwareDecryption)) {
          c->encryptionSchemes().AppendElement(CryptoScheme::Cbcs);
          MFCDM_PARENT_SLOG("{}: +video:{} (cbcs)", __func__, codec.get());
        }
        supportedVideoCodecs.AppendElement(codec);
      }
    }
  }

  if (supportedVideoCodecs.IsEmpty()) {
    // Return a capabilities with no codec supported.
    return;
  }

  static nsTArray<KeySystemConfig::EMECodecString> kAudioCodecs({
      KeySystemConfig::EME_CODEC_AAC,
      KeySystemConfig::EME_CODEC_FLAC,
      KeySystemConfig::EME_CODEC_OPUS,
      KeySystemConfig::EME_CODEC_VORBIS,
  });
  for (const auto& codec : kAudioCodecs) {
    // Hardware decryption is usually only used for video, so we can just check
    // the software capabilities for audio in order to save some time. As the
    // media foundation would create a new D3D device everytime when we check
    // hardware decryption, which takes way longer time.
    if (FactorySupports(factory, spDrmTypeSupport, aKeySystem,
                        convertCodecToFourCC(supportedVideoCodecs[0]),
                        convertCodecToFourCC(codec), nsString(u""),
                        false /* aIsHWSecure */)) {
      MFCDMMediaCapability* c =
          aCapabilitiesOut.audioCapabilities().AppendElement();
      c->contentType() = NS_ConvertUTF8toUTF16(codec);
      c->robustness() = GetRobustnessStringForKeySystem(
          aKeySystem, false /* aIsHWSecure */, false /* isVideo */);
      c->encryptionSchemes().AppendElement(CryptoScheme::Cenc);
      MFCDM_PARENT_SLOG("{}: +audio:{}", __func__, codec.get());
    }
  }

  // TODO: don't hardcode
  aCapabilitiesOut.initDataTypes().AppendElement(u"keyids");
  aCapabilitiesOut.initDataTypes().AppendElement(u"cenc");
  aCapabilitiesOut.sessionTypes().AppendElement(
      KeySystemConfig::SessionType::Temporary);
  aCapabilitiesOut.sessionTypes().AppendElement(
      KeySystemConfig::SessionType::PersistentLicense);

  // Cache capabilities for reuse.
  capabilitiesUnlocked->AppendElement(aCapabilitiesOut);
}

mozilla::ipc::IPCResult MFCDMParent::RecvGetCapabilities(
    const MFCDMCapabilitiesRequest& aRequest,
    GetCapabilitiesResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MFCDM_REJECT_IF(!mFactory, NS_ERROR_DOM_NOT_SUPPORTED_ERR);
  MFCDMCapabilitiesIPDL capabilities;
  CapabilitesFlagSet flags;
  if (aRequest.isHardwareDecryption()) {
    flags += CapabilitesFlag::HarewareDecryption;
  }
  if (RequireClearLead(aRequest.keySystem())) {
    flags += CapabilitesFlag::NeedClearLeadCheck;
  }
  if (aRequest.isPrivateBrowsing()) {
    flags += CapabilitesFlag::IsPrivateBrowsing;
  }
  GetCapabilities(aRequest.keySystem(), flags, mFactory.Get(), capabilities);
  aResolver(std::move(capabilities));
  return IPC_OK();
}

/* static */
already_AddRefed<nsIFile> MFCDMParent::GetSiteStoreDir(
    const nsAString& aStoreRoot, const nsAString& aKeySystem,
    const nsACString& aNodeId) {
  // $storeRoot/$gmpName/storage/$nodeId, created by the parent process.
  const nsString gmpName = GetMFCDMNodeIdName(aKeySystem);
  if (gmpName.IsEmpty()) {
    return nullptr;
  }
  nsCOMPtr<nsIFile> dir;
  bool isDir = false;
  if (NS_FAILED(NS_NewLocalFile(aStoreRoot, getter_AddRefs(dir))) ||
      NS_FAILED(dir->Append(gmpName)) ||
      NS_FAILED(dir->AppendNative("storage"_ns)) ||
      NS_FAILED(dir->AppendNative(aNodeId)) ||
      NS_FAILED(dir->IsDirectory(&isDir)) || !isDir) {
    return nullptr;
  }
  return dir.forget();
}

/* static */
nsresult MFCDMParent::ResolveStore(const nsAString& aStoreRoot,
                                   const nsAString& aKeySystem,
                                   MFCDMStoreType aStoreType,
                                   const nsACString& aNodeId,
                                   MFCDMStore& aStore,
                                   nsIFile** aThrowawayDir) {
  // Without the profile's store root, a throwaway store could only go to the
  // temporary directory, where nothing would remove it.
  if (aStoreRoot.IsEmpty()) {
    MFCDM_PARENT_SLOG("No store root, reject the CDM");
    return NS_ERROR_NOT_AVAILABLE;
  }
  nsCOMPtr<nsIFile> dir;
  if (aStoreType == MFCDMStoreType::Site) {
    // Without its store, the CDM has to be provisioned again in a throwaway
    // store, so the reason is logged.
    if (!IsValidGMPNodeIdSalt(aNodeId)) {
      MFCDM_PARENT_SLOG("Invalid node ID, use a throwaway store");
    } else if (!(dir = GetSiteStoreDir(aStoreRoot, aKeySystem, aNodeId))) {
      MFCDM_PARENT_SLOG("No store for the node ID, use a throwaway store");
    }
  }
  nsresult rv;
  if (dir) {
    CopyASCIItoUTF16(aNodeId, aStore.mOriginId);
  } else {
    // A new directory gives the CDM a new identity, and the random origin ID
    // means that nothing the content process sent is used for it.
    rv = CreateThrowawayStoreDir(aStoreRoot, getter_AddRefs(dir));
    if (NS_FAILED(rv)) {
      MFCDM_PARENT_SLOG("Failed to create a throwaway store, rv={:x}",
                        static_cast<uint32_t>(rv));
      return rv;
    }
    nsAutoCString originId;
    AppendRandomHex(originId);
    CopyASCIItoUTF16(originId, aStore.mOriginId);
    NS_ADDREF(*aThrowawayDir = dir);
  }
  rv = dir->GetPath(aStore.mPath);
  if (NS_FAILED(rv)) {
    MFCDM_PARENT_SLOG("Failed to get the store path, rv={:x}",
                      static_cast<uint32_t>(rv));
    return rv;
  }
  return NS_OK;
}

nsresult MFCDMParent::ResolveStore(const MFCDMInitParamsIPDL& aParams) {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  MOZ_ASSERT(mStore.isNothing());
  const NS_ConvertUTF8toUTF16 storeRoot(sStoreRoot ? sStoreRoot : "");
  MFCDMStore store;
  nsresult rv =
      ResolveStore(storeRoot, mKeySystem, aParams.storeType(), aParams.nodeId(),
                   store, getter_AddRefs(mThrowawayStoreDir));
  if (NS_FAILED(rv)) {
    if (mThrowawayStoreDir) {
      RemoveThrowawayStoreDir(mThrowawayStoreDir);
      mThrowawayStoreDir = nullptr;
    }
    return rv;
  }
  MFCDM_PARENT_LOG("Use store {} ({})",
                   NS_ConvertUTF16toUTF8(store.mPath).get(),
                   mThrowawayStoreDir ? "throwaway" : "site");
  mStore = Some(std::move(store));
  return NS_OK;
}

mozilla::ipc::IPCResult MFCDMParent::RecvInit(
    const MFCDMInitParamsIPDL& aParams, InitResolver&& aResolver) {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  static auto RequirementToStr = [](KeySystemConfig::Requirement aRequirement) {
    switch (aRequirement) {
      case KeySystemConfig::Requirement::Required:
        return "Required";
      case KeySystemConfig::Requirement::Optional:
        return "Optional";
      default:
        return "NotAllowed";
    }
  };

  const bool isHWSecure =
      IsKeySystemHWSecure(mKeySystem, aParams.videoCapabilities());
  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg(
        "(key-system=%s, store=%s, distinctiveID=%s, "
        "persistentState=%s, "
        "hwSecure=%d)",
        NS_ConvertUTF16toUTF8(mKeySystem).get(),
        EnumValueToString(aParams.storeType()),
        RequirementToStr(aParams.distinctiveID()),
        RequirementToStr(aParams.persistentState()), isHWSecure);
    MFCDM_PARENT_LOG("Creating a CDM {}", msg.get());
    PROFILER_MARKER_TEXT("MFCDMParent::RecvInit(creating CDM)", MEDIA_PLAYBACK,
                         {}, msg);
  }
  MFCDM_REJECT_IF(!mFactory, NS_ERROR_DOM_NOT_SUPPORTED_ERR);
  MOZ_ASSERT_IF(isHWSecure, gfx::gfxVars::UseWMFHWDWM());

  MOZ_ASSERT(IsTypeSupported(mFactory, mKeySystem));
  MFCDM_REJECT_IF(mStore.isSome(), NS_ERROR_DOM_INVALID_STATE_ERR);
  MFCDM_REJECT_IF(NS_FAILED(ResolveStore(aParams)), NS_ERROR_FAILURE);
  // The old store is only removed from the AppContainer's temporary directory,
  // which belongs to this installation. Without the AppContainer, this process
  // uses the user's temporary directory, which every installation shares, so
  // the old store there stays: an older installation may still be using it.
  static Atomic<bool> sRemovedLegacySharedStore(false);
  if (!sRemovedLegacySharedStore.exchange(true) && IsInAppContainer()) {
    NS_DispatchBackgroundTask(NS_NewRunnableFunction("RemoveLegacySharedStore",
                                                     &RemoveLegacySharedStore));
  }
  {
    MutexAutoLock lock(Mutex());
    mCDMAccessLock.NoteExclusiveAccess();
    MFCDM_REJECT_IF_FAILED(
        CreateContentDecryptionModule(mFactory, MapKeySystem(mKeySystem),
                                      aParams, *mStore, mCDM),
        NS_ERROR_FAILURE);
    MFCDM_REJECT_IF(!mCDM, NS_ERROR_FAILURE);
    MOZ_ASSERT(!mCDMProxy);
    mCDMProxy = new MFCDMProxy(mCDM.Get(), mId);

    MFCDM_PARENT_LOG("Created a CDM!");
    PROFILER_MARKER_UNTYPED("MFCDMParent::RecvInit(created CDM)",
                            MEDIA_PLAYBACK);
    // This is only required by PlayReady.
    MFCDM_REJECT_IF_FAILED(SetupPMPHostApp(), NS_ERROR_FAILURE);
  }

  mIsInited = true;
  mIsHardwareDRM = isHWSecure;
  mInitParams = Some(aParams);
  PrewarmHDCP(isHWSecure);
  aResolver(MFCDMInitIPDL{mId});
  return IPC_OK();
}

mozilla::ipc::IPCResult MFCDMParent::RecvCreateSessionAndGenerateRequest(
    const MFCDMCreateSessionParamsIPDL& aParams,
    CreateSessionAndGenerateRequestResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MOZ_ASSERT(mIsInited, "Must finish initialization first");

  static auto SessionTypeToStr = [](KeySystemConfig::SessionType aSessionType) {
    switch (aSessionType) {
      case KeySystemConfig::SessionType::Temporary:
        return "temporary";
      case KeySystemConfig::SessionType::PersistentLicense:
        return "persistent-license";
      default: {
        MOZ_ASSERT_UNREACHABLE("Unsupported license type!");
        return "invalid";
      }
    }
  };
  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("session for type '%s'",
                        SessionTypeToStr(aParams.sessionType()));
    MFCDM_PARENT_LOG("Creating CDM {}", msg.get());
    PROFILER_MARKER_TEXT(
        "MFCDMParent::RecvCreateSessionAndGenerateRequest(creating)",
        MEDIA_PLAYBACK, {}, msg);
  }
  if (!mCDM) {
    MFCDM_PARENT_LOG("Cannot create CDM session, already shutdown");
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    return IPC_OK();
  }
  UniquePtr<MFCDMSession> session{
      MFCDMSession::Create(aParams.sessionType(), mCDM.Get(), mManagerThread)};
  if (!session) {
    MFCDM_PARENT_LOG("Failed to create CDM session");
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    return IPC_OK();
  }
  ConnectSessionEvents(session.get());

  HRESULT hr = session->GenerateRequest(aParams.initDataType(),
                                        aParams.initData().Elements(),
                                        aParams.initData().Length());
  if (hr == DRM_E_TEE_INVALID_HWDRM_STATE) {
    MFCDM_PARENT_LOG(
        "Failed to generate request due to DRM_E_TEE_INVALID_HWDRM_STATE");
    mCDMProxy->OnHardwareContextReset();
    session->Close(dom::MediaKeySessionClosedReason::Hardware_context_reset);
    aResolver(GenerateDummySessionId());
    return IPC_OK();
  }

  if (FAILED(hr)) {
    MFCDM_PARENT_LOG("Failed to generate request (hr={:x})!", hr);
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    // No need to call session's close() because this is not an unrecoverable
    // error for CDM.
    return IPC_OK();
  }

  // TODO : now we assume all session ID is available after session is
  // created, but this is not always true. Need to remove this assertion and
  // handle cases where session Id is not available yet.
  const auto& sessionId = session->SessionID();
  MOZ_ASSERT(sessionId);
  mSessions.emplace(*sessionId, std::move(session));
  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("session for type '%s', sessionId=%s",
                        SessionTypeToStr(aParams.sessionType()),
                        NS_ConvertUTF16toUTF8(*sessionId).get());
    MFCDM_PARENT_LOG("Created CDM {}", msg.get());
    PROFILER_MARKER_TEXT(
        "MFCDMParent::RecvCreateSessionAndGenerateRequest(created)",
        MEDIA_PLAYBACK, {}, msg);
  }
  aResolver(*sessionId);
  return IPC_OK();
}

mozilla::ipc::IPCResult MFCDMParent::RecvLoadSession(
    const KeySystemConfig::SessionType& aSessionType,
    const nsString& aSessionId, LoadSessionResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MOZ_ASSERT(mIsInited, "Must finish initialization first");

  nsresult rv = NS_OK;
  auto* session = GetSession(aSessionId);
  if (!session) {
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    return IPC_OK();
  }

  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("Load Session %s",
                        NS_ConvertUTF16toUTF8(aSessionId).get());
    MFCDM_PARENT_LOG("{}", msg.get());
    PROFILER_MARKER_TEXT("MFCDMParent::RecvLoadSession", MEDIA_PLAYBACK, {},
                         msg);
  }
  MFCDM_REJECT_IF_FAILED(session->Load(aSessionId),
                         NS_ERROR_DOM_MEDIA_CDM_SESSION_OPERATION_ERR);
  aResolver(rv);
  return IPC_OK();
}

mozilla::ipc::IPCResult MFCDMParent::RecvUpdateSession(
    const nsString& aSessionId, const CopyableTArray<uint8_t>& aResponse,
    UpdateSessionResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MOZ_ASSERT(mIsInited, "Must finish initialization first");
  nsresult rv = NS_OK;
  auto* session = GetSession(aSessionId);
  if (!session) {
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    return IPC_OK();
  }
  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("Update Session %s",
                        NS_ConvertUTF16toUTF8(aSessionId).get());
    MFCDM_PARENT_LOG("{}", msg.get());
    PROFILER_MARKER_TEXT("MFCDMParent::RecvUpdateSession", MEDIA_PLAYBACK, {},
                         msg);
  }
  MFCDM_REJECT_IF_FAILED(session->Update(aResponse),
                         NS_ERROR_DOM_MEDIA_CDM_SESSION_OPERATION_ERR);
  aResolver(rv);
  return IPC_OK();
}

mozilla::ipc::IPCResult MFCDMParent::RecvCloseSession(
    const nsString& aSessionId, UpdateSessionResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MOZ_ASSERT(mIsInited, "Must finish initialization first");
  nsresult rv = NS_OK;
  auto* session = GetSession(aSessionId);
  if (!session) {
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    return IPC_OK();
  }
  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("Close Session %s",
                        NS_ConvertUTF16toUTF8(aSessionId).get());
    MFCDM_PARENT_LOG("{}", msg.get());
    PROFILER_MARKER_TEXT("MFCDMParent::RecvCloseSession", MEDIA_PLAYBACK, {},
                         msg);
  }
  MFCDM_REJECT_IF_FAILED(
      session->Close(dom::MediaKeySessionClosedReason::Closed_by_application),
      NS_ERROR_DOM_MEDIA_CDM_SESSION_OPERATION_ERR);
  aResolver(rv);
  return IPC_OK();
}

mozilla::ipc::IPCResult MFCDMParent::RecvRemoveSession(
    const nsString& aSessionId, UpdateSessionResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MOZ_ASSERT(mIsInited, "Must finish initialization first");
  nsresult rv = NS_OK;
  auto* session = GetSession(aSessionId);
  if (!session) {
    aResolver(NS_ERROR_DOM_MEDIA_CDM_NO_SESSION_ERR);
    return IPC_OK();
  }
  if (IsBeingProfiledOrLogEnabled()) {
    nsPrintfCString msg("Remove Session %s",
                        NS_ConvertUTF16toUTF8(aSessionId).get());
    MFCDM_PARENT_LOG("{}", msg.get());
    PROFILER_MARKER_TEXT("MFCDMParent::RecvRemoveSession", MEDIA_PLAYBACK, {},
                         msg);
  }
  MFCDM_REJECT_IF_FAILED(session->Remove(),
                         NS_ERROR_DOM_MEDIA_CDM_SESSION_OPERATION_ERR);
  aResolver(rv);
  return IPC_OK();
}

mozilla::ipc::IPCResult MFCDMParent::RecvSetServerCertificate(
    const CopyableTArray<uint8_t>& aCertificate,
    UpdateSessionResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  MOZ_ASSERT(mIsInited, "Must finish initialization first");
  nsresult rv = NS_OK;
  MFCDM_PARENT_LOG("Set server certificate");
  PROFILER_MARKER_UNTYPED("MFCDMParent::RecvSetServerCertificate",
                          MEDIA_PLAYBACK);
  MFCDM_REJECT_IF(!mCDM, NS_ERROR_DOM_MEDIA_CDM_ERR);
  MFCDM_REJECT_IF_FAILED(mCDM->SetServerCertificate(
                             static_cast<const BYTE*>(aCertificate.Elements()),
                             aCertificate.Length()),
                         NS_ERROR_DOM_MEDIA_CDM_ERR);
  aResolver(rv);
  return IPC_OK();
}

RefPtr<MFCDMParent::HDCPSupportPromise> MFCDMParent::QueryHDCPSupport(
    const nsString& aKeySystem, dom::HDCPVersion aVersion,
    nsISerialEventTarget* aManagerThread) {
  nsCOMPtr<nsISerialEventTarget> backgroundTaskQueue;
  if (NS_FAILED(NS_CreateBackgroundTaskQueue(
          __func__, getter_AddRefs(backgroundTaskQueue)))) {
    MFCDM_PARENT_SLOG("Failed to create background task queue for HDCP query");
    return HDCPSupportPromise::CreateAndReject(NS_ERROR_FAILURE, __func__);
  }
  RefPtr<HDCPSupportPromise::Private> p =
      new HDCPSupportPromise::Private(__func__);
  nsAutoString keySystem(aKeySystem);
  RefPtr<nsISerialEventTarget> managerThread = aManagerThread;
  nsresult rv = backgroundTaskQueue->Dispatch(
      NS_NewRunnableFunction(__func__, [keySystem, aVersion, managerThread, p] {
        nsresult result =
            IsHDCPVersionSupported(keySystem, aVersion, managerThread);
        nsFmtCString msg("HDCP version={}, supported={}",
                         static_cast<uint32_t>(aVersion),
                         result == NS_OK ? "true" : "false");
        MFCDM_PARENT_SLOG("{}", msg.get());
        PROFILER_MARKER_TEXT("MFCDMParent::QueryHDCPSupport", MEDIA_PLAYBACK,
                             {}, msg);
        p->Resolve(result, __func__);
      }));
  if (NS_FAILED(rv)) {
    MFCDM_PARENT_SLOG("Failed to dispatch HDCP query, rv={:x}",
                      static_cast<uint32_t>(rv));
    p->Reject(rv, __func__);
  }
  return p;
}

mozilla::ipc::IPCResult MFCDMParent::RecvGetStatusForPolicy(
    const dom::HDCPVersion& aMinHdcpVersion,
    GetStatusForPolicyResolver&& aResolver) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  QueryHDCPSupport(mKeySystem, aMinHdcpVersion, mManagerThread)
      ->Then(
          mManagerThread, __func__,
          [resolver =
               aResolver](const HDCPSupportPromise::ResolveOrRejectValue& aRv) {
            resolver(aRv.IsResolve() ? aRv.ResolveValue() : NS_ERROR_FAILURE);
          });
  return IPC_OK();
}

void MFCDMParent::PrewarmHDCP(bool aIsHardwareDRM) {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  using Condition = MFProtectedPathReadinessMonitor::Condition;
  if (!aIsHardwareDRM) {
    // Non-hardware-DRM playback has no HDCP requirement, so the condition is
    // satisfied without a query.
    mReadinessMonitor.MarkReady(Condition::Hdcp);
    return;
  }
  if (sHDCPSupported) {
    // The per-display HDCP status was already queried for this process; reuse
    // it rather than issuing a redundant query.
    MarkHDCPCondition(*sHDCPSupported);
    return;
  }
  if (!sHDCPPrewarmQuery) {
    // First hardware-DRM actor for this process issues the single shared query;
    // record the result and drop the query once it settles.
    const uint32_t generation = sHDCPPrewarmGeneration;
    sHDCPPrewarmQuery =
        QueryHDCPSupport(mKeySystem, dom::HDCPVersion::_2_2, mManagerThread);
    sHDCPPrewarmQuery->Then(
        mManagerThread, __func__,
        [generation](const HDCPSupportPromise::ResolveOrRejectValue& aRv) {
          // A hardware-context reset since this query started already cleared
          // the cache and began a new generation; ignore this stale result.
          if (generation != sHDCPPrewarmGeneration) {
            MFCDM_PARENT_SLOG(
                "Ignoring stale HDCP pre-warm result (hardware reset since the "
                "query started)");
            return;
          }
          sHDCPSupported = Some(aRv.IsResolve() && aRv.ResolveValue() == NS_OK);
          sHDCPPrewarmQuery = nullptr;
        });
  }
  // Wait on the shared query (this actor's or another's) and mark this actor's
  // monitor once it settles.
  sHDCPPrewarmQuery->Then(
      mManagerThread, __func__,
      [self =
           RefPtr{this}](const HDCPSupportPromise::ResolveOrRejectValue& aRv) {
        self->MarkHDCPCondition(aRv.IsResolve() && aRv.ResolveValue() == NS_OK);
      });
}

void MFCDMParent::MarkHDCPCondition(bool aSupported) {
  ASSERT_CDM_ACCESS_ON_MANAGER_THREAD();
  using Condition = MFProtectedPathReadinessMonitor::Condition;
  if (aSupported) {
    mReadinessMonitor.MarkReady(Condition::Hdcp);
    return;
  }
  // HDCP could not be confirmed; mark failed so the gate still proceeds (a
  // failed condition counts as settled) and Media Foundation rebuilds HDCP when
  // it later builds the protected topology.
  mReadinessMonitor.MarkFailed(Condition::Hdcp, E_FAIL);
}

RefPtr<GenericPromise> MFCDMParent::WaitForHDCPSettleAfterReset() {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  // Used only as a settle timing signal after a hardware reset; proceed
  // regardless of whether HDCP is supported, and reject only if the query could
  // not be dispatched.
  return QueryHDCPSupport(mKeySystem, dom::HDCPVersion::_2_2, mManagerThread)
      ->Then(mManagerThread, __func__,
             [](const HDCPSupportPromise::ResolveOrRejectValue& aRv) {
               return aRv.IsResolve()
                          ? GenericPromise::CreateAndResolve(true, __func__)
                          : GenericPromise::CreateAndReject(NS_ERROR_FAILURE,
                                                            __func__);
             });
}

void MFCDMParent::ConnectSessionEvents(MFCDMSession* aSession) {
  // TODO : clear session's event source when the session gets removed.
  mKeyMessageEvents.Forward(aSession->KeyMessageEvent());
  mKeyChangeEvents.Forward(aSession->KeyChangeEvent());
  mExpirationEvents.Forward(aSession->ExpirationEvent());
  mClosedEvents.Forward(aSession->ClosedEvent());
}

MFCDMSession* MFCDMParent::GetSession(const nsString& aSessionId) {
  ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD();
  auto iter = mSessions.find(aSessionId);
  if (iter == mSessions.end()) {
    return nullptr;
  }
  return iter->second.get();
}

MFCDMProxy* MFCDMParent::GetMFCDMProxy() {
  MutexAutoLock lock(Mutex());
  mCDMAccessLock.NoteLockHeld();
  return mCDMProxy;
}

/* static */
void MFCDMService::GetAllKeySystemsCapabilities(dom::Promise* aPromise) {
  MOZ_ASSERT(XRE_IsParentProcess());
  const static auto kSandboxKind = ipc::SandboxingKind::MF_MEDIA_ENGINE_CDM;
  LaunchMFCDMProcessIfNeeded(kSandboxKind)
      ->Then(
          GetMainThreadSerialEventTarget(), __func__,
          [promise = RefPtr(aPromise)]() {
            RefPtr<ipc::UtilityMediaServiceChild> umsc =
                ipc::UtilityMediaServiceChild::GetSingleton(kSandboxKind);
            if (NS_WARN_IF(!umsc)) {
              promise->MaybeReject(NS_ERROR_FAILURE);
              return;
            }
            umsc->GetKeySystemCapabilities(promise);
          },
          [promise = RefPtr(aPromise)](nsresult aError) {
            promise->MaybeReject(NS_ERROR_FAILURE);
          });
}

/* static */
RefPtr<GenericNonExclusivePromise> MFCDMService::LaunchMFCDMProcessIfNeeded(
    ipc::SandboxingKind aSandbox) {
  MOZ_ASSERT(XRE_IsParentProcess());
  MOZ_ASSERT(aSandbox == ipc::SandboxingKind::MF_MEDIA_ENGINE_CDM);
  RefPtr<ipc::UtilityProcessManager> utilityProc =
      ipc::UtilityProcessManager::GetSingleton();
  if (NS_WARN_IF(!utilityProc)) {
    NS_WARNING("Failed to get UtilityProcessManager");
    return GenericNonExclusivePromise::CreateAndReject(NS_ERROR_FAILURE,
                                                       __func__);
  }

  // Check if the MFCDM process exists or not. If not, launch it.
  if (utilityProc->GetSharedKeepAlive(aSandbox)) {
    return GenericNonExclusivePromise::CreateAndResolve(true, __func__);
  }

  RefPtr<ipc::UtilityMediaServiceChild> umsc =
      ipc::UtilityMediaServiceChild::GetSingleton(aSandbox);
  if (NS_WARN_IF(!umsc)) {
    NS_WARNING("Failed to get UtilityMediaServiceChild");
    return GenericNonExclusivePromise::CreateAndReject(NS_ERROR_FAILURE,
                                                       __func__);
  }
  return utilityProc->StartUtility(umsc, aSandbox)
      ->Then(
          GetMainThreadSerialEventTarget(), __func__,
          [umsc, utilityProc, aSandbox]() {
            RefPtr<ipc::UtilityProcessKeepAlive> keepAlive =
                utilityProc->GetSharedKeepAlive(aSandbox);
            RefPtr<ipc::UtilityProcessParent> parent =
                keepAlive ? keepAlive->GetProcessParent() : nullptr;
            if (!parent) {
              NS_WARNING("UtilityMediaServiceParent lost in the middle");
              return GenericNonExclusivePromise::CreateAndReject(
                  NS_ERROR_FAILURE, __func__);
            }

            if (!umsc->CanSend()) {
              NS_WARNING("UtilityMediaServiceChild lost in the middle");
              return GenericNonExclusivePromise::CreateAndReject(
                  NS_ERROR_FAILURE, __func__);
            }
            return GenericNonExclusivePromise::CreateAndResolve(true, __func__);
          },
          [](ipc::LaunchError const& aError) {
            NS_WARNING("Failed to start the MFCDM process!");
            return GenericNonExclusivePromise::CreateAndReject(NS_ERROR_FAILURE,
                                                               __func__);
          });
}

/* static */
void MFCDMService::UpdateWidevineL1Path(nsIFile* aFile) {
  RefPtr<ipc::UtilityProcessManager> utilityProc =
      ipc::UtilityProcessManager::GetSingleton();
  if (NS_WARN_IF(!utilityProc)) {
    NS_WARNING("Failed to get UtilityProcessManager");
    return;
  }

  // If the MFCDM process hasn't been created yet, then we will set the path
  // when creating the process later.
  const auto sandboxKind = ipc::SandboxingKind::MF_MEDIA_ENGINE_CDM;
  if (!utilityProc->GetSharedKeepAlive(sandboxKind)) {
    return;
  }

  // The MFCDM process has been started, we need to update its L1 path and set
  // the permission for LPAC.
  nsString widevineL1Path;
  MOZ_ASSERT(aFile);
  if (NS_WARN_IF(NS_FAILED(aFile->GetTarget(widevineL1Path)))) {
    NS_WARNING("MFCDMService::UpdateWidevineL1Path, Failed to get L1 path!");
    return;
  }

  RefPtr<ipc::UtilityMediaServiceChild> umsc =
      ipc::UtilityMediaServiceChild::GetSingleton(sandboxKind);
  if (NS_WARN_IF(!umsc)) {
    NS_WARNING("Failed to get UtilityMediaServiceChild");
    return;
  }
  (void)umsc->SendUpdateWidevineL1Path(widevineL1Path);
#ifdef MOZ_WMF_CDM_LPAC_SANDBOX
  SandboxBroker::EnsureLpacPermsissionsOnDir(widevineL1Path);
#endif
}

#undef MFCDM_REJECT_IF_FAILED
#undef MFCDM_REJECT_IF
#undef MFCDM_RETURN_IF_FAILED
#undef MFCDM_RETURN_BOOL_IF_FAILED
#undef MFCDM_PARENT_SLOG
#undef MFCDM_PARENT_LOG
#undef ASSERT_CDM_ACCESS_READ_ONLY_ON_MANAGER_THREAD
#undef ASSERT_CDM_ACCESS_ON_MANAGER_THREAD

}  // namespace mozilla
