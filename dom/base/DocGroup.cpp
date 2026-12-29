/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/DocGroup.h"

#include "mozilla/AbstractThread.h"
#include "mozilla/SchedulerGroup.h"
#include "mozilla/StaticPrefs_dom.h"
#include "mozilla/ThrottledEventQueue.h"
#include "mozilla/dom/BlobURLProtocolHandler.h"
#include "mozilla/dom/BrowsingContext.h"
#include "mozilla/dom/CustomElementRegistry.h"
#include "mozilla/dom/DOMTypes.h"
#include "mozilla/dom/JSExecutionManager.h"
#include "mozilla/dom/MediaSource.h"
#include "mozilla/dom/WindowContext.h"
#include "nsDOMMutationObserver.h"
#include "nsIDirectTaskDispatcher.h"
#include "nsIXULRuntime.h"
#include "nsProxyRelease.h"
#include "nsThread.h"
#if defined(XP_WIN)
#  include <processthreadsapi.h>  // for GetCurrentProcessId()
#else
#  include <unistd.h>  // for getpid()
#endif                 // defined(XP_WIN)

namespace mozilla::dom {

AutoTArray<RefPtr<DocGroup>, 2>* DocGroup::sPendingDocGroups = nullptr;

NS_IMPL_CYCLE_COLLECTION_CLASS(DocGroup)

NS_IMPL_CYCLE_COLLECTION_TRAVERSE_BEGIN(DocGroup)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mSignalSlotList)
  NS_IMPL_CYCLE_COLLECTION_TRAVERSE(mBrowsingContextGroup)

  for (const MediaSourceURLEntry& entry : tmp->mMediaSourceURLs.Values()) {
    CycleCollectionNoteChild(cb, entry.mMediaSource.get(),
                             "mMediaSourceURLs[].mMediaSource");
    CycleCollectionNoteChild(cb, entry.mOwner.get(),
                             "mMediaSourceURLs[].mOwner");
  }
NS_IMPL_CYCLE_COLLECTION_TRAVERSE_END

NS_IMPL_CYCLE_COLLECTION_UNLINK_BEGIN(DocGroup)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mSignalSlotList)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mBrowsingContextGroup)
  NS_IMPL_CYCLE_COLLECTION_UNLINK(mMediaSourceURLs)

  // If we still have any documents in this array, they were just unlinked, so
  // clear out our weak pointers to them.
  tmp->mDocuments.Clear();
NS_IMPL_CYCLE_COLLECTION_UNLINK_END

/* static */
already_AddRefed<DocGroup> DocGroup::Create(
    BrowsingContextGroup* aBrowsingContextGroup, const DocGroupKey& aKey) {
  return do_AddRef(new DocGroup(aBrowsingContextGroup, aKey));
}

void DocGroup::AssertMatches(const Document* aDocument) const {
  nsCOMPtr<nsIPrincipal> principal = aDocument->NodePrincipal();

  // Ensure that this DocGroup is correctly origin keyed / non-origin-keyed.
  Maybe<bool> usesOriginAgentCluster =
      mBrowsingContextGroup->UsesOriginAgentCluster(principal);
  MOZ_RELEASE_ASSERT(
      usesOriginAgentCluster.isSome(),
      "Document principal with unknown OriginAgentCluster behaviour");
  MOZ_RELEASE_ASSERT(*usesOriginAgentCluster == mKey.mOriginKeyed,
                     "DocGroup origin keying does not match Principal");

  // Ensure that the origin is as expected. Note that `GetSiteOrigin` can fail
  // after the TLD service is shut down, and we don't want to assert in that
  // case.
  nsresult rv = NS_ERROR_FAILURE;
  nsAutoCString key;
  if (mKey.mOriginKeyed) {
    rv = principal->GetOrigin(key);
  } else {
    rv = principal->GetSiteOrigin(key);
  }
  if (NS_SUCCEEDED(rv)) {
    MOZ_RELEASE_ASSERT(key == mKey.mKey,
                       "DocGroup Key does not match Document");
  }
}

void DocGroup::SetExecutionManager(JSExecutionManager* aManager) {
  mExecutionManager = aManager;
}

mozilla::dom::CustomElementReactionsStack*
DocGroup::CustomElementReactionsStack() {
  MOZ_ASSERT(NS_IsMainThread());
  if (!mReactionsStack) {
    mReactionsStack = new mozilla::dom::CustomElementReactionsStack();
  }

  return mReactionsStack;
}

