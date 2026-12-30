/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * There is some inconsistency in newline handling between the modes. Make all newlines
 * collapse to just spaces.
 *
 * @param {string} text
 */
function normalizeWhitespace(text) {
  return text.replaceAll("\n\n", "\n").replaceAll("\n", " ");
}

add_task(async function test_dom_extractor_reader_mode() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const title = "Etymology of Mochitests";
  const article =
    `It's interesting that inside of Mozilla most people call mochitests "moh` +
    `kee tests". I believe this is because it is adjacent to the term` +
    `"mocha tests", which is pronounced with the hard k sound. However, the` +
    `testing infrastructure is named after the delicious Japanese treat known` +
    `as mochi. Mochi, pronounced like "moh chee" is a food that is made from` +
    `pounding steamed rice into a soft elastic mass.`;

  const { cleanup, getPageExtractor } = await html`
    <article>
      <h1>${title}</h1>
      <p>${article}</p>
    </article>
  `;

  const text = `${title} ${article}`;

  /** @type {GetTextOptions} */
  const forceBoilerplateRemoval = {
    removeBoilerplate: true,
    _forceRemoveBoilerplate: true,
  };

  is(
    normalizeWhitespace((await getPageExtractor().getText()).text),
    text,
    "Normal page content supports getText"
  );

  is(
    normalizeWhitespace(
      (await getPageExtractor(forceBoilerplateRemoval).getText()).text
    ),
    text,
    "Normal page content supports boilerplate removal through reader mode"
  );

  await toggleReaderMode();

  {
    const result = normalizeWhitespace(
      (await getPageExtractor().getText(forceBoilerplateRemoval)).text
    );
    ok(result.includes(text), "about:reader is supported with getText");
  }

  await cleanup();
});

/** @type {GetTextOptions} */
const READER_OPTIONS = {
  removeBoilerplate: true,
  _forceRemoveBoilerplate: true,
};

const NOTICE = `<div>${"<p>We use cookies, and similar technologies, to run this site, to measure how it is used, and to show ads that fit your interests.</p>".repeat(5)}</div>`;

const PARAGRAPH =
  "Mochi is made by pounding steamed rice, often in a large mortar, until it " +
  "turns into a smooth, elastic mass, which is then shaped by hand, filled, " +
  "or grilled.";

// Numbered, since text that repeats counts once.
const ARTICLE = Array.from(
  { length: 5 },
  (_, i) => `<p>${i + 1}. ${PARAGRAPH}</p>`
).join("");

/**
 * Reader mode keeps the longest prose, which can be a notice next to a main
 * element that is mostly short text.
 */
