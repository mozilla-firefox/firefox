/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

const source = `<!DOCTYPE html><p></b><svg><g></a></g></svg>`;

add_task(async function test_error_titles() {
  const url = `view-source:data:text/html,${encodeURIComponent(source)}`;
  await BrowserTestUtils.withNewTab({ gBrowser, url }, async browser => {
    const titles = await SpecialPowers.spawn(browser, [], () =>
      Array.from(content.document.querySelectorAll(".error"), el =>
        el.title.split("\n")
      ).flat()
    );
    const l10n = new Localization(["dom/htmlparser.ftl"], true);
    const expected = l10n.formatValuesSync([
      { id: "html-parser-error-stray-end-tag", args: { name: "b" } },
      {
        id: "html-parser-error-end-tag-did-not-match-current-open-element",
        args: { name: "a", otherName: "g" },
      },
    ]);
    for (const message of expected) {
      ok(
        titles.includes(message),
        `"${message}" is set as an error title in ${JSON.stringify(titles)}`
      );
    }
  });
});
