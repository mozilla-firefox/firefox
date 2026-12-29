// Copyright (C) 2026 Riya Amemiya. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-intl.datetimeformat
description: >
  Tests that the "islamic-rgsa" calendar is ignored instead of being resolved
  to another calendar.
locale: [en]
features: [Intl.Era-monthcode]
---*/

const defaultOptions = new Intl.DateTimeFormat("en").resolvedOptions();
assert.notSameValue(defaultOptions.calendar, "islamic-rgsa", "Precondition failed");

const option = new Intl.DateTimeFormat("en", { calendar: "islamic-rgsa" }).resolvedOptions();
assert.sameValue(option.calendar, defaultOptions.calendar, "'islamic-rgsa' calendar option is ignored");

const uExtension = new Intl.DateTimeFormat("en-u-ca-islamic-rgsa").resolvedOptions();
assert.sameValue(uExtension.locale, defaultOptions.locale, "'islamic-rgsa' calendar u extension is removed from the locale");
assert.sameValue(uExtension.calendar, defaultOptions.calendar, "'islamic-rgsa' calendar u extension is ignored");

const hebrewOptions = new Intl.DateTimeFormat("en-u-ca-hebrew").resolvedOptions();
const overridden = new Intl.DateTimeFormat("en-u-ca-hebrew", { calendar: "islamic-rgsa" }).resolvedOptions();
assert.sameValue(overridden.locale, hebrewOptions.locale, "'islamic-rgsa' calendar option does not remove the calendar u extension");
assert.sameValue(overridden.calendar, hebrewOptions.calendar, "'islamic-rgsa' calendar option does not override the calendar u extension");
