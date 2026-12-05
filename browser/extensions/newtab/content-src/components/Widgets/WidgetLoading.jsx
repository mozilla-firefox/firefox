/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import React from "react";

/**
 * The skeleton MozWidgetCard puts in the loading slot of moz-widget.
 *
 * @param {object} props
 * @param {boolean} [props.headerless] - true for a widget that draws no header
 *   of its own. The skeleton then leaves the header's space empty.
 */
export function WidgetLoading({ headerless = false }) {
  return (
    <div
      slot="loading"
      className={`widget-loading${headerless ? " widget-loading-headerless" : ""}`}
      aria-hidden="true"
    >
      <div className="widget-loading-lines">
        <div className="widget-loading-shape widget-loading-line" />
        <div className="widget-loading-shape widget-loading-line" />
      </div>
      <div className="widget-loading-shape widget-loading-block" />
      <div className="widget-loading-shape widget-loading-footer" />
    </div>
  );
}
