/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef LookupCacheV5_h_
#define LookupCacheV5_h_

#include "LookupCacheV4.h"
#include "V5FullHashCache.h"

namespace mozilla {
namespace safebrowsing {

// A V5 table with a threat type. Its prefix set is a LookupCacheV4, and its
// full hashes are in the V5FullHashCache that those tables share. Its own full
// hash cache stays empty.
class LookupCacheV5 final : public LookupCacheV4 {
 public:
  LookupCacheV5(const nsACString& aTableName, const nsACString& aProvider,
                nsCOMPtr<nsIFile>& aStoreFile, V5FullHashCache* aSharedCache);

  void InvalidateExpiredCacheEntries() override;
  void CopyFullHashCache(const LookupCache* aSource) override;
  void ClearCache() override;
  void GetCacheInfo(nsIUrlClassifierCacheInfo** aCache) const override;

 protected:
  nsresult CheckCache(const Completion& aCompletion, bool* aHas,
                      bool* aConfirmed) override;

 private:
  ~LookupCacheV5() = default;

  const RefPtr<V5FullHashCache> mSharedCache;
  const uint32_t mThreatBit;
};

}  // namespace safebrowsing
}  // namespace mozilla

#endif  // LookupCacheV5_h_
