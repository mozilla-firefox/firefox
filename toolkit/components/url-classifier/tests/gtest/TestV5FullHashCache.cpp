/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "Classifier.h"
#include "Common.h"
#include "LookupCacheV5.h"
#include "V5FullHashCache.h"
#include "nsUrlClassifierInfo.h"
#include "nsUrlClassifierUtils.h"
#include "safebrowsing_v5.pb.h"

#include <initializer_list>

static constexpr uint32_t kMalware = 1u << v5::MALWARE;
static constexpr uint32_t kSocialEngineering = 1u << v5::SOCIAL_ENGINEERING;
static constexpr uint32_t kUnwanted = 1u << v5::UNWANTED_SOFTWARE;

static Completion H(const char* aPlainText) {
  Completion hash;
  hash.FromPlaintext(nsDependentCString(aPlainText));
  return hash;
}

static Prefix P(const Completion& aHash) {
  Prefix prefix;
  prefix.Assign(nsDependentCSubstring(reinterpret_cast<const char*>(aHash.buf),
                                      PREFIX_SIZE));
  return prefix;
}

static void StoreOne(V5FullHashCache* aCache, const Completion& aHash,
                     uint32_t aThreatTypes, uint32_t aDurationSec = 300) {
  ParsedSearchHashesResponse response;
  response.mFullHashes.AppendElement(V5FullHash{aHash, aThreatTypes});
  response.mCacheDurationSec = aDurationSec;
  aCache->Store({P(aHash)}, response);
}

static void StoreNothing(V5FullHashCache* aCache, const Completion& aHash,
                         uint32_t aDurationSec = 300) {
  ParsedSearchHashesResponse response;
  response.mCacheDurationSec = aDurationSec;
  aCache->Store({P(aHash)}, response);
}

enum class CacheAnswer { Listed, NotListed, NeedsCompletion };

static CacheAnswer Answer(bool aHas, bool aConfirmed) {
  if (!aHas) {
    return CacheAnswer::NotListed;
  }
  return aConfirmed ? CacheAnswer::Listed : CacheAnswer::NeedsCompletion;
}

static CacheAnswer Check(V5FullHashCache* aCache, const Completion& aHash,
                         uint32_t aThreatBit) {
  bool has = true;
  bool confirmed = false;
  aCache->Check(aHash, aThreatBit, &has, &confirmed);
  return Answer(has, confirmed);
}

static CacheAnswer Lookup(LookupCache* aTable, const Completion& aHash) {
  bool has = false;
  bool confirmed = false;
  uint32_t matchLength = 0;
  EXPECT_NS_SUCCEEDED(aTable->Has(aHash, &has, &matchLength, &confirmed));
  EXPECT_TRUE(has || !confirmed);
  return Answer(has, confirmed);
}

static RefPtr<nsUrlClassifierCacheInfo> CacheInfo(V5FullHashCache* aCache,
                                                  uint32_t aThreatBit) {
  nsCOMPtr<nsIUrlClassifierCacheInfo> info;
  aCache->GetCacheInfo("table"_ns, aThreatBit, getter_AddRefs(info));
  return static_cast<nsUrlClassifierCacheInfo*>(info.get());
}

static RefPtr<nsUrlClassifierCacheEntry> OnlyEntry(V5FullHashCache* aCache,
                                                   uint32_t aThreatBits) {
  RefPtr<nsUrlClassifierCacheInfo> info = CacheInfo(aCache, aThreatBits);
  EXPECT_EQ(info->entries.Length(), 1u);
  if (info->entries.Length() != 1) {
    return nullptr;
  }
  return static_cast<nsUrlClassifierCacheEntry*>(info->entries[0].get());
}

static nsTArray<int64_t> MatchExpiries(nsUrlClassifierCacheEntry* aEntry) {
  nsTArray<int64_t> expiries;
  for (const auto& match : aEntry->matches) {
    expiries.AppendElement(
        static_cast<nsUrlClassifierPositiveCacheEntry*>(match.get())
            ->expirySec);
  }
  expiries.Sort();
  return expiries;
}

static Completion Sibling(const Completion& aHash) {
  Completion sibling = aHash;
  sibling.buf[COMPLETE_SIZE - 1] ^= 0xff;
  return sibling;
}

