---
name: typescript-verify-patch
description: Use when reviewing a revision or diff, or making a change, that edits a `tsconfig.json`, a `types/*.ts` or `tools/@types` file, or the annotations of a file a `checkJs` project covers; to check whether a Firefox patch type-checks, since a passing `typescript` lint can skip the changed file; or before claiming a `tools/@types` edit breaks no other project.
allowed-tools:
  - Bash(./mach ts summary:*)
  - Bash(./mach python .claude/skills/typescript-fix-errors/scripts/docs_source.py:*)
  - Bash(./mach python .agents/skills/typescript-fix-errors/scripts/docs_source.py:*)
  - Bash(./mach lint -l typescript:*)
  - Bash(git diff:*)
---

# Verify that a patch type-checks

**Check a patch with `./mach lint -l typescript <paths>`.** It reads the project
list from `tools/lint/typescript.yml`, maps each path onto a project by
`commonpath`, checks that whole project and reports through mozlint, so `-f
json` works. CI runs it with `.`, which checks every listed project. A path that
belongs to no listed project runs nothing and reports success, and CI never
checks a directory that `typescript.yml` leaves out, even one with its own
`tsconfig.json`.

**Pass `./mach lint -l typescript` a path.** With no path, mozlint prints
`warning: linting the entire repo takes a long time, using --outgoing and
--workdir instead` and checks only the listed projects that contain a file
changed in your outgoing commits or working directory (every listed project if a
changed file is one of the linter's `support-files`: anything under
`tools/@types` or `tools/lint/typescript/`, or `tools/lint/typescript.yml`). On
a clean tree that is nothing, and it prints `0 problems`. Pass `.` for every
listed project, or the directory for one.

**Don't take a passing lint run as proof that the patch type-checks.** When an
established project passes, that tells you only that the files `include` lists
and `exclude` doesn't remove still pass. A directory's hardest modules sit in
`exclude`, so it is likely to hold the file the patch mostly changes. Read the
project's `exclude` before you report a result, check each changed path against
`include` and `exclude`, and report a changed file that falls outside as
unchecked. When the patch adds or changes type annotations in such a file, also
check it with a scratch project that includes only that file.

Build the scratch project from the project's own `tsconfig.json`. Copy it to
`artifacts/ts-probe/tsconfig.json`, or one directory per file
(`artifacts/ts-probe-<name>/`) when several files fall outside, drop its
`exclude` list, and rewrite each relative path so it resolves from the new
directory. A path that climbs to the checkout root climbs two levels instead
(`../../../tools/@types/browser-window.d.ts` in a `browser/components/<c>/`
project becomes `../../tools/@types/browser-window.d.ts`), and so do `extends`
and the plugin's `transform`. A path inside the component takes the component's
directory after those two levels (`types/*.ts` becomes
`../../browser/components/<c>/types/*.ts`). Replace the module globs with the
one file, and keep every `.ts` and `.d.ts` entry the project lists, e.g. its
`types/*.ts`, `tools/@types/browser-window.d.ts` or another component's
`types/*.ts`. For a file that no project covers, start from
`toolkit/content/tsconfig.json`, which adds only `checkJs`, `noImplicitAny` and
the `checkRootOnly` plugin to `tools/@types/tsconfig.json` and whose paths
already resolve from `artifacts/<dir>`, and replace its `include` with the one
file. Without one of the listed entries its globals and element types do not
resolve, so the probe reports TS2304 errors the project does not have and reads
the values behind them as `any`. Keep the probe inside the checkout: outside it
tsc reads the standard DOM types instead of Gecko's, so the errors are not the
project's. The first run in a tree installs the top-level `node_modules` and
prints its output first. If tsc reports only TS2688, TS5xxx or TS18003 errors,
`./mach ts summary` names the likely causes. *Bootstrap, then measure* in
`typescript-rollout` gives the reasons behind the probe's settings.

**A declaration file is checked only by its own project.** Every project reads
the `lib.gecko.*.d.ts` files in `tools/@types` and `tools/@types/generated`
through `tools/@types/index.d.ts`, so a type they declare reaches every project,
but an error inside one raises nothing in the lint, and an unresolved type name
reads as `any`. A `tools/@types` file that a project lists is checked in that
project only, e.g. `browser-window-globals.d.ts` in the urlbar and sessionstore
projects. `tools/@types/tsconfig.json` is itself a project covering every file
under `tools/@types`, with `strict` left at its default, so a clean tree already
reports errors there, most of them TS7016 in `lib.gecko.modules.d.ts`. Compare
error sets rather than reading the run: `./mach ts summary tools/@types --save
artifacts/ts-probe/types-base.txt` before the edit, `--diff` with the same file
after it. Each run takes about two seconds. A type name that a `types/*.ts` file
declares resolves only in the projects that include that file, so also probe
from a project that doesn't.

