# no-uncommented-important (stylelint)

This rule reports an `!important` declaration that has no comment saying why
it is needed.

The [CSS guidelines](/code-quality/coding-style/css_guidelines.md#overriding-css)
rule out raising specificity to win an override and permit `!important` as the
last resort, with a comment. The comment tells the next reader what the
declaration has to beat, so they can tell whether it is still needed.

## Rule Scope

The rule is enabled in `browser/` and `toolkit/`, except for the
about:welcome / about:newtab family of styles
(`browser/components/aboutwelcome`, `browser/components/asrouter` and
`browser/extensions/newtab`), which ban `!important` outright with
`declaration-no-important`. It is also off in `test/` and `tests/`
directories, where `!important` is test data.

A declaration passes when a non-empty comment sits:

- on its own line right before the declaration,
- at the end of the declaration's line, or
- inside the declaration before the `;`.

A `stylelint-disable-next-line` comment between the explaining comment and
the declaration does not break the link, and a disable comment with a
description (`-- reason`) counts as the explanation. One comment also covers
the run of consecutive `!important` declarations right below it.

A comment before the enclosing rule does not count, since it is usually a
section label.

## Examples of incorrect usage for this rule

```css
.tab-text {
  margin: 0 !important;
}
```

```css
/* Tab labels */
.tab-text {
  margin: 0 !important;
}
```

## Examples of correct usage for this rule

```css
.tab-text {
  /* The label's inline margin is set from JS. */
  margin: 0 !important;
}
```

```css
.tab-text {
  margin: 0 !important; /* The label's inline margin is set from JS. */
}
```

```css
button {
  /* Override the native button metrics. */
  min-height: 0 !important;
  padding: 0 !important;
}
```

Better still, check whether specificity alone wins the override and drop the
`!important`.

## Disabling the rule

A sheet where `!important` is the norm rather than an override, such as a
user-agent level sheet, can disable the rule for the whole file with a comment
saying so:

```css
/* This is a UA-level sheet, where !important is how rules beat author styles. */
/* stylelint-disable stylelint-plugin-mozilla/no-uncommented-important */
```
