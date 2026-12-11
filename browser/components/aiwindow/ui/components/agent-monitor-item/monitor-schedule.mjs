/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Locale-aware helpers for the monitor card's schedule fields and check
 * history. Everything follows the default locale and time zone, and is
 * rebuilt when either changes so a switch of the app language or the system
 * time zone is picked up on the next render.
 */

// Indexed by the weekday values used by the scheduler (0 = Sunday)
const WEEKDAYS = [
  { value: 0, ftlId: "smartwindow-tasks-form-weekday-sunday" },
  { value: 1, ftlId: "smartwindow-tasks-form-weekday-monday" },
  { value: 2, ftlId: "smartwindow-tasks-form-weekday-tuesday" },
  { value: 3, ftlId: "smartwindow-tasks-form-weekday-wednesday" },
  { value: 4, ftlId: "smartwindow-tasks-form-weekday-thursday" },
  { value: 5, ftlId: "smartwindow-tasks-form-weekday-friday" },
  { value: 6, ftlId: "smartwindow-tasks-form-weekday-saturday" },
];

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

// The time picker offers a check time every half hour, from midnight on
const TIME_OPTION_STEP_MINUTES = 30;
const TIME_OPTION_COUNT = MINUTES_PER_DAY / TIME_OPTION_STEP_MINUTES;

// The time option labels show only a time of day, so they are formatted from
// this arbitrary day. Any day works: the date is never shown, and UTC has no
// daylight saving, so every time of day exists on it exactly once.
const ANY_UTC_DAY = Date.UTC(2000, 0, 1);
const MS_PER_MINUTE = 60 * 1000;

let cache = null;

/**
 * @returns {{
 *   timeOptions: Array<{value: string, label: string}>,
 *   weekdays: Array<{value: number, ftlId: string}>,
 *   checkedAtFormat: Intl.DateTimeFormat,
 * }} The formats for the current default locale and time zone
 */
function getLocaleFormats() {
  const { locale, timeZone } = new Intl.DateTimeFormat().resolvedOptions();
  if (cache?.locale === locale && cache.timeZone === timeZone) {
    return cache;
  }

  // Formatting from today in the local time zone would shift the 2:00 and
  // 2:30 labels by an hour on a spring-forward day, so use ANY_UTC_DAY.
  const timeFormat = new Intl.DateTimeFormat(undefined, {
    timeStyle: "short",
    timeZone: "UTC",
  });
  const timeOptions = Array.from({ length: TIME_OPTION_COUNT }, (_, slot) => {
    const minutesSinceMidnight = slot * TIME_OPTION_STEP_MINUTES;
    const hour = Math.floor(minutesSinceMidnight / MINUTES_PER_HOUR);
    const minute = minutesSinceMidnight % MINUTES_PER_HOUR;
    return {
      value: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      label: timeFormat.format(
        ANY_UTC_DAY + minutesSinceMidnight * MS_PER_MINUTE
      ),
    };
  });

  // Intl numbers the days 1 = Monday to 7 = Sunday, where WEEKDAYS has Sunday
  // at 0.
  const firstDay = new Intl.Locale(locale).getWeekInfo?.().firstDay ?? 7;
  const start = firstDay === 7 ? 0 : firstDay;
  const weekdays = [...WEEKDAYS.slice(start), ...WEEKDAYS.slice(0, start)];

  cache = {
    locale,
    timeZone,
    timeOptions,
    weekdays,
    checkedAtFormat: new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }),
  };
  return cache;
}

/**
 * @returns {Array<{value: string, label: string}>} The check times offered by
 *   the create card in 30-minute increments, valued "HH:MM" and labelled in
 *   the locale's time format
 */
export function getTimeOptions() {
  return getLocaleFormats().timeOptions;
}

/**
 * @returns {Array<{value: number, ftlId: string}>} The weekdays starting on
 *   the locale's first day of the week, valued 0 = Sunday
 */
export function getWeekdaysInLocaleOrder() {
  return getLocaleFormats().weekdays;
}

/**
 * @returns {Intl.DateTimeFormat} Formats when a check ran, as a date and time
 *   in the locale's format. Fetch it once per render rather than per row.
 */
export function getCheckedAtFormat() {
  return getLocaleFormats().checkedAtFormat;
}

/**
 * Rounds the user's local time up to the nearest time option slot, giving the
 * time input a more useful default than always starting at 9:00. Seconds are
 * ignored, so 2:00:10 PM still yields 2:00 PM while 2:01 PM yields 2:30 PM.
 *
 * @param {Date} [now] - The time to round up from
 * @returns {string} An "HH:MM" value matching one of the time options
 */
export function nextTimeOption(now = new Date()) {
  const timeOptions = getTimeOptions();
  const minutesSinceMidnight =
    now.getHours() * MINUTES_PER_HOUR + now.getMinutes();
  const slot = Math.ceil(minutesSinceMidnight / TIME_OPTION_STEP_MINUTES);

  // Wrap past the final 11:30 PM option back to midnight.
  if (slot >= timeOptions.length) {
    return timeOptions[0].value;
  }

  return timeOptions[slot].value;
}
