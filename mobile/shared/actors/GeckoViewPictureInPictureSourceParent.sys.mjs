/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { GeckoViewActorParent } from "resource://gre/modules/GeckoViewActorParent.sys.mjs";

// Top-level documents that reported an eligible video in any frame.
const gDocumentsWithVideo = new WeakSet();

export class GeckoViewPictureInPictureSourceParent extends GeckoViewActorParent {
  receiveMessage(aMsg) {
    switch (aMsg.name) {
      case "PictureInPicture:UpdateEligiblePipVideoCount": {
        const { pipCount, pipDisabledCount } = aMsg.data;
        const topWindowGlobal = this.browsingContext.top.currentWindowGlobal;
        // The child resends the count on every change. Skip if no video can
        // enter picture-in-picture.
        // Skip if the sending frame navigated away before this message arrived.
        // Skip if the top-level document is gone or was already reported.
        if (
          pipCount <= pipDisabledCount ||
          !this.manager.isCurrentGlobal ||
          !topWindowGlobal ||
          gDocumentsWithVideo.has(topWindowGlobal)
        ) {
          break;
        }
        gDocumentsWithVideo.add(topWindowGlobal);
        this.eventDispatcher?.sendRequest(
          "GeckoView:PictureInPicture:Available"
        );
        break;
      }
      case "GeckoView:PictureInPicture:PageShow":
        if (gDocumentsWithVideo.has(this.manager)) {
          this.eventDispatcher?.sendRequest(
            "GeckoView:PictureInPicture:Available"
          );
        }
        break;
    }
    return null;
  }
}
