# Tabbed Browser instructions

Scoped guidance for `browser/components/tabbrowser/`. The `../../AGENTS.md` and
the global `../../../AGENTS.md` still apply.

## Before you change or investigate code

- Read `.agents/skills/tabbrowser-review/references/index.md` first. It
  describes the tab states and window kinds this code runs for and the axes a
  test has to cover.
- Then read the checklist beside `index.md` for the area you work on, and the
  docs its "Background" line names: `tab-lifecycle.md` for opening, inserting,
  discarding, moving or closing tabs; `events-and-progress.md` for a tab event,
  a progress listener, tab switching or tab titles; `tabstrip-and-tests.md` for
  the tab strip, the all tabs menu, tab groups, split view, drag and drop or a
  test.

## Tests

- When a change can reach the tab strip's layout, drag and drop or tab
  groups, also run the affected browser tests with vertical tabs:
  `./mach mochitest --setpref=sidebar.verticalTabs=true <test>`. Tests in
  `test/browser/tabs/` that apply carry `tags = "vertical-tabs"`, which runs
  them in that configuration in CI.
- The directory is a TypeScript `checkJs` project (`tsconfig.json`); check it
  with `./mach lint -l typescript browser/components/tabbrowser/`. Only files
  matching its `include` list are checked, so tests aren't; files in its
  `exclude` list are skipped too.

## Review

Load the `tabbrowser-review` skill (`.agents/skills/tabbrowser-review/SKILL.md`)
to review a change here.
