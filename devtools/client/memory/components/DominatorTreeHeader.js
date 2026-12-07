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

class DominatorTreeHeader extends Component {
  static get propTypes() {
    return {};
  }

  render() {
    return dom.div(
      {
        className: "header",
      },

      Localized(
        { id: "memory-heap-field-retained-size", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-bytes" })
      ),

      Localized(
        { id: "memory-heap-field-shallow-size", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-bytes" })
      ),

      Localized(
        { id: "memory-dominator-tree-field-label", attrs: { title: true } },
        dom.span({ className: "heap-tree-item-name" })
      )
    );
  }
}

module.exports = DominatorTreeHeader;
