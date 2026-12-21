/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Test bounds of SVG elements with transforms on themselves and on ancestors.
 */
addAccessibleTask(
  `
<svg width="400" height="300">
  <g transform="translate(100, 50)">
    <rect id="inG" aria-label="inG" width="20" height="10"/>
  </g>
  <rect id="selfTransformed" aria-label="selfTransformed" width="20" height="10"
        transform="translate(100, 100)"/>
  <g id="accG" transform="translate(100, 150)">
    <title>accG</title>
    <rect id="inAccG" aria-label="inAccG" x="5" y="5" width="20" height="10"/>
  </g>
  <g id="scaledAccG" transform="translate(300, 150) scale(2)">
    <title>scaledAccG</title>
    <rect id="inScaledAccG" aria-label="inScaledAccG" x="5" y="5" width="20"
          height="10"/>
  </g>
  <g id="nested" transform="translate(200, 0)">
    <g transform="translate(0, 50)">
      <g transform="scale(2)">
        <rect id="inNested" aria-label="inNested" width="20" height="10"/>
      </g>
    </g>
  </g>
</svg>
  `,
  async function testTransform(browser, docAcc) {
    for (const id of [
      "inG",
      "selfTransformed",
      "accG",
      "inAccG",
      "scaledAccG",
      "inScaledAccG",
      "inNested",
    ]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing transform on outer nested group");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("nested")
        .setAttribute("transform", "translate(250, 20)");
    });
    await waitForContentPaint(browser);
    await testBoundsWithContent(docAcc, "inNested", browser);

    info("Moving child of scaled group");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("inScaledAccG").setAttribute("x", "15");
    });
    await waitForContentPaint(browser);
    for (const id of ["scaledAccG", "inScaledAccG"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }
  },
  { topLevel: true, iframe: true, remoteIframe: true }
);

/**
 * Test bounds of SVG text and HTML in a foreignObject inside transformed
 * groups.
 */
addAccessibleTask(
  `
<svg width="400" height="300">
  <g transform="translate(100, 50)">
    <g transform="translate(10, 5)">
      <foreignObject width="60" height="20">
        <div xmlns="http://www.w3.org/1999/xhtml"><p id="fo">fo</p></div>
      </foreignObject>
    </g>
  </g>
  <g transform="translate(100, 150)">
    <text id="text" x="10" y="15">text</text>
  </g>
</svg>
  `,
  async function testForeignObjectAndText(browser, docAcc) {
    for (const id of ["fo", "text"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }
  },
  { topLevel: true, iframe: true, remoteIframe: true }
);

/**
 * Test bounds of Accessibles inside an <svg> with a viewBox.
 */
addAccessibleTask(
  `
<svg id="scaled" width="400" height="300" viewBox="0 0 200 150">
  <a id="link" href="#">
    <rect id="inLink" aria-label="inLink" width="20" height="10"/>
  </a>
  <g id="accG" transform="translate(50, 25)">
    <title>accG</title>
    <rect id="inAccG" aria-label="inAccG" x="5" y="2" width="20" height="10"/>
  </g>
  <g transform="translate(100, 25)">
    <g transform="translate(5, 2)">
      <foreignObject width="60" height="20">
        <div xmlns="http://www.w3.org/1999/xhtml"><p id="foViewBox">fo</p></div>
      </foreignObject>
    </g>
  </g>
</svg>
<svg id="letterboxed" width="400" height="200" viewBox="10 20 100 100"
     style="padding: 10px; border: 5px solid;">
  <g id="letterboxedG" transform="translate(10, 10)">
    <title>letterboxedG</title>
    <rect id="inLetterboxedG" aria-label="inLetterboxedG" x="120" y="80"
          width="10" height="10"/>
    <rect id="inLetterbox" aria-label="inLetterbox" x="-40" y="20" width="10"
          height="10"/>
  </g>
</svg>
<svg id="stretched" width="400" height="200" viewBox="0 0 100 100"
     preserveAspectRatio="none">
  <g id="stretchedG">
    <title>stretchedG</title>
    <rect id="inStretchedG" aria-label="inStretchedG" x="10" y="10" width="10"
          height="10"/>
  </g>
</svg>
  `,
  async function testViewBox(browser, docAcc) {
    for (const id of [
      "scaled",
      "link",
      "inLink",
      "accG",
      "inAccG",
      "foViewBox",
      "letterboxed",
      "letterboxedG",
      "inLetterboxedG",
      "inLetterbox",
      "stretched",
      "stretchedG",
      "inStretchedG",
    ]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing viewBox");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("scaled")
        .setAttribute("viewBox", "10 10 100 75");
    });
    await waitForContentPaint(browser);
    for (const id of ["scaled", "link", "inLink", "accG", "inAccG"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing width");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("letterboxed")
        .setAttribute("width", "300");
    });
    await waitForContentPaint(browser);
    for (const id of [
      "letterboxed",
      "letterboxedG",
      "inLetterboxedG",
      "inLetterbox",
    ]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing preserveAspectRatio");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("stretched")
        .setAttribute("preserveAspectRatio", "xMinYMin meet");
    });
    await waitForContentPaint(browser);
    for (const id of ["stretched", "stretchedG", "inStretchedG"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }
  },
  { topLevel: true, iframe: true, remoteIframe: true }
);

