/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_a11y_ServiceProvider_h_
#define mozilla_a11y_ServiceProvider_h_

#include <servprov.h>

#include "IUnknownImpl.h"
#include "MsaaAccessible.h"

namespace mozilla {
namespace a11y {

class ServiceProvider final : public IServiceProvider {
 public:
  explicit ServiceProvider(MsaaAccessible* aMsaa) : mMsaa(aMsaa) {}
  ~ServiceProvider() = default;

  DECL_IUNKNOWN

  // IServiceProvider
  HRESULT STDMETHODCALLTYPE QueryService(REFGUID aGuidService, REFIID aIID,
                                         void** aInstancePtr) override;

 private:
  RefPtr<MsaaAccessible> mMsaa;
};

}  // namespace a11y
}  // namespace mozilla

#endif
