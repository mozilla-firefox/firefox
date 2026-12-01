/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "QuotaManagerDependencyFixture.h"

#include "Constants.h"
#include "DirectoryMetadata.h"
#include "QuotaManagerTestHelpers.h"
#include "mozIStorageConnection.h"
#include "mozIStorageService.h"
#include "mozIStorageStatement.h"
#include "mozStorageCID.h"
#include "mozilla/BasePrincipal.h"
#include "mozilla/TimeStamp.h"
#include "mozilla/dom/ScriptSettings.h"
#include "mozilla/dom/quota/QuotaManagerService.h"
#include "mozilla/dom/quota/ResultExtensions.h"
#include "mozilla/dom/quota/StreamUtils.h"
#include "mozilla/dom/quota/UsageInfo.h"
#include "mozilla/gtest/MozAssertions.h"
#include "mozilla/ipc/BackgroundUtils.h"
#include "mozilla/ipc/PBackgroundSharedTypes.h"
#include "nsIBinaryInputStream.h"
#include "nsIEventTarget.h"
#include "nsIPrefBranch.h"
#include "nsIPrefService.h"
#include "nsIQuotaCallbacks.h"
#include "nsIQuotaRequests.h"
#include "nsIVariant.h"
#include "nsNetCID.h"
#include "nsScriptSecurityManager.h"
#include "nsThreadUtils.h"

namespace mozilla::dom::quota::test {

namespace {

class RequestResolver final : public nsIQuotaCallback {
 public:
  RequestResolver() : mDone(false) {}

  bool IsDone() const { return mDone; }

  NS_DECL_ISUPPORTS

  NS_IMETHOD OnComplete(nsIQuotaRequest* aRequest) override {
    mDone = true;

    return NS_OK;
  }

 private:
  ~RequestResolver() = default;

  bool mDone;
};

void CreateContentPrincipalInfo(const nsACString& aOrigin,
                                mozilla::ipc::PrincipalInfo& aPrincipalInfo) {
  nsCOMPtr<nsIPrincipal> principal =
      BasePrincipal::CreateContentPrincipal(aOrigin);
  QM_TRY(MOZ_TO_RESULT(principal), QM_TEST_FAIL);

  mozilla::ipc::PrincipalInfo principalInfo;
  QM_TRY(MOZ_TO_RESULT(PrincipalToPrincipalInfo(principal, &aPrincipalInfo)),
         QM_TEST_FAIL);
}

}  // namespace

NS_IMPL_ISUPPORTS(RequestResolver, nsIQuotaCallback)

// static
void QuotaManagerDependencyFixture::WaitForCondition(
    const std::function<bool()>& aCondition) {
  const auto deadline = TimeStamp::Now() + TimeDuration::FromSeconds(10);
  while (!aCondition()) {
    ASSERT_FALSE(HasFatalFailure());
    ASSERT_TRUE(TimeStamp::Now() < deadline)
    << "Condition did not become true";
    bool elapsed = false;
    RefPtr<CancelableRunnable> timer = NS_NewCancelableRunnableFunction(
        "QuotaManager test poll", [&] { elapsed = true; });
    ASSERT_NS_SUCCEEDED(
        NS_DelayedDispatchToCurrentThread(do_AddRef(timer), 10));
    SpinEventLoopUntil("QuotaManager test poll"_ns, [&] { return elapsed; });
    timer->Cancel();
  }
}

// static
void QuotaManagerDependencyFixture::InitializeFixture() {
  // Some QuotaManagerService methods fail if the testing pref is not set.
  nsCOMPtr<nsIPrefBranch> prefs = do_GetService(NS_PREFSERVICE_CONTRACTID);

  prefs->SetBoolPref("dom.quotaManager.testing", true);

  // The first initialization of storage service must be done on the main
  // thread.
  nsCOMPtr<mozIStorageService> storageService =
      do_GetService(MOZ_STORAGE_SERVICE_CONTRACTID);
  ASSERT_TRUE(storageService);

  // The stream transport service registers a main thread observer when it is
  // first created, and OPFS creates it from the PBackground thread.
  nsCOMPtr<nsIEventTarget> streamTransportService =
      do_GetService(NS_STREAMTRANSPORTSERVICE_CONTRACTID);
  ASSERT_TRUE(streamTransportService);

  nsIObserver* observer = QuotaManager::GetObserver();
  ASSERT_TRUE(observer);

  nsresult rv = observer->Observe(nullptr, "profile-do-change", nullptr);
  ASSERT_NS_SUCCEEDED(rv);

  rv = observer->Observe(nullptr, "contextual-identity-service-load-finished",
                         nullptr);
  ASSERT_NS_SUCCEEDED(rv);

  // Force creation of the quota manager.
  ASSERT_NO_FATAL_FAILURE(EnsureQuotaManager());

  QuotaManager* quotaManager = QuotaManager::Get();
  ASSERT_TRUE(quotaManager);

  ASSERT_TRUE(quotaManager->OwningThread());

  sBackgroundTarget = quotaManager->OwningThread();
}

// static
void QuotaManagerDependencyFixture::ShutdownFixture() {
  nsCOMPtr<nsIPrefBranch> prefs = do_GetService(NS_PREFSERVICE_CONTRACTID);

  prefs->SetBoolPref("dom.quotaManager.testing", false);

  nsIObserver* observer = QuotaManager::GetObserver();
  ASSERT_TRUE(observer);

  nsresult rv = observer->Observe(nullptr, "profile-before-change-qm", nullptr);
  ASSERT_NS_SUCCEEDED(rv);

  PerformOnBackgroundThread([]() { QuotaManager::Reset(); });

  sBackgroundTarget = nullptr;
}

// static
void QuotaManagerDependencyFixture::InitializeStorage() {
  PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->InitializeStorage());
  });
}

