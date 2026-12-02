/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <windows.h>
#include <winioctl.h>

#include "GMPServiceParent.h"
#include "GMPUtils.h"
#include "gtest/gtest.h"
#include "mozilla/Atomics.h"
#include "mozilla/EMEUtils.h"
#include "mozilla/MFCDMParent.h"
#include "mozilla/OriginAttributes.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/SpinEventLoopUntil.h"
#include "mozilla/UniquePtr.h"
#include "mozilla/dom/KeySystemNames.h"
#include "mozilla/gtest/MozAssertions.h"
#include "nsDirectoryServiceDefs.h"
#include "nsDirectoryServiceUtils.h"
#include "nsIDirectoryEnumerator.h"
#include "nsIFile.h"
#include "nsThreadUtils.h"
#include "prio.h"

#if defined(MOZ_SANDBOX) && !defined(MOZ_ASAN)
#  include <aclapi.h>
#  include <sddl.h>
#  include <userenv.h>
#  include <windows.h>

#  include "mozilla/Preferences.h"
#  include "mozilla/SHA1.h"
#  include "mozilla/ipc/UtilityProcessSandboxing.h"
#  include "nsWindowsHelpers.h"
#  include "sandboxBroker.h"
#endif

using namespace mozilla;
using namespace mozilla::gmp;

constexpr auto kMFCDMName = u"mfcdm-playready"_ns;
constexpr auto kGMPName = u"gmp-fake"_ns;

enum class BrowsingMode { Normal, Private };

class MFCDMStorageTest : public ::testing::Test {
 protected:
  void SetUp() override {
    mService = GeckoMediaPluginServiceParent::GetSingleton();
    ASSERT_TRUE(mService);
    ASSERT_NS_SUCCEEDED(mService->GetThread(getter_AddRefs(mGMPThread)));
  }

  void TearDown() override {
    for (nsIFile* target : mJunctionTargets) {
      (void)target->Remove(true);
    }
  }

  nsCString GetNodeId(const nsAString& aOrigin,
                      const nsAString& aTopLevelOrigin,
                      BrowsingMode aMode = BrowsingMode::Normal,
                      const nsAString& aGMPName = kMFCDMName) {
    nsCString nodeId;
    EXPECT_NS_SUCCEEDED(
        TryGetNodeId(aOrigin, aTopLevelOrigin, nodeId, aMode, aGMPName));
    return nodeId;
  }

  nsresult TryGetNodeId(const nsAString& aOrigin,
                        const nsAString& aTopLevelOrigin, nsCString& aNodeId,
                        BrowsingMode aMode = BrowsingMode::Normal,
                        const nsAString& aGMPName = kMFCDMName) {
    OriginAttributes attrs;
    attrs.mPrivateBrowsingId = aMode == BrowsingMode::Private ? 1 : 0;
    nsAutoCString suffix;
    attrs.CreateSuffix(suffix);
    nsAutoString origin(aOrigin);
    AppendUTF8toUTF16(suffix, origin);
    nsAutoString topLevelOrigin(aTopLevelOrigin);
    AppendUTF8toUTF16(suffix, topLevelOrigin);

    nsresult result = NS_ERROR_FAILURE;
    RunOnGMPThread([&] {
      (void)mService->GetNodeId(origin, topLevelOrigin, aGMPName,
                                std::make_unique<NodeIdCallback>(aNodeId, result));
    });
    return result;
  }

  class NodeIdCallback final : public GetNodeIdCallback {
   public:
    NodeIdCallback(nsCString& aNodeId, nsresult& aResult)
        : mNodeId(aNodeId), mResult(aResult) {}
    void Done(nsresult aResult, const nsACString& aNodeId) override {
      mResult = aResult;
      mNodeId = aNodeId;
    }

   private:
    nsCString& mNodeId;
    nsresult& mResult;
  };

