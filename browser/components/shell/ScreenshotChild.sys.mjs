/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { clearTimeout, setTimeout } from "resource://gre/modules/Timer.sys.mjs";

export class ScreenshotChild extends JSWindowActorChild {
  receiveMessage(message) {
    if (message.name == "GetDimensions") {
      return this.getDimensions(message.data);
    }
    return null;
  }

  async getDimensions({ loadTimeoutMs }) {
    let { contentWindow } = this;
    if (this.document.readyState != "complete") {
      await new Promise(resolve => {
        let onLoad = () => {
          clearTimeout(timer);
          resolve();
        };
        let timer = setTimeout(() => {
          contentWindow.removeEventListener("load", onLoad);
          resolve();
        }, loadTimeoutMs);
        contentWindow.addEventListener("load", onLoad, { once: true });
      });
    }

    return {
      innerWidth: contentWindow.innerWidth,
      innerHeight: contentWindow.innerHeight,
      scrollMinX: contentWindow.scrollMinX,
      scrollMaxX: contentWindow.scrollMaxX,
      scrollMinY: contentWindow.scrollMinY,
      scrollMaxY: contentWindow.scrollMaxY,
    };
  }
}