CustomElementRegistry* DocGroup::GetActiveConstructorRegistry(
    JSObject* aConstructor) {
  MOZ_ASSERT(aConstructor);
  for (auto& entry : mActiveConstructorMap) {
    if (entry.mConstructor->CallableOrNull() == aConstructor) {
      return entry.mRegistry;
    }
  }
  return nullptr;
}

DocGroup::AutoActiveConstructorRegistry::AutoActiveConstructorRegistry(
    DocGroup* aDocGroup, CustomElementConstructor* aConstructor,
    CustomElementRegistry* aRegistry)
    : mDocGroup(aDocGroup), mConstructor(aConstructor) {
  MOZ_ASSERT(mDocGroup);
  MOZ_ASSERT(mConstructor);
  JSObject* callable = mConstructor->CallableOrNull();
  for (auto& entry : mDocGroup->mActiveConstructorMap) {
    if (entry.mConstructor->CallableOrNull() == callable) {
      mPreviousRegistry = std::move(entry.mRegistry);
      entry.mRegistry = aRegistry;
      return;
    }
  }
  mDocGroup->mActiveConstructorMap.AppendElement(
      ActiveConstructorEntry{mConstructor, aRegistry});
}

DocGroup::AutoActiveConstructorRegistry::~AutoActiveConstructorRegistry() {
  JSObject* callable = mConstructor->CallableOrNull();
  for (auto it = mDocGroup->mActiveConstructorMap.rbegin();
       it != mDocGroup->mActiveConstructorMap.rend(); ++it) {
    if (it->mConstructor->CallableOrNull() == callable) {
      if (mPreviousRegistry) {
        it->mRegistry = std::move(mPreviousRegistry);
      } else {
        mDocGroup->mActiveConstructorMap.RemoveElementAt(
            std::prev(it.base()).GetIndex());
      }
      return;
    }
  }
}

void DocGroup::AddDocument(Document* aDocument) {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_ASSERT(!mDocuments.Contains(aDocument));
  MOZ_ASSERT(mBrowsingContextGroup);
  // If the document is loaded as data it may not have a container, in which
  // case it can be difficult to determine the BrowsingContextGroup it's
  // associated with. XSLT can also add the document to the DocGroup before it
  // gets a container in some cases, in which case this will be asserted
  // elsewhere.
  MOZ_ASSERT_IF(
      aDocument->GetBrowsingContext(),
      aDocument->GetBrowsingContext()->Group() == mBrowsingContextGroup);
  mDocuments.Insert(aDocument);
}

void DocGroup::RemoveDocument(Document* aDocument) {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_ASSERT(mDocuments.Contains(aDocument));
  mDocuments.Remove(aDocument);

  if (mDocuments.IsEmpty()) {
    mBrowsingContextGroup = nullptr;
  }
}

DocGroup::DocGroup(BrowsingContextGroup* aBrowsingContextGroup,
                   const DocGroupKey& aKey)
    : mKey(aKey),
      mBrowsingContextGroup(aBrowsingContextGroup),
      mAgentClusterId(nsID::GenerateUUID()) {
  // This method does not add itself to
  // mBrowsingContextGroup->mDocGroups as the caller does it for us.
  MOZ_ASSERT(NS_IsMainThread());
  mArena = new mozilla::dom::DOMArena(aKey.mKey);
}

DocGroup::~DocGroup() {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  MOZ_RELEASE_ASSERT(mDocuments.IsEmpty());
}

void DocGroup::SignalSlotChange(HTMLSlotElement& aSlot) {
  MOZ_ASSERT(!mSignalSlotList.Contains(&aSlot));
  mSignalSlotList.AppendElement(&aSlot);

  if (!sPendingDocGroups) {
    // Queue a mutation observer compound microtask.
    nsDOMMutationObserver::QueueMutationObserverMicroTask();
    sPendingDocGroups = new AutoTArray<RefPtr<DocGroup>, 2>;
  }

  sPendingDocGroups->AppendElement(this);
}

nsTArray<RefPtr<HTMLSlotElement>> DocGroup::MoveSignalSlotList() {
  for (const RefPtr<HTMLSlotElement>& slot : mSignalSlotList) {
    slot->RemovedFromSignalSlotList();
  }
  return std::move(mSignalSlotList);
}

bool DocGroup::IsActive() const {
  for (Document* doc : mDocuments) {
    if (doc->IsCurrentActiveDocument()) {
      return true;
    }
  }

  return false;
}

