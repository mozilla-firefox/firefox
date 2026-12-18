/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_glean_GleanNumerator_h
#define mozilla_glean_GleanNumerator_h

#include "mozilla/dom/BindingDeclarations.h"
#include "mozilla/glean/bindings/GleanMetric.h"
#include "mozilla/glean/bindings/NumeratorStandalone.h"
#include "mozilla/Maybe.h"
#include "mozilla/Result.h"
#include "nsString.h"

namespace mozilla::dom {
struct GleanRateData;
}  // namespace mozilla::dom

namespace mozilla::glean {

namespace impl {

// Actually a RateMetric, but one whose denominator is a CounterMetric external
// to the RateMetric.
class NumeratorMetric : public NumeratorStandalone {
 public:
  constexpr explicit NumeratorMetric(uint32_t aId) : NumeratorStandalone(aId) {}

  /**
   * **Test-only API**
   *
   * Gets the currently stored value as a pair of integers.
   *
   * This function will attempt to await the last parent-process task (if any)
   * writing to the the metric's storage engine before returning a value.
   * This function will not wait for data from child processes.
   *
   * This doesn't clear the stored value.
   * Parent process only. Panics in child processes.
   *
   * @param aPingName The (optional) name of the ping to retrieve the metric
   *        for. Defaults to the first value in `send_in_pings`.
   *
   * @return value of the stored metric, or Nothing() if there is no value.
   */
  Result<Maybe<std::pair<uint32_t, uint32_t>>, nsCString> TestGetValue(
      const nsACString& aPingName = nsCString()) const;
};
}  // namespace impl

class GleanNumerator final : public GleanMetric {
 public:
  explicit GleanNumerator(uint32_t id, nsISupports* aParent)
      : GleanMetric(aParent), mNumerator(id) {}

  virtual JSObject* WrapObject(
      JSContext* aCx, JS::Handle<JSObject*> aGivenProto) override final;

  void AddToNumerator(uint32_t aAmount);

  void TestGetValue(const nsACString& aPingName,
                    dom::Nullable<dom::GleanRateData>& aResult,
                    ErrorResult& aRv);

 private:
  virtual ~GleanNumerator() = default;

  const impl::NumeratorMetric mNumerator;
};

}  // namespace mozilla::glean

#endif /* mozilla_glean_GleanNumerator_h */
