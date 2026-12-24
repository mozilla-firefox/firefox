/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { actionCreators as ac, actionTypes as at } from "common/Actions.mjs";
import { nextDwellId } from "content-src/lib/dwell-id.mjs";
import React from "react";

export class SafeAnchor extends React.PureComponent {
  constructor(props) {
    super(props);
    this.onClick = this.onClick.bind(this);
    this.onAuxClick = this.onAuxClick.bind(this);
  }

  // Firefox, not newtab, opens the link on middle-click or from its context
  // menu, so let the owner report the click before that happens.
  onAuxClick(event) {
    if (event.button === 1) {
      this.props.onLinkOpenIntent?.(event);
    }
  }

  onClick(event) {
    const dwellId = this.props.dwellLabel ? nextDwellId() : undefined;
    // Use dispatch instead of normal link click behavior to include referrer
    if (this.props.dispatch) {
      event.preventDefault();
      const { altKey, button, ctrlKey, metaKey, shiftKey } = event;
      this.props.dispatch(
        ac.OnlyToMain({
          type: at.OPEN_LINK,
          data: {
            event: { altKey, button, ctrlKey, metaKey, shiftKey },
            referrer:
              this.props.referrer || "https://getpocket.com/recommendations",
            // Use the anchor's url, which could have been cleaned up
            url: event.currentTarget.href,
            is_sponsored: this.props.isSponsored,
            // Opts this link into newtab.opened_page_dwell_time, and names the
            // label the sample accrues to. Spread rather than set to undefined,
            // so the action shape is unchanged for the anchors that did not opt
            // in.
            ...(this.props.dwellLabel
              ? { dwell_label: this.props.dwellLabel, dwell_id: dwellId }
              : {}),
          },
        })
      );
    }

    // Propagate event if there's a handler
    if (this.props.onLinkClick) {
      this.props.onLinkClick(event, dwellId);
    }
  }

  safeURI(url) {
    let protocol = null;
    try {
      protocol = new URL(url).protocol;
    } catch (e) {
      return "";
    }

    const isAllowed = ["http:", "https:"].includes(protocol);
    if (!isAllowed) {
      console.warn(`${url} is not allowed for anchor targets.`); // eslint-disable-line no-console
      return "";
    }
    return url;
  }

  render() {
    const { url, className, title, isSponsored, onFocus } = this.props;

    let anchor = (
      <a
        href={this.safeURI(url)}
        title={title}
        className={className}
        onClick={this.onClick}
        {...(this.props.onLinkOpenIntent
          ? {
              onAuxClick: this.onAuxClick,
              onContextMenu: this.props.onLinkOpenIntent,
            }
          : {})}
        data-is-sponsored-link={!!isSponsored}
        {...(this.props.tabIndex === 0 || this.props.tabIndex
          ? {
              ref: this.props.setRef,
              tabIndex: this.props.tabIndex,
            }
          : {})}
        {...(onFocus ? { onFocus } : {})}
      >
        {this.props.children}
      </a>
    );

    return anchor;
  }
}
