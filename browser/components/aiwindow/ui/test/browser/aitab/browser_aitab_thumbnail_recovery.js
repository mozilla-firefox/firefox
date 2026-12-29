/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
const { PageThumbsStorage } = ChromeUtils.importESModule(
  "resource://gre/modules/PageThumbs.sys.mjs"
);

describe("AITab thumbnail recovery", () => {
  const heading = "An AITab with a missing thumbnail";
  let fixture;
  usePrefs([
    ["browser.smartwindow.aitab.enabled", true],
    ["browser.pagethumbnails.capturing_disabled", false],
  ]);

  beforeEach(async () => {
    fixture = null;
    const slug = `thumbnail-recovery-${crypto.randomUUID()}`;
    const png = await fetch("chrome://branding/content/about-logo.png");
    const imageBytes = String.fromCharCode(
      ...new Uint8Array(await png.arrayBuffer())
    );
    // Hold the image response so we can check that the AITab renders while
    // the real thumbnail service is still waiting for the image.
    const server = new HttpServer();
    const imageRequested = Promise.withResolvers();
    server.registerPathHandler("/thumbnail.png", (_request, response) => {
      response.processAsync();
      response.setHeader("Content-Type", "image/png");
      fixture.pendingResponse = response;
      imageRequested.resolve();
    });
    server.start(-1);
    const imageUrl = `http://localhost:${server.identity.primaryPort}/thumbnail.png`;
    fixture = {
      slug,
      server,
      imageUrl,
      imageBytes,
      pendingResponse: null,
      imageRequested: imageRequested.promise,
    };

    await AITabStore.create({
      slug,
      convId: slug,
      title: heading,
      components: { surface: makeHighlightsSurface(heading, imageUrl) },
      context: { urlsUsed: [{ url: "https://example.com/", imageUrl }] },
    });
  });

  afterEach(async () => {
    if (fixture) {
      fixture.pendingResponse?.finish();
      await Promise.all([
        new Promise(resolve => fixture.server.stop(resolve)),
        AITabStore.deleteBySlug(fixture.slug),
        PageThumbsStorage.remove(fixture.imageUrl),
      ]);
      fixture = null;
    }
  });

  it("renders a saved AITab while a missing thumbnail is recovered", async () => {
    await BrowserTestUtils.withNewTab(
      `about:smartpage?page=${fixture.slug}`,
      async browser => {
        await SpecialPowers.spawn(browser, [heading], async expectedHeading => {
          await content.customElements.whenDefined("aitab-page");
          const page =
            content.document.querySelector("aitab-page").wrappedJSObject;
          await page.updateComplete;
          await ContentTaskUtils.waitForMutationCondition(
            Cu.unwaiveXrays(page.shadowRoot),
            { childList: true },
            () => page.shadowRoot.querySelector(".aitab-sheet")
          );
          const header = page.shadowRoot.querySelector("aitab-header");
          await header.updateComplete;
          Assert.equal(
            header.shadowRoot.querySelector("h1").textContent.trim(),
            expectedHeading
          );

          const highlights = page.shadowRoot.querySelector("aitab-highlights");
          await highlights.updateComplete;
          Assert.equal(
            highlights.shadowRoot.querySelector("aitab-image"),
            null
          );
        });
        await fixture.imageRequested;

        fixture.pendingResponse.write(fixture.imageBytes);
        fixture.pendingResponse.finish();
        fixture.pendingResponse = null;

        await SpecialPowers.spawn(browser, [], async () => {
          const page =
            content.document.querySelector("aitab-page").wrappedJSObject;
          const highlights = page.shadowRoot.querySelector("aitab-highlights");
          await highlights.updateComplete;
          await ContentTaskUtils.waitForMutationCondition(
            Cu.unwaiveXrays(highlights.shadowRoot),
            { childList: true, subtree: true },
            () => highlights.shadowRoot.querySelector("aitab-image")
          );
          Assert.ok(
            page.page.children
              .find(child => child.component === "Highlights")
              .items[0].image.src.startsWith("moz-page-thumb://"),
            "The open AITab displays the recovered thumbnail"
          );
        });
      }
    );
  });
});

/**
 * Builds a page whose two highlights share one source preview.
 *
 * @param {string} heading - The AITab heading.
 * @param {string} imageUrl - The original preview URL.
 * @returns {object} A stored A2UI surface.
 */
function makeHighlightsSurface(heading, imageUrl) {
  return {
    components: [
      {
        id: "root",
        component: "Page",
        header: "header",
        children: ["highlights"],
      },
      { id: "header", component: "Header", title: heading },
      {
        id: "highlights",
        component: "Highlights",
        title: "Source highlights",
        items: [
          {
            title: "First highlight",
            body: "First source detail.",
            image: { src: imageUrl },
          },
          {
            title: "Second highlight",
            body: "Second source detail.",
            image: { src: imageUrl },
          },
        ],
      },
    ],
    dataModel: {},
  };
}
