/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "FileSystemStreamCallbacks.h"

#include "mozilla/dom/FileSystemSnapshotGroup.h"
#include "mozilla/dom/quota/RemoteQuotaObjectParent.h"

namespace mozilla::dom {

FileSystemStreamCallbacks::FileSystemStreamCallbacks()
    : mRemoteQuotaObjectParent(nullptr) {}

FileSystemStreamCallbacks::~FileSystemStreamCallbacks() = default;

NS_IMPL_ISUPPORTS(FileSystemStreamCallbacks, nsIInterfaceRequestor,
                  quota::RemoteQuotaObjectParentTracker)

NS_IMETHODIMP
FileSystemStreamCallbacks::GetInterface(const nsIID& aIID, void** aResult) {
  return QueryInterface(aIID, aResult);
}

void FileSystemStreamCallbacks::RegisterRemoteQuotaObjectParent(
    NotNull<quota::RemoteQuotaObjectParent*> aActor) {
  MOZ_ASSERT(!mRemoteQuotaObjectParent);

  mRemoteQuotaObjectParent = aActor;
}

void FileSystemStreamCallbacks::UnregisterRemoteQuotaObjectParent(
    NotNull<quota::RemoteQuotaObjectParent*> aActor) {
  MOZ_ASSERT(mRemoteQuotaObjectParent);

  mRemoteQuotaObjectParent = nullptr;
}

void FileSystemStreamCallbacks::BeforeRemoteWrite() {
  // The write lands only after the content process gets the reply, so no read
  // started after this observes it. A read already in progress keeps going
  // and may return torn data, see SnapshotInputStream.
  if (mSnapshotGroup) {
    mSnapshotGroup->Invalidate(NS_ERROR_DOM_FILE_NOT_READABLE_ERR);
  }
}

void FileSystemStreamCallbacks::SetSnapshotGroup(
    RefPtr<fs::SnapshotGroup> aSnapshotGroup) {
  MOZ_ASSERT(!mSnapshotGroup);
  MOZ_ASSERT(!mRemoteQuotaObjectParent);

  mSnapshotGroup = std::move(aSnapshotGroup);
}

}  // namespace mozilla::dom