add_task(async function test_dom_extractor_reader_mode_without_main() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const products = Array.from({ length: 40 }, (_, i) => `Runner ${i} $90.00`);
  const { cleanup, getPageExtractor } = await html`
    <nav><a href="/sale">Sale</a></nav>
    <svg role="main"></svg>
    <main style="display: none">${"Loading ".repeat(100)}</main>
    <main style="display: contents">
      <h1>Sneakers</h1>
      <ul>
        ${products.map(product => `<li>${product}</li>`).join("")}
      </ul>
    </main>
    ${NOTICE}
  `;

  is(
    normalizeWhitespace(
      (await getPageExtractor().getText(READER_OPTIONS)).text
    ),
    `Sneakers ${products.join(" ")}`,
    "The visible main element is read when reader mode leaves it out"
  );

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_within_main() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { cleanup, getPageExtractor } = await html`
    <main>
      <article>
        <h1>Mochi</h1>
        ${`<p>${PARAGRAPH}</p>`.repeat(5)}
      </article>
      <div class="sidebar"><a href="/daifuku">Try daifuku next</a></div>
    </main>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(text.includes(PARAGRAPH), "The article is kept");
  ok(
    !text.includes("Try daifuku next"),
    "Reader mode's result is used when it keeps the main content"
  );

  await cleanup();
});

/**
 * On a product page the reviews can be the longest prose, below the details.
 */
add_task(async function test_dom_extractor_reader_mode_skipped_details() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const sizes = Array.from({ length: 80 }, (_, i) => `Size ${i} is sold out`);
  const { cleanup, getPageExtractor } = await html`
    <div role="main">${`<a href="/coats">Try coats next</a>`.repeat(50)}</div>
    <main>
      <h1>Lightweight V-neck cashmere sweater</h1>
      <ul>
        ${sizes.map(size => `<li>${size}</li>`).join("")}
        <li>Dry clean</li>
      </ul>
      <div>${ARTICLE}</div>
    </main>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(
    text.includes("Dry clean"),
    "The main element is read when reader mode skips a lot after the title"
  );
  ok(text.includes(PARAGRAPH), "What reader mode kept is still there");

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_late_title() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { cleanup, getPageExtractor } = await html`
    <main>
      <div class="sidebar">
        <a href="/mochi">Mochi</a>
        ${`<a href="/daifuku">Try daifuku next</a>`.repeat(80)}
      </div>
      <h1>Mochi</h1>
      <ul style="display: contents; visibility: hidden">
        ${"<li>Share this recipe</li>".repeat(80)}
      </ul>
      <div>${ARTICLE}</div>
    </main>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(text.includes(PARAGRAPH), "The article is kept");
  ok(
    !text.includes("Try daifuku next"),
    "Reader mode can skip any amount of hidden text or text before the title"
  );

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_no_title() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { cleanup, getPageExtractor } = await html`
    <main>
      <h1 style="display: none">Mochi</h1>
      <div class="sidebar">
        ${`<a href="/daifuku">Try daifuku next</a>`.repeat(80)}
      </div>
      <div>${ARTICLE}</div>
    </main>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(text.includes(PARAGRAPH), "The article is kept");
  ok(
    !text.includes("Try daifuku next"),
    "Reader mode's result is used when no visible title tells what it skipped"
  );

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_short_lines() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const lines = Array.from({ length: 80 }, (_, i) => `Pound the rice, ${i}`);
  const { cleanup, getPageExtractor } = await html`
    <main>
      <h1>Mochi</h1>
      <div>
        <p>${lines.join("<br>")}</p>
      </div>
      <div class="sidebar">
        ${`<a href="/daifuku">Try daifuku next</a>`.repeat(80)}
      </div>
    </main>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(text.includes(lines.at(-1)), "The short lines are kept");
  ok(
    !text.includes("Try daifuku next"),
    "Short lines that reader mode keeps don't count as skipped"
  );

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_second_main() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { cleanup, getPageExtractor } = await html`
    <div role="main">
      <ul>
        ${`<li><a href="/daifuku">Try daifuku next</a></li>`.repeat(50)}
      </ul>
    </div>
    <div role="main">
      <h1>Mochi blog</h1>
      <ul>
        ${`<li><a href="/manju">Try manju next</a></li>`.repeat(100)}
      </ul>
      <main>
        <h1>Mochi</h1>
        <div>${ARTICLE}</div>
      </main>
    </div>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(text.includes(PARAGRAPH), "An article in another main element is kept");
  ok(
    !text.includes("Try manju next"),
    "Reader mode's result is used when it keeps a nested main element"
  );

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_short_main() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { cleanup, getPageExtractor } = await html`
    <main><h1>Welcome to the mochi blog</h1></main>
    <div>${`<p>${PARAGRAPH}</p>`.repeat(5)}</div>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(
    text.includes(PARAGRAPH),
    "An article outside a main element that is only a title is kept"
  );

  await cleanup();
});

add_task(async function test_dom_extractor_reader_mode_collapsed_article() {
  const { html } = await MLTestUtils.serveHTMLInTab({ browser: gBrowser });
  const { cleanup, getPageExtractor } = await html`
    <style>
      .collapsed {
        display: none;
      }
    </style>
    <main>
      <h1>Mochi</h1>
      <div>
        <div class="collapsed">${ARTICLE}</div>
        <ul>
          ${`<li><a href="/daifuku">Try daifuku next</a></li>`.repeat(80)}
        </ul>
        <p>Mochi is best eaten on the day it is made, while it is soft.</p>
      </div>
    </main>
  `;

  const { text } = await getPageExtractor().getText(READER_OPTIONS);
  ok(text.includes(PARAGRAPH), "An article the page has collapsed is kept");

  await cleanup();
});
