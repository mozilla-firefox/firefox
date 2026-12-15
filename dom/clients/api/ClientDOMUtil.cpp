/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "ClientDOMUtil.h"

#include "nsNetUtil.h"
#include "nsURLHelper.h"

namespace mozilla::dom {

already_AddRefed<nsIURI> ParseAndValidateClientURL(
    const nsAString& aURL, WorkerPrivate* aWorkerPrivate, ErrorResult& aRv) {
  MOZ_DIAGNOSTIC_ASSERT(aWorkerPrivate);
  aWorkerPrivate->AssertIsOnWorkerThread();

  NS_ConvertUTF16toUTF8 spec(aURL);

  // There is an edge case for view-source url here. According to the wpt test
  // windowclient-navigate.https.html, a view-source URL with a relative inner
  // URL should be treated as an invalid URL. However, we will still resolve it
  // into a valid view-source URL since the baseURL is involved while creating
  // the URI. So, an invalid view-source URL will be treated as a valid URL
  // in this case. To address this, we should not take the baseURL into account
  // for the view-source URL.
  bool shouldUseBaseURL = true;
  nsAutoCString scheme;
  if (NS_SUCCEEDED(net_ExtractURLScheme(spec, scheme)) &&
      scheme.LowerCaseEqualsLiteral("view-source")) {
    shouldUseBaseURL = false;
  }

  // https://w3c.github.io/ServiceWorker/#dom-windowclient-navigate
  // https://w3c.github.io/ServiceWorker/#dom-clients-openwindow
  // 1. Let url be the result of parsing url with this's relevant settings
  // object's API base URL.
  nsCOMPtr<nsIURI> uri;
  nsresult rv =
      NS_NewURI(getter_AddRefs(uri), spec, nullptr,
                shouldUseBaseURL ? aWorkerPrivate->GetBaseURI() : nullptr);

  // 2. If url is failure, return a promise rejected with a TypeError.
  if (NS_FAILED(rv)) {
    aRv.ThrowTypeError<MSG_INVALID_URL>(spec);
    return nullptr;
  }

  // 3. If url is about:blank, return a promise rejected with a TypeError.
  if (NS_IsAboutBlankAllowQueryAndFragment(uri)) {
    aRv.ThrowTypeError("\"about:blank\" is not allowed");
    return nullptr;
  }

  return uri.forget();
}

}  // namespace mozilla::dom