After a `tools/@types` edit, run `./mach lint -l typescript .` to check every
listed project.

**A passing file that fills `lazy` with `defineESModuleGetters` or a
`defineLazy*Getter` call is checked less than it appears**, since tsc checks
nothing read through such a `lazy` (**Whether `lazy` is typed depends on which
helper built it** in `typescript-fix-errors/references/lazy-getters.md`). Grep a
passing module for `defineESModuleGetters` and `defineLazy` before you trust it.
When the patch's changed lines read through such a `lazy`, convert it in a
scratch commit you drop afterwards, to `XPCOMUtils.declareLazy` or to a static
import where the module allows one, and break one use of each converted binding,
since an import can resolve to `any` too. Expect the conversion to raise the
project's count; it can expose a defect in shipped code, such as a misspelled
member read through `lazy`.

**Judge the probe by comparing error sets, not counts.** An excluded file is
excluded because it already fails, so the number alone means nothing. Save the
probe's output with `--save` while every file the patch touches is checked out
at the base, not only the probed one, since it reads the others' base types too.
Then run it again at your commit with `--diff`, which compares the two as error
sets.

Commit the change first, even as a WIP commit: checking a file out at the base
overwrites its uncommitted edits, and a diff against `HEAD` doesn't list them.
List the patch's paths once, before you check anything out, since a diff against
the base lists nothing once the tree is at the base. Sort them by what the patch
does to each (in git, `git diff --name-only --no-renames --diff-filter=M <base>
HEAD`, then `--diff-filter=A` and `--diff-filter=D`; without `--no-renames` a
renamed file lands in none of the three). A modified or deleted file is checked
out at the base. A file the patch adds has no base copy, so delete it for the
base run instead.

```
# at the base: check out the modified and deleted files (in git, git checkout <base> -- <paths>, which also stages them) and delete the added ones
./mach ts summary artifacts/ts-probe --save artifacts/ts-probe/before.txt
# back at your commit: restore the modified and added files (in git, git checkout HEAD -- <paths> resets index and tree) and delete the deleted ones again (in git, git rm -qf <paths>)
./mach ts summary artifacts/ts-probe --diff artifacts/ts-probe/before.txt
```

`--diff` reads tsc's raw output, which only `--save` writes, and refuses a file
with text but no diagnostics, such as the printed summary; an empty file is a
state with no errors. It ignores positions and union order and matches errors on
their first line, so a moved line or a reordered union is not a change. Equal
counts are not equal sets, because a fix and a new error cancel out. Report the
pair: "47 before, 47 after, identical sets" is a claim about the patch, while
"the lint passes" is a claim about the other files.

**An added error on a line the patch didn't touch is surfaced, not introduced.**
When the patch gives a real type to something that read as `any` (a declaration,
a return type, an import), tsc starts checking the code that uses it, and the
set at your commit gains errors in code the patch never changed. Attribute each
added error by file and line against `git diff -U0 <base> HEAD`, reading the
line from the `--save` output of your commit, since `--diff` prints none. One on
a changed line, or inside a declaration the patch edits, is the patch's and
blocks it, even in a file that no run checks. One elsewhere is an existing
defect the patch exposes: report it as a count by error code, and treat it as
blocking only in a file that a listed project's `include` checks, since CI fails
on it there.

**Prove that tsc checks each changed file by breaking one line in it.**
Identical sets also result when the changed lines read through an `any`. In each
changed file, break one use of a binding with a type the patch changes (undo a
cast or annotation it adds, or misspell a member read through a binding it adds
or re-imports) and rerun. A new error at that line shows that tsc reaches it,
and a binding that raises nothing reads through an `any`. A project with
`noImplicitAny: false` hides why: probe the module that exports it with
`noImplicitAny: true` and that module in the probe's `include`, since the
`checkRootOnly` plugin reports errors only in the files `include` matches, and
its TS7xxx errors name the implicit `any`. A `@ts-ignore` or `@ts-expect-error`
the patch adds is a break already made: delete it, rerun, and check that it
hides only the error it is there for. For example, deleting a `MouseEvent` cast
should raise `TS2339 Property 'relatedTarget' does not exist on type 'Event'`.
Restore the line before anything else touches the tree.

