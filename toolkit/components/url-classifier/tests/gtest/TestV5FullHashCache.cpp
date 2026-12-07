/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "Common.h"
#include "V5FullHashCache.h"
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