// static
void QuotaManagerDependencyFixture::StorageInitialized(bool* aResult) {
  ASSERT_TRUE(aResult);

  PerformOnBackgroundThread([aResult]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    auto value = Await(quotaManager->StorageInitialized());
    if (value.IsResolve()) {
      *aResult = value.ResolveValue();
    } else {
      *aResult = false;
    }
  });
}

// static
void QuotaManagerDependencyFixture::AssertStorageInitialized() {
  bool result;
  ASSERT_NO_FATAL_FAILURE(StorageInitialized(&result));
  ASSERT_TRUE(result);
}

// static
void QuotaManagerDependencyFixture::AssertStorageNotInitialized() {
  bool result;
  ASSERT_NO_FATAL_FAILURE(StorageInitialized(&result));
  ASSERT_FALSE(result);
}

// static
void QuotaManagerDependencyFixture::ClearStorage() {
  PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->ClearStorage());
  });
}

// static
void QuotaManagerDependencyFixture::ShutdownStorage() {
  PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->ShutdownStorage());
  });
}

// static
void QuotaManagerDependencyFixture::InitializeTemporaryStorage() {
  PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->InitializeTemporaryStorage());
  });
}

// static
void QuotaManagerDependencyFixture::TemporaryStorageInitialized(bool* aResult) {
  ASSERT_TRUE(aResult);

  PerformOnBackgroundThread([aResult]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    auto value = Await(quotaManager->TemporaryStorageInitialized());
    if (value.IsResolve()) {
      *aResult = value.ResolveValue();
    } else {
      *aResult = false;
    }
  });
}

// static
void QuotaManagerDependencyFixture::AssertTemporaryStorageInitialized() {
  bool result;
  ASSERT_NO_FATAL_FAILURE(TemporaryStorageInitialized(&result));
  ASSERT_TRUE(result);
}

// static
void QuotaManagerDependencyFixture::AssertTemporaryStorageNotInitialized() {
  bool result;
  ASSERT_NO_FATAL_FAILURE(TemporaryStorageInitialized(&result));
  ASSERT_FALSE(result);
}

// static
void QuotaManagerDependencyFixture::ShutdownTemporaryStorage() {
  // TODO: It would be nice to have a dedicated operation for shutting down
  // temporary storage.
  ASSERT_NO_FATAL_FAILURE(ShutdownStorage());
  ASSERT_NO_FATAL_FAILURE(InitializeStorage());
}

// static
void QuotaManagerDependencyFixture::InitializeTemporaryOrigin(
    const OriginMetadata& aOriginMetadata, bool aCreateIfNonExistent) {
  PerformOnBackgroundThread([aOriginMetadata, aCreateIfNonExistent]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->InitializeTemporaryOrigin(aOriginMetadata,
                                                  aCreateIfNonExistent));
  });
}

