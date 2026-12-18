/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import React from "react";

function HideWidgetsToast({ onDismissClick, onAnimationEnd }) {
  return (
    <moz-message-bar
      type="info"
      class="notification-feed-item"
      dismissable={true}
      data-l10n-id="newtab-toast-widgets-hidden"
      {...{ "onmessage-bar:user-dismissed": onDismissClick }}
      onAnimationEnd={onAnimationEnd}
    ></moz-message-bar>
  );
}

export { HideWidgetsToast };