static RefPtr<LookupCacheV5> SetupV5Table(const nsACString& aTable,
                                          V5FullHashCache* aSharedCache,
                                          const Completion& aHash) {
  nsCOMPtr<nsIFile> file;
  NS_GetSpecialDirectory(NS_APP_USER_PROFILE_50_DIR, getter_AddRefs(file));
  file->AppendNative(GTEST_SAFEBROWSING_DIR);

  RefPtr<LookupCacheV5> table =
      new LookupCacheV5(aTable, "google5"_ns, file, aSharedCache);
  EXPECT_NS_SUCCEEDED(table->Init());

  _PrefixArray prefixes = {
      nsCString(reinterpret_cast<const char*>(aHash.buf), PREFIX_SIZE)};
  EXPECT_NS_SUCCEEDED(BuildCache(table, prefixes));
  return table;
}

static v5::FullHash* AddFullHash(v5::SearchHashesResponse& aResponse,
                                 const Completion& aHash) {
  v5::FullHash* fullHash = aResponse.add_full_hashes();
  fullHash->set_full_hash(reinterpret_cast<const char*>(aHash.buf),
                          COMPLETE_SIZE);
  return fullHash;
}

static void AddDetail(v5::FullHash* aFullHash, int aThreatType,
                      std::initializer_list<int> aAttributes = {}) {
  auto* detail = aFullHash->add_full_hash_details();
  detail->set_threat_type(static_cast<v5::ThreatType>(aThreatType));
  for (int attribute : aAttributes) {
    detail->add_attributes(static_cast<v5::ThreatAttribute>(attribute));
  }
}

static nsCString Serialize(const v5::SearchHashesResponse& aResponse) {
  std::string s;
  (void)aResponse.SerializeToString(&s);
  return nsCString(s.c_str(), s.length());
}

static v5::SearchHashesResponse ResponseWithDuration(int64_t aSeconds) {
  v5::SearchHashesResponse response;
  response.mutable_cache_duration()->set_seconds(aSeconds);
  return response;
}

static auto Parse(const v5::SearchHashesResponse& aResponse) {
  return ParseSearchHashesResponse(Serialize(aResponse));
}

static void ParseSingleHash(const v5::SearchHashesResponse& aResponse,
                            uint32_t* aThreatTypes) {
  auto parsed = Parse(aResponse);
  ASSERT_TRUE(parsed.isOk());
  ASSERT_EQ(parsed.inspect().mFullHashes.Length(), 1u);
  *aThreatTypes = parsed.inspect().mFullHashes[0].mThreatTypes;
}

TEST(V5FullHashCache, Parse_MergesDetailBits)
{
  Completion h = H("malware.example.com/");
  v5::SearchHashesResponse response = ResponseWithDuration(300);
  v5::FullHash* fullHash = AddFullHash(response, h);
  AddDetail(fullHash, v5::SOCIAL_ENGINEERING);
  AddDetail(fullHash, v5::MALWARE);

  auto parsed = Parse(response);
  ASSERT_TRUE(parsed.isOk());
  ASSERT_EQ(parsed.inspect().mFullHashes.Length(), 1u);
  EXPECT_TRUE(parsed.inspect().mFullHashes[0].mHash == h);
  EXPECT_EQ(parsed.inspect().mFullHashes[0].mThreatTypes,
            kSocialEngineering | kMalware);
  EXPECT_EQ(parsed.inspect().mCacheDurationSec, 300u);
}

TEST(V5FullHashCache, Parse_DropsCanaryDetail)
{
  v5::SearchHashesResponse response = ResponseWithDuration(300);
  v5::FullHash* fullHash = AddFullHash(response, H("canary.example.com/"));
  AddDetail(fullHash, v5::MALWARE, {v5::CANARY});
  AddDetail(fullHash, v5::SOCIAL_ENGINEERING);

  uint32_t bits = 0;
  ParseSingleHash(response, &bits);
  EXPECT_EQ(bits, kSocialEngineering);
}

TEST(V5FullHashCache, Parse_DropsFrameOnlyDetail)
{
  v5::SearchHashesResponse response = ResponseWithDuration(300);
  v5::FullHash* fullHash = AddFullHash(response, H("frame.example.com/"));
  AddDetail(fullHash, v5::MALWARE, {v5::FRAME_ONLY});

  uint32_t bits = 1;
  ParseSingleHash(response, &bits);
  EXPECT_EQ(bits, 0u);
}