// static
void QuotaManagerDependencyFixture::TemporaryOriginInitialized(
    const OriginMetadata& aOriginMetadata, bool* aResult) {
  ASSERT_TRUE(aResult);

  PerformOnBackgroundThread([aOriginMetadata, aResult]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    auto value =
        Await(quotaManager->TemporaryOriginInitialized(aOriginMetadata));
    if (value.IsResolve()) {
      *aResult = value.ResolveValue();
    } else {
      *aResult = false;
    }
  });
}

// static
void QuotaManagerDependencyFixture::AssertTemporaryOriginInitialized(
    const OriginMetadata& aOriginMetadata) {
  bool result;
  ASSERT_NO_FATAL_FAILURE(TemporaryOriginInitialized(aOriginMetadata, &result));
  ASSERT_TRUE(result);
}

// static
void QuotaManagerDependencyFixture::AssertTemporaryOriginNotInitialized(
    const OriginMetadata& aOriginMetadata) {
  bool result;
  ASSERT_NO_FATAL_FAILURE(TemporaryOriginInitialized(aOriginMetadata, &result));
  ASSERT_FALSE(result);
}

// static
void QuotaManagerDependencyFixture::SaveOriginAccessTime(
    const OriginMetadata& aOriginMetadata) {
  PerformOnBackgroundThread([aOriginMetadata]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    auto value = Await(quotaManager->SaveOriginAccessTime(aOriginMetadata));
    MOZ_RELEASE_ASSERT(value.IsResolve());
  });
}

// static
void QuotaManagerDependencyFixture::GetOriginUsage(
    const OriginMetadata& aOriginMetadata, UsageInfo* aResult) {
  ASSERT_TRUE(aResult);

  mozilla::ipc::PrincipalInfo principalInfo;
  ASSERT_NO_FATAL_FAILURE(
      CreateContentPrincipalInfo(aOriginMetadata.mOrigin, principalInfo));

  PerformOnBackgroundThread(
      [aResult, principalInfo = std::move(principalInfo)]() {
        QuotaManager* quotaManager = QuotaManager::Get();
        ASSERT_TRUE(quotaManager);

        auto value = Await(quotaManager->GetOriginUsage(principalInfo));
        if (value.IsResolve()) {
          *aResult = value.ResolveValue();
        } else {
          *aResult = UsageInfo();
        }
      });
}

// static
void QuotaManagerDependencyFixture::GetCachedOriginUsage(
    const OriginMetadata& aOriginMetadata, UsageInfo* aResult) {
  ASSERT_TRUE(aResult);

  mozilla::ipc::PrincipalInfo principalInfo;
  ASSERT_NO_FATAL_FAILURE(
      CreateContentPrincipalInfo(aOriginMetadata.mOrigin, principalInfo));

  PerformOnBackgroundThread(
      [aResult, principalInfo = std::move(principalInfo)]() {
        QuotaManager* quotaManager = QuotaManager::Get();
        ASSERT_TRUE(quotaManager);

        auto value = Await(quotaManager->GetCachedOriginUsage(principalInfo));
        if (value.IsResolve()) {
          *aResult = UsageInfo(DatabaseUsageType(Some(value.ResolveValue())));
        } else {
          *aResult = UsageInfo();
        }
      });
}

// static
void QuotaManagerDependencyFixture::ClearStoragesForOrigin(
    const OriginMetadata& aOriginMetadata) {
  mozilla::ipc::PrincipalInfo principalInfo;
  ASSERT_NO_FATAL_FAILURE(
      CreateContentPrincipalInfo(aOriginMetadata.mOrigin, principalInfo));

  PerformOnBackgroundThread([principalInfo = std::move(principalInfo)]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->ClearStoragesForOrigin(/* aPersistenceType */ Nothing(),
                                               principalInfo));
  });
}

// static
void QuotaManagerDependencyFixture::InitializePersistentClient(
    const ClientMetadata& aClientMetadata) {
  PerformOnBackgroundThread([aClientMetadata]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->InitializePersistentClient(aClientMetadata));
  });
}