  already_AddRefed<nsIFile> StorageDir(const nsACString& aNodeId,
                                       const nsAString& aGMPName = kMFCDMName) {
    nsCOMPtr<nsIFile> dir;
    EXPECT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(dir)));
    EXPECT_NS_SUCCEEDED(dir->Append(aGMPName));
    EXPECT_NS_SUCCEEDED(dir->AppendNative("storage"_ns));
    EXPECT_NS_SUCCEEDED(dir->AppendNative(aNodeId));
    return dir.forget();
  }

  bool HasStorageDir(const nsACString& aNodeId,
                     const nsAString& aGMPName = kMFCDMName) {
    nsCOMPtr<nsIFile> dir = StorageDir(aNodeId, aGMPName);
    bool exists = false;
    bool isDir = false;
    return NS_SUCCEEDED(dir->Exists(&exists)) && exists &&
           NS_SUCCEEDED(dir->IsDirectory(&isDir)) && isDir;
  }

  void ForgetThisSite(const nsAString& aSite) {
    ASSERT_NS_SUCCEEDED(mService->ForgetThisSite(aSite, u"{}"_ns));
    RunOnGMPThread([] {});
  }

  already_AddRefed<nsIFile> ThrowawayDir() {
    nsCOMPtr<nsIFile> dir;
    EXPECT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(dir)));
    EXPECT_NS_SUCCEEDED(dir->AppendNative(kMFCDMThrowawayDirName));
    return dir.forget();
  }

  static already_AddRefed<nsIFile> CloneWithLeaf(nsIFile* aDir,
                                                 const nsACString& aLeaf) {
    nsCOMPtr<nsIFile> file;
    EXPECT_NS_SUCCEEDED(aDir->Clone(getter_AddRefs(file)));
    EXPECT_NS_SUCCEEDED(file->AppendNative(aLeaf));
    return file.forget();
  }

  // Turns the empty directory aLink into a junction to aTarget.
  static bool CreateJunction(nsIFile* aLink, nsIFile* aTarget) {
    nsAutoString linkPath;
    nsAutoString substitute(u"\\??\\"_ns);
    nsAutoString targetPath;
    if (NS_FAILED(aLink->GetPath(linkPath)) ||
        NS_FAILED(aTarget->GetPath(targetPath))) {
      return false;
    }
    substitute.Append(targetPath);

    // REPARSE_DATA_BUFFER for IO_REPARSE_TAG_MOUNT_POINT, with an empty print
    // name after the substitute name.
    struct MountPointBuffer {
      DWORD mReparseTag;
      WORD mReparseDataLength;
      WORD mReserved;
      WORD mSubstituteNameOffset;
      WORD mSubstituteNameLength;
      WORD mPrintNameOffset;
      WORD mPrintNameLength;
      WCHAR mPathBuffer[1];
    };
    const size_t nameBytes = substitute.Length() * sizeof(WCHAR);
    const size_t size =
        offsetof(MountPointBuffer, mPathBuffer) + nameBytes + 2 * sizeof(WCHAR);
    auto buffer = std::make_unique<char[]>(size);
    memset(buffer.get(), 0, size);
    auto* data = reinterpret_cast<MountPointBuffer*>(buffer.get());
    data->mReparseTag = IO_REPARSE_TAG_MOUNT_POINT;
    data->mReparseDataLength = static_cast<WORD>(
        size - offsetof(MountPointBuffer, mSubstituteNameOffset));
    data->mSubstituteNameLength = static_cast<WORD>(nameBytes);
    data->mPrintNameOffset = static_cast<WORD>(nameBytes + sizeof(WCHAR));
    memcpy(data->mPathBuffer, substitute.get(), nameBytes);

    HANDLE handle = ::CreateFileW(
        linkPath.get(), GENERIC_WRITE, 0, nullptr, OPEN_EXISTING,
        FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, nullptr);
    if (handle == INVALID_HANDLE_VALUE) {
      return false;
    }
    DWORD returned = 0;
    const bool ok = ::DeviceIoControl(handle, FSCTL_SET_REPARSE_POINT, data,
                                      static_cast<DWORD>(size), nullptr, 0,
                                      &returned, nullptr);
    ::CloseHandle(handle);
    return ok;
  }

  // Makes a directory with one file outside the GMP storage, and a junction to
  // it in aDir, as a compromised CDM process could. Returns the file.
  already_AddRefed<nsIFile> LinkToOutsideFile(nsIFile* aDir) {
    nsCOMPtr<nsIFile> target;
    EXPECT_NS_SUCCEEDED(
        NS_GetSpecialDirectory(NS_OS_TEMP_DIR, getter_AddRefs(target)));
    EXPECT_NS_SUCCEEDED(target->AppendNative("mfcdm-junction-target"_ns));
    EXPECT_NS_SUCCEEDED(target->CreateUnique(nsIFile::DIRECTORY_TYPE, 0700));
    mJunctionTargets.AppendElement(target);
    nsCOMPtr<nsIFile> keep = CloneWithLeaf(target, "keep"_ns);
    EXPECT_NS_SUCCEEDED(keep->Create(nsIFile::NORMAL_FILE_TYPE, 0600));

    nsCOMPtr<nsIFile> link = CloneWithLeaf(aDir, "link"_ns);
    EXPECT_NS_SUCCEEDED(link->Create(nsIFile::DIRECTORY_TYPE, 0700));
    EXPECT_TRUE(CreateJunction(link, target));

    // The junction works: the file is visible through it.
    nsCOMPtr<nsIFile> throughLink = CloneWithLeaf(link, "keep"_ns);
    bool exists = false;
    EXPECT_NS_SUCCEEDED(throughLink->Exists(&exists));
    EXPECT_TRUE(exists);
    return keep.forget();
  }

  static void ExpectJunctionTargetKept(nsIFile* aFile) {
    bool exists = false;
    EXPECT_NS_SUCCEEDED(aFile->Exists(&exists));
    EXPECT_TRUE(exists) << "Clearing must not follow the junction";
  }

  // Returns the node ID record of the MediaFoundation CDM whose salt is
  // aNodeId.
  already_AddRefed<nsIFile> NodeIdRecord(const nsACString& aNodeId) {
    nsCOMPtr<nsIFile> idDir;
    EXPECT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(idDir)));
    EXPECT_NS_SUCCEEDED(idDir->Append(kMFCDMName));
    EXPECT_NS_SUCCEEDED(idDir->AppendNative("id"_ns));
    nsCOMPtr<nsIDirectoryEnumerator> entries;
    EXPECT_NS_SUCCEEDED(idDir->GetDirectoryEntries(getter_AddRefs(entries)));
    nsCOMPtr<nsIFile> entry;
    while (entries &&
           NS_SUCCEEDED(entries->GetNextFile(getter_AddRefs(entry))) && entry) {
      nsCOMPtr<nsIFile> salt;
      entry->Clone(getter_AddRefs(salt));
      salt->AppendNative("salt"_ns);
      nsAutoCString content;
      if (ReadFile(salt, content) && content == aNodeId) {
        return entry.forget();
      }
    }
    return nullptr;
  }

  static bool ReadFile(nsIFile* aFile, nsACString& aContent) {
    PRFileDesc* fd = nullptr;
    if (NS_FAILED(aFile->OpenNSPRFileDesc(PR_RDONLY, 0, &fd))) {
      return false;
    }
    char buffer[256];
    int32_t len = PR_Read(fd, buffer, sizeof(buffer));
    PR_Close(fd);
    if (len < 0) {
      return false;
    }
    aContent.Assign(buffer, len);
    return true;
  }

  static void WriteFile(nsIFile* aFile, const nsACString& aContent) {
    PRFileDesc* fd = nullptr;
    ASSERT_NS_SUCCEEDED(aFile->OpenNSPRFileDesc(
        PR_WRONLY | PR_CREATE_FILE | PR_TRUNCATE, 0600, &fd));
    EXPECT_EQ(PR_Write(fd, aContent.BeginReading(), aContent.Length()),
              static_cast<int32_t>(aContent.Length()));
    PR_Close(fd);
  }

  static void WaitFor(RefPtr<GenericPromise> aPromise) {
    bool done = false;
    aPromise->Then(
        GetMainThreadSerialEventTarget(), __func__,
        [&](const GenericPromise::ResolveOrRejectValue&) { done = true; });
    SpinEventLoopUntil("MFCDMStorageTest::WaitFor"_ns, [&] { return done; });
  }

  template <typename F>
  void RunOnGMPThread(F&& aTask) {
    NS_DispatchAndSpinEventLoopUntilComplete(
        "MFCDMStorageTest"_ns, mGMPThread,
        NS_NewRunnableFunction(__func__, std::forward<F>(aTask)));
  }

  RefPtr<GeckoMediaPluginServiceParent> mService;
  nsCOMPtr<nsIThread> mGMPThread;
  // Directories outside the GMP storage that junctions point to.
  nsTArray<nsCOMPtr<nsIFile>> mJunctionTargets;
};

