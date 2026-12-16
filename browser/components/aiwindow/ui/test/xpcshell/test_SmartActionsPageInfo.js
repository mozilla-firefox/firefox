/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { declaredInfo } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs"
);

const PAGE = "https://example.com/chili";

/**
 * @param {object[]} items - JSON-LD items, each in its own block.
 * @param {Array<{name: string, value: string}>} [metaTags]
 * @returns {object} Metadata as the page extractor reads it from PAGE.
 */
function metadata(items, metaTags = []) {
  return {
    truncated: false,
    documentUrl: PAGE,
    baseUrl: PAGE,
    title: null,
    canonicalUrl: null,
    language: null,
    metaTags,
    jsonLd: items.map(item => ({ "@context": "https://schema.org", ...item })),
  };
}

/**
 * @param {object[]} items
 * @param {Array<{name: string, value: string}>} [metaTags]
 * @returns {object} What PAGE declares it is about.
 */
function info(items, metaTags) {
  return declaredInfo(metadata(items, metaTags), PAGE);
}

add_task(function test_recipe_steps_anchor() {
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        recipeIngredient: ["2 cups dried pinto beans"],
        recipeInstructions: [
          { "@type": "HowToStep", text: "Soak.", url: `${PAGE}#step-1` },
        ],
      },
    ]).steps,
    "#step-1",
    "Jumps to the first step's anchor"
  );
});

add_task(function test_recipe_steps_in_sections() {
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        recipeInstructions: [
          {
            "@type": "HowToSection",
            itemListElement: [
              { "@type": "HowToStep", text: "Soak.", url: "#soak" },
            ],
          },
        ],
      },
    ]).steps,
    "#soak",
    "Finds a relative anchor inside a section"
  );
});

add_task(function test_recipe_without_anchor() {
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        recipeIngredient: ["2 cups dried pinto beans", "1 onion"],
        recipeInstructions: [
          {
            "@type": "HowToStep",
            text: "Soak.",
            url: "https://example.org/chili#step-1",
          },
        ],
      },
    ]).steps,
    "2 cups dried pinto beans",
    "Jumps to the first ingredient when no step is on this page"
  );
});

add_task(function test_live() {
  Assert.deepEqual(
    info([{ "@type": "LiveBlogPosting", headline: "Election night" }]),
    { kind: "live" },
    "Reads live coverage"
  );
});

add_task(function test_main_entity() {
  Assert.deepEqual(
    info([
      {
        "@type": "WebPage",
        mainEntity: { "@type": "LiveBlogPosting", headline: "Election" },
      },
    ]),
    { kind: "live" },
    "Reads what the page says it's about"
  );
});

add_task(function test_several_items() {
  Assert.deepEqual(
    info([
      { "@type": "Recipe", name: "Chili" },
      { "@type": "Recipe", name: "Stew" },
    ]),
    { kind: null },
    "A page listing several recipes is about none of them"
  );
});

add_task(function test_item_about_another_page() {
  Assert.strictEqual(
    info([
      { "@type": "Recipe", name: "Stew", url: "https://example.com/stew" },
    ]),
    null,
    "A page still declaring the site's page before is out of date"
  );
  Assert.equal(
    info([
      {
        "@type": "Recipe",
        name: "Chili",
        url: `${PAGE}?servings=4`,
        offers: { "@type": "Offer", url: "https://example.net/chili-kit" },
      },
    ]).kind,
    "recipe",
    "An item at this page's address is about it, whatever other sites it names"
  );
  Assert.equal(
    info([{ "@type": "Recipe", name: "Chili", url: `${PAGE}/` }]).kind,
    "recipe",
    "An item at this page's address with a trailing slash is about it"
  );
  Assert.equal(
    declaredInfo(
      {
        ...metadata([
          { "@type": "Recipe", name: "Chili", url: "https://example.com/c/1" },
        ]),
        canonicalUrl: "https://example.com/c/1",
      },
      PAGE
    ).kind,
    "recipe",
    "An item at the page's canonical address is about it"
  );
});

add_task(function test_nothing_declared() {
  Assert.deepEqual(
    info([{ "@type": "Organization", name: "Example" }]),
    { kind: null },
    "A page about something without actions has no kind"
  );
});
