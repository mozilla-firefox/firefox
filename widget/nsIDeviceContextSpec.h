/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsIDeviceContextSpec_h_
#define nsIDeviceContextSpec_h_

#include "gfxPoint.h"
#include "mozilla/StaticPrefs_print.h"
#include "mozilla/gfx/Point.h"
#include "mozilla/gfx/PrintPromise.h"
#include "nsISupports.h"

class nsIWidget;
class nsIPrintSettings;

namespace mozilla {
namespace dom {
class WindowContext;
}  // namespace dom
namespace gfx {
class DrawEventRecorder;
class PrintTarget;
}  // namespace gfx
}  // namespace mozilla

#define NS_IDEVICE_CONTEXT_SPEC_IID \
  {0xf407cfba, 0xbe28, 0x46c9, {0x8a, 0xba, 0x04, 0x2d, 0xae, 0xbb, 0x4f, 0x23}}

class nsIDeviceContextSpec : public nsISupports {
 public:
  typedef mozilla::gfx::PrintTarget PrintTarget;
  using IntSize = mozilla::gfx::IntSize;

  NS_INLINE_DECL_STATIC_IID(NS_IDEVICE_CONTEXT_SPEC_IID)

  /**
   * Initialize the device context spec.
   * @param aWidget         A widget a dialog can be hosted in
   * @param aPrintSettings  Print settings for the print operation
   * @param aIsPrintPreview True if creating Spec for PrintPreview
   * @return NS_OK or a suitable error code.
   */
  NS_IMETHOD Init(nsIPrintSettings* aPrintSettings, bool aIsPrintPreview) = 0;

  virtual already_AddRefed<PrintTarget> MakePrintTarget() = 0;

  nsIPrintSettings* PrintSettings() const { return mPrintSettings; }

  /**
   * If required override to return a recorder to record the print.
   *
   * @param aDrawEventRecorder out param for the recorder to use
   * @return NS_OK or a suitable error code
   */
  NS_IMETHOD GetDrawEventRecorder(
      mozilla::gfx::DrawEventRecorder** aDrawEventRecorder) {
    MOZ_ASSERT(aDrawEventRecorder);
    *aDrawEventRecorder = nullptr;
    return NS_OK;
  }

  /**
   * @return DPI for printing.
   */
  float GetDPI() { return mozilla::StaticPrefs::print_default_dpi(); }

  /**
   * @return the printing scale to be applied to the context for printing.
   */
  float GetPrintingScale();

  /**
   * @return the point to translate the context to for printing.
   */
  gfxPoint GetPrintingTranslate();

  NS_IMETHOD BeginDocument(const nsAString& aTitle,
                           const nsAString& aPrintToFileName,
                           mozilla::dom::WindowContext*, int32_t aStartPage,
                           int32_t aEndPage) = 0;

  virtual RefPtr<mozilla::gfx::PrintEndDocumentPromise> EndDocument() = 0;
  /**
   * Note: not all print devices implement mixed page sizing. Internally,
   * aSizeInPoints gets handed off to a PrintTarget, and most PrintTarget
   * subclasses will ignore `aSizeInPoints`.
   */
  virtual nsresult BeginPage(const IntSize& aSizeInPoints) { return NS_OK; }
  virtual nsresult EndPage() { return NS_OK; }

 protected:
  static RefPtr<mozilla::gfx::PrintEndDocumentPromise>
  EndDocumentPromiseFromResult(nsresult aResult, mozilla::StaticString aSite);

  nsCOMPtr<nsIPrintSettings> mPrintSettings;
};

#endif