TEST_F(MFCDMStorageTest, EachOriginPairHasItsOwnStorage) {
  // Every (origin, top-level origin) pair, including an iframe origin under two
  // sites and a swapped pair, gets its own node ID and so its own store.
  const nsString pairs[][2] = {
      {u"https://a.example"_ns, u"https://a.example"_ns},
      {u"https://b.example"_ns, u"https://b.example"_ns},
      {u"https://x.example"_ns, u"https://a.example"_ns},
      {u"https://x.example"_ns, u"https://b.example"_ns},
      {u"https://a.example"_ns, u"https://b.example"_ns},
      {u"https://b.example"_ns, u"https://a.example"_ns},
  };
  auto name = [&](size_t aIndex) {
    return NS_ConvertUTF16toUTF8(pairs[aIndex][0] + u" under "_ns +
                                 pairs[aIndex][1]);
  };
  nsTArray<nsCString> nodeIds;
  for (size_t i = 0; i < std::size(pairs); i++) {
    nodeIds.AppendElement(GetNodeId(pairs[i][0], pairs[i][1]));
    EXPECT_TRUE(HasStorageDir(nodeIds[i])) << name(i).get();
  }

  for (size_t i = 0; i < nodeIds.Length(); i++) {
    for (size_t j = i + 1; j < nodeIds.Length(); j++) {
      EXPECT_NE(nodeIds[i], nodeIds[j])
          << name(i).get() << " and " << name(j).get() << " share a store";
    }
  }

  // Asking again for a known pair must return the same node ID and store.
  for (size_t i = 0; i < std::size(pairs); i++) {
    EXPECT_EQ(GetNodeId(pairs[i][0], pairs[i][1]), nodeIds[i]);
  }
}

TEST_F(MFCDMStorageTest, TemporaryNodeIdsHaveNoProfileStorage) {
  // Private browsing and opaque origins get node IDs that are never persisted,
  // so no store may be created for them in the profile.
  nsCString pbNodeId = GetNodeId(
      u"https://a.example"_ns, u"https://a.example"_ns, BrowsingMode::Private);
  EXPECT_FALSE(pbNodeId.IsEmpty());
  EXPECT_FALSE(HasStorageDir(pbNodeId));

  nsCString nullNodeId = GetNodeId(u"null"_ns, u"https://a.example"_ns);
  EXPECT_FALSE(nullNodeId.IsEmpty());
  EXPECT_FALSE(HasStorageDir(nullNodeId));
}

TEST_F(MFCDMStorageTest, ForgetThisSiteResetsItsStorage) {
  // Create a store for two sites.
  nsCString nodeIdC =
      GetNodeId(u"https://c.example"_ns, u"https://c.example"_ns);
  nsCString nodeIdD =
      GetNodeId(u"https://d.example"_ns, u"https://d.example"_ns);
  ASSERT_TRUE(HasStorageDir(nodeIdC));
  ASSERT_TRUE(HasStorageDir(nodeIdD));

  // Forget one site; only its store is removed.
  ForgetThisSite(u"c.example"_ns);
  EXPECT_FALSE(HasStorageDir(nodeIdC));
  EXPECT_TRUE(HasStorageDir(nodeIdD));

  // The forgotten site gets a new identity and a new store on its next visit.
  nsCString newNodeIdC =
      GetNodeId(u"https://c.example"_ns, u"https://c.example"_ns);
  EXPECT_NE(newNodeIdC, nodeIdC);
  EXPECT_TRUE(HasStorageDir(newNodeIdC));
}

TEST_F(MFCDMStorageTest, NodeIdRequestCreatesStoreOnlyForMFCDM) {
  // A node ID request creates a store directory only for a MediaFoundation CDM
  // name. GMP CDMs still get stores, but only when they write a record.
  nsCString nodeId = GetNodeId(u"https://e.example"_ns, u"https://e.example"_ns,
                               BrowsingMode::Normal, kGMPName);
  ASSERT_FALSE(nodeId.IsEmpty());
  EXPECT_FALSE(HasStorageDir(nodeId, kGMPName));
  EXPECT_FALSE(HasStorageDir(nodeId));
}

TEST_F(MFCDMStorageTest, CDMProcessFindsTheStoreOfANodeId) {
  // The CDM process must find the store that the parent made for a node ID,
  // for every PlayReady key system.
  nsCString nodeId =
      GetNodeId(u"https://g.example"_ns, u"https://g.example"_ns);
  nsCOMPtr<nsIFile> storeRoot;
  ASSERT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(storeRoot)));
  nsAutoString root;
  ASSERT_NS_SUCCEEDED(storeRoot->GetPath(root));
  nsCOMPtr<nsIFile> expected = StorageDir(nodeId);
  for (const char* keySystem :
       {kPlayReadyKeySystemName, kPlayReadyKeySystemHardware,
        kPlayReadyHardwareClearLeadKeySystemName}) {
    nsCOMPtr<nsIFile> dir = MFCDMParent::GetSiteStoreDir(
        root, NS_ConvertUTF8toUTF16(keySystem), nodeId);
    ASSERT_TRUE(dir);
    bool equal = false;
    EXPECT_NS_SUCCEEDED(dir->Equals(expected, &equal));
    EXPECT_TRUE(equal) << keySystem;
  }

  // A node ID without a store has none to find.
  nsCOMPtr<nsIFile> missing = MFCDMParent::GetSiteStoreDir(
      root, NS_ConvertUTF8toUTF16(kPlayReadyKeySystemName),
      "nostore_nostore_nostore_nostore0"_ns);
  EXPECT_FALSE(missing);

  // A key system without a node ID name has no store.
  nsCOMPtr<nsIFile> noName =
      MFCDMParent::GetSiteStoreDir(root, u"org.example.unknown"_ns, nodeId);
  EXPECT_FALSE(noName);
}

