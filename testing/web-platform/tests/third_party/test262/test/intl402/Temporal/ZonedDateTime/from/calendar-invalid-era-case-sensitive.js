// Copyright (C) 2026 Peter Lafreniere. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-temporal.zoneddatetime.from
description: Era names are matched case-sensitively
features: [Temporal, Intl.Era-monthcode]
---*/

const calendarsWithCaseInvalidEras = [
  { calendar: "buddhist", era: "BE" },
  { calendar: "coptic", era: "aM" },
  { calendar: "ethioaa", era: "Aa" },
  { calendar: "ethiopic", era: "AA" },
  { calendar: "gregory", era: "cE" },
  { calendar: "hebrew", era: "Am" },
  { calendar: "indian", era: "SHAKA" },
  { calendar: "islamic-civil", era: "aH" },
  { calendar: "islamic-tbla", era: "Bh" },
  { calendar: "islamic-umalqura", era: "AH" },
  { calendar: "japanese", era: "reIwa" },
  { calendar: "persian", era: "Ap" },
  { calendar: "roc", era: "RoC" },
  // Era aliases
  { calendar: "gregory", era: "Bc" },
  { calendar: "japanese", era: "aD" },
];

for (const { calendar, era } of calendarsWithCaseInvalidEras) {
  assert.throws(
    RangeError,
    () =>
      Temporal.ZonedDateTime.from({
        calendar,
        era,
        eraYear: 1,
        month: 1,
        day: 1,
        timeZone: "UTC",
      }),
    `'${era}' is not a recognized era in calendar '${calendar}'`,
  );

  const dateLowerCaseEra = Temporal.ZonedDateTime.from({
    calendar,
    era: era.toLowerCase(),
    eraYear: 1,
    month: 1,
    day: 1,
    timeZone: "UTC",
  });
  assert.sameValue(
    dateLowerCaseEra instanceof Temporal.ZonedDateTime,
    true,
    `'${era.toLowerCase()}' is an era in calendar '${calendar}'`,
  );
}