Pick a break that tsc has to reject. Dropping an argument is not one: a JS
parameter without JSDoc is optional, so the call passes whether or not tsc
looked. To prove that a lazy import resolves to its module, rather than to `any`
or `never`, assign an entry to a wrong type (`/** @type {number} */ let x =
lazy.ExampleStore;` should raise TS2322), and read a key the object lacks
(`lazy.NoSuchModule` should raise TS2339). If the assignment raises no error,
the entry is `any` or `never`. Read a member the module lacks off the entry to
tell them apart (`lazy.ExampleStore.zzNoSuchMember`): `does not exist on type
'never'` is a mapping failure, fixed by regenerating with `./mach ts update` or
by a key that is one of the module's export names, while no error means `any`.
Some modules resolve to `any` however they are imported. The `noImplicitAny:
true` probe names why. One cause is a module that derives a type from its own
exported object: see **Never derive a type from a module's own object inside
that module** in `typescript-fix-errors/references/option-bags.md`.

A silent probe proves nothing until you have seen it fail. A probe line can
reach its target through a value tsc types as `any`, or sit in a file no project
checks, and either way tsc says nothing whether or not it enforces the rule.
Before you read silence as a pass, check that the same probe line raises an
error you know tsc reports, e.g. a call to a method the class lacks. A probe
line `window.gExample.privateMethod()` raises nothing where tsc types the global
`gExample` as `any`, while a function with a `/** @type {Example} */` parameter,
added to the module that defines `Example`, raises the expected TS2341.

**If no existing checkout is free for you to use, run the probe in a scratch
tree.** Check the commit out into a new working tree (in git, `git worktree add
--detach <dir> <commit>`, which takes from 30 s to several minutes for
mozilla-central; let it finish). Then run `./mach ts summary` on the component
directory from the tree's root; its first run there installs the top-level
`node_modules`, which holds the patched `typescript`. Run the base the same way
in the same tree, checking the patch's files out at the base as **Judge the
probe by comparing error sets, not counts** describes, so the comparison is like
for like.

**A passing lint run says nothing about the rendered docs.** Run the bundled
script below over every changed path, whatever the files are: it tells you
whether `docs/config.yml`'s `js_source_paths` covers each one, and a covered
file's JSDoc is a documentation input as well as a type annotation.
`accept-typescript-types.mjs` quotes the type expressions jsdoc's parser rejects
on the type tags it knows, so those reach the page as written, but a spelling
jsdoc does parse can render differently from what tsc reads: `{?T}` loses its
nullability. Run it from the tree's root:

```
./mach python .agents/skills/typescript-fix-errors/scripts/docs_source.py <paths>
```

It names the covering entry, the pages with a directive for the file, any
comment jsdoc drops whole over a type it cannot parse, any type expression jsdoc
still rejects (one the plugin missed, which renders as an empty row), any doclet
jsdoc cannot name, and any two documented doclets that share a name, such as a
documented getter and setter for one property. Either of the last two aborts
`./mach doc`. When it reports a hit, run it at the base too and compare the hits
without their line numbers, which shift with every line the patch adds or
removes above: only a hit the base lacks is the patch's. Only a patch that adds
or removes a directive, or edits `js_source_paths` itself, needs a real
`./mach doc`. For that, and for a page that comes out wrong, use the
`documentation` skill and its `references/js-api-references.md`. To choose which
type spellings to change, see **The same comments feed tsc, eslint's jsdoc rules
and … sphinx-js, and they disagree about type syntax** in
`typescript-fix-errors/references/jsdoc-audiences.md`.

**A local lint run doesn't see an `include` entry that points outside your
directory.** The linter checks the project that contains each path you pass. So
`./mach lint -l typescript <path>` on a shared declarations file that you
`include` from another directory (e.g. element interfaces, a type alias file)
never checks your project. CI's `typescript` task checks every listed project,
but only when a changed file matches its `files-changed` list in
`taskcluster/kinds/source-test/mozlint.yml`. So a change to a file in an
unlisted directory can break your project without any CI job failing. Rerun
`./mach lint -l typescript <your dir>` after any change to the file. Report a
missing or wrong member to the owning directory rather than widening the type
locally; for the owning directory's side, see `typescript-element-types`.

**Typing a module's parameter can break a caller in another project that nobody
touched.** A local run checks only the projects that contain the changed paths,
and CI checks each patch against its own base. Say one patch types the window
parameter of `ExampleStore.restoreItem` as `BrowserWindow` and passes. A patch
to another project, written earlier, turns an `any` call to that method into a
typed one, and passes against its own base too. Landed on top of the first, it
fails with no rebase conflict. Before landing a patch that types a call, rebase
it onto the current tip and rerun `./mach lint -l typescript`. After typing a
parameter with callers outside your project, run `./mach lint -l typescript .`.
