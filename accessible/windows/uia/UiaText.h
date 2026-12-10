/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_a11y_UiaText_h_
#define mozilla_a11y_UiaText_h_

#include "IUnknownImpl.h"
#include "mozilla/RefPtr.h"
#include "objbase.h"
#include "uiautomation.h"

namespace mozilla::a11y {
class Accessible;
class MsaaAccessible;

/**
 * ITextProvider2 implementation.
 */
class UiaText : public ITextProvider2 {
 public:
  explicit UiaText(MsaaAccessible* aMsaa);

  // IUnknown
  DECL_IUNKNOWN

  // ITextProvider
  HRESULT STDMETHODCALLTYPE GetSelection(
      /* [retval][out] */ __RPC__deref_out_opt SAFEARRAY** aRetVal) override;

  HRESULT STDMETHODCALLTYPE GetVisibleRanges(
      /* [retval][out] */ __RPC__deref_out_opt SAFEARRAY** aRetVal) override;

  HRESULT STDMETHODCALLTYPE RangeFromChild(
      /* [in] */ __RPC__in_opt IRawElementProviderSimple* aChildElement,
      /* [retval][out] */ __RPC__deref_out_opt ITextRangeProvider** aRetVal)
      override;

  HRESULT STDMETHODCALLTYPE RangeFromPoint(
      /* [in] */ struct UiaPoint aPoint,
      /* [retval][out] */ __RPC__deref_out_opt ITextRangeProvider** aRetVal)
      override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_DocumentRange(
      /* [retval][out] */ __RPC__deref_out_opt ITextRangeProvider** aRetVal)
      override;

  /* [propget] */ HRESULT STDMETHODCALLTYPE get_SupportedTextSelection(
      /* [retval][out] */ __RPC__out enum SupportedTextSelection* aRetVal)
      override;

  // ITextProvider2
  HRESULT STDMETHODCALLTYPE RangeFromAnnotation(
      /* [in] */ __RPC__in_opt IRawElementProviderSimple* aAnnotationElement,
      /* [retval][out] */ __RPC__deref_out_opt ITextRangeProvider** aRetVal)
      override;

  HRESULT STDMETHODCALLTYPE GetCaretRange(
      /* [out] */ __RPC__out BOOL* aIsActive,
      /* [retval][out] */ __RPC__deref_out_opt ITextRangeProvider** aRetVal)
      override;

 private:
  virtual ~UiaText() = default;
  Accessible* Acc() const;

  RefPtr<MsaaAccessible> mMsaa;
};

}  // namespace mozilla::a11y

#endif
