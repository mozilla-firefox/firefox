/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "ImageCacheKey.h"

#include "mozilla/AntiTrackingUtils.h"
#include "mozilla/HashFunctions.h"
#include "mozilla/StaticPrefs_privacy.h"
#include "mozilla/StorageAccess.h"
#include "mozilla/StoragePrincipalHelper.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/ServiceWorkerDescriptor.h"
#include "nsContentUtils.h"
#include "nsHashKeys.h"
#include "nsLayoutUtils.h"

namespace mozilla {

using namespace dom;

namespace image {

static nsIPrincipal* GetLoaderPrincipal(Document* aDocument) {
  return aDocument ? aDocument->NodePrincipal()
                   : nsContentUtils::GetSystemPrincipal();
}

static nsIPrincipal* GetPartitionPrincipal(Document* aDocument) {
  return aDocument ? aDocument->PartitionedPrincipal()
                   : nsContentUtils::GetSystemPrincipal();
}

ImageCacheKey::ImageCacheKey(nsIURI* aURI, CORSMode aCORSMode,
                             Document* aDocument)
    : mURI(aURI),
      mControllerId(GetControllerId(aDocument)),
      mLoaderPrincipal(GetLoaderPrincipal(aDocument)),
      mPartitionPrincipal(GetPartitionPrincipal(aDocument)),
      mCORSMode(aCORSMode),
      mAppType(GetAppType(aDocument)) {
  MOZ_ASSERT(mLoaderPrincipal);
  MOZ_ASSERT(mPartitionPrincipal);
}

ImageCacheKey::ImageCacheKey(const ImageCacheKey& aOther) = default;
ImageCacheKey::ImageCacheKey(ImageCacheKey&& aOther) = default;

bool ImageCacheKey::operator==(const ImageCacheKey& aOther) const {
  if (mControllerId != aOther.mControllerId) {
    return false;
  }

  if (!mPartitionPrincipal->Equals(aOther.mPartitionPrincipal)) {
    return false;
  }

  if (mCORSMode != aOther.mCORSMode) {
    return false;
  }
  // Don't share the image cache between two different appTypes
  if (mAppType != aOther.mAppType) {
    return false;
  }

  // For non-blob URIs, compare the URIs.
  bool equals = false;
  nsresult rv = mURI->Equals(aOther.mURI, &equals);
  return NS_SUCCEEDED(rv) && equals;
}

void ImageCacheKey::EnsureHash() const {
  MOZ_ASSERT(mHash.isNothing());

  // NOTE(emilio): Not adding the partition principal to the hash, since it
  // can mutate (see bug 1955775).
  //
  // We build several ImageCacheKeys from the same URI per image load (e.g. the
  // sync availability check and the actual cache lookup). nsIURI::SpecHash()
  // lets implementations cache the hash so we don't rescan a potentially very
  // large spec (such as a data: URI) more than once.
  mHash.emplace(
      AddToHash(mURI->SpecHash(), mControllerId, mAppType, mCORSMode));
}

/* static */
uint64_t ImageCacheKey::GetControllerId(Document* aDocument) {
  if (!aDocument) {
    return 0;
  }

  if (Maybe<ServiceWorkerDescriptor> controller = aDocument->GetController()) {
    return controller->Id();
  }

  return 0;
}

/* static */
nsIDocShell::AppType ImageCacheKey::GetAppType(Document* aDocument) {
  if (!aDocument) {
    return nsIDocShell::APP_TYPE_UNKNOWN;
  }

  nsCOMPtr<nsIDocShellTreeItem> dsti = aDocument->GetDocShell();
  if (!dsti) {
    return nsIDocShell::APP_TYPE_UNKNOWN;
  }

  nsCOMPtr<nsIDocShellTreeItem> root;
  dsti->GetInProcessRootTreeItem(getter_AddRefs(root));
  if (nsCOMPtr<nsIDocShell> docShell = do_QueryInterface(root)) {
    return docShell->GetAppType();
  }
  return nsIDocShell::APP_TYPE_UNKNOWN;
}

}  // namespace image
}  // namespace mozilla
