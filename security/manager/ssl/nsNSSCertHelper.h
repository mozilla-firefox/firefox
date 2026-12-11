/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsNSSCertHelper_h
#define nsNSSCertHelper_h

#include "mozilla/intl/FluentArg.h"
#include "nsString.h"
#include "nsTArray.h"

// If input is valid UTF-8, converts from UTF-8 to UTF-16. Otherwise,
// converts from Latin1 to UTF-16.
void LossyUTF8ToUTF16(const char* str, uint32_t len, /*out*/ nsAString& result);

// Formats a message from security/pipnss/pipnss.ftl. Must be used on the main
// thread only.
nsresult GetPIPNSSString(const nsACString& aId, nsACString& aResult);
nsresult GetPIPNSSString(const nsACString& aId, nsAString& aResult);
nsresult GetPIPNSSString(const nsACString& aId,
                         const nsTArray<mozilla::intl::FluentArg>& aArgs,
                         nsACString& aResult);
nsresult GetPIPNSSString(const nsACString& aId,
                         const nsTArray<mozilla::intl::FluentArg>& aArgs,
                         nsAString& aResult);

#endif  // nsNSSCertHelper_h