TEST_F(MFCDMStorageTest, CDMWithoutStoreRootIsRejected) {
  // Without the profile's store root there is no store to use, and a throwaway
  // store in the temporary directory would never be removed.
  MFCDMStore store;
  nsCOMPtr<nsIFile> throwaway;
  EXPECT_NS_FAILED(MFCDMParent::ResolveStore(
      u""_ns, NS_ConvertUTF8toUTF16(kPlayReadyKeySystemName),
      MFCDMStoreType::Throwaway, ""_ns, store, getter_AddRefs(throwaway)));
  EXPECT_FALSE(throwaway);
  EXPECT_TRUE(store.mPath.IsEmpty());
}

TEST_F(MFCDMStorageTest, OnlyPlayReadyAndClearKeyHaveNodeIdNames) {
  for (const char* keySystem :
       {kPlayReadyKeySystemName, kPlayReadyKeySystemHardware,
        kPlayReadyHardwareClearLeadKeySystemName}) {
    EXPECT_EQ(GetMFCDMNodeIdName(NS_ConvertUTF8toUTF16(keySystem)),
              u"mfcdm-playready"_ns)
        << keySystem;
  }
  EXPECT_EQ(GetMFCDMNodeIdName(NS_ConvertUTF8toUTF16(kClearKeyKeySystemName)),
            u"mfcdm-clearkey"_ns);
  // Other key systems get no node ID name, so they use a throwaway store and
  // never share the stores of another key system.
  EXPECT_TRUE(GetMFCDMNodeIdName(u"org.example.unknown"_ns).IsEmpty());
}

TEST_F(MFCDMStorageTest, ClearingASiteKeepsWhatItsLinksPointTo) {
  nsCString nodeId =
      GetNodeId(u"https://h.example"_ns, u"https://h.example"_ns);
  nsCOMPtr<nsIFile> store = StorageDir(nodeId);
  nsCOMPtr<nsIFile> keep = LinkToOutsideFile(store);

  ForgetThisSite(u"h.example"_ns);
  EXPECT_FALSE(HasStorageDir(nodeId));
  ExpectJunctionTargetKept(keep);
}

TEST_F(MFCDMStorageTest, ClearingEverythingKeepsWhatLinksPointTo) {
  nsCString nodeId =
      GetNodeId(u"https://i.example"_ns, u"https://i.example"_ns);
  nsCOMPtr<nsIFile> store = StorageDir(nodeId);
  nsCOMPtr<nsIFile> keep = LinkToOutsideFile(store);

  ASSERT_NS_SUCCEEDED(
      mService->Observe(nullptr, "browser:purge-session-history", nullptr));
  RunOnGMPThread([] {});
  EXPECT_FALSE(HasStorageDir(nodeId));
  ExpectJunctionTargetKept(keep);
}

TEST_F(MFCDMStorageTest, StartupRemovalKeepsWhatLinksPointTo) {
  nsCOMPtr<nsIFile> store;
  ASSERT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(store)));
  ASSERT_NS_SUCCEEDED(store->AppendNative(kMFCDMThrowawayDirName));
  ASSERT_NS_SUCCEEDED(store->AppendNative("store"_ns));
  ASSERT_NS_SUCCEEDED(store->Create(nsIFile::DIRECTORY_TYPE, 0700));
  nsCOMPtr<nsIFile> keep = LinkToOutsideFile(store);

  RunOnGMPThread([&] { mService->RemoveMFCDMThrowawayStorage(); });
  bool exists = false;
  EXPECT_NS_SUCCEEDED(store->Exists(&exists));
  EXPECT_FALSE(exists);
  ExpectJunctionTargetKept(keep);
}

TEST_F(MFCDMStorageTest, OpaqueAndPrivateOriginsUseThrowawayStores) {
  // Every pair that involves an opaque origin, or private browsing, keeps no
  // MediaFoundation CDM data in the profile.
  const nsString throwaway[][2] = {
      {u"moz-nullprincipal:{6d5c7f3e-4b8e-4a52-9b39-1a2b3c4d5e6f}"_ns,
       u"https://a.example"_ns},
      {u"https://a.example"_ns,
       u"moz-nullprincipal:{6d5c7f3e-4b8e-4a52-9b39-1a2b3c4d5e6f}"_ns},
      {u"null"_ns, u"https://a.example"_ns},
      {u""_ns, u"https://a.example"_ns},
      {u"https://a.example^privateBrowsingId=1"_ns,
       u"https://a.example^privateBrowsingId=1"_ns},
  };
  for (const auto& pair : throwaway) {
    EXPECT_EQ(GetMFCDMStoreType(pair[0], pair[1]), MFCDMStoreType::Throwaway);
  }
  EXPECT_EQ(GetMFCDMStoreType(u"https://a.example"_ns, u"https://b.example"_ns),
            MFCDMStoreType::Site);
}

TEST_F(MFCDMStorageTest, StartupRemovesOnlyTheThrowawayStorage) {
  nsCString nodeId =
      GetNodeId(u"https://j.example"_ns, u"https://j.example"_ns);
  nsCOMPtr<nsIFile> throwaway = ThrowawayDir();
  nsCOMPtr<nsIFile> leftover;
  ASSERT_NS_SUCCEEDED(throwaway->Clone(getter_AddRefs(leftover)));
  ASSERT_NS_SUCCEEDED(leftover->AppendNative("leftover"_ns));
  ASSERT_NS_SUCCEEDED(leftover->AppendNative("mspr.hds"_ns));
  ASSERT_NS_SUCCEEDED(leftover->Create(nsIFile::NORMAL_FILE_TYPE, 0600));

  RunOnGMPThread([&] { mService->RemoveMFCDMThrowawayStorage(); });

  bool exists = true;
  EXPECT_NS_SUCCEEDED(throwaway->Exists(&exists));
  EXPECT_FALSE(exists);
  EXPECT_TRUE(HasStorageDir(nodeId));
}

TEST_F(MFCDMStorageTest, CDMProcessLaunchCreatesTheThrowawayStorage) {
  RunOnGMPThread([&] { mService->RemoveMFCDMThrowawayStorage(); });
  WaitFor(mService->EnsureMFCDMThrowawayStorage());

  nsCOMPtr<nsIFile> throwaway = ThrowawayDir();
  bool isDir = false;
  EXPECT_NS_SUCCEEDED(throwaway->IsDirectory(&isDir));
  EXPECT_TRUE(isDir);
}

