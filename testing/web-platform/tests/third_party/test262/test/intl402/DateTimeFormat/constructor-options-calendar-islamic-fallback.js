// Copyright (C) 2025 Igalia, S.L. All rights reserved.
// This code is governed by the BSD license found in the LICENSE file.

/*---
esid: sec-intl.datetimeformat
description: >
  Tests that the deprecated "islamic" calendar either falls back to
  "islamic-tbla" or is ignored.
info: |
  CreateDateTimeFormat ( _newTarget_, _locales_, _options_, _required_, _defaults_ )

  ...
  9. If _resolvedCalendar_ is *"islamic"*, then
    a. Set _resolvedCalendar_ to *"islamic-tbla"*.
    b. If the ECMAScript implementation has a mechanism for reporting diagnostic warning messages, a warning should be issued.
  10. Set _dateTimeFormat_.[[Calendar]] to _resolvedCalendar_.

  Internal slots

  [[LocaleData]].[[<locale>]].[[ca]] must be a List consisting of calendar types.
  It may include calendar types not listed in Table 1.
locale: [en]
features: [Intl.Era-monthcode]
---*/

const expected = ["islamic-tbla", new Intl.DateTimeFormat("en").resolvedOptions().calendar];

const islamic = new Intl.DateTimeFormat("en", { calendar: "islamic" });
assert(expected.includes(islamic.resolvedOptions().calendar), "'islamic' calendar option falls back to 'islamic-tbla' or is ignored");

const islamicUExtension = new Intl.DateTimeFormat("en-u-ca-islamic");
assert(expected.includes(islamicUExtension.resolvedOptions().calendar), "'islamic' calendar u extension falls back to 'islamic-tbla' or is ignored");
