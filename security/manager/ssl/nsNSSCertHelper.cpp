/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "nsNSSCertHelper.h"

#include "ScopedNSSTypes.h"
#include "mozilla/Assertions.h"
#include "mozilla/ClearOnShutdown.h"
#include "mozilla/ErrorResult.h"
#include "mozilla/Sprintf.h"
#include "mozilla/StaticPtr.h"
#include "mozilla/Utf8.h"
#include "mozilla/intl/Localization.h"
#include "mozilla/net/DNS.h"
#include "nsNSSCertificate.h"
#include "nsReadableUtils.h"
#include "nsThreadUtils.h"
#include "prerror.h"
#include "prnetdb.h"
#include "secder.h"

using namespace mozilla;

static StaticRefPtr<intl::Localization> sPIPNSSLocalization;

nsresult GetPIPNSSString(const nsACString& aId,
                         const nsTArray<intl::FluentArg>& aArgs,
                         nsACString& aResult) {
  MOZ_ASSERT(NS_IsMainThread());
  if (!NS_IsMainThread()) {
    return NS_ERROR_NOT_SAME_THREAD;
  }
  if (!sPIPNSSLocalization) {
    if (PastShutdownPhase(ShutdownPhase::XPCOMShutdownFinal)) {
      return NS_ERROR_NOT_AVAILABLE;
    }
    nsTArray<nsCString> resIds = {"security/pipnss/pipnss.ftl"_ns};
    sPIPNSSLocalization = intl::Localization::Create(resIds, true);
    ClearOnShutdown(&sPIPNSSLocalization);
  }
  RefPtr<intl::Localization> l10n = sPIPNSSLocalization.get();
  ErrorResult error;
  aResult.Truncate();
  l10n->FormatValueSync(aId, aArgs, aResult, error);
  if (error.Failed()) {
    return error.StealNSResult();
  }
  if (aResult.IsVoid()) {
    return NS_ERROR_FAILURE;
  }
  return NS_OK;
}

nsresult GetPIPNSSString(const nsACString& aId,
                         const nsTArray<intl::FluentArg>& aArgs,
                         nsAString& aResult) {
  nsAutoCString result;
  nsresult rv = GetPIPNSSString(aId, aArgs, result);
  if (NS_FAILED(rv)) {
    return rv;
  }
  CopyUTF8toUTF16(result, aResult);
  return NS_OK;
}

nsresult GetPIPNSSString(const nsACString& aId, nsACString& aResult) {
  return GetPIPNSSString(aId, nsTArray<intl::FluentArg>(), aResult);
}

nsresult GetPIPNSSString(const nsACString& aId, nsAString& aResult) {
  return GetPIPNSSString(aId, nsTArray<intl::FluentArg>(), aResult);
}

void LossyUTF8ToUTF16(const char* str, uint32_t len,
                      /*out*/ nsAString& result) {
  auto span = Span(str, len);
  if (IsUtf8(span)) {
    CopyUTF8toUTF16(span, result);
  } else {
    // Actually Latin1 despite ASCII in the legacy name
    CopyASCIItoUTF16(span, result);
  }
}