TEST_F(MFCDMStorageTest, ThrowawayStorageIsReadyAfterQueuedRemovals) {
  // A CDM process launched while the startup removal is still queued must get
  // its throwaway storage only after that removal, never before it.
  WaitFor(mService->EnsureMFCDMThrowawayStorage());
  nsCOMPtr<nsIFile> leftover = ThrowawayDir();
  ASSERT_NS_SUCCEEDED(leftover->AppendNative("leftover"_ns));
  ASSERT_NS_SUCCEEDED(leftover->Create(nsIFile::DIRECTORY_TYPE, 0700));

  // Hold the GMP thread so that the removal and the request queue up behind.
  Atomic<bool> release(false);
  ASSERT_NS_SUCCEEDED(
      mGMPThread->Dispatch(NS_NewRunnableFunction(__func__, [&] {
        while (!release) {
          PR_Sleep(PR_MillisecondsToInterval(1));
        }
      })));
  // Also on an early failure, the GMP thread stops spinning and is done with
  // `release` before it goes away.
  auto releaseGMPThread = MakeScopeExit([&] {
    release = true;
    RunOnGMPThread([] {});
  });
  ASSERT_NS_SUCCEEDED(mGMPThread->Dispatch(NS_NewRunnableFunction(
      __func__, [&] { mService->RemoveMFCDMThrowawayStorage(); })));
  RefPtr<GenericPromise> ready = mService->EnsureMFCDMThrowawayStorage();
  release = true;
  WaitFor(ready);

  bool exists = true;
  EXPECT_NS_SUCCEEDED(leftover->Exists(&exists));
  EXPECT_FALSE(exists);
  bool isDir = false;
  nsCOMPtr<nsIFile> throwaway = ThrowawayDir();
  EXPECT_NS_SUCCEEDED(throwaway->IsDirectory(&isDir));
  EXPECT_TRUE(isDir);
}

TEST_F(MFCDMStorageTest, StartupRemovesUnreferencedStores) {
  nsCString nodeId =
      GetNodeId(u"https://k.example"_ns, u"https://k.example"_ns);
  const auto orphan = "orphan_orphan_orphan_orphan_0000"_ns;
  nsCOMPtr<nsIFile> orphanDir = StorageDir(orphan);
  ASSERT_NS_SUCCEEDED(orphanDir->Create(nsIFile::DIRECTORY_TYPE, 0700));

  RunOnGMPThread([&] { mService->RemoveUnreferencedMFCDMStorage(); });
  EXPECT_FALSE(HasStorageDir(orphan));
  EXPECT_TRUE(HasStorageDir(nodeId));
}

TEST_F(MFCDMStorageTest, StartupKeepsStoresOfOtherGMPs) {
  const auto orphan = "gmporphan_gmporphan_gmporphan_00"_ns;
  nsCOMPtr<nsIFile> orphanDir = StorageDir(orphan, kGMPName);
  ASSERT_NS_SUCCEEDED(orphanDir->Create(nsIFile::DIRECTORY_TYPE, 0700));

  RunOnGMPThread([&] { mService->RemoveUnreferencedMFCDMStorage(); });
  EXPECT_TRUE(HasStorageDir(orphan, kGMPName));
  EXPECT_NS_SUCCEEDED(orphanDir->Remove(true));
}

TEST_F(MFCDMStorageTest, StartupKeepsStoresWhenARecordCannotBeRead) {
  constexpr auto kName = u"mfcdm-clearkey"_ns;
  GetNodeId(u"https://l.example"_ns, u"https://l.example"_ns,
            BrowsingMode::Normal, kName);
  const auto orphan = "unread_unread_unread_unread_0000"_ns;
  nsCOMPtr<nsIFile> orphanDir = StorageDir(orphan, kName);
  ASSERT_NS_SUCCEEDED(orphanDir->Create(nsIFile::DIRECTORY_TYPE, 0700));

  // A record whose salt is a directory cannot be read.
  nsCOMPtr<nsIFile> record;
  ASSERT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(record)));
  ASSERT_NS_SUCCEEDED(record->Append(kName));
  ASSERT_NS_SUCCEEDED(record->AppendNative("id"_ns));
  ASSERT_NS_SUCCEEDED(record->AppendNative("unreadable"_ns));
  nsCOMPtr<nsIFile> salt = CloneWithLeaf(record, "salt"_ns);
  ASSERT_NS_SUCCEEDED(salt->Create(nsIFile::DIRECTORY_TYPE, 0700));

  RunOnGMPThread([&] { mService->RemoveUnreferencedMFCDMStorage(); });
  EXPECT_TRUE(HasStorageDir(orphan, kName));
  EXPECT_NS_SUCCEEDED(record->Remove(true));
  EXPECT_NS_SUCCEEDED(orphanDir->Remove(true));
}

TEST_F(MFCDMStorageTest, StartupRemovalSkipsMalformedRecords) {
  nsCString nodeId =
      GetNodeId(u"https://t.example"_ns, u"https://t.example"_ns);
  const auto orphan = "malformed_malformed_malformed_00"_ns;
  nsCOMPtr<nsIFile> orphanDir = StorageDir(orphan);
  ASSERT_NS_SUCCEEDED(orphanDir->Create(nsIFile::DIRECTORY_TYPE, 0700));

  // A record whose salt is too long refers to no store.
  nsCOMPtr<nsIFile> record;
  ASSERT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(record)));
  ASSERT_NS_SUCCEEDED(record->Append(kMFCDMName));
  ASSERT_NS_SUCCEEDED(record->AppendNative("id"_ns));
  ASSERT_NS_SUCCEEDED(record->AppendNative("malformed"_ns));
  ASSERT_NS_SUCCEEDED(record->Create(nsIFile::DIRECTORY_TYPE, 0700));
  nsCOMPtr<nsIFile> salt;
  ASSERT_NS_SUCCEEDED(record->Clone(getter_AddRefs(salt)));
  ASSERT_NS_SUCCEEDED(salt->AppendNative("salt"_ns));
  WriteFile(salt, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns);

  RunOnGMPThread([&] { mService->RemoveUnreferencedMFCDMStorage(); });
  EXPECT_FALSE(HasStorageDir(orphan));
  EXPECT_TRUE(HasStorageDir(nodeId));
  EXPECT_NS_SUCCEEDED(record->Remove(true));
}

