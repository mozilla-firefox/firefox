/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef _nsAppShellService_h
#define _nsAppShellService_h

#include "nsIAppShellService.h"
#include "nsIObserver.h"

// Interfaces Needed
#include "AppWindow.h"
#include "nsStringFwd.h"
#include "nsIRemoteTab.h"

// {0099907D-123C-4853-A46A-43098B5FB68C}
#define NS_APPSHELLSERVICE_CID \
  {0x99907d, 0x123c, 0x4853, {0xa4, 0x6a, 0x43, 0x9, 0x8b, 0x5f, 0xb6, 0x8c}}

class nsAppShellService final : public nsIAppShellService, public nsIObserver {
 public:
  NS_DECL_ISUPPORTS
  NS_DECL_NSIAPPSHELLSERVICE
  NS_DECL_NSIOBSERVER

  nsAppShellService();

 protected:
  ~nsAppShellService();

  MOZ_CAN_RUN_SCRIPT
  nsresult JustCreateTopWindow(nsIAppWindow* aParent, nsIURI* aUrl,
                               uint32_t aChromeMask, int32_t aInitialWidth,
                               int32_t aInitialHeight, bool aIsHiddenWindow,
                               mozilla::AppWindow** aResult);
  uint32_t CalculateWindowZLevel(nsIAppWindow* aParent, uint32_t aChromeMask);

  RefPtr<mozilla::AppWindow> mHiddenWindow;
  bool mXPCOMWillShutDown;
  bool mXPCOMShuttingDown;
  uint32_t mScreenId;
};

#endif
