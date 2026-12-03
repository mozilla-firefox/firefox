/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "V5FullHashCache.h"

#include <algorithm>

#include "chromium/safebrowsing_v5.pb.h"
#include "nsUrlClassifierUtils.h"
#include "prtime.h"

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

static nsDependentCSubstring FullHashKey(const Completion& aHash) {
  return nsDependentCSubstring(reinterpret_cast<const char*>(aHash.buf),
                               COMPLETE_SIZE);
}

int64_t V5FullHashCache::NowSec() const {
  return mNowSecForTesting ? *mNowSecForTesting : PR_Now() / PR_USEC_PER_SEC;
}

static void RemoveExpiredFullHashes(CachedFullHashResponse& aResponse,
                                    int64_t aNowSec) {
  for (auto iter = aResponse.fullHashes.Iter(); !iter.Done(); iter.Next()) {
    if (iter.Data() < aNowSec) {
      aResponse.threatTypes.Remove(iter.Key());
      iter.Remove();
    }
  }
}

void V5FullHashCache::Store(const nsTArray<Prefix>& aQueriedPrefixes,
                            const ParsedSearchHashesResponse& aResponse) {
  NS_ASSERT_OWNINGTHREAD(V5FullHashCache);

  if (aResponse.mCacheDurationSec == 0) {
    return;
  }

  int64_t nowSec = NowSec();
  int64_t expirySec =
      nowSec + std::min<int64_t>(aResponse.mCacheDurationSec,
                                 MAXIMUM_NEGATIVE_CACHE_DURATION_SEC);

  for (const Prefix& prefix : aQueriedPrefixes) {
    CachedFullHashResponse* response =
        mResponses.GetOrInsertNew(prefix.ToUint32());
    response->negativeCacheExpirySec =
        std::max(response->negativeCacheExpirySec, expirySec);
    RemoveExpiredFullHashes(*response, nowSec);

    for (const V5FullHash& fullHash : aResponse.mFullHashes) {
      if (fullHash.mHash.ToUint32() != prefix.ToUint32()) {
        continue;
      }
      nsDependentCSubstring key = FullHashKey(fullHash.mHash);
      int64_t& hashExpirySec = response->fullHashes.LookupOrInsert(key, 0);
      uint32_t& threatTypes = response->threatTypes.LookupOrInsert(key, 0);
      if (expirySec > hashExpirySec) {
        hashExpirySec = expirySec;
        threatTypes = fullHash.mThreatTypes;
      } else if (expirySec == hashExpirySec) {
        threatTypes |= fullHash.mThreatTypes;
      }
    }
  }
}

void V5FullHashCache::Check(const Completion& aCompletion, uint32_t aThreatBit,
                            bool* aHas, bool* aConfirmed) {
  NS_ASSERT_OWNINGTHREAD(V5FullHashCache);
  MOZ_ASSERT(aThreatBit);
  MOZ_ASSERT(*aHas);
  MOZ_ASSERT(aConfirmed);

  *aConfirmed = false;

  uint32_t prefix = aCompletion.ToUint32();
  CachedFullHashResponse* response = mResponses.Get(prefix);
  if (!response) {
    return;
  }

  int64_t nowSec = NowSec();
  if (response->negativeCacheExpirySec < nowSec) {
    mResponses.Remove(prefix);
    return;
  }

  nsDependentCSubstring key = FullHashKey(aCompletion);
  int64_t hashExpirySec;
  if (!response->fullHashes.Get(key, &hashExpirySec)) {
    *aHas = false;
    return;
  }

  if (hashExpirySec < nowSec) {
    return;
  }

  if (response->threatTypes.Get(key) & aThreatBit) {
    *aConfirmed = true;
  } else {
    *aHas = false;
  }
}

void V5FullHashCache::InvalidateExpiredEntries() {
  NS_ASSERT_OWNINGTHREAD(V5FullHashCache);

  int64_t nowSec = NowSec();
  for (auto iter = mResponses.Iter(); !iter.Done(); iter.Next()) {
    CachedFullHashResponse* response = iter.UserData();
    if (response->negativeCacheExpirySec < nowSec) {
      iter.Remove();
    }
  }
}

void V5FullHashCache::Clear() {
  NS_ASSERT_OWNINGTHREAD(V5FullHashCache);
  FullHashCache::Clear();
}

void V5FullHashCache::ExpireAll() {
  NS_ASSERT_OWNINGTHREAD(V5FullHashCache);

  for (const auto& entry : mResponses) {
    CachedFullHashResponse* response = entry.GetRawPtr();
    response->negativeCacheExpirySec = 0;
    for (auto iter = response->fullHashes.Iter(); !iter.Done(); iter.Next()) {
      iter.Data() = 0;
    }
  }
}

void V5FullHashCache::GetCacheInfo(const nsACString& aTable,
                                   uint32_t aThreatBit,
                                   nsIUrlClassifierCacheInfo** aCache) const {
  NS_ASSERT_OWNINGTHREAD(V5FullHashCache);

  FullHashCache::GetCacheInfo(
      aTable,
      [aThreatBit](const CachedFullHashResponse& aResponse,
                   const nsACString& aFullHash) {
        return (aResponse.threatTypes.Get(aFullHash) & aThreatBit) != 0;
      },
      aCache);
}

}  // namespace safebrowsing
}  // namespace mozilla
