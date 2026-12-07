/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const {
  Component,
  createFactory,
} = require("resource://devtools/client/shared/vendor/react.mjs");
const dom = require("resource://devtools/client/shared/vendor/react-dom-factories.js");
const FluentReact = require("resource://devtools/client/shared/vendor/fluent-react.js");
const Localized = createFactory(FluentReact.Localized);
const models = require("resource://devtools/client/memory/models.js");

class CensusHeader extends Component {
  static get propTypes() {
    return {
      diffing: models.diffingModel,
    };
  }

  render() {
    let individualsCell;
    if (!this.props.diffing) {
      individualsCell = dom.span({
        className: "heap-tree-item-field heap-tree-item-individuals",
      });
    }

    return dom.div(
      {
        className: "header",
      },

      Localized(
        { id: "memory-heap-field-bytes", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-bytes" })
      ),

      Localized(
        { id: "memory-heap-field-count", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-count" })
      ),

      Localized(
        { id: "memory-heap-field-total-bytes", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-total-bytes" })
      ),

      Localized(
        { id: "memory-heap-field-total-count", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-total-count" })
      ),

      individualsCell,

      Localized(
        { id: "memory-heap-field-name", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-name" })
      )
    );
  }
}

module.exports = CensusHeader;