/**
 * Test bounds of Accessibles inside an inner <svg> with a viewBox. This is
 * separate from testViewBox so that the content stays within the viewport of
 * the iframe in the iframe variants. Otherwise, it may not be painted, in which
 * case layout doesn't notify us of bounds changes.
 */
addAccessibleTask(
  `
<svg width="400" height="300">
  <svg id="inner" x="10" y="10" width="100" height="100" viewBox="0 0 50 50">
    <g id="innerG">
      <title>innerG</title>
      <rect id="inInnerG" aria-label="inInnerG" x="5" y="5" width="10"
            height="10"/>
    </g>
    <rect id="innerRect" aria-label="innerRect" x="30" y="5" width="10"
          height="10"/>
  </svg>
</svg>
  `,
  async function testInnerViewBox(browser, docAcc) {
    for (const id of ["inner", "innerG", "inInnerG", "innerRect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing viewBox on inner <svg>");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("inner")
        .setAttribute("viewBox", "0 0 100 50");
    });
    await waitForContentPaint(browser);
    for (const id of ["inner", "innerG", "inInnerG", "innerRect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing preserveAspectRatio on inner <svg>");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("inner")
        .setAttribute("preserveAspectRatio", "none");
    });
    await waitForContentPaint(browser);
    for (const id of ["inner", "innerG", "inInnerG", "innerRect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing width on inner <svg>");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("inner").setAttribute("width", "150");
    });
    await waitForContentPaint(browser);
    for (const id of ["inner", "innerG", "inInnerG", "innerRect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing x on inner <svg>");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("inner").setAttribute("x", "30");
    });
    await waitForContentPaint(browser);
    for (const id of ["inner", "innerG", "inInnerG", "innerRect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }
  },
  { topLevel: true, iframe: true, remoteIframe: true }
);

/**
 * Test bounds of Accessibles in an SVG document whose root <svg> has a viewBox.
 */
addAccessibleTask(
  ``,
  async function testRootViewBox(browser) {
    const svg = `<svg id="rootSVG" xmlns="http://www.w3.org/2000/svg"
     width="400" height="300" viewBox="0 0 200 150">
  <g id="g" transform="translate(50, 25)">
    <title>g</title>
    <rect id="inG" aria-label="inG" x="5" y="2" width="20" height="10"/>
  </g>
  <rect id="rect" aria-label="rect" x="10" y="10" width="20" height="10"/>
</svg>`;
    const loaded = waitForEvent(EVENT_DOCUMENT_LOAD_COMPLETE, "rootSVG");
    browser.loadURI(
      Services.io.newURI(`data:image/svg+xml,${encodeURIComponent(svg)}`),
      {
        triggeringPrincipal:
          Services.scriptSecurityManager.getSystemPrincipal(),
      }
    );
    const docAcc = (await loaded).accessible;
    for (const id of ["g", "inG", "rect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Changing viewBox");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("rootSVG")
        .setAttribute("viewBox", "10 10 100 75");
    });
    await waitForContentPaint(browser);
    for (const id of ["g", "inG", "rect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Adding padding and border");
    await invokeContentTask(browser, [], () => {
      content.document
        .getElementById("rootSVG")
        .setAttribute("style", "padding: 10px; border: 5px solid;");
    });
    await waitForContentPaint(browser);
    for (const id of ["g", "inG", "rect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }

    info("Scrolling");
    await invokeContentTask(browser, [], () => {
      content.document.getElementById("rootSVG").setAttribute("height", "2000");
      content.scrollTo(0, 50);
    });
    await waitForContentPaint(browser);
    for (const id of ["g", "inG", "rect"]) {
      await testBoundsWithContent(docAcc, id, browser);
    }
  },
  { topLevel: true }
);
