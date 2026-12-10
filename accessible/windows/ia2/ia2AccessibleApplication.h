/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef IA2_ACCESSIBLE_APPLICATION_H_
#define IA2_ACCESSIBLE_APPLICATION_H_

#include "AccessibleApplication.h"
#include "IUnknownImpl.h"
#include "MsaaAccessible.h"

namespace mozilla {
namespace a11y {
class ApplicationAccessible;

class ia2AccessibleApplication : public IAccessibleApplication,
                                 public MsaaAccessible {
 public:
  // IUnknown
  DECL_IUNKNOWN_INHERITED
  IMPL_IUNKNOWN_REFCOUNTING_INHERITED(MsaaAccessible)

  // IAccessibleApplication
  /* [propget] */ HRESULT STDMETHODCALLTYPE get_appName(
      /* [retval][out] */ BSTR* name) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_appVersion(
      /* [retval][out] */ BSTR* version) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_toolkitName(
      /* [retval][out] */ BSTR* name) override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_toolkitVersion(
      /* [retval][out] */ BSTR* version) override;

 protected:
  using MsaaAccessible::MsaaAccessible;

 private:
  ApplicationAccessible* AppAcc();
};

}  // namespace a11y
}  // namespace mozilla

#endif