TEST(V5FullHashCache, Parse_DropsUnknownAttributeDetail)
{
  v5::SearchHashesResponse response = ResponseWithDuration(300);
  v5::FullHash* fullHash = AddFullHash(response, H("attr.example.com/"));
  AddDetail(fullHash, v5::MALWARE, {v5::THREAT_ATTRIBUTE_UNSPECIFIED});
  AddDetail(fullHash, v5::SOCIAL_ENGINEERING, {7});
  AddDetail(fullHash, v5::UNWANTED_SOFTWARE);

  uint32_t bits = 0;
  ParseSingleHash(response, &bits);
  EXPECT_EQ(bits, kUnwanted);
}

TEST(V5FullHashCache, Parse_DropsUnknownThreatType)
{
  v5::SearchHashesResponse response = ResponseWithDuration(300);
  v5::FullHash* fullHash = AddFullHash(response, H("unknown.example.com/"));
  AddDetail(fullHash, v5::THREAT_TYPE_UNSPECIFIED);
  AddDetail(fullHash, 40);

  uint32_t bits = 1;
  ParseSingleHash(response, &bits);
  EXPECT_EQ(bits, 0u);
}

TEST(V5FullHashCache, Parse_Malformed_Fails)
{
  EXPECT_TRUE(ParseSearchHashesResponse("\xff\xff\xff"_ns).isErr());
}

TEST(V5FullHashCache, Parse_NoFullHashes_Ok)
{
  auto parsed = Parse(ResponseWithDuration(300));
  ASSERT_TRUE(parsed.isOk());
  EXPECT_TRUE(parsed.inspect().mFullHashes.IsEmpty());
  EXPECT_EQ(parsed.inspect().mCacheDurationSec, 300u);
}

TEST(V5FullHashCache, Parse_MissingCacheDuration_ZeroDuration)
{
  Completion h = H("a.example.com/");
  v5::SearchHashesResponse response;
  AddDetail(AddFullHash(response, h), v5::MALWARE);

  auto parsed = Parse(response);
  ASSERT_TRUE(parsed.isOk());
  ASSERT_EQ(parsed.inspect().mFullHashes.Length(), 1u);
  EXPECT_TRUE(parsed.inspect().mFullHashes[0].mHash == h);
  EXPECT_EQ(parsed.inspect().mFullHashes[0].mThreatTypes, kMalware);
  EXPECT_EQ(parsed.inspect().mCacheDurationSec, 0u);
}

TEST(V5FullHashCache, Parse_NegativeCacheDuration_ZeroDuration)
{
  v5::SearchHashesResponse response = ResponseWithDuration(-1);
  AddDetail(AddFullHash(response, H("a.example.com/")), v5::MALWARE);

  auto parsed = Parse(response);
  ASSERT_TRUE(parsed.isOk());
  EXPECT_EQ(parsed.inspect().mFullHashes.Length(), 1u);
  EXPECT_EQ(parsed.inspect().mCacheDurationSec, 0u);
}

TEST(V5FullHashCache, Parse_ShortHash_Skipped)
{
  Completion good = H("good.example.com/");
  v5::SearchHashesResponse response = ResponseWithDuration(300);
  v5::FullHash* shortHash = response.add_full_hashes();
  shortHash->set_full_hash(std::string(16, 'a'));
  AddDetail(shortHash, v5::MALWARE);
  AddDetail(AddFullHash(response, good), v5::MALWARE);

  auto parsed = Parse(response);
  ASSERT_TRUE(parsed.isOk());
  ASSERT_EQ(parsed.inspect().mFullHashes.Length(), 1u);
  EXPECT_TRUE(parsed.inspect().mFullHashes[0].mHash == good);
  EXPECT_EQ(parsed.inspect().mCacheDurationSec, 300u);
}

TEST(V5FullHashCache, Parse_EmptyBody_NoHashesZeroDuration)
{
  auto parsed = ParseSearchHashesResponse(""_ns);
  ASSERT_TRUE(parsed.isOk());
  EXPECT_TRUE(parsed.inspect().mFullHashes.IsEmpty());
  EXPECT_EQ(parsed.inspect().mCacheDurationSec, 0u);
}

