/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_FS_PARENT_FILESYSTEMSTREAMCALLBACKS_H_
#define DOM_FS_PARENT_FILESYSTEMSTREAMCALLBACKS_H_

#include "mozilla/RefPtr.h"
#include "mozilla/dom/quota/RemoteQuotaObjectParentTracker.h"
#include "nsIInterfaceRequestor.h"

namespace mozilla::dom {

namespace fs {
class SnapshotGroup;
}

class FileSystemStreamCallbacks : public nsIInterfaceRequestor,
                                  public quota::RemoteQuotaObjectParentTracker {
 public:
  FileSystemStreamCallbacks();

  NS_DECL_THREADSAFE_ISUPPORTS

  NS_DECL_NSIINTERFACEREQUESTOR

  void RegisterRemoteQuotaObjectParent(
      NotNull<quota::RemoteQuotaObjectParent*> aActor) override;

  void UnregisterRemoteQuotaObjectParent(
      NotNull<quota::RemoteQuotaObjectParent*> aActor) override;

  void BeforeRemoteWrite() override;

  // Set before the stream is serialized by a writer of the main file, so the
  // getFile() snapshots of that file are invalidated before each write.
  void SetSnapshotGroup(RefPtr<fs::SnapshotGroup> aSnapshotGroup);

 protected:
  virtual ~FileSystemStreamCallbacks();

  quota::RemoteQuotaObjectParent* mRemoteQuotaObjectParent;
  RefPtr<fs::SnapshotGroup> mSnapshotGroup;
};

}  // namespace mozilla::dom

#endif  // DOM_FS_PARENT_FILESYSTEMSTREAMCALLBACKS_H_
