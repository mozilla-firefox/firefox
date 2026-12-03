/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_QUOTA_QUOTAPARENT_H_
#define DOM_QUOTA_QUOTAPARENT_H_

#include "mozilla/Result.h"
#include "mozilla/dom/quota/PQuotaParent.h"
#include "nsISupportsImpl.h"

namespace mozilla::dom::quota {

class Quota final : public PQuotaParent {
#ifdef DEBUG
  bool mActorDestroyed = false;
#endif

 public:
  Quota() = default;

  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(mozilla::dom::quota::Quota, override)

 private:
  ~Quota();

  bool TrustParams() const;

  // Verifies that this actor is managed by the parent process. Operations
  // which are not scoped to a single origin must never be performed on behalf
  // of a content process.
  mozilla::Result<mozilla::Ok, nsresult> VerifyIsParentProcessActor() const;

  // Verifies that the principal info is structurally valid and that the actor
  // which sent it could actually be hosting the corresponding origin. Content
  // processes must never be able to act on other origins than their own.
  bool VerifyPrincipalInfo(const PrincipalInfo& aPrincipalInfo) const;

  mozilla::Result<PrincipalInfo, nsresult> VerifyPrincipalInfo(
      Tainted<PrincipalInfo>&& aPrincipalInfo) const;

  bool VerifyRequestParams(const RequestParams& aParams) const;

  // IPDL methods.
  virtual void ActorDestroy(ActorDestroyReason aWhy) override;

  virtual PQuotaRequestParent* AllocPQuotaRequestParent(
      const RequestParams& aParams) override;

  virtual mozilla::ipc::IPCResult RecvPQuotaRequestConstructor(
      PQuotaRequestParent* aActor, const RequestParams& aParams) override;

  virtual bool DeallocPQuotaRequestParent(PQuotaRequestParent* aActor) override;

  virtual mozilla::ipc::IPCResult RecvStorageInitialized(
      StorageInitializedResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvPersistentStorageInitialized(
      PersistentStorageInitializedResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvTemporaryStorageInitialized(
      TemporaryStorageInitializedResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvFlushDirtyOriginInfos(
      FlushDirtyOriginInfosResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvTemporaryGroupInitialized(
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      TemporaryGroupInitializedResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvPersistentOriginInitialized(
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      PersistentOriginInitializedResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvTemporaryOriginInitialized(
      const PersistenceType& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      TemporaryOriginInitializedResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvInitializeStorage(
      InitializeStorageResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvInitializePersistentStorage(
      InitializePersistentStorageResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvInitializeAllTemporaryOrigins(
      InitializeAllTemporaryOriginsResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvInitializeTemporaryGroup(
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      InitializeTemporaryGroupResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvInitializePersistentOrigin(
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      InitializePersistentOriginResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvInitializeTemporaryOrigin(
      const PersistenceType& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo, const bool& aCreateIfNonExistent,
      InitializeTemporaryOriginResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvInitializePersistentClient(
      Tainted<PrincipalInfo>&& aPrincipalInfo, const Type& aClientType,
      InitializePersistentClientResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvInitializeTemporaryClient(
      const PersistenceType& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo, const Type& aClientType,
      const bool& aCreateIfNonExistent,
      InitializeTemporaryClientResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvInitializeTemporaryStorage(
      InitializeTemporaryStorageResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvGetUsage(
      const bool& aGetAll,
      ManagedEndpoint<PQuotaUsageRequestParent>&& aParentEndpoint,
      GetUsageResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvGetOriginUsage(
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      ManagedEndpoint<PQuotaUsageRequestParent>&& aParentEndpoint,
      GetOriginUsageResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvGetCachedOriginUsage(
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      GetCachedOriginUsageResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvListOrigins(
      ListOriginsResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvListCachedOrigins(
      ListCachedOriginsResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvClearStoragesForOrigin(
      const Maybe<PersistenceType>& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      ClearStoragesForOriginResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvClearStoragesForClient(
      const Maybe<PersistenceType>& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo, const Type& aClientType,
      ClearStoragesForClientResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvClearStoragesForOriginPrefix(
      const Maybe<PersistenceType>& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      ClearStoragesForOriginPrefixResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvClearStoragesForOriginAttributesPattern(
      const OriginAttributesPattern& aPattern,
      ClearStoragesForOriginAttributesPatternResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvClearStoragesForPrivateBrowsing(
      ClearStoragesForPrivateBrowsingResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvClearStorage(
      ClearStorageResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvShutdownStoragesForOrigin(
      const Maybe<PersistenceType>& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo,
      ShutdownStoragesForOriginResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvShutdownStoragesForClient(
      const Maybe<PersistenceType>& aPersistenceType,
      Tainted<PrincipalInfo>&& aPrincipalInfo, const Type& aClientType,
      ShutdownStoragesForClientResolver&& aResolve) override;

  virtual mozilla::ipc::IPCResult RecvShutdownStorage(
      ShutdownStorageResolver&& aResolver) override;

  virtual mozilla::ipc::IPCResult RecvStartIdleMaintenance() override;

  virtual mozilla::ipc::IPCResult RecvStopIdleMaintenance() override;

  virtual mozilla::ipc::IPCResult RecvAbortOperationsForProcess(
      const ContentParentId& aContentParentId) override;

  virtual mozilla::ipc::IPCResult RecvSetThumbnailPrivateIdentityId(
      const uint32_t& aThumbnailPrivateIdentityId) override;
};

already_AddRefed<PQuotaParent> AllocPQuotaParent();

}  // namespace mozilla::dom::quota

#endif  // DOM_QUOTA_QUOTAPARENT_H_
