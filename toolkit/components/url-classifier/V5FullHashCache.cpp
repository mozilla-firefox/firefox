/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "V5FullHashCache.h"

#include <algorithm>

#include "chromium/safebrowsing_v5.pb.h"
#include "nsUrlClassifierUtils.h"

namespace mozilla {
namespace safebrowsing {

static uint32_t ThreatTypeBit(int aThreatType) {
  if (!v5::ThreatType_IsValid(aThreatType) ||
      aThreatType == v5::THREAT_TYPE_UNSPECIFIED) {
    return 0;
  }
  return 1u << aThreatType;
}

Result<ParsedSearchHashesResponse, nsresult> ParseSearchHashesResponse(
    const nsACString& aBody) {
  v5::SearchHashesResponse response;
  if (!response.ParseFromArray(aBody.BeginReading(), aBody.Length())) {
    return Err(NS_ERROR_FAILURE);
  }

  ParsedSearchHashesResponse parsed;
  parsed.mCacheDurationSec =
      std::clamp<int64_t>(response.cache_duration().seconds(), 0, UINT32_MAX);
  parsed.mFullHashes.SetCapacity(response.full_hashes_size());
  for (const auto& fullHash : response.full_hashes()) {
    const std::string& hash = fullHash.full_hash();
    if (hash.size() != COMPLETE_SIZE) {
      continue;
    }

    V5FullHash* entry = parsed.mFullHashes.AppendElement();
    entry->mHash.Assign(nsDependentCSubstring(hash.data(), hash.size()));
    entry->mThreatTypes = 0;
    for (const auto& detail : fullHash.full_hash_details()) {
      if (detail.attributes_size() == 0) {
        entry->mThreatTypes |= ThreatTypeBit(detail.threat_type());
      }
    }
  }

  return parsed;
}

uint32_t ThreatTypeBitForTable(const nsACString& aTable) {
  uint32_t threatType;
  if (NS_FAILED(nsUrlClassifierUtils::ConvertListNameToThreatTypeV5(
          aTable, &threatType))) {
    return 0;
  }
  return ThreatTypeBit(threatType);
}

}  // namespace safebrowsing
}  // namespace mozilla
