/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { AITabStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs"
);
const { HttpServer } = ChromeUtils.importESModule(
  "resource://testing-common/httpd.sys.mjs"
);
const { PageThumbsStorage } = ChromeUtils.importESModule(
  "resource://gre/modules/PageThumbs.sys.mjs"
);

describe("AITab thumbnail recovery", () => {
  const heading = "An AITab with a missing thumbnail";
  let fixture;

  beforeEach(async () => {
    fixture = null;
    await SpecialPowers.pushPrefEnv({
      set: [
        ["browser.smartwindow.aitab.enabled", true],
        ["browser.pagethumbnails.capturing_disabled", false],
      ],
    });
    const slug = `thumbnail-recovery-${crypto.randomUUID()}`;
    const png = await fetch("chrome://branding/content/about-logo.png");
    const imageBytes = String.fromCharCode(
      ...new Uint8Array(await png.arrayBuffer())
    );
    // Hold the image response so we can check that the AITab renders while
    // the real thumbnail service is still waiting for the image.
    const server = new HttpServer();
    server.registerPathHandler("/thumbnail.png", (_request, response) => {
      response.processAsync();
      response.setHeader("Content-Type", "image/png");
      fixture.pendingResponse = response;
    });
    server.start(-1);
    const imageUrl = `http://localhost:${server.identity.primaryPort}/thumbnail.png`;
    fixture = { slug, server, imageUrl, imageBytes, pendingResponse: null };

    await AITabStore.create({
      slug,
      convId: slug,
      title: heading,
      components: { surface: makeHighlightsSurface(heading, imageUrl) },
      context: { urlsUsed: [{ url: "https://example.com/", imageUrl }] },
    });
  });

  afterEach(async () => {
    await SpecialPowers.popPrefEnv();
    if (!fixture) {
      return;
    }
    fixture.pendingResponse?.finish();
    await Promise.all([
      new Promise(resolve => fixture.server.stop(resolve)),
      AITabStore.deleteBySlug(fixture.slug),
      PageThumbsStorage.remove(fixture.imageUrl),
    ]);
  });

  it("renders a saved AITab while a missing thumbnail is recovered", async () => {
    await BrowserTestUtils.withNewTab(
      `about:smartpage?page=${fixture.slug}`,
      async browser => {
        await SpecialPowers.spawn(browser, [heading], async expectedHeading => {
          await content.customElements.whenDefined("aitab-page");
          const page =
            content.document.querySelector("aitab-page").wrappedJSObject;
          await ContentTaskUtils.waitForCondition(
            () => page.status === "ready",
            "The AITab renders while the image response is pending"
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
        await TestUtils.waitForCondition(
          () => fixture.pendingResponse,
          "Firefox requests the source image on a cache miss"
        );

        fixture.pendingResponse.write(fixture.imageBytes);
        fixture.pendingResponse.finish();
        fixture.pendingResponse = null;

        await SpecialPowers.spawn(browser, [], async () => {
          const page =
            content.document.querySelector("aitab-page").wrappedJSObject;
          await ContentTaskUtils.waitForCondition(
            () =>
              page.page.children
                .find(child => child.component === "Highlights")
                ?.items[0]?.image?.src.startsWith("moz-page-thumb://"),
            "The open AITab receives the recovered thumbnail"
          );
          await page.updateComplete;
          const highlights = page.shadowRoot.querySelector("aitab-highlights");
          await highlights.updateComplete;
          Assert.ok(highlights.shadowRoot.querySelector("aitab-image"));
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
