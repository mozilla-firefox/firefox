/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

add_task(async function test_datetimebox_field_order() {
  const originalAvailableLocales = Services.locale.availableLocales;
  const originalRequestedLocales = Services.locale.requestedLocales;

  registerCleanupFunction(() => {
    Services.locale.availableLocales = originalAvailableLocales;
    Services.locale.requestedLocales = originalRequestedLocales;
  });

  Services.locale.availableLocales = ["en-US", "ar", "vi"];

  const tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:blank"
  );

  registerCleanupFunction(() => {
    BrowserTestUtils.removeTab(tab);
  });

  async function testLocale(locale) {
    Services.locale.requestedLocales = [locale];

    const isRTL = Services.locale.isAppLocaleRTL;

    // Determine the logical order of date and time fields for this locale.
    const parts = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    }).formatToParts(new Date());

    const hourIndex = parts.findIndex(part => part.type === "hour");
    const yearIndex = parts.findIndex(part => part.type === "year");

    // RTL reverses the visual order of the logical fields.
    const hourShouldBeLeft = hourIndex < yearIndex !== isRTL;

    await SpecialPowers.spawn(
      tab.linkedBrowser,
      [locale, hourShouldBeLeft],
      async (locale, hourShouldBeLeft) => {
        const input = content.document.createElement("input");
        input.type = "datetime-local";
        input.style.width = "600px";
        content.document.body.appendChild(input);

        void input.getBoundingClientRect();

        const shadowRoot = SpecialPowers.wrap(input).openOrClosedShadowRoot;

        const hour = shadowRoot.querySelector('[data-l10n-id="datetime-hour"]');
        const year = shadowRoot.querySelector('[data-l10n-id="datetime-year"]');

        if (hour && year) {
          const hourRect = hour.getBoundingClientRect();
          const yearRect = year.getBoundingClientRect();

          Assert.equal(
            hourRect.left < yearRect.left,
            hourShouldBeLeft,
            `${locale}: hour should be ${hourShouldBeLeft ? "left" : "right"} of year`
          );
        }

        input.remove();
      }
    );
  }

  await testLocale("en-US");
  await testLocale("ar");
  await testLocale("vi");
});
