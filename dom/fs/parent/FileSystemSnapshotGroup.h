/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_FS_PARENT_FILESYSTEMSNAPSHOTGROUP_H_
#define DOM_FS_PARENT_FILESYSTEMSNAPSHOTGROUP_H_

#include "mozilla/Atomics.h"
#include "mozilla/Mutex.h"
#include "mozilla/RefPtr.h"
#include "nsISupportsImpl.h"
#include "nsTArray.h"

namespace mozilla::dom::fs {

/**
 * The File API snapshot state shared by the Files one getFile() call returned
 * and the slices made from them. It starts out valid and the first
 * modification of the main file turns it into the error that reads started
 * afterwards fail with. Written on the file system IO target, read on the
 * threads that serve blob data.
 */
class SnapshotState final {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(SnapshotState)

  SnapshotState() = default;

  nsresult Status() const { return mStatus; }

  void Invalidate(nsresult aStatus) {
    MOZ_ASSERT(NS_FAILED(aStatus));
    mStatus = aStatus;
  }

  // True once only the registry of the data manager holds a reference.
  bool IsUnused() const { return mRefCnt == 1; }

 private:
  ~SnapshotState() = default;

  Atomic<nsresult> mStatus{NS_OK};
};

/**
 * The live snapshot states of one main file. The data manager adds to it on
 * its IO target; the holder of the exclusive lock invalidates it from the
 * thread its remote quota object actor is bound to, before each write.
 */
class SnapshotGroup final {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(SnapshotGroup)

  SnapshotGroup();

  void Add(RefPtr<SnapshotState> aState);

  void Invalidate(nsresult aStatus);

  bool IsEmpty();

 private:
  ~SnapshotGroup() = default;

  Mutex mMutex;
  nsTArray<RefPtr<SnapshotState>> mStates MOZ_GUARDED_BY(mMutex);
};

}  // namespace mozilla::dom::fs

#endif  // DOM_FS_PARENT_FILESYSTEMSNAPSHOTGROUP_H_