// static
void QuotaManagerDependencyFixture::InitializeTemporaryClient(
    const ClientMetadata& aClientMetadata, bool aCreateIfNonExistent) {
  PerformOnBackgroundThread([aClientMetadata, aCreateIfNonExistent]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    Await(quotaManager->InitializeTemporaryClient(aClientMetadata,
                                                  aCreateIfNonExistent));
  });
}

// static
CStringArray QuotaManagerDependencyFixture::ListOrigins() {
  auto result = PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    auto value = Await(quotaManager->ListOrigins());
    MOZ_RELEASE_ASSERT(value.IsResolve());

    return std::move(value.ResolveValue());
  });

  return result;
}

// static
CStringArray QuotaManagerDependencyFixture::ListCachedOrigins() {
  auto result = PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    auto value = Await(quotaManager->ListCachedOrigins());
    MOZ_RELEASE_ASSERT(value.IsResolve());

    return std::move(value.ResolveValue());
  });

  return result;
}

// static
void QuotaManagerDependencyFixture::ClearStoragesForOriginAttributesPattern(
    const nsAString& aPattern) {
  OriginAttributesPattern pattern;
  MOZ_ALWAYS_TRUE(pattern.Init(aPattern));

  PerformOnBackgroundThread([&pattern]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    auto value =
        Await(quotaManager->ClearStoragesForOriginAttributesPattern(pattern));
    MOZ_RELEASE_ASSERT(value.IsResolve());
  });
}

// static
void QuotaManagerDependencyFixture::ProcessPendingNormalOriginOperations() {
  PerformOnBackgroundThread([]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    quotaManager->ProcessPendingNormalOriginOperations();
  });
}

// static
Maybe<OriginStateMetadata>
QuotaManagerDependencyFixture::GetCachedOriginStateMetadataForTesting(
    const OriginMetadata& aOriginMetadata) {
  return PerformOnIOThread([aOriginMetadata]() -> Maybe<OriginStateMetadata> {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    return quotaManager->GetCachedOriginStateMetadataForTesting(
        aOriginMetadata);
  });
}

// static
Maybe<OriginStateMetadata>
QuotaManagerDependencyFixture::GetOriginStateMetadata(
    const OriginMetadata& aOriginMetadata) {
  const auto result =
      PerformOnIOThread([aOriginMetadata]() -> Maybe<OriginStateMetadata> {
        QuotaManager* quotaManager = QuotaManager::Get();
        MOZ_RELEASE_ASSERT(quotaManager);

        return quotaManager->GetOriginStateMetadata(aOriginMetadata);
      });

  return result;
}

// static
Maybe<OriginStateMetadata>
QuotaManagerDependencyFixture::LoadDirectoryMetadataHeader(
    const OriginMetadata& aOriginMetadata) {
  auto result = PerformOnIOThread([aOriginMetadata]()
                                      -> Maybe<OriginStateMetadata> {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    auto directoryRes = quotaManager->GetOriginDirectory(aOriginMetadata);
    MOZ_RELEASE_ASSERT(directoryRes.isOk());

    auto directory = directoryRes.unwrap();

    bool exists;
    nsresult rv = directory->Exists(&exists);
    MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

    if (!exists) {
      return Nothing();
    }

    auto streamResult = GetBinaryInputStream(
        *directory, nsLiteralString(METADATA_V2_FILE_NAME));
    MOZ_RELEASE_ASSERT(streamResult.isOk());
    const auto& stream = streamResult.unwrap();

    FullOriginMetadata fullOriginMetadata;
    MOZ_RELEASE_ASSERT(
        quota::ReadDirectoryMetadataHeader(*stream, fullOriginMetadata).isOk());

    return Some(OriginStateMetadata(fullOriginMetadata));
  });

  return result;
}

