/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef V5FullHashCache_h_
#define V5FullHashCache_h_

#include "Entries.h"
#include "mozilla/Result.h"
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

}  // namespace safebrowsing
}  // namespace mozilla

#endif  // V5FullHashCache_h_
