/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "OriginInfo.h"

#include "DirtyTrackingAutoLock.h"
#include "GroupInfo.h"
#include "GroupInfoPair.h"
#include "OriginUpserter.h"
#include "mozIStorageConnection.h"
#include "mozIStorageStatement.h"
#include "mozilla/MathAlgorithms.h"
#include "mozilla/dom/quota/AssertionsImpl.h"
#include "mozilla/dom/quota/QuotaCommon.h"
#include "mozilla/dom/quota/ResultExtensions.h"
#include "mozilla/dom/quota/UsageInfo.h"
#include "mozilla/glean/DomQuotaMetrics.h"

#define CHECK_USAGE() \
  CheckIfUsageIsConsistent("OriginInfo::"_ns + nsDependentCString(__func__))

namespace mozilla::dom::quota {

// This constructor is called from the "QuotaManager IO" thread and so we
// can't check if the principal has a WebExtensionPolicy instance associated
// to it, and even besides that if the extension is currently disabled (and so
// no WebExtensionPolicy instance would actually exist) its stored data
// shouldn't be cleared until the extension is uninstalled and so here we
// resort to check the origin scheme instead to initialize mIsNonEvictable.
// ai: origins are non-evictable too, because their AI-generated content is
// only removed when the page or task owning it is deleted (see
// QuotaManager::CollectOriginsForEviction).
OriginInfo::OriginInfo(GroupInfo* aGroupInfo, const nsACString& aOrigin,
                       const nsACString& aStorageOrigin, bool aIsPrivate,
                       bool aIsEncrypted, const ClientUsageArray& aClientUsages,
                       int64_t aUsage, int64_t aAccessTime,
                       int32_t aMaintenanceDate, bool aPersisted,
                       bool aDirectoryExists)
    : mGroupInfo(aGroupInfo),
      mOrigin(aOrigin),
      mStorageOrigin(aStorageOrigin),
      mAccessTime(aAccessTime),
      mMaintenanceDate(aMaintenanceDate),
      mIsPrivate(aIsPrivate),
      mIsEncrypted(aIsEncrypted),
      mAccessed(false),
      mPersisted(aPersisted),
      mIsNonEvictable(StringBeginsWith(aOrigin, "moz-extension://"_ns) ||
                      StringBeginsWith(aOrigin, "ai://"_ns)),
      mDirectoryExists(aDirectoryExists),
      mClientUsages(aClientUsages),
      mUsage(aUsage) {
  MOZ_ASSERT(aGroupInfo);
  MOZ_ASSERT_IF(!aIsPrivate, aOrigin == aStorageOrigin);
  MOZ_ASSERT_IF(aIsPrivate, aOrigin != aStorageOrigin);
  MOZ_ASSERT(aClientUsages.Length() == Client::TypeMax());
  MOZ_ASSERT_IF(aPersisted,
                aGroupInfo->mPersistenceType == PERSISTENCE_TYPE_DEFAULT);
  CHECK_USAGE();
  MOZ_COUNT_CTOR(OriginInfo);
}

bool OriginInfo::CheckIfUsageIsConsistent(const nsACString& context) const {
  return CheckClientUsagesConsistency(mClientUsages, mUsage, context);
}

int64_t OriginInfo::LockedUsage() const {
  AssertCurrentThreadOwnsQuotaMutex();
  CHECK_USAGE();
  return mUsage;
}

OriginMetadata OriginInfo::FlattenToOriginMetadata() const {
  MOZ_ASSERT(mGroupInfo);
  return {mGroupInfo->mGroupInfoPair->Suffix(),
          mGroupInfo->mGroupInfoPair->Group(),
          mOrigin,
          mStorageOrigin,
          mIsPrivate,
          mGroupInfo->mPersistenceType,
          mIsEncrypted};
}

OriginStateMetadata OriginInfo::LockedFlattenToOriginStateMetadata() const {
  AssertCurrentThreadOwnsQuotaMutex();

  return {mAccessTime, mMaintenanceDate, mAccessed, mPersisted, LockedDirty()};
}

FullOriginMetadata OriginInfo::LockedFlattenToFullOriginMetadata() const {
  AssertCurrentThreadOwnsQuotaMutex();

  return {FlattenToOriginMetadata(), LockedFlattenToOriginStateMetadata(),
          mClientUsages, mUsage, kCurrentQuotaVersion};
}

nsresult OriginInfo::LockedBindToStatement(
    mozIStorageStatement* aStatement) const {
  AssertCurrentThreadOwnsQuotaMutex();
  MOZ_ASSERT(mGroupInfo);

  QM_TRY(MOZ_TO_RESULT(aStatement->BindInt32ByName(
      "repository_id"_ns, mGroupInfo->mPersistenceType)));

  QM_TRY(MOZ_TO_RESULT(aStatement->BindUTF8StringByName(
      "suffix"_ns, mGroupInfo->mGroupInfoPair->Suffix())));
  QM_TRY(MOZ_TO_RESULT(aStatement->BindUTF8StringByName(
      "group_"_ns, mGroupInfo->mGroupInfoPair->Group())));
  QM_TRY(MOZ_TO_RESULT(aStatement->BindUTF8StringByName("origin"_ns, mOrigin)));

  MOZ_ASSERT(!mIsPrivate);

  nsCString clientUsagesText;
  mClientUsages.Serialize(clientUsagesText);

  QM_TRY(MOZ_TO_RESULT(
      aStatement->BindUTF8StringByName("client_usages"_ns, clientUsagesText)));
  QM_TRY(MOZ_TO_RESULT(aStatement->BindInt64ByName("usage"_ns, mUsage)));
  QM_TRY(MOZ_TO_RESULT(
      aStatement->BindInt64ByName("last_access_time"_ns, mAccessTime)));
  QM_TRY(MOZ_TO_RESULT(aStatement->BindInt32ByName("last_maintenance_date"_ns,
                                                   mMaintenanceDate)));
  QM_TRY(MOZ_TO_RESULT(aStatement->BindInt32ByName(
      "metadata_flags"_ns,
      LockedFlattenToFullOriginMetadata().ToMetadataFlags())));

  return NS_OK;
}

void OriginInfo::LockedDecreaseUsage(Client::Type aClientType, int64_t aSize,
                                     DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();

  if (mClientUsages[aClientType].isNothing()) {
    return;
  }
  mClientUsages[aClientType] = Some(mClientUsages[aClientType].value() - aSize);
  QM_ASSERT_NOT_NEGATIVE_2(
      mClientUsages[aClientType].value(),
      "mClientUsages["_ns + Client::TypeToText(aClientType) + "]"_ns);
  LockedMaybeRecordUsageUnderflow(aClientType,
                                  mClientUsages[aClientType].value(), __func__);

  mUsage -= aSize;
  QM_ASSERT_NOT_NEGATIVE(mUsage);
  MakeDirty(aProofOfLock);

  if (!LockedPersisted()) {
    mGroupInfo->mUsage -= aSize;
    QM_ASSERT_NOT_NEGATIVE(mGroupInfo->mUsage);
  }

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  quotaManager->mTemporaryStorageUsage -= aSize;
  QM_ASSERT_NOT_NEGATIVE(quotaManager->mTemporaryStorageUsage);
  quotaManager->LockedMaybeRecordTemporaryStorageUsageUnderflow(__func__);
}

void OriginInfo::LockedResetUsageForClient(
    Client::Type aClientType, DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();

  int64_t size = mClientUsages[aClientType].valueOr(0);

  mClientUsages[aClientType].reset();

  mUsage -= size;
  QM_ASSERT_NOT_NEGATIVE(mUsage);
  MakeDirty(aProofOfLock);

  if (!LockedPersisted()) {
    mGroupInfo->mUsage -= size;
    QM_ASSERT_NOT_NEGATIVE(mGroupInfo->mUsage);
  }

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  quotaManager->mTemporaryStorageUsage -= size;
  QM_ASSERT_NOT_NEGATIVE(quotaManager->mTemporaryStorageUsage);
  quotaManager->LockedMaybeRecordTemporaryStorageUsageUnderflow(__func__);
}

UsageInfo OriginInfo::LockedGetUsageForClient(Client::Type aClientType) {
  AssertCurrentThreadOwnsQuotaMutex();

  // The current implementation of this method only supports DOMCACHE and LS,
  // which only use DatabaseUsage. If this assertion is lifted, the logic below
  // must be adapted.
  MOZ_ASSERT(aClientType == Client::Type::DOMCACHE ||
             aClientType == Client::Type::LS ||
             aClientType == Client::Type::FILESYSTEM);

  return UsageInfo{DatabaseUsageType{mClientUsages[aClientType]}};
}

void OriginInfo::LockedPersist(DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();
  MOZ_ASSERT(mGroupInfo->mPersistenceType == PERSISTENCE_TYPE_DEFAULT);
  MOZ_ASSERT(!mPersisted);

  mPersisted = true;
  MakeDirty(aProofOfLock);

  // Remove Usage from GroupInfo
  mGroupInfo->mUsage -= mUsage;
  QM_ASSERT_NOT_NEGATIVE(mGroupInfo->mUsage);
  mGroupInfo->mReservedUsage -= mReservedUsage;
  QM_ASSERT_NOT_NEGATIVE(mGroupInfo->mReservedUsage);
}

void OriginInfo::LockedTruncateUsages(Client::Type aClientType, int64_t aDelta,
                                      DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();

  if (mClientUsages[aClientType].isNothing()) {
    return;
  }

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  quotaManager->mTemporaryStorageUsage -= aDelta;
  QM_ASSERT_NOT_NEGATIVE(quotaManager->mTemporaryStorageUsage);
  quotaManager->LockedMaybeRecordTemporaryStorageUsageUnderflow(__func__);

  if (!LockedPersisted()) {
    mGroupInfo->mUsage -= aDelta;
    QM_ASSERT_NOT_NEGATIVE(mGroupInfo->mUsage);
  }

  mUsage -= aDelta;
  QM_ASSERT_NOT_NEGATIVE(mUsage);
  MakeDirty(aProofOfLock);

  MOZ_ASSERT(mClientUsages[aClientType].isSome());
  mClientUsages[aClientType] =
      Some(mClientUsages[aClientType].value() - aDelta);
  QM_ASSERT_NOT_NEGATIVE_2(
      mClientUsages[aClientType].value(),
      "mClientUsages["_ns + Client::TypeToText(aClientType) + "]"_ns);
  LockedMaybeRecordUsageUnderflow(aClientType,
                                  mClientUsages[aClientType].value(), __func__);
}

void OriginInfo::LockedMaybeRecordUsageUnderflow(Client::Type aClientType,
                                                 int64_t aUsage,
                                                 StaticString aCallSite) {
  AssertCurrentThreadOwnsQuotaMutex();

  if (aUsage >= 0) {
    return;
  }

  if (!ThrottleCounter(mUsageUnderflowCount[aClientType])) {
    return;
  }

  glean::quotamanager::UsageUnderflowExtra extra;
  extra.callSite.emplace(aCallSite);
  extra.client.emplace(Client::TypeToText(aClientType));
  extra.magnitude.emplace(FloorLog2(Abs(aUsage)));
  glean::quotamanager::usage_underflow.Record(Some(extra));
}

Maybe<bool> OriginInfo::LockedUpdateUsages(
    Client::Type aClientType, int64_t aDelta,
    DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  AssertNoOverflow(mClientUsages[aClientType].valueOr(0), aDelta);
  int64_t newClientUsage = mClientUsages[aClientType].valueOr(0) + aDelta;

  AssertNoOverflow(mUsage, aDelta);
  int64_t newUsage = mUsage + aDelta;
  MakeDirty(aProofOfLock);

  // Temporary storage has no limit for origin usage (there's a group and the
  // global limit though).

  int64_t newGroupUsage = mGroupInfo->mUsage;
  if (!LockedPersisted()) {
    AssertNoOverflow(mGroupInfo->mUsage, aDelta);
    newGroupUsage += aDelta;

    // Temporary storage has a hard limit for group usage (20 % of the global
    // limit).
    if (LockedGroupUsageWithReservations() + aDelta >
        quotaManager->GetGroupLimit()) {
      return Some(false);
    }
  }

  AssertNoOverflow(quotaManager->mTemporaryStorageUsage, aDelta);
  int64_t newTemporaryStorageUsage =
      quotaManager->mTemporaryStorageUsage + aDelta;

  if (newTemporaryStorageUsage + quotaManager->mTemporaryStorageReservedUsage <=
      quotaManager->mTemporaryStorageLimit) {
    mClientUsages[aClientType] = Some(newClientUsage);

    mUsage = newUsage;
    if (!LockedPersisted()) {
      mGroupInfo->mUsage = newGroupUsage;
    }
    quotaManager->mTemporaryStorageUsage = newTemporaryStorageUsage;

    return Some(true);
  }

  return Nothing();
}

bool OriginInfo::LockedUpdateUsagesForEviction(
    Client::Type aClientType, int64_t aDelta,
    DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  AssertNoOverflow(mUsage, aDelta);
  int64_t newUsage = mUsage + aDelta;
  MakeDirty(aProofOfLock);

  AssertNoOverflow(mClientUsages[aClientType].valueOr(0), aDelta);
  int64_t newClientUsage = mClientUsages[aClientType].valueOr(0) + aDelta;

  AssertNoOverflow(quotaManager->mTemporaryStorageUsage, aDelta);
  int64_t newTemporaryStorageUsage =
      quotaManager->mTemporaryStorageUsage + aDelta;

  int64_t newGroupUsage = mGroupInfo->mUsage;
  if (!LockedPersisted()) {
    AssertNoOverflow(mGroupInfo->mUsage, aDelta);
    newGroupUsage += aDelta;

    if (LockedGroupUsageWithReservations() + aDelta >
        quotaManager->GetGroupLimit()) {
      // Unfortunately some other thread increased the group usage in the
      // meantime and we are not below the group limit anymore.
      return false;
    }
  }

  AssertNoOverflow(quotaManager->mTemporaryStorageUsage, aDelta);
  newTemporaryStorageUsage = quotaManager->mTemporaryStorageUsage + aDelta;

  NS_ASSERTION(
      newTemporaryStorageUsage + quotaManager->mTemporaryStorageReservedUsage <=
          quotaManager->mTemporaryStorageLimit,
      "How come?!");

  // Ok, we successfully freed enough space and the operation can continue
  // without throwing the quota error.
  mClientUsages[aClientType] = Some(newClientUsage);

  mUsage = newUsage;
  if (!LockedPersisted()) {
    MOZ_ASSERT(mGroupInfo);
    mGroupInfo->mUsage = newGroupUsage;
  }
  quotaManager->mTemporaryStorageUsage = newTemporaryStorageUsage;

  return true;
};

int64_t OriginInfo::LockedGroupUsageWithReservations() const {
  AssertCurrentThreadOwnsQuotaMutex();

  int64_t groupUsage = mGroupInfo->mUsage + mGroupInfo->mReservedUsage;

  for (const auto& complementaryPersistenceType :
       ComplementaryPersistenceTypes(mGroupInfo->mPersistenceType)) {
    const auto& complementaryGroupInfo =
        mGroupInfo->mGroupInfoPair->LockedGetGroupInfo(
            complementaryPersistenceType);

    if (complementaryGroupInfo) {
      groupUsage += complementaryGroupInfo->mUsage +
                    complementaryGroupInfo->mReservedUsage;
    }
  }

  return groupUsage;
}

void OriginInfo::LockedAdjustReservedUsage(int64_t aDelta) {
  AssertCurrentThreadOwnsQuotaMutex();

  // A removed OriginInfo has already been subtracted from the group and the
  // global reserved usage; there is nothing left to adjust.
  if (!mGroupInfo) {
    return;
  }

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  if (aDelta > 0) {
    AssertNoOverflow(mReservedUsage, aDelta);
    AssertNoOverflow(mGroupInfo->mReservedUsage, aDelta);
    AssertNoOverflow(quotaManager->mTemporaryStorageReservedUsage, aDelta);
  }
  mReservedUsage += aDelta;
  QM_ASSERT_NOT_NEGATIVE(mReservedUsage);
  if (!LockedPersisted()) {
    mGroupInfo->mReservedUsage += aDelta;
    QM_ASSERT_NOT_NEGATIVE(mGroupInfo->mReservedUsage);
  }
  quotaManager->mTemporaryStorageReservedUsage += aDelta;
  QM_ASSERT_NOT_NEGATIVE(quotaManager->mTemporaryStorageReservedUsage);
}

Maybe<bool> OriginInfo::LockedReserve(uint64_t aDelta) {
  AssertCurrentThreadOwnsQuotaMutex();

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  const int64_t delta = AssertedCast<int64_t>(aDelta);

  if (!LockedPersisted() && LockedGroupUsageWithReservations() + delta >
                                quotaManager->GetGroupLimit()) {
    return Some(false);
  }

  if (quotaManager->mTemporaryStorageUsage +
          quotaManager->mTemporaryStorageReservedUsage + delta >
      quotaManager->mTemporaryStorageLimit) {
    return Nothing();
  }

  LockedAdjustReservedUsage(delta);

  return Some(true);
}

bool OriginInfo::LockedReserveForEviction(uint64_t aDelta) {
  AssertCurrentThreadOwnsQuotaMutex();

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  const int64_t delta = AssertedCast<int64_t>(aDelta);

  if (!LockedPersisted() && LockedGroupUsageWithReservations() + delta >
                                quotaManager->GetGroupLimit()) {
    return false;
  }

  LockedAdjustReservedUsage(delta);

  return true;
}

void OriginInfo::LockedUnreserve(int64_t aDelta) {
  AssertCurrentThreadOwnsQuotaMutex();

  LockedAdjustReservedUsage(-aDelta);
}

void OriginInfo::LockedCommitReservation(Client::Type aClientType,
                                         int64_t aDelta,
                                         int64_t aReservationDelta,
                                         DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();

  LockedAdjustReservedUsage(aReservationDelta);

  if (aDelta < 0) {
    LockedTruncateUsages(aClientType, -aDelta, aProofOfLock);
    return;
  }

  QuotaManager* quotaManager = QuotaManager::Get();
  MOZ_ASSERT(quotaManager);

  const uint64_t delta = AssertedCast<uint64_t>(aDelta);

  AssertNoOverflow(mClientUsages[aClientType].valueOr(0), delta);
  mClientUsages[aClientType] =
      Some(mClientUsages[aClientType].valueOr(0) + delta);

  AssertNoOverflow(mUsage, delta);
  mUsage += delta;
  MakeDirty(aProofOfLock);

  if (!LockedPersisted()) {
    AssertNoOverflow(mGroupInfo->mUsage, delta);
    mGroupInfo->mUsage += delta;
  }

  AssertNoOverflow(quotaManager->mTemporaryStorageUsage, delta);
  quotaManager->mTemporaryStorageUsage += AssertedCast<int64_t>(delta);
}

void OriginInfo::MakeDirty(DirtyTrackingAutoLock& aProofOfLock) {
  AssertCurrentThreadOwnsQuotaMutex();
  MOZ_ASSERT(aProofOfLock.IsValid());
  MOZ_ASSERT(!aProofOfLock.IsReservationOnly());

  LockedMarkDirty();
}

void OriginInfo::LockedMarkDirty() {
  AssertCurrentThreadOwnsQuotaMutex();

  mLastModifiedTime = TimeStamp::Now();
  if (mMetadataDirty) {
    return;
  }

  mMetadataDirty = true;

  if (mDirectoryExists) {
    auto* const quotaManager = QuotaManager::Get();
    MOZ_ASSERT(quotaManager);

    quotaManager->RegisterDirtyOriginInfo(this);
  }
}

void OriginInfo::LockedMarkDirtyOnDisk() {
  AssertCurrentThreadOwnsQuotaMutex();

  mDirtyOnDisk = true;
  LockedMarkDirty();
}

void OriginInfo::LockedAcquireWriteLease() {
  AssertCurrentThreadOwnsQuotaMutex();

  AssertNoOverflow(mWriteLeaseCount, 1);
  ++mWriteLeaseCount;
}

void OriginInfo::LockedReleaseWriteLease() {
  AssertCurrentThreadOwnsQuotaMutex();

  AssertNoUnderflow(mWriteLeaseCount, 1);
  --mWriteLeaseCount;
}

void OriginInfo::LockedDirectoryCreated() {
  AssertCurrentThreadOwnsQuotaMutex();
  MOZ_ASSERT(!mDirectoryExists);

  mDirectoryExists = true;

  // Origins without a directory are not queued for flushing (the flush would
  // requeue them forever), so queue now if a flush is pending. The caller
  // sets mDirtyOnDisk via LockedMarkDirtyOnDisk after CreateDirectoryMetadata2
  // succeeds.
  if (mMetadataDirty) {
    auto* const quotaManager = QuotaManager::Get();
    MOZ_ASSERT(quotaManager);

    quotaManager->RegisterDirtyOriginInfo(this);
  }
}

}  // namespace mozilla::dom::quota

#undef CHECK_USAGE
