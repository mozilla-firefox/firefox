/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * A <frame> outside of a <frameset> doesn't render its document, so that
 * document shouldn't be included in the PDF.
 */
addPdfTabTask(
  async function testFrameOutsideFrameset(ctx) {
    await loadPdfTestDoc(ctx, `<p id="before">before</p><p>after</p>`);
    // The HTML parser ignores <frame> outside of a <frameset>, so it must be
    // inserted via the DOM. aria-label ensures the <frame> gets an Accessible
    // in all variants.
    await invokeContentTask(ctx.browser, [], () => {
      const frame = content.document.createElement("frame");
      frame.setAttribute("aria-label", "frame");
      content.document.getElementById("before").after(frame);
    });
    const pdf = await exportPdf(ctx);
    let doc = {
      role: "Document",
      children: [
        {
          role: "P",
          children: [
            { role: "NonStruct", children: [{ content: ["before"] }] },
          ],
        },
        {
          role: "P",
          children: [{ role: "NonStruct", children: [{ content: ["after"] }] }],
        },
      ],
    };
    if (ctx.variant.iframe || ctx.variant.remoteIframe) {
      doc = {
        role: "Document",
        children: [
          {
            role: "NonStruct", // iframe
            children: [{ content: [] }, doc],
          },
        ],
      };
    }
    await assertPdfStructTree(pdf, [{ role: "Root", children: [doc] }]);
  },
  { topLevel: true, chrome: true, iframe: true, remoteIframe: true }
);
