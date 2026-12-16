/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_FS_FILESYSTEMFILEHANDLE_H_
#define DOM_FS_FILESYSTEMFILEHANDLE_H_

#include "mozilla/dom/FileSystemHandle.h"

namespace mozilla {

class ErrorResult;

namespace dom {

struct FileSystemCreateWritableOptions;

class FileSystemFileHandle final : public FileSystemHandle {
 public:
  FileSystemFileHandle(nsIGlobalObject* aGlobal,
                       RefPtr<FileSystemManager>& aManager,
                       const fs::FileSystemEntryMetadata& aMetadata,
                       fs::FileSystemRequestHandler* aRequestHandler);

  FileSystemFileHandle(nsIGlobalObject* aGlobal,
                       RefPtr<FileSystemManager>& aManager,
                       const fs::FileSystemEntryMetadata& aMetadata);

  NS_DECL_ISUPPORTS_INHERITED
  NS_DECL_CYCLE_COLLECTION_CLASS_INHERITED(FileSystemFileHandle,
                                           FileSystemHandle)

  // WebIDL Boilerplate
  JSObject* WrapObject(JSContext* aCx,
                       JS::Handle<JSObject*> aGivenProto) override;

  // WebIDL interface
  FileSystemHandleKind Kind() const override;

  already_AddRefed<Promise> GetFile(ErrorResult& aError);

  // Only for chrome callers. Unlike GetFile(), returns a File that
  //  - isn't subject to snapshot state invalidation, so reads return the
  //    current contents of the file while size and lastModified are those
  //    at the time of the call;
  //  - has a stream that is an nsIFileMetadata, on which GetFileDescriptor
  //    can be queried, since ML code needs a file descriptor.
  already_AddRefed<Promise> GetLiveFile(ErrorResult& aError);

  already_AddRefed<Promise> CreateWritable(
      const FileSystemCreateWritableOptions& aOptions, ErrorResult& aError);

  already_AddRefed<Promise> CreateSyncAccessHandle(ErrorResult& aError);

  // [Serializable]
  static already_AddRefed<FileSystemFileHandle> ReadStructuredClone(
      JSContext* aCx, nsIGlobalObject* aGlobal,
      JSStructuredCloneReader* aReader);

 private:
  ~FileSystemFileHandle() = default;

  already_AddRefed<Promise> GetFile(bool aLive, ErrorResult& aError);
};

}  // namespace dom
}  // namespace mozilla

#endif  // DOM_FS_FILESYSTEMFILEHANDLE_H_
