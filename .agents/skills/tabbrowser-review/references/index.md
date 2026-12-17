# Tabbed Browser Review Guidance

Each page lists what the Tabbed Browser team checks in one area when reviewing
`browser/components/tabbrowser` changes. The items are guidance for reviewers,
not landing requirements.

Tabbrowser code runs for tabs in many states, and a change that works for a
loaded, selected tab in a normal window can fail silently for the others. The
states that matter are:

- **Tab state:** lazy (no `linkedPanel`, the browser not inserted, as after
  session restore or a discard), pending session restore, selected or
  background, hidden, pinned, in a tab group (collapsed or not), in a split
  view, multiselected, being moved to another window, closing.
- **Window kind:** a normal window, a private window, a popup or other window
  with no visible tab strip, a Taskbar Tab window, a mini window
  (`browser.mini-window.enabled`); horizontal or vertical tabs, LTR or RTL.

A finding names the tab state and window kind it breaks on, or says it breaks
on all of them alike.

A change on one side of an axis must be tested on the other side where the
code branches on it: pinned and unpinned, a collapsed group with and without
the selected tab, a split view inside and outside a group, the same window and
another window, a private window (refused), LTR and RTL, horizontal and
vertical (including a switch while a tab opens or closes), a lazy background
tab.

Read the doc section or JSDoc an item cites before you report it. Where a doc
and the code disagree, the code decides. A finding names what was checked that
could have disproved it and what that showed. A claim only a run would settle
is reported as unverified, not as a finding. A correctness bug found while
tracing is reported even when no item covers it.

For a stylesheet under `browser/themes/shared/tabbrowser/`, these pages cover
the tab states and window kinds it has to work for; the desktop theme review
rules cover the CSS itself.
