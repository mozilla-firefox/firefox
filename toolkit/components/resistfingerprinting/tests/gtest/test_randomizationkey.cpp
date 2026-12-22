/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#include "gtest/gtest.h"

#include "mozilla/gtest/MozAssertions.h"
#include "mozilla/net/CookieJarSettings.h"
#include "mozilla/net/NeckoChannelParams.h"
#include "nsRFPService.h"

using namespace mozilla;

static nsresult DeserializedKey(uint32_t aLength, nsTArray<uint8_t>& aKey) {
  net::CookieJarSettingsArgs args;
  args.hasFingerprintingRandomizationKey() = true;
  args.fingerprintingRandomizationKey().SetLength(aLength);
  memset(args.fingerprintingRandomizationKey().Elements(), 0, aLength);

  nsCOMPtr<nsICookieJarSettings> settings;
  net::CookieJarSettings::Deserialize(args, getter_AddRefs(settings));
  return settings->GetFingerprintingRandomizationKey(aKey);
}

TEST(RandomizationKey, DeserializeRejectsWrongLength)
{
  nsTArray<uint8_t> key;
  EXPECT_NS_FAILED(DeserializedKey(1, key));
  EXPECT_NS_FAILED(DeserializedKey(33, key));
  EXPECT_NS_SUCCEEDED(DeserializedKey(32, key));
  EXPECT_EQ(key.Length(), 32u);
}

TEST(RandomizationKey, KeyFromHashRejectsWrongLength)
{
  nsCString hex;
  EXPECT_EQ(nsRFPService::GenerateRandomizationKeyFromHash("a"_ns, 0, hex),
            NS_ERROR_INVALID_ARG);
  EXPECT_TRUE(hex.IsEmpty());

  const nsLiteralCString key("0123456789abcdef0123456789abcdef");
  EXPECT_NS_SUCCEEDED(
      nsRFPService::GenerateRandomizationKeyFromHash(key, 0, hex));
  EXPECT_EQ(hex.Length(), 16u);
}
