/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "LookupCacheV5.h"

namespace mozilla {
namespace safebrowsing {

LookupCacheV5::LookupCacheV5(const nsACString& aTableName,
                             const nsACString& aProvider,
                             nsCOMPtr<nsIFile>& aStoreFile,
                             V5FullHashCache* aSharedCache)
    : LookupCacheV4(aTableName, aProvider, aStoreFile),
      mSharedCache(aSharedCache),
      mThreatBit(ThreatTypeBitForTable(aTableName)) {
  MOZ_ASSERT(mSharedCache);
  MOZ_ASSERT(mThreatBit);
}

nsresult LookupCacheV5::CheckCache(const Completion& aCompletion, bool* aHas,
                                   bool* aConfirmed) {
  mSharedCache->Check(aCompletion, mThreatBit, aHas, aConfirmed);
  return NS_OK;
}

// The full hashes are in the shared cache, which the Classifier sweeps once per
// update rather than once per table.
void LookupCacheV5::InvalidateExpiredCacheEntries() {}

// There is nothing to copy, since the shared cache outlives the LookupCache
// objects that an update replaces.
void LookupCacheV5::CopyFullHashCache(const LookupCache* aSource) {}

// The shared cache holds the server's answers for every V5 table, so resetting
// one table, for instance after a failed update, leaves it alone. Only an
// explicit clear empties it.
void LookupCacheV5::ClearCache() {}

void LookupCacheV5::GetCacheInfo(nsIUrlClassifierCacheInfo** aCache) const {
  mSharedCache->GetCacheInfo(mTableName, mThreatBit, aCache);
}

}  // namespace safebrowsing
}  // namespace mozilla
