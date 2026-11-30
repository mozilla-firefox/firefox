/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

async function testVal(win, url) {
  info(`Testing ${url}`);
  win.gURLBar.setURI({ uri: makeURI(url) });

  let urlbar = win.gURLBar;
  urlbar.blur();

  for (let width of [1000, 800]) {
    win.resizeTo(width, 500);
    await win.promiseDocumentFlushed(() => {});
    Assert.greater(
      urlbar.inputField.scrollWidth,
      urlbar.inputField.clientWidth,
      "Check The input field overflows"
    );
    // Resize is handled on a timer, so we must wait for it.
    await TestUtils.waitForCondition(
      () => urlbar.inputField.scrollLeft == urlbar.inputField.scrollLeftMax,
      "The urlbar input field is completely scrolled to the end"
    );
    await TestUtils.waitForCondition(
      () => urlbar.getAttribute("textoverflow") == "left",
      "Wait for the textoverflow attribute"
    );
  }
}

/**
 * Resizes the window and waits for the new width to be applied. The reported
 * width may not match the requested one exactly, e.g. due to window borders.
 *
 * @param {Window} win
 * @param {number} width
 */
async function resizeWindowWidth(win, width) {
  let startWidth = win.outerWidth;
  win.resizeTo(width, 500);
  await TestUtils.waitForCondition(
    () =>
      width > startWidth
        ? win.outerWidth > startWidth
        : win.innerWidth <= width,
    `The window is resized to ${width}`
  );
}

async function testRegistrableDomainWiderThanField(win, url, baseDomain) {
  info(`Testing ${url}`);
  let urlbar = win.gURLBar;
  urlbar.setURI({ uri: makeURI(url) });
  urlbar.blur();

  for (let width of [1000, 800]) {
    await resizeWindowWidth(win, width);
  }

  let input = urlbar.inputField;
  let textNode = urlbar.editor.rootElement.firstChild;
  let index = textNode.textContent.indexOf(baseDomain);
  Assert.notEqual(index, -1, "Found the registrable domain");
  let range = win.document.createRange();
  range.setStart(textNode, index);
  range.setEnd(textNode, index + baseDomain.length);

  let fadeSize = parseFloat(
    win.getComputedStyle(input).getPropertyValue("--urlbar-overflow-fade-size")
  );
  Assert.greater(
    range.getBoundingClientRect().width,
    input.getBoundingClientRect().width - 2 * fadeSize,
    "The registrable domain is wider than the visible part of the field"
  );

  // Resize is handled on a timer, so we must wait for it.
  await TestUtils.waitForCondition(
    () =>
      Math.abs(
        range.getBoundingClientRect().right -
          (input.getBoundingClientRect().right - fadeSize)
      ) <= 1,
    "The end of the registrable domain is aligned to the right fade"
  );
  await BrowserTestUtils.waitForMutationCondition(
    urlbar,
    { attributeFilter: ["textoverflow"] },
    () => urlbar.getAttribute("textoverflow") == "both"
  );
}

add_task(async function test_registrable_domain_wider_than_field() {
  let win = await BrowserTestUtils.openNewBrowserWindow();

  // A single label of the maximum length.
  let baseDomain = `${"a".repeat(63)}.com`;
  let path = "path".repeat(50);
  let rtlLabel = "מבחן";

  await testRegistrableDomainWiderThanField(
    win,
    `https://${"sub".repeat(30)}.${baseDomain}/${path}`,
    baseDomain
  );
  await testRegistrableDomainWiderThanField(
    win,
    `https://${rtlLabel}.${"sub".repeat(30)}.${baseDomain}/${path}`,
    baseDomain
  );

  await BrowserTestUtils.closeWindow(win);
});

add_task(async function () {
  // We use a new tab for the test to be sure all the tab switching and loading
  // is complete before starting, otherwise onLocationChange for this tab could
  // override the value we set with an empty value.
  let win = await BrowserTestUtils.openNewBrowserWindow();
  registerCleanupFunction(() => BrowserTestUtils.closeWindow(win));

  let lotsOfSpaces = "%20".repeat(200);

  // اسماء.شبكة
  let rtlDomain =
    "\u0627\u0633\u0645\u0627\u0621\u002e\u0634\u0628\u0643\u0629";

  // Mix the direction of the tests to cover more cases, and to ensure the
  // textoverflow attribute changes every time, because tewtVal waits for that.
  await testVal(win, `https://${rtlDomain}/${lotsOfSpaces}/test/`);

  info("Test with formatting and trimurl disabled");
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.formatting.enabled", false],
      ["browser.urlbar.trimURLs", false],
    ],
  });

  await testVal(win, `https://${rtlDomain}/${lotsOfSpaces}/test/`);
  await testVal(win, `http://${rtlDomain}/${lotsOfSpaces}/test/`);
});
