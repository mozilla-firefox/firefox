# Confirming the build a probe measures

`SKILL.md` §2 has the restart rule; this file has the stale-build signatures
and what each kind of edit needs before the next launch. A stale build reads as
a clean measurement of the old code, or as a launch failure that looks like a
probe bug.

## 1. Signatures and repairs

- **`Missing chrome or resource URL: chrome://…`** in the browser log, with a
  Marionette timeout in the probe, on the first launch after the tree moved to
  another base (e.g. a rebase, another branch). For why, read
  `build/docs/jar-manifests.md`, "In a Local Build". Launch first and rebuild
  only on this signature: `./mach build faster`, after `touch
  <objdir>/CLOBBER` when `[ CLOBBER -nt <objdir>/CLOBBER ]` says the CLOBBER
  moved. A moved CLOBBER alone is no reason to rebuild: the tree launches fine
  while the registry still matches. A checkout rewrites CLOBBER with a new
  mtime whenever its content differs between the two revisions, so after
  switching the test reads moved even for an objdir already good for the new
  revision; `touch <objdir>/CLOBBER` once it is (e.g. right after `./mach
  artifact install`).
- **A downloaded binary built at another revision than the checkout.** It
  shows up as a `Missing chrome or resource URL:` line that is still there
  after `./mach build faster`, as a `LowerRustArgs: Incorrect argument length`
  line from a service whose init then fails, or as a crash at startup, because
  `build faster` never replaces the binary. Run `./mach artifact install` at
  the checked-out revision, then `./mach build faster`. From JS, a service
  with a failed init looks like one the realm lacks, so read the browser log
  before concluding either. When the mismatch keeps Marionette from starting
  a session, the runner stops the browser 20 s after either line appears and
  exits 2 with this section's hint.
- **BiDi answers `unsupported operation` or "navigation not allowed"** to the
  Firefox MCP: the binary is older than the MCP client expects, as after an
  `artifact install` of an older build. Use the test harness (`SKILL.md` §3) or
  a newer build.

## 2. What is live at the next launch

For why, read `build/docs/jar-manifests.md`, "In a Local Build".

- A plain jar.mn entry (e.g. CSS, JS, `.mjs`) is live at the next launch where
  the objdir symlinks it, and needs `./mach build faster` after each edit where
  it is a copy; the host's platform file, section PATHS, says which.
- Run `./mach build faster` after every edit to an entry marked `*` in its
  jar.mn, on every platform: `browser.xhtml` with every `.inc.xhtml` it
  `#include`s, and the other preprocessed `.xhtml` (e.g. aboutDialog, pageInfo,
  webext-panels). The theme jar.mn files have no `*` entries.
- A baseline placed by path (`SKILL.md` §6) follows the same rules.
- A New Tab change absent at runtime may be a stale bundle left in the source
  tree, which shadows the objdir copy. New Tab's docs,
  `browser/extensions/newtab/docs/index.md` "Bundles left in the source tree",
  say which commands leave one and how to clear it.