TEST(V5FullHashCache, ThreatTypeBitForTable)
{
  EXPECT_EQ(ThreatTypeBitForTable("goog-malware-proto"_ns), kMalware);
  EXPECT_EQ(ThreatTypeBitForTable("test-google5-malware-proto"_ns), kMalware);
  EXPECT_EQ(ThreatTypeBitForTable("goog-unwanted-proto"_ns), kUnwanted);
  EXPECT_EQ(ThreatTypeBitForTable("goog-badbinurl-proto"_ns), 0u);
  EXPECT_EQ(ThreatTypeBitForTable("goog-downloadwhite-proto"_ns), 0u);
}

TEST(V5FullHashCache, Store_NoFullHashes_CachesNegative)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("clean.example.com/");
  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NeedsCompletion);

  StoreNothing(cache, h);
  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NotListed);
}

TEST(V5FullHashCache, Store_DropsUnqueriedFullHashes)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion queried = H("queried.example.com/");
  Completion unqueried = H("unqueried.example.com/");

  ParsedSearchHashesResponse response;
  response.mFullHashes.AppendElement(V5FullHash{queried, kMalware});
  response.mFullHashes.AppendElement(V5FullHash{unqueried, kMalware});
  response.mCacheDurationSec = 300;
  cache->Store({P(queried)}, response);

  EXPECT_EQ(Check(cache, queried, kMalware), CacheAnswer::Listed);
  EXPECT_EQ(Check(cache, unqueried, kMalware), CacheAnswer::NeedsCompletion);
  EXPECT_EQ(CacheInfo(cache, kMalware)->entries.Length(), 1u);
}

TEST(V5FullHashCache, Store_ZeroDuration_NotStored)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("uncached.example.com/");
  StoreOne(cache, h, kMalware, 0);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NeedsCompletion);
  EXPECT_TRUE(CacheInfo(cache, kMalware)->entries.IsEmpty());
}

TEST(V5FullHashCache, Store_MergesIntoEntry)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("merged.example.com/");
  cache->SetNowSecForTesting(1000);
  StoreOne(cache, h, kMalware, 300);
  cache->SetNowSecForTesting(1100);
  StoreNothing(cache, h, 300);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::Listed);
  RefPtr<nsUrlClassifierCacheEntry> entry = OnlyEntry(cache, kMalware);
  ASSERT_TRUE(entry);
  EXPECT_EQ(entry->expirySec, 1400);
  EXPECT_EQ(MatchExpiries(entry), (nsTArray<int64_t>{1300}));
}

TEST(V5FullHashCache, Store_LaterExpiryRecordWins)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("relisted.example.com/");
  cache->SetNowSecForTesting(1000);
  StoreOne(cache, h, kMalware, 600);
  StoreOne(cache, h, kSocialEngineering, 300);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::Listed);
  EXPECT_EQ(Check(cache, h, kSocialEngineering), CacheAnswer::NotListed);

  cache->SetNowSecForTesting(1400);
  StoreOne(cache, h, kSocialEngineering, 300);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NotListed);
  EXPECT_EQ(Check(cache, h, kSocialEngineering), CacheAnswer::Listed);
}

TEST(V5FullHashCache, Store_DropsExpiredFullHashes)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("delisted.example.com/");
  cache->SetNowSecForTesting(1000);
  StoreOne(cache, h, kMalware, 300);
  cache->SetNowSecForTesting(1301);
  StoreNothing(cache, h, 300);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NotListed);
}

TEST(V5FullHashCache, Store_SameExpiry_CombinesThreatTypes)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("twice.example.com/");
  ParsedSearchHashesResponse response;
  response.mFullHashes.AppendElement(V5FullHash{h, kMalware});
  response.mFullHashes.AppendElement(V5FullHash{h, kSocialEngineering});
  response.mCacheDurationSec = 300;
  cache->Store({P(h)}, response);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::Listed);
  EXPECT_EQ(Check(cache, h, kSocialEngineering), CacheAnswer::Listed);
}