TEST_F(MFCDMStorageTest, StartupRemovesTheTempStoresOfThisProfileOnly) {
  // Without the profile's throwaway storage, the CDM process puts a throwaway
  // store in its temporary directory, named for the profile.
  RunOnGMPThread([&] { mService->RemoveMFCDMThrowawayStorage(); });
  nsCOMPtr<nsIFile> storeRoot;
  ASSERT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(storeRoot)));
  nsAutoString root;
  ASSERT_NS_SUCCEEDED(storeRoot->GetPath(root));
  const auto keySystem = NS_ConvertUTF8toUTF16(kPlayReadyKeySystemName);
  MFCDMStore store;
  nsCOMPtr<nsIFile> own;
  ASSERT_NS_SUCCEEDED(
      MFCDMParent::ResolveStore(root, keySystem, MFCDMStoreType::Throwaway,
                                ""_ns, store, getter_AddRefs(own)));
  ASSERT_TRUE(own);
  nsCOMPtr<nsIFile> tempDir;
  ASSERT_NS_SUCCEEDED(
      NS_GetSpecialDirectory(NS_OS_TEMP_DIR, getter_AddRefs(tempDir)));
  nsCOMPtr<nsIFile> ownParent;
  ASSERT_NS_SUCCEEDED(own->GetParent(getter_AddRefs(ownParent)));
  bool inTemp = false;
  ASSERT_NS_SUCCEEDED(ownParent->Equals(tempDir, &inTemp));
  ASSERT_TRUE(inTemp);

  // The same for another profile, whose stores must stay.
  MFCDMStore otherStore;
  nsCOMPtr<nsIFile> other;
  ASSERT_NS_SUCCEEDED(MFCDMParent::ResolveStore(
      root + u"-other"_ns, keySystem, MFCDMStoreType::Throwaway, ""_ns,
      otherStore, getter_AddRefs(other)));
  ASSERT_TRUE(other);

  RunOnGMPThread([&] { mService->RemoveMFCDMTempStores(); });
  bool exists = true;
  EXPECT_NS_SUCCEEDED(own->Exists(&exists));
  EXPECT_FALSE(exists);
  EXPECT_NS_SUCCEEDED(other->Exists(&exists));
  EXPECT_TRUE(exists);
  EXPECT_NS_SUCCEEDED(other->Remove(true));
}

#if defined(MOZ_SANDBOX) && !defined(MOZ_ASAN)
TEST_F(MFCDMStorageTest, StartupRemovesTheTempStoresInTheCDMAppContainer) {
  // The AppContainer profile of the CDM process exists once such a process ran.
  // Its name is derived here the way the sandbox broker names it.
  char exePath[MAX_PATH];
  DWORD size = ::GetModuleFileNameA(nullptr, exePath, MAX_PATH);
  ASSERT_GT(size, 0u);
  SHA1Sum sha1;
  sha1.update(exePath, size);
  SHA1Sum::Hash hash;
  sha1.finish(hash);
  nsAutoCString hex;
  for (uint8_t byte : hash) {
    hex.AppendPrintf("%02x", byte);
  }
  const nsAutoString package(u"fx.sb.cdm"_ns + NS_ConvertASCIItoUTF16(hex));
  UniqueSidPtr sid;
  HRESULT hr =
      ::CreateAppContainerProfile(package.get(), package.get(), package.get(),
                                  nullptr, 0, getter_Transfers(sid));
  if (hr == E_ACCESSDENIED) {
    GTEST_SKIP() << "This user cannot create AppContainer profiles";
  }
  const bool created = SUCCEEDED(hr);
  auto deleteProfile = MakeScopeExit([&] {
    if (created) {
      ::DeleteAppContainerProfile(package.get());
    }
  });
  ASSERT_TRUE(created || hr == HRESULT_FROM_WIN32(ERROR_ALREADY_EXISTS));

  nsAutoString path;
  ASSERT_TRUE(SandboxBroker::GetMFCDMAppContainerTempDir(path));
  EXPECT_TRUE(StringEndsWith(path, u"\\"_ns + package + u"\\AC\\Temp"_ns,
                             nsCaseInsensitiveStringComparator))
      << NS_ConvertUTF16toUTF8(path).get();
  nsCOMPtr<nsIFile> tempDir;
  ASSERT_NS_SUCCEEDED(NS_NewLocalFile(path, getter_AddRefs(tempDir)));
  nsresult rv = tempDir->Create(nsIFile::DIRECTORY_TYPE, 0700);
  ASSERT_TRUE(NS_SUCCEEDED(rv) || rv == NS_ERROR_FILE_ALREADY_EXISTS);

  nsCOMPtr<nsIFile> storeRoot;
  ASSERT_NS_SUCCEEDED(mService->GetStorageDir(getter_AddRefs(storeRoot)));
  nsAutoString root;
  ASSERT_NS_SUCCEEDED(storeRoot->GetPath(root));
  nsCOMPtr<nsIFile> own;
  ASSERT_NS_SUCCEEDED(tempDir->Clone(getter_AddRefs(own)));
  ASSERT_NS_SUCCEEDED(
      own->AppendNative(MFCDMTempStorePrefix(root) + "gtest"_ns));
  ASSERT_NS_SUCCEEDED(own->Create(nsIFile::DIRECTORY_TYPE, 0700));
  auto removeOwn = MakeScopeExit([&] {
    bool exists = false;
    if (NS_SUCCEEDED(own->Exists(&exists)) && exists) {
      (void)own->Remove(true);
    }
  });
  nsCOMPtr<nsIFile> other;
  ASSERT_NS_SUCCEEDED(tempDir->Clone(getter_AddRefs(other)));
  ASSERT_NS_SUCCEEDED(other->AppendNative(
      MFCDMTempStorePrefix(root + u"-other"_ns) + "gtest"_ns));
  ASSERT_NS_SUCCEEDED(other->Create(nsIFile::DIRECTORY_TYPE, 0700));
  auto removeOther = MakeScopeExit([&] { (void)other->Remove(true); });

  RunOnGMPThread([&] { mService->RemoveMFCDMTempStores(); });
  bool exists = true;
  EXPECT_NS_SUCCEEDED(own->Exists(&exists));
  EXPECT_FALSE(exists);
  EXPECT_NS_SUCCEEDED(other->Exists(&exists));
  EXPECT_TRUE(exists);
}
#endif

