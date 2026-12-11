/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "FileSystemSnapshotGroup.h"

namespace mozilla::dom::fs {

SnapshotGroup::SnapshotGroup() : mMutex("SnapshotGroup::mMutex") {}

void SnapshotGroup::Add(RefPtr<SnapshotState> aState) {
  MOZ_ASSERT(aState);

  MutexAutoLock lock(mMutex);
  mStates.RemoveElementsBy(
      [](const auto& aOther) { return aOther->IsUnused(); });
  mStates.AppendElement(std::move(aState));
}

void SnapshotGroup::Invalidate(nsresult aStatus) {
  MutexAutoLock lock(mMutex);
  for (const auto& state : mStates) {
    state->Invalidate(aStatus);
  }
  mStates.Clear();
}

bool SnapshotGroup::IsEmpty() {
  MutexAutoLock lock(mMutex);
  return mStates.IsEmpty();
}

}  // namespace mozilla::dom::fs