nsresult DocGroup::RegisterMediaSourceURL(nsGlobalWindowInner* aWindow,
                                          MediaSource* aMediaSource,
                                          nsACString& aURL) {
  NS_ENSURE_ARG(aWindow);
  NS_ENSURE_ARG(aMediaSource);

  if (NS_WARN_IF(aWindow->IsDying()) ||
      NS_WARN_IF(aWindow->GetDocGroup() != this)) {
    return NS_ERROR_FAILURE;
  }

  nsCOMPtr<nsIPrincipal> principal = aWindow->PrincipalOrNull();
  if (NS_WARN_IF(!principal)) {
    return NS_ERROR_DOM_SECURITY_ERR;
  }
  nsresult rv = BlobURLProtocolHandler::GenerateURIString(principal, aURL);
  if (NS_WARN_IF(NS_FAILED(rv))) {
    return rv;
  }

  MOZ_ASSERT(!mMediaSourceURLs.Contains(aURL), "URL collision?");
  mMediaSourceURLs.InsertOrUpdate(
      aURL,
      MediaSourceURLEntry{.mMediaSource = aMediaSource, .mOwner = aWindow});

  // Ensure the Window knows about this URL so it can be cleaned up when the
  // Window is destroyed, and can be reported in the memory reporter.
  aWindow->NoteMediaSourceURL(aURL);
  return NS_OK;
}

/* static */
bool DocGroup::CanAccessMediaSourceURL(Document* aForDocument,
                                       const MediaSourceURLEntry& aEntry,
                                       const nsACString& aURLSpec) {
  nsGlobalWindowInner* urlOwner = aEntry.mOwner;
  MOZ_ASSERT(urlOwner);
  MOZ_ASSERT(urlOwner->PrincipalOrNull());
  if (!aForDocument->NodePrincipal()->Subsumes(urlOwner->PrincipalOrNull())) {
    return false;
  }
  if (!StaticPrefs::privacy_partition_bloburl_per_partition_key()) {
    return true;
  }
  // Check same partition.
  Document* ownerDoc = urlOwner->GetExtantDoc();
  if (!ownerDoc) {
    return false;
  }
  nsAutoString forPartition;
  aForDocument->CookieJarSettings()->GetPartitionKey(forPartition);
  nsAutoString ownerPartition;
  ownerDoc->CookieJarSettings()->GetPartitionKey(ownerPartition);
  if (forPartition.IsEmpty() || ownerPartition.IsEmpty() ||
      forPartition.Equals(ownerPartition)) {
    return true;
  }
  AutoTArray<nsString, 1> param;
  CopyUTF8toUTF16(aURLSpec, *param.AppendElement());
  nsContentUtils::ReportToConsole(nsIScriptError::errorFlag, "DOM"_ns,
                                  aForDocument, PropertiesFile::DOM_PROPERTIES,
                                  "PartitionKeyDifferentError", param);
  return false;
}

bool DocGroup::UnregisterMediaSourceURL(nsPIDOMWindowInner* aForWindow,
                                        const nsACString& aURL) {
  auto lookup = mMediaSourceURLs.Lookup(aURL);
  if (!lookup) {
    return false;
  }
  Document* forDocument = aForWindow->GetExtantDoc();
  if (!forDocument) {
    return false;
  }
  if (!CanAccessMediaSourceURL(forDocument, lookup.Data(), aURL)) {
    return false;
  }
  // Remove this MediaSource from the Window which created the URL, removing
  // it from the memory report and ensuring RemoveMediaSourceURL() won't be
  // called when the window is destroyed.
  lookup->mOwner->UnnoteMediaSourceURL(aURL);

  lookup.Remove();
  return true;
}

void DocGroup::RemoveMediaSourceURL(const nsACString& aURL) {
  // If this has been unlinked, then the entry has already been removed.
  (void)mMediaSourceURLs.Remove(aURL);
}

already_AddRefed<MediaSource> DocGroup::LookupMediaSourceURL(
    Document* aForDocument, nsIURI* aURI) {
  MOZ_ASSERT(aURI && aURI->SchemeIs(BLOBURI_SCHEME));

  nsAutoCString spec;
  if (NS_WARN_IF(NS_FAILED(aURI->GetSpec(spec)))) {
    return nullptr;
  }
  auto lookup = mMediaSourceURLs.Lookup(spec);
  if (!lookup) {
    return nullptr;
  }
  // The "top-level-self-fetch" case [1] is not handled specially
  // (by skipping the access check) because Gecko's implementation of media
  // documents does not support MediaSource URLs.
  // [1]
  // https://html.spec.whatwg.org/multipage/media.html#concept-media-load-resource
  if (!CanAccessMediaSourceURL(aForDocument, lookup.Data(), spec)) {
    return nullptr;
  }
  return do_AddRef(lookup->mMediaSource);
}

}  // namespace mozilla::dom
