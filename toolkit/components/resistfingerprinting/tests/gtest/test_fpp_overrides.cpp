/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#include "gtest/gtest.h"
#include "mozilla/gtest/MozAssertions.h"
#include "nsIFingerprintingWebCompatService.h"
#include "nsNetUtil.h"
#include "nsRFPService.h"

using namespace mozilla;

namespace {

class TestFingerprintingOverride final : public nsIFingerprintingOverride {
 public:
  NS_DECL_ISUPPORTS
  NS_DECL_NSIFINGERPRINTINGOVERRIDE

  TestFingerprintingOverride(const nsACString& aFirstPartyDomain,
                             const nsACString& aThirdPartyDomain,
                             bool aIsBaseline)
      : mFirstPartyDomain(aFirstPartyDomain),
        mThirdPartyDomain(aThirdPartyDomain),
        mIsBaseline(aIsBaseline) {}

 private:
  ~TestFingerprintingOverride() = default;

  nsCString mFirstPartyDomain;
  nsCString mThirdPartyDomain;
  bool mIsBaseline;
};

NS_IMPL_ISUPPORTS(TestFingerprintingOverride, nsIFingerprintingOverride)

NS_IMETHODIMP
TestFingerprintingOverride::GetFirstPartyDomain(nsACString& aDomain) {
  aDomain = mFirstPartyDomain;
  return NS_OK;
}

NS_IMETHODIMP
TestFingerprintingOverride::GetThirdPartyDomain(nsACString& aDomain) {
  aDomain = mThirdPartyDomain;
  return NS_OK;
}

NS_IMETHODIMP
TestFingerprintingOverride::GetOverrides(nsACString& aOverrides) {
  aOverrides.AssignLiteral("-AllTargets,+NavigatorHWConcurrency");
  return NS_OK;
}

NS_IMETHODIMP
TestFingerprintingOverride::GetIsBaseline(bool* aIsBaseline) {
  *aIsBaseline = mIsBaseline;
  return NS_OK;
}

Maybe<RFPTargetSet> LookupOverrides(const char* aFirstParty,
                                    const char* aThirdParty) {
  nsCOMPtr<nsIURI> firstPartyURI;
  MOZ_ALWAYS_SUCCEEDS(NS_NewURI(getter_AddRefs(firstPartyURI), aFirstParty));
  nsCOMPtr<nsIURI> thirdPartyURI;
  if (aThirdParty) {
    MOZ_ALWAYS_SUCCEEDS(NS_NewURI(getter_AddRefs(thirdPartyURI), aThirdParty));
  }
  return nsRFPService::GetOverriddenFingerprintingSettingsForURI(
      firstPartyURI, thirdPartyURI, false);
}

}  // namespace

TEST(ResistFingerprinting, OverridesIgnoreTrailingDot)
{
  RefPtr<nsRFPService> service = nsRFPService::GetOrCreate();
  ASSERT_TRUE(service);

  // Register both modes so the result doesn't depend on FPP pref state.
  nsTArray<RefPtr<nsIFingerprintingOverride>> overrides;
  for (bool isBaseline : {true, false}) {
    overrides.AppendElement(
        new TestFingerprintingOverride("example.com"_ns, ""_ns, isBaseline));
    overrides.AppendElement(
        new TestFingerprintingOverride("*"_ns, "example.net"_ns, isBaseline));
  }
  ASSERT_NS_SUCCEEDED(service->SetFingerprintingOverrides(overrides));

  const RFPTargetSet expected(RFPTarget::NavigatorHWConcurrency);

  EXPECT_EQ(LookupOverrides("https://example.com/", nullptr), Some(expected));
  EXPECT_EQ(LookupOverrides("https://example.com./", nullptr), Some(expected));
  EXPECT_EQ(LookupOverrides("https://www.example.com./", nullptr),
            Some(expected));

  EXPECT_EQ(LookupOverrides("https://example.org/", "https://example.net/"),
            Some(expected));
  EXPECT_EQ(LookupOverrides("https://example.org/", "https://example.net./"),
            Some(expected));
  EXPECT_EQ(LookupOverrides("https://example.org./", "https://example.net./"),
            Some(expected));

  EXPECT_EQ(LookupOverrides("https://example.org./", nullptr), Nothing());

  service->CleanAllOverrides();
}
