/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
"use strict";

// React & Redux
const {
  createFactory,
} = require("resource://devtools/client/shared/vendor/react.mjs");
const {
  div,
  p,
  img,
} = require("resource://devtools/client/shared/vendor/react-dom-factories.js");
const FluentReact = require("resource://devtools/client/shared/vendor/fluent-react.js");
const Localized = createFactory(FluentReact.Localized);
const MDNLink = createFactory(
  require("resource://devtools/client/shared/components/MdnLink.js")
);

// Localization
const {
  L10N,
} = require("resource://devtools/client/accessibility/utils/l10n.js");

const {
  A11Y_LEARN_MORE_LINK,
} = require("resource://devtools/client/accessibility/constants.js");

/**
 * Landing UI for the accessibility panel when Accessibility features are
 * deactivated.
 */
function Description() {
  return div(
    { className: "description", role: "presentation", tabIndex: "-1" },
    div(
      { className: "general", role: "presentation", tabIndex: "-1" },
      img({
        src: "chrome://devtools/skin/images/accessibility.svg",
        alt: L10N.getAttributes("accessibility-logo").alt,
      }),
      div(
        { role: "presentation", tabIndex: "-1" },
        Localized(
          {
            id: "accessibility-description-general",
            a: MDNLink({ url: A11Y_LEARN_MORE_LINK }),
          },
          p({})
        ),
        p({}, L10N.getStr("accessibility-enable-disabled-by-pref"))
      )
    )
  );
}

// Exports from this module
exports.Description = Description;
