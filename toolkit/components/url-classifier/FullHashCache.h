/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef FullHashCache_h_
#define FullHashCache_h_

#include "Entries.h"
#include "mozilla/FunctionRef.h"
#include "nsString.h"

class nsIUrlClassifierCacheInfo;

namespace mozilla {
namespace safebrowsing {

// Caches the fullhash response(V4)/gethash response(V2) of each prefix that
// was sent for completion.
class FullHashCache {
 public:
  // Check completions in positive cache and prefix in negative cache.
  // 'aHas' and 'aConfirmed' are output parameters.
  void Check(const Completion& aCompletion, bool* aHas, bool* aConfirmed);

  void InvalidateExpiredEntries();

  void Clear() { mResponses.Clear(); }

  void CopyFrom(const FullHashCache& aSource) { Add(aSource.mResponses); }

  void Add(const FullHashResponseMap& aResponses);

  CachedFullHashResponse* GetOrInsertResponse(uint32_t aPrefix) {
    return mResponses.GetOrInsertNew(aPrefix);
  }

  bool Contains(uint32_t aPrefix) const { return mResponses.Get(aPrefix); }

  void GetCacheInfo(const nsACString& aTable,
                    nsIUrlClassifierCacheInfo** aCache) const {
    GetCacheInfo(
        aTable,
        [](const CachedFullHashResponse&, const nsACString&) { return true; },
        aCache);
  }

#if DEBUG
  void Dump(const nsACString& aTable) const;
#endif

 protected:
  using FullHashFilter = FunctionRef<bool(const CachedFullHashResponse&,
                                          const nsACString& aFullHash)>;

  // Lists every cached prefix, with the full hashes that pass 'aFilter'.
  void GetCacheInfo(const nsACString& aTable, FullHashFilter aFilter,
                    nsIUrlClassifierCacheInfo** aCache) const;

  FullHashResponseMap mResponses;
};

}  // namespace safebrowsing
}  // namespace mozilla

#endif  // FullHashCache_h_