#if defined(MOZ_SANDBOX) && !defined(MOZ_ASAN)
constexpr auto kLpacPref = "security.sandbox.utility-wmf-cdm.lpac.enabled";

// Takes the right to change the DACL of aDir away from everyone, the owner
// included, so that granting the CDM process access to it fails.
static void DenyDaclChanges(nsIFile* aDir) {
  nsAutoString path;
  ASSERT_NS_SUCCEEDED(aDir->GetPath(path));
  PSECURITY_DESCRIPTOR sd = nullptr;
  // FILE_ALL_ACCESS without WRITE_DAC and WRITE_OWNER, for the owner only.
  ASSERT_TRUE(::ConvertStringSecurityDescriptorToSecurityDescriptorW(
      L"D:P(A;OICI;0x1301ff;;;OW)", SDDL_REVISION_1, &sd, nullptr));
  BOOL present = FALSE;
  BOOL defaulted = FALSE;
  PACL dacl = nullptr;
  EXPECT_TRUE(::GetSecurityDescriptorDacl(sd, &present, &dacl, &defaulted));
  EXPECT_EQ(::SetNamedSecurityInfoW(
                path.get(), SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                nullptr, nullptr, dacl, nullptr),
            static_cast<DWORD>(ERROR_SUCCESS));
  ::LocalFree(sd);
}

// Undoes DenyDaclChanges the only way the owner can: it moves the content of
// aDir into a new directory with the inherited DACL, which has no grant.
static void RecreateWithInheritedDacl(const nsCOMPtr<nsIFile>& aDir) {
  nsAutoString leaf;
  ASSERT_NS_SUCCEEDED(aDir->GetLeafName(leaf));
  nsCOMPtr<nsIFile> parent;
  ASSERT_NS_SUCCEEDED(aDir->GetParent(getter_AddRefs(parent)));
  ASSERT_NS_SUCCEEDED(aDir->MoveTo(nullptr, leaf + u".locked"_ns));
  nsCOMPtr<nsIFile> locked;
  ASSERT_NS_SUCCEEDED(parent->Clone(getter_AddRefs(locked)));
  ASSERT_NS_SUCCEEDED(locked->Append(leaf + u".locked"_ns));
  nsCOMPtr<nsIFile> dir;
  ASSERT_NS_SUCCEEDED(parent->Clone(getter_AddRefs(dir)));
  ASSERT_NS_SUCCEEDED(dir->Append(leaf));
  ASSERT_NS_SUCCEEDED(dir->Create(nsIFile::DIRECTORY_TYPE, 0700));
  nsCOMPtr<nsIDirectoryEnumerator> entries;
  ASSERT_NS_SUCCEEDED(locked->GetDirectoryEntries(getter_AddRefs(entries)));
  nsCOMPtr<nsIFile> entry;
  while (NS_SUCCEEDED(entries->GetNextFile(getter_AddRefs(entry))) && entry) {
    ASSERT_NS_SUCCEEDED(entry->MoveTo(dir, u""_ns));
  }
  entries->Close();
  ASSERT_NS_SUCCEEDED(locked->Remove(false));
}

// Whether aDir grants the MediaFoundation CDM process read, write and delete.
static bool HasMFCDMGrant(const nsCOMPtr<nsIFile>& aDir) {
  using DeriveFn = BOOL(WINAPI*)(LPCWSTR, PSID**, DWORD*, PSID**, DWORD*);
  auto derive = reinterpret_cast<DeriveFn>(::GetProcAddress(
      ::GetModuleHandleW(L"kernelbase.dll"), "DeriveCapabilitySidsFromName"));
  if (!derive) {
    ADD_FAILURE() << "No DeriveCapabilitySidsFromName";
    return false;
  }
  PSID* groupSids = nullptr;
  DWORD groupCount = 0;
  PSID* sids = nullptr;
  DWORD count = 0;
  if (!derive(L"lpacMediaFoundationCdmData", &groupSids, &groupCount, &sids,
              &count) ||
      !count) {
    ADD_FAILURE() << "Cannot derive the capability SID";
    return false;
  }
  nsAutoString path;
  PACL dacl = nullptr;
  PSECURITY_DESCRIPTOR sd = nullptr;
  bool found = false;
  if (NS_SUCCEEDED(aDir->GetPath(path)) &&
      ::GetNamedSecurityInfoW(path.get(), SE_FILE_OBJECT,
                              DACL_SECURITY_INFORMATION, nullptr, nullptr,
                              &dacl, nullptr, &sd) == ERROR_SUCCESS &&
      dacl) {
    const ACCESS_MASK needed = FILE_GENERIC_READ | FILE_GENERIC_WRITE | DELETE;
    for (DWORD i = 0; i < dacl->AceCount && !found; ++i) {
      ACCESS_ALLOWED_ACE* ace = nullptr;
      if (::GetAce(dacl, i, reinterpret_cast<void**>(&ace)) &&
          ace->Header.AceType == ACCESS_ALLOWED_ACE_TYPE &&
          (ace->Mask & needed) == needed &&
          ::EqualSid(reinterpret_cast<PSID>(&ace->SidStart), sids[0])) {
        found = true;
      }
    }
  }
  ::LocalFree(sd);
  for (DWORD i = 0; i < groupCount; ++i) {
    ::LocalFree(groupSids[i]);
  }
  ::LocalFree(groupSids);
  for (DWORD i = 0; i < count; ++i) {
    ::LocalFree(sids[i]);
  }
  ::LocalFree(sids);
  return found;
}