// static
Maybe<OriginStateMetadata>
QuotaManagerDependencyFixture::LoadOriginStateMetadataFromDB(
    const OriginMetadata& aOriginMetadata) {
  const auto result =
      PerformOnIOThread([aOriginMetadata]() -> Maybe<OriginStateMetadata> {
        QuotaManager* quotaManager = QuotaManager::Get();
        MOZ_RELEASE_ASSERT(quotaManager);

        nsCOMPtr<nsIFile> dbFile;
        nsresult rv = NS_NewLocalFile(quotaManager->GetBasePath(),
                                      getter_AddRefs(dbFile));
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        rv = dbFile->Append(quotaManager->GetStorageName() + kSQLiteSuffix);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        nsCOMPtr<mozIStorageService> ss =
            do_GetService(MOZ_STORAGE_SERVICE_CONTRACTID);
        MOZ_RELEASE_ASSERT(ss);

        nsCOMPtr<mozIStorageConnection> conn;
        rv = ss->OpenUnsharedDatabase(dbFile,
                                      mozIStorageService::CONNECTION_DEFAULT,
                                      getter_AddRefs(conn));
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        nsCOMPtr<mozIStorageStatement> stmt;
        rv = conn->CreateStatement(
            nsLiteralCString(
                "SELECT last_access_time, last_maintenance_date, "
                "metadata_flags FROM origin "
                "WHERE repository_id = :repository_id AND origin = :origin"),
            getter_AddRefs(stmt));
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        rv = stmt->BindInt32ByName("repository_id"_ns,
                                   aOriginMetadata.mPersistenceType);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        rv = stmt->BindUTF8StringByName("origin"_ns, aOriginMetadata.mOrigin);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        bool hasResult;
        rv = stmt->ExecuteStep(&hasResult);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        if (!hasResult) {
          rv = conn->Close();
          MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));
          return Nothing();
        }

        OriginStateMetadata metadata;
        rv = stmt->GetInt64(0, &metadata.mLastAccessTime);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        rv = stmt->GetInt32(1, &metadata.mLastMaintenanceDate);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        int32_t flags;
        rv = stmt->GetInt32(2, &flags);
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));
        metadata.FromMetadataFlags(static_cast<uint32_t>(flags));

        rv = stmt->Finalize();
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        rv = conn->Close();
        MOZ_RELEASE_ASSERT(NS_SUCCEEDED(rv));

        return Some(metadata);
      });

  return result;
}

// static
void QuotaManagerDependencyFixture::MarkOriginRowDirtyInDB(
    const OriginMetadata& aOriginMetadata) {
  PerformOnIOThread([aOriginMetadata]() {
    QuotaManager* quotaManager = QuotaManager::Get();
    ASSERT_TRUE(quotaManager);

    nsCOMPtr<nsIFile> dbFile;
    nsresult rv =
        NS_NewLocalFile(quotaManager->GetBasePath(), getter_AddRefs(dbFile));
    ASSERT_NS_SUCCEEDED(rv);

    rv = dbFile->Append(quotaManager->GetStorageName() + kSQLiteSuffix);
    ASSERT_NS_SUCCEEDED(rv);

    nsCOMPtr<mozIStorageService> ss =
        do_GetService(MOZ_STORAGE_SERVICE_CONTRACTID);
    ASSERT_TRUE(ss);

    nsCOMPtr<mozIStorageConnection> conn;
    rv = ss->OpenUnsharedDatabase(
        dbFile, mozIStorageService::CONNECTION_DEFAULT, getter_AddRefs(conn));
    ASSERT_NS_SUCCEEDED(rv);

    nsCOMPtr<mozIStorageStatement> stmt;
    rv = conn->CreateStatement(
        nsLiteralCString("UPDATE origin SET metadata_flags = "
                         "metadata_flags | :dirty "
                         "WHERE repository_id = :repository_id "
                         "AND origin = :origin"),
        getter_AddRefs(stmt));
    ASSERT_NS_SUCCEEDED(rv);

    rv = stmt->BindInt32ByName("dirty"_ns, DirectoryMetadataFlags::Dirty);
    ASSERT_NS_SUCCEEDED(rv);

    rv = stmt->BindInt32ByName("repository_id"_ns,
                               aOriginMetadata.mPersistenceType);
    ASSERT_NS_SUCCEEDED(rv);

    rv = stmt->BindUTF8StringByName("origin"_ns, aOriginMetadata.mOrigin);
    ASSERT_NS_SUCCEEDED(rv);

    rv = stmt->Execute();
    ASSERT_NS_SUCCEEDED(rv);

    rv = stmt->Finalize();
    ASSERT_NS_SUCCEEDED(rv);

    rv = conn->Close();
    ASSERT_NS_SUCCEEDED(rv);
  });
}

// static
uint64_t QuotaManagerDependencyFixture::TotalDirectoryIterations() {
  const auto result = PerformOnIOThread([]() -> uint64_t {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    return quotaManager->TotalDirectoryIterations();
  });

  return result;
}