TEST(V5FullHashCache, Store_KeepsFullHashExpiriesWithinEntryExpiry)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("invariant.example.com/");
  Completion sibling = Sibling(h);
  uint32_t allThreats = kMalware | kSocialEngineering | kUnwanted;

  auto expectInvariant = [&]() {
    RefPtr<nsUrlClassifierCacheEntry> entry = OnlyEntry(cache, allThreats);
    ASSERT_TRUE(entry);
    for (int64_t expirySec : MatchExpiries(entry)) {
      EXPECT_LE(expirySec, entry->expirySec);
    }
  };

  cache->SetNowSecForTesting(1000);
  StoreOne(cache, h, kMalware, 600);
  expectInvariant();

  cache->SetNowSecForTesting(1100);
  StoreNothing(cache, h, 60);
  expectInvariant();

  ParsedSearchHashesResponse both;
  both.mFullHashes.AppendElement(V5FullHash{h, kUnwanted});
  both.mFullHashes.AppendElement(V5FullHash{sibling, kSocialEngineering});
  both.mCacheDurationSec = 100;
  cache->SetNowSecForTesting(1200);
  cache->Store({P(h)}, both);
  expectInvariant();

  cache->SetNowSecForTesting(1500);
  StoreOne(cache, sibling, kMalware, UINT32_MAX);
  expectInvariant();
  EXPECT_EQ(OnlyEntry(cache, allThreats)->expirySec,
            1500 + MAXIMUM_NEGATIVE_CACHE_DURATION_SEC);
}

TEST(V5FullHashCache, Store_CachesForResponseDuration)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("timed.example.com/");

  int64_t before = PR_Now() / PR_USEC_PER_SEC;
  StoreOne(cache, h, kMalware, 300);
  int64_t after = PR_Now() / PR_USEC_PER_SEC;

  RefPtr<nsUrlClassifierCacheInfo> info = CacheInfo(cache, kMalware);
  ASSERT_EQ(info->entries.Length(), 1u);
  auto* entry = static_cast<nsUrlClassifierCacheEntry*>(info->entries[0].get());
  EXPECT_GE(entry->expirySec, before + 300);
  EXPECT_LE(entry->expirySec, after + 300);
  ASSERT_EQ(entry->matches.Length(), 1u);
  EXPECT_EQ(
      static_cast<nsUrlClassifierPositiveCacheEntry*>(entry->matches[0].get())
          ->expirySec,
      entry->expirySec);
}

TEST(V5FullHashCache, Store_ClampsDuration)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("long.example.com/");
  StoreOne(cache, h, kMalware, UINT32_MAX);
  int64_t after = PR_Now() / PR_USEC_PER_SEC;

  RefPtr<nsUrlClassifierCacheInfo> info = CacheInfo(cache, kMalware);
  ASSERT_EQ(info->entries.Length(), 1u);
  EXPECT_LE(static_cast<nsUrlClassifierCacheEntry*>(info->entries[0].get())
                ->expirySec,
            after + MAXIMUM_NEGATIVE_CACHE_DURATION_SEC);
}

TEST(V5FullHashCache, Check_OtherThreat_NotListed)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("phish.example.com/");
  StoreOne(cache, h, kSocialEngineering);

  EXPECT_EQ(Check(cache, h, kSocialEngineering), CacheAnswer::Listed);
  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NotListed);
}

TEST(V5FullHashCache, Check_ZeroBitsHash_NotListed)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("zero.example.com/");
  StoreOne(cache, h, 0);

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NotListed);
}

TEST(V5FullHashCache, Check_Expired_NeedsCompletion)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("expiring.example.com/");
  StoreOne(cache, h, kMalware);
  cache->ExpireAll();

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NeedsCompletion);
  EXPECT_TRUE(CacheInfo(cache, kMalware)->entries.IsEmpty());
}

TEST(V5FullHashCache, Check_ExpiredFullHashInValidEntry_NeedsCompletion)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("expired-hash.example.com/");
  cache->SetNowSecForTesting(1000);
  StoreOne(cache, h, kMalware, 300);
  cache->SetNowSecForTesting(1100);
  StoreNothing(cache, h, 300);

  cache->SetNowSecForTesting(1300);
  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::Listed);

  cache->SetNowSecForTesting(1301);
  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NeedsCompletion);
  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NeedsCompletion);
  RefPtr<nsUrlClassifierCacheEntry> entry = OnlyEntry(cache, kMalware);
  ASSERT_TRUE(entry);
  EXPECT_EQ(entry->expirySec, 1400);
  EXPECT_EQ(MatchExpiries(entry), (nsTArray<int64_t>{1300}));
}

