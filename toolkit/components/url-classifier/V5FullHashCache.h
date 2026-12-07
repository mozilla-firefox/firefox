/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef V5FullHashCache_h_
#define V5FullHashCache_h_

#include "Entries.h"
#include "FullHashCache.h"
#include "mozilla/Maybe.h"
#include "mozilla/Result.h"
#include "nsISupportsImpl.h"
#include "nsString.h"
#include "nsTArray.h"

namespace mozilla {
namespace safebrowsing {

struct V5FullHash {
  Completion mHash;
  // Bitmask of (1 << v5::ThreatType).
  uint32_t mThreatTypes;
};

struct ParsedSearchHashesResponse {
  nsTArray<V5FullHash> mFullHashes;
  uint32_t mCacheDurationSec = 0;
};

// A FullHashDetail with an unknown threat type or with any attribute doesn't
// add to mThreatTypes. A missing or negative cache_duration reads as 0 seconds,
// and full hashes that aren't 32 bytes are skipped.
Result<ParsedSearchHashesResponse, nsresult> ParseSearchHashesResponse(
    const nsACString& aBody);

// (1 << v5::ThreatType) of a V5 table, 0 if the table has no threat type.
uint32_t ThreatTypeBitForTable(const nsACString& aTable);

// The full hashes of hashes.search responses, shared by all V5 tables. A full
// hash keeps every threat type the server returned for it, so a response
// fetched for one table also answers the other tables. Only the thread that
// created the cache may use it.
class V5FullHashCache final : private FullHashCache {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(V5FullHashCache)

  // Merges 'aResponse' into the entry of each of 'aQueriedPrefixes'. The entry
  // is cached for at least the cache duration of 'aResponse' and drops its
  // expired full hashes. Each full hash of 'aResponse' that begins with the
  // prefix replaces its cached record if it expires later, and adds its threat
  // types if both expire together. A response with a cache duration of 0
  // seconds isn't cached. A full hash never expires after its entry.
  void Store(const nsTArray<Prefix>& aQueriedPrefixes,
             const ParsedSearchHashesResponse& aResponse);

  // For a completion whose prefix is in the table with 'aThreatBit'. Sets
  // 'aConfirmed' if the cache lists the completion for that threat type and
  // clears 'aHas' if the cache knows it isn't listed for it. Otherwise the
  // prefix has to be sent for completion.
  void Check(const Completion& aCompletion, uint32_t aThreatBit, bool* aHas,
             bool* aConfirmed);

  void InvalidateExpiredEntries();

  void Clear();

  void AssertOnOwningThread() const { NS_ASSERT_OWNINGTHREAD(V5FullHashCache); }

  // For tests.
  void ExpireAll();
  void SetNowSecForTesting(int64_t aNowSec) {
    mNowSecForTesting = Some(aNowSec);
  }

  // Lists every cached prefix, with the full hashes that have 'aThreatBit'.
  void GetCacheInfo(const nsACString& aTable, uint32_t aThreatBit,
                    nsIUrlClassifierCacheInfo** aCache) const;

 private:
  ~V5FullHashCache() = default;

  int64_t NowSec() const;

  Maybe<int64_t> mNowSecForTesting;

  NS_DECL_OWNINGTHREAD
};

}  // namespace safebrowsing
}  // namespace mozilla

#endif  // V5FullHashCache_h_
