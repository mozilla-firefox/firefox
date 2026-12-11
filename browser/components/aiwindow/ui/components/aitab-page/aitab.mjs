/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Entry point of the AITab template engine. ai: documents of type
// application/vnd.mozilla.aitab+json are replaced by a shell that loads this
// module (see AITabConverter.sys.mjs), which sets up the document for
// <aitab-page> to render the AITab document.

// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/aitab-page.mjs";

const STYLESHEETS = [
  "chrome://global/skin/in-content/common.css",
  "chrome://browser/content/aiwindow/ai-window-shared.css",
  "chrome://browser/content/aiwindow/components/aitab-base.css",
];

const LOCALIZATIONS = [
  "branding/brand.ftl",
  "toolkit/branding/brandings.ftl",
  "preview/aiWindow.ftl",
  "browser/aiWindowContent.ftl",
];

for (const href of STYLESHEETS) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  document.head.append(link);
}

for (const href of LOCALIZATIONS) {
  const link = document.createElement("link");
  link.rel = "localization";
  link.href = href;
  document.head.append(link);
}

document.body.append(document.createElement("aitab-page"));