TEST(V5FullHashCache, Sweep_KeepsExpiredFullHashesInValidEntries)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion expired = H("pruned.example.com/");
  Completion valid = Sibling(expired);
  cache->SetNowSecForTesting(1000);
  StoreOne(cache, expired, kMalware, 300);
  cache->SetNowSecForTesting(1100);
  StoreOne(cache, valid, kMalware, 300);

  cache->SetNowSecForTesting(1301);
  cache->InvalidateExpiredEntries();
  RefPtr<nsUrlClassifierCacheEntry> entry = OnlyEntry(cache, kMalware);
  ASSERT_TRUE(entry);
  EXPECT_EQ(entry->expirySec, 1400);
  EXPECT_EQ(MatchExpiries(entry), (nsTArray<int64_t>{1300, 1400}));
  EXPECT_EQ(Check(cache, expired, kMalware), CacheAnswer::NeedsCompletion);
  EXPECT_EQ(Check(cache, valid, kMalware), CacheAnswer::Listed);
}

TEST(V5FullHashCache, Sweep_RemovesExpiredOnly)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion expired = H("expired.example.com/");
  Completion valid = H("valid.example.com/");
  StoreOne(cache, expired, kMalware);
  cache->ExpireAll();
  StoreOne(cache, valid, kMalware);

  cache->InvalidateExpiredEntries();
  EXPECT_EQ(CacheInfo(cache, kMalware)->entries.Length(), 1u);
  EXPECT_EQ(Check(cache, valid, kMalware), CacheAnswer::Listed);
}

TEST(V5FullHashCache, Clear_ForgetsEverything)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  Completion h = H("cleared.example.com/");
  StoreOne(cache, h, kMalware);
  cache->Clear();

  EXPECT_EQ(Check(cache, h, kMalware), CacheAnswer::NeedsCompletion);
}

TEST(V5FullHashCache, CacheInfo_ListsFullHashesOfThreatType)
{
  RefPtr<V5FullHashCache> cache = new V5FullHashCache();
  StoreOne(cache, H("phish.example.com/"), kSocialEngineering);

  RefPtr<nsUrlClassifierCacheInfo> phish = CacheInfo(cache, kSocialEngineering);
  ASSERT_EQ(phish->entries.Length(), 1u);
  EXPECT_EQ(static_cast<nsUrlClassifierCacheEntry*>(phish->entries[0].get())
                ->matches.Length(),
            1u);

  RefPtr<nsUrlClassifierCacheInfo> malware = CacheInfo(cache, kMalware);
  ASSERT_EQ(malware->entries.Length(), 1u);
  EXPECT_TRUE(static_cast<nsUrlClassifierCacheEntry*>(malware->entries[0].get())
                  ->matches.IsEmpty());
}

TEST(LookupCacheV5, ThreatTablesShareCompletions)
{
  RefPtr<V5FullHashCache> shared = new V5FullHashCache();
  Completion h = H("shared.example.com/");
  RefPtr<LookupCacheV5> malware =
      SetupV5Table("goog-malware-proto"_ns, shared, h);
  RefPtr<LookupCacheV5> unwanted =
      SetupV5Table("goog-unwanted-proto"_ns, shared, h);

  EXPECT_EQ(Lookup(malware, h), CacheAnswer::NeedsCompletion);
  EXPECT_EQ(Lookup(unwanted, h), CacheAnswer::NeedsCompletion);

  shared->SetNowSecForTesting(1000);
  StoreOne(shared, h, kMalware | kUnwanted);
  EXPECT_EQ(Lookup(malware, h), CacheAnswer::Listed);
  EXPECT_EQ(Lookup(unwanted, h), CacheAnswer::Listed);

  shared->SetNowSecForTesting(1001);
  StoreOne(shared, h, kMalware);
  EXPECT_EQ(Lookup(malware, h), CacheAnswer::Listed);
  EXPECT_EQ(Lookup(unwanted, h), CacheAnswer::NotListed);
}

