/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/glean/bindings/Rate.h"

#include "jsapi.h"
#include "nsString.h"
#include "mozilla/ErrorResult.h"
#include "mozilla/ResultVariant.h"
#include "mozilla/dom/GleanMetricsBinding.h"
#include "mozilla/glean/bindings/ScalarGIFFTMap.h"
#include "mozilla/glean/fog_ffi_generated.h"
#include "GIFFTFwd.h"

namespace mozilla::glean {

namespace impl {

void RateStandalone::AddToNumerator(uint32_t aAmount) const {
  auto scalarId = ScalarIdForMetric(mId);
  if (scalarId) {
    TelemetryScalar::Add(scalarId.extract(), u"numerator"_ns, aAmount);
  }
  fog_rate_add_to_numerator(mId, aAmount);
}

void RateStandalone::AddToDenominator(uint32_t aAmount) const {
  auto scalarId = ScalarIdForMetric(mId);
  if (scalarId) {
    TelemetryScalar::Add(scalarId.extract(), u"denominator"_ns, aAmount);
  }
  fog_rate_add_to_denominator(mId, aAmount);
}

Result<Maybe<std::pair<uint32_t, uint32_t>>, nsCString>
RateMetric::TestGetValue(const nsACString& aPingName) const {
  nsCString err;
  if (fog_rate_test_get_error(mId, &err)) {
    return Err(err);
  }
  if (!fog_rate_test_has_value(mId, &aPingName)) {
    return Maybe<std::pair<uint32_t, uint32_t>>();
  }
  uint32_t num = 0;
  uint32_t den = 0;
  fog_rate_test_get_value(mId, &aPingName, &num, &den);
  return Some(std::make_pair(num, den));
}

}  // namespace impl

/* virtual */
JSObject* GleanRate::WrapObject(JSContext* aCx,
                                JS::Handle<JSObject*> aGivenProto) {
  return dom::GleanRate_Binding::Wrap(aCx, this, aGivenProto);
}

void GleanRate::AddToNumerator(uint32_t aAmount) {
  mRate.AddToNumerator(aAmount);
}

void GleanRate::AddToDenominator(uint32_t aAmount) {
  mRate.AddToDenominator(aAmount);
}

void GleanRate::TestGetValue(const nsACString& aPingName,
                             dom::Nullable<dom::GleanRateData>& aResult,
                             ErrorResult& aRv) {
  auto result = mRate.TestGetValue(aPingName);
  if (result.isErr()) {
    aRv.ThrowDataError(result.unwrapErr());
    return;
  }
  auto optresult = result.unwrap();
  if (!optresult.isNothing()) {
    dom::GleanRateData ret;
    auto pair = optresult.extract();
    ret.mNumerator = pair.first;
    ret.mDenominator = pair.second;
    aResult.SetValue(std::move(ret));
  }
}

}  // namespace mozilla::glean
