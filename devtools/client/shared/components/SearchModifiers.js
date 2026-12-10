/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

const {
  Component,
} = require("resource://devtools/client/shared/vendor/react.mjs");
const {
  div,
  span,
  button,
} = require("resource://devtools/client/shared/vendor/react-dom-factories.js");
const PropTypes = require("resource://devtools/client/shared/vendor/react-prop-types.mjs");

const COMPONENTS_L10N = require("resource://devtools/client/shared/components-l10n.js");

const modifierOptions = [
  {
    value: "regexMatch",
    className: "regex-match-btn",
    svgName: "regex-match",
    tooltip: COMPONENTS_L10N.getStr("search-modifier-regexp"),
  },
  {
    value: "caseSensitive",
    className: "case-sensitive-btn",
    svgName: "case-match",
    tooltip: COMPONENTS_L10N.getStr("search-modifier-case-sensitive"),
  },
  {
    value: "wholeWord",
    className: "whole-word-btn",
    svgName: "whole-word-match",
    tooltip: COMPONENTS_L10N.getStr("search-modifier-whole-word"),
  },
];

class SearchModifiers extends Component {
  static get propTypes() {
    return {
      modifiers: PropTypes.object.isRequired,
      onToggleSearchModifier: PropTypes.func.isRequired,
    };
  }

  #renderSearchModifier({ value, className, svgName, tooltip }) {
    const { modifiers, onToggleSearchModifier } = this.props;

    return button(
      {
        key: `search-modifier-button-${value}`,
        className: `${className} ${modifiers?.[value] ? "active" : ""}`,
        onMouseDown: () => {
          modifiers[value] = !modifiers[value];
          onToggleSearchModifier(modifiers);
        },
        onKeyDown: e => {
          if (e.key === "Enter") {
            modifiers[value] = !modifiers[value];
            onToggleSearchModifier(modifiers);
          }
        },
        title: tooltip,
      },
      span({ className: svgName })
    );
  }

  render() {
    return div(
      { className: "search-modifiers" },
      span({ className: "pipe-divider" }),
      modifierOptions.map(options => this.#renderSearchModifier(options))
    );
  }
}

module.exports = SearchModifiers;