TEST(LookupCacheV5, PrefixNotInTable_NotListed)
{
  RefPtr<V5FullHashCache> shared = new V5FullHashCache();
  Completion inTable = H("in-table.example.com/");
  Completion other = H("other.example.com/");
  RefPtr<LookupCacheV5> malware =
      SetupV5Table("goog-malware-proto"_ns, shared, inTable);

  StoreOne(shared, other, kMalware);
  EXPECT_EQ(Lookup(malware, other), CacheAnswer::NotListed);
}

TEST(LookupCacheV5, TableReset_KeepsSharedCache)
{
  RefPtr<V5FullHashCache> shared = new V5FullHashCache();
  Completion h = H("reset.example.com/");
  RefPtr<LookupCacheV5> malware =
      SetupV5Table("goog-malware-proto"_ns, shared, h);
  RefPtr<LookupCacheV5> unwanted =
      SetupV5Table("goog-unwanted-proto"_ns, shared, h);

  StoreOne(shared, h, kMalware | kUnwanted);
  malware->ClearCache();
  EXPECT_EQ(Lookup(malware, h), CacheAnswer::Listed);
  malware->ClearAll();
  EXPECT_EQ(Lookup(unwanted, h), CacheAnswer::Listed);
}

TEST(LookupCacheV5, CacheInfo_ReportsSharedCache)
{
  RefPtr<V5FullHashCache> shared = new V5FullHashCache();
  Completion h = H("info.example.com/");
  RefPtr<LookupCacheV5> malware =
      SetupV5Table("goog-malware-proto"_ns, shared, h);
  StoreOne(shared, h, kMalware);

  nsCOMPtr<nsIUrlClassifierCacheInfo> info;
  malware->GetCacheInfo(getter_AddRefs(info));
  auto* cacheInfo = static_cast<nsUrlClassifierCacheInfo*>(info.get());
  EXPECT_EQ(cacheInfo->table, "goog-malware-proto"_ns);
  EXPECT_EQ(cacheInfo->entries.Length(), 1u);
}

TEST(LookupCacheV5, ClassifierSharesCacheWithV5TablesOnly)
{
  nsUrlClassifierUtils::GetInstance();
  RefPtr<Classifier> classifier = GetClassifier();
  Completion h = H("classifier.example.com/");
  _PrefixArray prefixes = {
      nsCString(reinterpret_cast<const char*>(h.buf), PREFIX_SIZE)};
  ASSERT_NS_SUCCEEDED(
      BuildLookupCache(classifier, "test-google5-malware-proto"_ns, prefixes));
  ASSERT_NS_SUCCEEDED(BuildLookupCache(
      classifier, "test-google5-badbinurl-proto"_ns, prefixes));
  ASSERT_NS_SUCCEEDED(BuildLookupCache(classifier, GTEST_TABLE_V4, prefixes));

  StoreOne(classifier->GetV5FullHashCache(), h, kMalware);

  RefPtr<LookupCache> v5Table =
      classifier->GetLookupCache("test-google5-malware-proto"_ns);
  RefPtr<LookupCache> noThreatTable =
      classifier->GetLookupCache("test-google5-badbinurl-proto"_ns);
  RefPtr<LookupCache> v4Table = classifier->GetLookupCache(GTEST_TABLE_V4);
  EXPECT_EQ(Lookup(v5Table, h), CacheAnswer::Listed);
  EXPECT_EQ(Lookup(noThreatTable, h), CacheAnswer::NeedsCompletion);
  EXPECT_EQ(Lookup(v4Table, h), CacheAnswer::NeedsCompletion);

  FullHashResponseMap responses;
  CachedFullHashResponse* response = responses.GetOrInsertNew(h.ToUint32());
  response->negativeCacheExpirySec = PR_Now() / PR_USEC_PER_SEC + 300;
  LookupCache::Cast<LookupCacheV4>(noThreatTable)
      ->AddFullHashResponseToCache(responses);
  EXPECT_EQ(Lookup(noThreatTable, h), CacheAnswer::NotListed);

  nsTArray<nsCString> tables;
  tables.AppendElement("test-google5-malware-proto"_ns);
  tables.AppendElement("test-google5-badbinurl-proto"_ns);
  classifier->ResetTables(Classifier::Clear_Cache, tables);
  EXPECT_EQ(Lookup(v5Table, h), CacheAnswer::Listed);
  EXPECT_EQ(Lookup(noThreatTable, h), CacheAnswer::NeedsCompletion);
}