TEST_F(MFCDMStorageTest, StoreWithoutTheGrantFailsTheNodeIdForAnLpacCDM) {
  if (!ipc::IsUtilitySandboxEnabled(ipc::SandboxingKind::MF_MEDIA_ENGINE_CDM)) {
    GTEST_SKIP() << "The CDM process sandbox is disabled";
  }
  Preferences::SetBool(kLpacPref, true);
  nsCString nodeId =
      GetNodeId(u"https://m.example"_ns, u"https://m.example"_ns);
  ASSERT_TRUE(HasStorageDir(nodeId));
  EXPECT_TRUE(HasMFCDMGrant(StorageDir(nodeId)));

  // The CDM process could not use the store, so the request fails and the CDM
  // falls back to a throwaway store.
  nsCOMPtr<nsIFile> dir = StorageDir(nodeId);
  DenyDaclChanges(dir);
  nsCString again;
  EXPECT_NS_FAILED(
      TryGetNodeId(u"https://m.example"_ns, u"https://m.example"_ns, again));

  Preferences::ClearUser(kLpacPref);
  ForgetThisSite(u"m.example"_ns);
}

TEST_F(MFCDMStorageTest, NoGrantIsNeededForACDMOutsideAnLpac) {
  Preferences::SetBool(kLpacPref, false);
  nsCString nodeId =
      GetNodeId(u"https://n.example"_ns, u"https://n.example"_ns);
  ASSERT_TRUE(HasStorageDir(nodeId));

  nsCOMPtr<nsIFile> dir = StorageDir(nodeId);
  DenyDaclChanges(dir);
  EXPECT_EQ(GetNodeId(u"https://n.example"_ns, u"https://n.example"_ns),
            nodeId);

  Preferences::ClearUser(kLpacPref);
  ForgetThisSite(u"n.example"_ns);
}

TEST_F(MFCDMStorageTest, StoresGetTheGrantOutsideAnLpacToo) {
  // A store made while the CDM process runs without an LPAC must still work
  // when the LPAC is turned on later.
  Preferences::SetBool(kLpacPref, false);
  nsCString nodeId =
      GetNodeId(u"https://o.example"_ns, u"https://o.example"_ns);
  ASSERT_TRUE(HasStorageDir(nodeId));
  EXPECT_TRUE(HasMFCDMGrant(StorageDir(nodeId)));

  Preferences::ClearUser(kLpacPref);
  ForgetThisSite(u"o.example"_ns);
}

TEST_F(MFCDMStorageTest, FailedGrantIsRetriedOnTheSameStore) {
  if (!ipc::IsUtilitySandboxEnabled(ipc::SandboxingKind::MF_MEDIA_ENGINE_CDM)) {
    GTEST_SKIP() << "The CDM process sandbox is disabled";
  }
  Preferences::SetBool(kLpacPref, true);
  nsCString nodeId =
      GetNodeId(u"https://p.example"_ns, u"https://p.example"_ns);
  nsCOMPtr<nsIFile> dir = StorageDir(nodeId);
  nsCOMPtr<nsIFile> record;
  ASSERT_NS_SUCCEEDED(dir->Clone(getter_AddRefs(record)));
  ASSERT_NS_SUCCEEDED(record->AppendNative("mspr.hds"_ns));
  ASSERT_NS_SUCCEEDED(record->Create(nsIFile::NORMAL_FILE_TYPE, 0600));

  DenyDaclChanges(dir);
  nsCString failed;
  EXPECT_NS_FAILED(
      TryGetNodeId(u"https://p.example"_ns, u"https://p.example"_ns, failed));

  // Once the grant can be set again, the next request sets it on the same
  // store, with its content, and returns the same node ID.
  RecreateWithInheritedDacl(StorageDir(nodeId));
  ASSERT_FALSE(HasMFCDMGrant(StorageDir(nodeId)));
  EXPECT_EQ(GetNodeId(u"https://p.example"_ns, u"https://p.example"_ns),
            nodeId);
  EXPECT_TRUE(HasMFCDMGrant(StorageDir(nodeId)));
  bool exists = false;
  EXPECT_NS_SUCCEEDED(record->Exists(&exists));
  EXPECT_TRUE(exists);

  Preferences::ClearUser(kLpacPref);
  ForgetThisSite(u"p.example"_ns);
}

#endif

TEST_F(MFCDMStorageTest, MalformedNodeIdIsReplaced) {
  // A salt that cannot name a store, by its length or its characters, must not
  // block the site: it gets a new node ID and store.
  for (const auto& malformed :
       {"short"_ns, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns,
        "AAAAAAAAAAAAAAA/AAAAAAAAAAAAAAAA"_ns}) {
    nsCString nodeId =
        GetNodeId(u"https://s.example"_ns, u"https://s.example"_ns);
    nsCOMPtr<nsIFile> record = NodeIdRecord(nodeId);
    ASSERT_TRUE(record);
    nsCOMPtr<nsIFile> salt;
    ASSERT_NS_SUCCEEDED(record->Clone(getter_AddRefs(salt)));
    ASSERT_NS_SUCCEEDED(salt->AppendNative("salt"_ns));
    WriteFile(salt, malformed);

    nsCString newNodeId =
        GetNodeId(u"https://s.example"_ns, u"https://s.example"_ns);
    EXPECT_TRUE(IsValidGMPNodeIdSalt(newNodeId)) << malformed.get();
    EXPECT_NE(newNodeId, nodeId);
    EXPECT_TRUE(HasStorageDir(newNodeId));
    EXPECT_EQ(GetNodeId(u"https://s.example"_ns, u"https://s.example"_ns),
              newNodeId);
  }
  ForgetThisSite(u"s.example"_ns);
}

TEST_F(MFCDMStorageTest, OnlyNodeIdSaltsAreValidStoreNames) {
  // A real node ID is a valid store name.
  EXPECT_TRUE(IsValidGMPNodeIdSalt(
      GetNodeId(u"https://f.example"_ns, u"https://f.example"_ns)));
  EXPECT_TRUE(IsValidGMPNodeIdSalt("AZaz09+_=AZaz09+_=AZaz09+_=AZaz0"_ns));

  // Anything that could name another directory, or has a wrong length, is not.
  const nsLiteralCString invalid[] = {
      ""_ns,
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns,
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns,
      "..AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns,
      "AAAAAAAAAAAAAAA/AAAAAAAAAAAAAAAA"_ns,
      "AAAAAAAAAAAAAAA\\AAAAAAAAAAAAAAAA"_ns,
      "C:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns,
      "-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"_ns,
  };
  for (const auto& nodeId : invalid) {
    EXPECT_FALSE(IsValidGMPNodeIdSalt(nodeId)) << nodeId.get();
  }
}
