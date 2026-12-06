/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

addAccessibleTask(
  "e10s/doc_language.html",
  async function (browser, docAcc) {
    is(docAcc.language, "en", "Document language correct");
    const inheritEn = findAccessibleChildByID(docAcc, "inheritEn");
    is(inheritEn.language, "en", "inheritEn language correct");
    is(inheritEn.firstChild.language, "en", "inheritEn leaf language correct");
    const imgInheritEn = findAccessibleChildByID(docAcc, "imgInheritEn");
    is(imgInheritEn.language, "en", "imgInheritEn language correct");
    const de = findAccessibleChildByID(docAcc, "de");
    is(de.language, "de", "de language correct");
    const inheritDe = findAccessibleChildByID(docAcc, "inheritDe");
    is(inheritDe.language, "de", "inheritDe language correct");
    is(inheritDe.firstChild.language, "de", "inheritDe leaf language correct");
    is(inheritDe.getChildAt(1).language, "es", "es leaf language correct");
    const imgInheritDe = findAccessibleChildByID(docAcc, "imgInheritDe");
    is(imgInheritDe.language, "de", "imgInheritDe language correct");
    const fr = findAccessibleChildByID(docAcc, "fr");
    is(fr.language, "fr", "fr language correct");
    const imgFr = findAccessibleChildByID(docAcc, "imgFr");
    is(imgFr.language, "fr", "imgFr language correct");
    const radioFr = findAccessibleChildByID(docAcc, "radioFr");
    is(radioFr.language, "fr", "radioFr language correct");
    const optionInheritIt = findAccessibleChildByID(docAcc, "optionInheritIt");
    is(optionInheritIt.language, "it", "optionInheritIt language correct");
    const selectIt = findAccessibleChildByID(docAcc, "selectIt");
    is(selectIt.language, "it", "selectIt language correct");
  },
  { chrome: true, topLevel: true, remoteIframe: true }
);

/**
 * Verify the lang attribute is correctly exposed to accessibility after it is
 * mutated in content.
 */
addAccessibleTask(
  `<div id="container">containerText</div>`,
  async function (browser, docAcc) {
    const container = findAccessibleChildByID(docAcc, "container");
    const leaf = container.firstChild;

    is(docAcc.language, "", "document language initially empty");
    is(container.language, "", "container language initially empty");
    is(leaf.language, "", "leaf language initially empty");

    info("Setting lang to en on the html element");
    await invokeContentTask(browser, [], () => {
      content.document.documentElement.setAttribute("lang", "en");
    });

    await untilCacheIs(
      () => docAcc.language,
      "en",
      "document language updated"
    );
    await untilCacheIs(
      () => container.language,
      "en",
      "container language updated"
    );
    await untilCacheIs(() => leaf.language, "en", "leaf language updated");

    info("Setting lang to fr on container");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("container").setAttribute("lang", "fr");
    });

    await untilCacheIs(
      () => container.language,
      "fr",
      "container language updated to fr"
    );
    await untilCacheIs(
      () => leaf.language,
      "fr",
      "leaf language updated to fr"
    );
    is(docAcc.language, "en", "document language still en");

    info("Removing lang from container");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("container").removeAttribute("lang");
    });

    await untilCacheIs(
      () => container.language,
      "en",
      "container language back to en"
    );
    await untilCacheIs(() => leaf.language, "en", "leaf language back to en");

    info("Removing lang from the html element");
    await invokeContentTask(browser, [], () => {
      content.document.documentElement.removeAttribute("lang");
    });

    await untilCacheIs(() => docAcc.language, "", "document language empty");
    await untilCacheIs(
      () => container.language,
      "",
      "container language empty"
    );
    await untilCacheIs(() => leaf.language, "", "leaf language empty");
  },
  { topLevel: true, chrome: true, remoteIframe: true }
);

/**
 * Verify that an explicitly specified language which matches its parent's
 * language is retained when the parent's language changes.
 */
addAccessibleTask(
  `
<div id="outer" lang="de">
  <div id="inner" lang="de">innerText</div>
</div>
  `,
  async function (browser, docAcc) {
    const outer = findAccessibleChildByID(docAcc, "outer");
    const inner = findAccessibleChildByID(docAcc, "inner");
    const leaf = inner.firstChild;

    is(outer.language, "de", "outer language initially de");
    is(inner.language, "de", "inner language initially de");
    is(leaf.language, "de", "leaf language initially de");

    info("Setting lang to en on outer");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("outer").setAttribute("lang", "en");
    });
    await untilCacheIs(() => outer.language, "en", "outer language now en");
    is(inner.language, "de", "inner language still de");
    is(leaf.language, "de", "leaf language still de");
  },
  { topLevel: true, chrome: true, remoteIframe: true }
);
