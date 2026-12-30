/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { ASRouterTargeting } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/ASRouterTargeting.sys.mjs"
);
const { ASRouterTriggerListeners } = ChromeUtils.importESModule(
  "resource:///modules/asrouter/ASRouterTriggerListeners.sys.mjs"
);

const trigger = ASRouterTriggerListeners.get("pageKindRead");

const PAGE_URL = `${getRootDirectory(gTestPath).replace(
  "chrome://mochitests/content",
  "https://example.com"
)}page_kind.sjs`;

function pageKindUrl(jsonLd) {
  return `${PAGE_URL}?${encodeURIComponent(JSON.stringify(jsonLd))}`;
}

/**
 * Loads a page declaring the JSON-LD and waits until it's been read.
 *
 * @returns {Promise<object[]>} What the trigger fired with, in order.
 */
async function pageKindsFired(jsonLd, params, onFired = () => {}) {
  const handler = sinon.spy((_browser, fired) => onFired(fired));
  const read = sinon.spy(trigger, "_readKinds");
  trigger.uninit();
  trigger.init(handler, params);
  await BrowserTestUtils.withNewTab(pageKindUrl(jsonLd), async browser => {
    await TestUtils.waitForCondition(
      () => read.calledWith(browser),
      "Waiting for the page to be read"
    );
    await Promise.all(read.returnValues);
    for (const [firedBrowser] of handler.args) {
      Assert.equal(firedBrowser, browser, "Fired for the page's tab");
    }
  });
  read.restore();
  trigger.uninit();
  return handler.args.map(([, fired]) => fired);
}

add_task(async function test_facts() {
  const recipe = {
    "@type": "Recipe",
    aggregateRating: { "@type": "AggregateRating", ratingValue: "4.5" },
    name: "Weeknight lasagna",
    recipeCategory: ["Dinner", "Pasta"],
    recipeCuisine: "Italian",
    totalTime: "PT1H15M",
  };
  const [fired, ...others] = await pageKindsFired(recipe, ["Recipe"]);
  Assert.deepEqual(others, [], "Fires once");
  Assert.deepEqual(
    fired,
    {
      context: { pageFacts: recipe, pageKind: "Recipe" },
      id: "pageKindRead",
      param: { type: "Recipe" },
    },
    "Gives the type and the item as declared"
  );

  for (const [params, targeting, matches] of [
    [["Recipe"], "true", true],
    [["Movie"], "true", false],
    [["Recipe"], "pageFacts.aggregateRating.ratingValue >= 4", true],
    [["Recipe"], "pageFacts.aggregateRating.ratingValue >= 5", false],
    [
      ["Recipe"],
      '(pageFacts.recipeCuisine || "")|regExpMatch("italian", "i")',
      true,
    ],
    [["Recipe"], '"Dinner" in (pageFacts.recipeCategory || "")', true],
    [["Recipe"], '"Quick" in (pageFacts.keywords || "")', false],
    [
      ["Recipe"],
      `pageFacts.aggregateRating.ratingValue >= 4 &&
        "Italian" in (pageFacts.recipeCuisine || "")`,
      true,
    ],
    [
      ["Recipe"],
      'pageFacts.totalTime|regExpMatch("[1-9][0-9]*H|[6-9][0-9]M")',
      true,
    ],
  ]) {
    const message = await ASRouterTargeting.findMatchingMessage({
      messages: [
        { id: "TEST", targeting, trigger: { id: "pageKindRead", params } },
      ],
      trigger: fired,
    });
    Assert.equal(!!message, matches, `${params}: ${targeting} is ${matches}`);
  }
});

add_task(async function test_kinds() {
  const movie = { "@type": "https://schema.org/Movie", duration: "PT2H" };
  const course = { "@type": ["Course", "Product"] };
  const kinds = fired => fired.map(({ context }) => context.pageKind);

  Assert.deepEqual(
    kinds(await pageKindsFired(movie, ["Course", "Movie"])),
    ["Movie"],
    "Fires for the page's type"
  );
  Assert.deepEqual(
    kinds(await pageKindsFired(movie, ["movie"])),
    ["movie"],
    "Fires with the message's own spelling of the type"
  );
  Assert.deepEqual(
    await pageKindsFired(movie, ["Recipe"]),
    [],
    "Doesn't fire for a type no message asks for"
  );
  Assert.deepEqual(
    await pageKindsFired([movie, { ...movie, duration: "PT1H" }], ["Movie"]),
    [],
    "Doesn't fire for a list of movies"
  );
  const twice = { ...movie, "@id": "#movie" };
  Assert.deepEqual(
    (
      await pageKindsFired(
        [twice, { ...twice, duration: "PT1H", genre: "Drama" }],
        ["Movie"]
      )
    ).map(({ context }) => context.pageFacts),
    [{ ...twice, genre: "Drama" }],
    "Fires once for a movie declared twice, adding what only the second has"
  );
  Assert.deepEqual(
    await pageKindsFired({ "@type": "Article", about: movie }, ["Movie"]),
    [],
    "Doesn't fire for a movie that is part of something else"
  );
  Assert.deepEqual(
    kinds(
      await pageKindsFired([movie, course], ["Movie", "Course", "Product"])
    ),
    ["Movie", "Course", "Product"],
    "Fires for each type while none shows a message"
  );
  Assert.deepEqual(
    kinds(
      await pageKindsFired(
        [movie, course],
        ["Movie", "Course", "Product"],
        ({ param }) => ({
          message: param.type === "Course" ? { id: "SHOWN" } : {},
        })
      )
    ),
    ["Movie", "Course"],
    "Stops once a type shows a message"
  );
});

add_task(async function test_once_per_load() {
  const handler = sinon.stub();
  const read = sinon.spy(trigger, "_readKinds");
  const url = pageKindUrl({ "@type": "Recipe" });
  Services.fog.testResetFOG();
  const waitForRead = async count => {
    await TestUtils.waitForCondition(
      () => read.callCount === count,
      `Waiting for load ${count} to stop`
    );
    await Promise.all(read.returnValues);
  };
  trigger.uninit();
  trigger.init(handler, ["Recipe"]);

  await BrowserTestUtils.withNewTab(url, async browser => {
    await waitForRead(1);
    Assert.equal(handler.callCount, 1, "Fires for the page");
    await Services.fog.testFlushAllChildren();
    Assert.deepEqual(
      Glean.pageExtractor.phase.testGetValue("page-extractor") ?? [],
      [],
      "Reading the page records no telemetry"
    );
    BrowserTestUtils.startLoadingURIString(browser, PAGE_URL);
    await waitForRead(2);
    Assert.equal(handler.callCount, 1, "Doesn't fire again without a new page");
    BrowserTestUtils.startLoadingURIString(browser, url);
    await waitForRead(3);
    Assert.equal(handler.callCount, 2, "Fires when the page loads again");
  });
  read.restore();
  trigger.uninit();
});

add_task(async function test_not_read() {
  const read = sinon.spy(trigger, "_readKinds");
  const url = pageKindUrl({ "@type": "Recipe" });
  trigger.uninit();
  trigger.init(sinon.stub(), ["Recipe"]);

  const win = await BrowserTestUtils.openNewBrowserWindow({ private: true });
  await BrowserTestUtils.openNewForegroundTab(win.gBrowser, url);
  Assert.ok(!read.called, "Doesn't read pages in private windows");
  await BrowserTestUtils.closeWindow(win);

  trigger.uninit();
  await BrowserTestUtils.withNewTab(url, () => {
    Assert.ok(!read.called, "Doesn't read pages once no message uses it");
  });
  read.restore();
});
