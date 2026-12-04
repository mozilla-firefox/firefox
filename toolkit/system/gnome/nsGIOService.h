/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsGIOService_h_
#define nsGIOService_h_

#include "nsIGIOService.h"

#define NS_GIOSERVICE_CID \
  {0xe3a1f3c9, 0x3ae1, 0x4b40, {0xa5, 0xe0, 0x7b, 0x45, 0x7f, 0xc9, 0xa9, 0xad}}

class nsGIOService final : public nsIGIOService {
  ~nsGIOService() = default;

 public:
  NS_DECL_THREADSAFE_ISUPPORTS
  NS_DECL_NSIGIOSERVICE

  // Whether GetAppForURIScheme() asks the MIME handler portal (by default in
  // Flatpak and Snap). It then only returns a generic nsFlatpakHandlerApp, or
  // fails, so it can't tell which application handles a scheme.
  // nsGNOMEShellService relies on that; test_gtkDefaultBrowser_portal.js checks
  // it. Like GetAppForURIScheme(), this can be called on any thread.
  static bool UsesPortalForURISchemes();
};

#endif
