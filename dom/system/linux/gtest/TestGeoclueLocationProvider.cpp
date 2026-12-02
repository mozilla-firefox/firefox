/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "GeoclueLocationProvider.h"
#include "gtest/gtest.h"
#include "mozilla/Preferences.h"
#include "mozilla/RefPtr.h"
#include "nsCOMPtr.h"
#include "nsIGeolocationProvider.h"
#include "nsITimer.h"
#include "nsServiceManagerUtils.h"
#include "nsString.h"
#include "nsTArray.h"

using namespace mozilla;
using namespace mozilla::dom;

namespace {

constexpr char kTimeoutPref[] = "geo.provider.geoclue.mls_fallback_timeout_ms";

class NullGeoclueUpdate final : public nsIGeolocationUpdate {
 public:
  NS_DECL_ISUPPORTS
  NS_IMETHOD Update(nsIDOMGeoPosition*) override { return NS_OK; }
  NS_IMETHOD NotifyError(uint16_t) override { return NS_OK; }

 private:
  ~NullGeoclueUpdate() = default;
};

NS_IMPL_ISUPPORTS(NullGeoclueUpdate, nsIGeolocationUpdate)

// Return the armed GeoClue MLS fallback timers; the timer takes its name from
// its nsINamed callback.
nsTArray<RefPtr<nsITimer>> GetMLSFallbackTimers() {
  nsTArray<RefPtr<nsITimer>> result;
  nsCOMPtr<nsITimerManager> manager =
      do_GetService("@mozilla.org/timer-manager;1");
  if (!manager) {
    return result;
  }
  nsTArray<RefPtr<nsITimer>> timers;
  if (NS_FAILED(manager->GetTimers(timers))) {
    return result;
  }
  for (const auto& timer : timers) {
    nsAutoCString name;
    if (NS_SUCCEEDED(timer->GetName(name)) &&
        name.EqualsLiteral("MLSFallbackTimerFired")) {
      result.AppendElement(timer);
    }
  }
  return result;
}

}  // namespace

// Watch() arms the MLS fallback timer as soon as startup begins, before the
// Manager connection started by Startup() has answered. Repeated Watch()
// calls keep the same timer instead of pushing the fallback out, and
// Shutdown() cancels it.
TEST(GeoclueLocationProvider, WatchArmsFallbackTimerWhileConnecting)
{
  ASSERT_EQ(0u, GetMLSFallbackTimers().Length());

  RefPtr<GeoclueLocationProvider> provider = new GeoclueLocationProvider();
  RefPtr<NullGeoclueUpdate> callback = new NullGeoclueUpdate();

  ASSERT_EQ(NS_OK, Preferences::SetUint(kTimeoutPref, 5000));
  ASSERT_EQ(NS_OK, provider->Startup());
  ASSERT_EQ(NS_OK, provider->Watch(callback));
  nsTArray<RefPtr<nsITimer>> armed = GetMLSFallbackTimers();
  ASSERT_EQ(1u, armed.Length());

  // GetTimers() returns copies, so tell a restarted timer apart by its delay:
  // a restart would pick up the new pref value.
  ASSERT_EQ(NS_OK, Preferences::SetUint(kTimeoutPref, 7000));
  ASSERT_EQ(NS_OK, provider->Watch(callback));
  nsTArray<RefPtr<nsITimer>> rearmed = GetMLSFallbackTimers();
  ASSERT_EQ(1u, rearmed.Length());
  uint32_t delay = 0;
  ASSERT_EQ(NS_OK, rearmed[0]->GetDelay(&delay));
  EXPECT_EQ(5000u, delay);

  ASSERT_EQ(NS_OK, provider->Shutdown());
  EXPECT_EQ(0u, GetMLSFallbackTimers().Length());
  Preferences::ClearUser(kTimeoutPref);
}
