/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_dom_StructuredCloneBlob_h
#define mozilla_dom_StructuredCloneBlob_h

#include "MainThreadUtils.h"
#include "js/TypeDecls.h"
#include "mozilla/AlreadyAddRefed.h"
#include "mozilla/Maybe.h"
#include "mozilla/RefPtr.h"
#include "mozilla/dom/StructuredCloneHolder.h"
#include "nsIMemoryReporter.h"
#include "nsISupports.h"
#include "nsWrapperCache.h"

struct JSStructuredCloneReader;
struct JSStructuredCloneWriter;

namespace mozilla {

class ErrorResult;

namespace dom {

class GlobalObject;

class StructuredCloneBlob final : public nsIMemoryReporter,
                                  public nsWrapperCache {
  MOZ_DEFINE_MALLOC_SIZE_OF(MallocSizeOf)

 public:
  NS_DECL_CYCLE_COLLECTING_ISUPPORTS_FINAL
  NS_DECL_CYCLE_COLLECTION_WRAPPERCACHE_CLASS(StructuredCloneBlob)
  NS_DECL_NSIMEMORYREPORTER

  static JSObject* ReadStructuredClone(JSContext* aCx,
                                       JSStructuredCloneReader* aReader,
                                       StructuredCloneHolder* aHolder);
  bool WriteStructuredClone(JSContext* aCx, JSStructuredCloneWriter* aWriter,
                            StructuredCloneHolder* aHolder);

  static already_AddRefed<StructuredCloneBlob> Constructor(
      GlobalObject& aGlobal, const nsACString& aName,
      const nsACString& aAnonymizedName, JS::Handle<JS::Value> aValue,
      JS::Handle<JSObject*> aTargetGlobal, ErrorResult& aRv);

  void Deserialize(JSContext* aCx, JS::Handle<JSObject*> aTargetScope,
                   bool aKeepData, JS::MutableHandle<JS::Value> aResult,
                   ErrorResult& aRv);

  uint64_t DataSize() {
    return mHolder.isSome() && mHolder->HasData() ? mHolder->BufferData().Size()
                                                  : 0;
  }

  size_t AssociatedBufferBytes() const { return mAssociatedBufferBytes; }

  nsISupports* GetParentObject() const { return nullptr; }

  JSObject* WrapObject(JSContext* aCx,
                       JS::Handle<JSObject*> aGivenProto) override;

 protected:
  virtual ~StructuredCloneBlob();

 private:
  explicit StructuredCloneBlob();

  class Holder : public StructuredCloneHolder {
   public:
    using StructuredCloneHolder::StructuredCloneHolder;

    bool ReadStructuredCloneInternal(JSContext* aCx,
                                     JSStructuredCloneReader* aReader,
                                     StructuredCloneHolder* aHolder);

    bool WriteStructuredClone(JSContext* aCx, JSStructuredCloneWriter* aWriter,
                              StructuredCloneHolder* aHolder);
  };

  nsCString mName;
  nsCString mAnonymizedName;
  Maybe<Holder> mHolder;
  size_t mAssociatedBufferBytes = 0;

  static already_AddRefed<StructuredCloneBlob> Create() {
    RefPtr<StructuredCloneBlob> holder = new StructuredCloneBlob();
    // Memory reporting may only touch holders owned by the main thread.
    if (NS_IsMainThread()) {
      RegisterWeakMemoryReporter(holder);
    }
    return holder.forget();
  }
};

inline size_t BindingJSObjectMallocBytes(StructuredCloneBlob* aBlob) {
  return aBlob->AssociatedBufferBytes();
}

}  // namespace dom
}  // namespace mozilla

#endif  // mozilla_dom_StructuredCloneBlob_h