// static
uint64_t QuotaManagerDependencyFixture::SaveOriginAccessTimeCount() {
  const auto result = PerformOnBackgroundThread([]() -> uint64_t {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    return quotaManager->SaveOriginAccessTimeCount();
  });

  return result;
}

// static
uint64_t QuotaManagerDependencyFixture::SaveOriginAccessTimeCountInternal() {
  const auto result = PerformOnIOThread([]() -> uint64_t {
    QuotaManager* quotaManager = QuotaManager::Get();
    MOZ_RELEASE_ASSERT(quotaManager);

    return quotaManager->SaveOriginAccessTimeCountInternal();
  });

  return result;
}

// static
PrincipalMetadata QuotaManagerDependencyFixture::GetTestPrincipalMetadata() {
  return GetPrincipalMetadata("example.com"_ns, "http://example.com"_ns);
}

// static
OriginMetadata
QuotaManagerDependencyFixture::GetTestPersistentOriginMetadata() {
  return {GetTestPrincipalMetadata(), PERSISTENCE_TYPE_PERSISTENT};
}

// static
ClientMetadata
QuotaManagerDependencyFixture::GetTestPersistentClientMetadata() {
  return {GetTestPersistentOriginMetadata(), Client::SDB};
}

// static
OriginMetadata QuotaManagerDependencyFixture::GetTestOriginMetadata() {
  return {GetTestPrincipalMetadata(), PERSISTENCE_TYPE_DEFAULT};
}

// static
ClientMetadata QuotaManagerDependencyFixture::GetTestClientMetadata() {
  return {GetTestOriginMetadata(), Client::SDB};
}

// static
OriginMetadata QuotaManagerDependencyFixture::GetTestPrivateOriginMetadata() {
  return {GetTestPrincipalMetadata(), PERSISTENCE_TYPE_PRIVATE};
}

// static
ClientMetadata QuotaManagerDependencyFixture::GetTestPrivateClientMetadata() {
  return {GetTestPrivateOriginMetadata(), Client::SDB};
}

// static
PrincipalMetadata
QuotaManagerDependencyFixture::GetOtherTestPrincipalMetadata() {
  return GetPrincipalMetadata("other-example.com"_ns,
                              "http://other-example.com"_ns);
}

// static
OriginMetadata QuotaManagerDependencyFixture::GetOtherTestOriginMetadata() {
  return {GetOtherTestPrincipalMetadata(), PERSISTENCE_TYPE_DEFAULT};
}

// static
ClientMetadata QuotaManagerDependencyFixture::GetOtherTestClientMetadata() {
  return {GetOtherTestOriginMetadata(), Client::SDB};
}

// static
void QuotaManagerDependencyFixture::EnsureQuotaManager() {
  // This is needed to satisfy the IsCallerChrome check in
  // QuotaManagerService::StorageName. In more detail, accessing the Subject
  // Principal without an AutoJSAPI on the stack is forbidden.
  AutoJSAPI jsapi;

  bool ok = jsapi.Init(xpc::PrivilegedJunkScope());
  ASSERT_TRUE(ok);

  nsCOMPtr<nsIQuotaManagerService> qms = QuotaManagerService::GetOrCreate();
  ASSERT_TRUE(qms);

  // In theory, any nsIQuotaManagerService method which ensures quota manager
  // on the PBackground thread, could be called here. `StorageName` was chosen
  // because it doesn't need to do any directory locking or IO.
  // XXX Consider adding a dedicated nsIQuotaManagerService method for this.
  nsCOMPtr<nsIQuotaRequest> request;
  nsresult rv = qms->StorageName(getter_AddRefs(request));
  ASSERT_NS_SUCCEEDED(rv);

  RefPtr<RequestResolver> resolver = new RequestResolver();

  rv = request->SetCallback(resolver);
  ASSERT_NS_SUCCEEDED(rv);

  SpinEventLoopUntil("Promise is fulfilled"_ns,
                     [&resolver]() { return resolver->IsDone(); });
}

constinit nsCOMPtr<nsISerialEventTarget>
    QuotaManagerDependencyFixture::sBackgroundTarget;

}  // namespace mozilla::dom::quota::test
