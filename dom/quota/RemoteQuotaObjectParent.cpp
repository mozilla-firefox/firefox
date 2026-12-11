/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "RemoteQuotaObjectParent.h"

#include "CanonicalQuotaObject.h"
#include "mozilla/dom/quota/RemoteQuotaObjectParentTracker.h"
#include "mozilla/dom/quota/ResultExtensions.h"
#include "mozilla/ipc/BackgroundParent.h"

namespace mozilla::dom::quota {

RemoteQuotaObjectParent::RemoteQuotaObjectParent(
    RefPtr<CanonicalQuotaObject> aCanonicalQuotaObject,
    nsCOMPtr<RemoteQuotaObjectParentTracker> aTracker)
    : mCanonicalQuotaObject(std::move(aCanonicalQuotaObject)),
      mTracker(std::move(aTracker)) {}

RemoteQuotaObjectParent::~RemoteQuotaObjectParent() { MOZ_ASSERT(!CanSend()); }

mozilla::ipc::IPCResult RemoteQuotaObjectParent::RecvMaybeUpdateSize(
    int64_t aSize, bool aTruncate, bool* aResult) {
  MOZ_ASSERT(!NS_IsMainThread());
  MOZ_ASSERT(!mozilla::ipc::IsOnBackgroundThread());
  MOZ_ASSERT(!GetCurrentThreadWorkerPrivate());

  if (!mAcceptSizeUpdates) {
    *aResult = false;
    return IPC_OK();
  }

  QM_TRY(OkIf(aSize >= 0), [&aResult](const auto&) {
    *aResult = false;
    return IPC_OK();
  });

  if (mTracker) {
    mTracker->BeforeRemoteWrite();
  }

  *aResult = mCanonicalQuotaObject->MaybeUpdateSize(aSize, aTruncate);
  return IPC_OK();
}

void RemoteQuotaObjectParent::ActorDestroy(ActorDestroyReason aWhy) {
  if (!mUsageAccountingFinished) {
    QM_WARNONLY_TRY(MOZ_TO_RESULT(CheckFileAfterClose()));
  }

  mCanonicalQuotaObject = nullptr;

  if (mTracker) {
    mTracker->UnregisterRemoteQuotaObjectParent(WrapNotNullUnchecked(this));
  }
}

nsresult RemoteQuotaObjectParent::FinishUsageAccounting() {
  MOZ_ASSERT(GetActorEventTarget()->IsOnCurrentThread());

  mAcceptSizeUpdates = false;
  if (mUsageAccountingFinished) {
    return NS_OK;
  }

  QM_TRY(MOZ_TO_RESULT(CheckFileAfterClose()));
  mUsageAccountingFinished = true;
  return NS_OK;
}

void RemoteQuotaObjectParent::AbandonUsageAccounting() {
  MOZ_ASSERT(GetActorEventTarget()->IsOnCurrentThread());

  mAcceptSizeUpdates = false;
  mUsageAccountingFinished = true;
}

nsresult RemoteQuotaObjectParent::CheckFileAfterClose() {
  MOZ_ASSERT(mCanonicalQuotaObject);

  QM_TRY_INSPECT(const auto& file,
                 QM_NewLocalFile(mCanonicalQuotaObject->Path()));

  QM_TRY_UNWRAP(auto size, MOZ_TO_RESULT_INVOKE_MEMBER(file, GetFileSize));

  QM_TRY(
      OkIf(mCanonicalQuotaObject->MaybeUpdateSize(size, /* aTruncate */ true)),
      NS_ERROR_FILE_NO_DEVICE_SPACE);

  return NS_OK;
}

}  // namespace mozilla::dom::quota
