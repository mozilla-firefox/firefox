---
name: typescript-rollout
description: Use to enable or advance TypeScript `checkJs` coverage for a Firefox component directory or add its `tsconfig.json`; before quoting a tsc error count or its causes, or naming what is left in a module; before dropping or shrinking a project's `exclude` list; or when asked whether TypeScript is feasible for a component.
allowed-tools:
  - Bash(./mach ts summary:*)
  - Bash(./mach ts coverage:*)
  - Bash(./mach ts check:*)
  - Bash(./mach lint -l typescript:*)
  - Bash(./mach eslint --setup)
  - Bash(git ls-files:*)
---

# Enabling TypeScript for a Firefox component

Gecko type-checks plain `.sys.mjs` via `checkJs` plus JSDoc, with no `.ts`
conversion. A component opts in with a `tsconfig.json` in its directory, and CI
checks it with the `typescript` linter. The question is what it costs, not
whether it can be done, so measure before proposing anything.

**Before you write a component's `tsconfig.json` or
register it with the linter, read `docs/code-quality/typescript/enabling.md`,
sections "The tsconfig.json File" and "Registering with the Linter".**

## Bootstrap, then measure

You measure with a probe, a scratch `tsconfig.json` that you run tsc on with
`./mach ts summary`. The command installs the top-level `node_modules` and
`tools/ts/node_modules` when they are missing or stale, so its first run in a
fresh worktree prints install output and takes minutes; run it in the
foreground and let it finish. A broken install reports one or two errors that
look like a count (e.g. `TS2688 Cannot find type definition file for 'gecko'`,
a `TS5xxx` option error); run `./mach eslint --setup` and rerun.

Put the probe's `tsconfig.json` anywhere inside the checkout, because the
`gecko` types do not resolve outside it. `extends` resolves the generated
`paths` relative to `tools/@types/generated/`. The relative paths below assume
`artifacts/ts-probe/tsconfig.json`:

```json
{
  "include": ["../../browser/components/<c>/*.sys.mjs", "../../browser/components/<c>/types/*.ts"],
  "extends": "../../tools/@types/tsconfig.json",
  "compilerOptions": {
    "checkJs": true, "strict": true,
    "noImplicitAny": false, "strictNullChecks": false,
    "plugins": [
      { "transform": "../../tools/ts/plugins/checkRootOnly.js", "transformProgram": true }
    ]
  }
}
```

```
./mach ts summary artifacts/ts-probe --save artifacts/ts-probe/out.txt
```

`./mach ts summary` runs tsc on the project and prints the error total, then the
counts per file, per error code, per unresolved name and per type that lacks a
property. `--save FILE` keeps tsc's raw output, `--diff FILE` lists the errors
added or removed since that saved run instead of the summary, and
`--full-lists` lifts the 25-row limit on each list.

**Pass `--pretty false` whenever you run tsc yourself.** tsc's default pretty
output puts ANSI escapes between `error` and `TS` whenever it thinks it has a
TTY, so a search for `error TS` finds nothing in output holding hundreds of
errors. `./mach ts summary` passes it for you. tsc prints its `Found N errors`
trailer only in pretty mode, so with `--pretty false` count the error lines
instead.

The command runs the same tsc as the linter
(`tools/lint/typescript/__init__.py`): the top-level `typescript` package, which
has the ts-patch changes that let it apply the `checkRootOnly` plugin. Expect
15-40s per run over a directory including mach's startup.

**Keep `types/*.ts` in `include`.** Most checked-in projects list it, and a
probe without it ignores a declarations file you just added. The glob can name a
`types/` directory that does not exist yet. A component that needs no
cross-module types never creates that directory.

**If any module in the directory runs in the browser window, add
`../../tools/@types/browser-window.d.ts` to the probe's `include`.** Without it
every window global such as `gBrowser` is a TS2304, and the unresolved-names
bucket counts them as JSDoc work.

**Keep the four compiler options as they are.** Copy them from the template
above. `noImplicitAny` and `strictNullChecks` are off in most enabled projects.
Turning either on adds so many errors that it needs its own piece of work, and
the count you are measuring becomes unreadable.

`checkRootOnly` means only files in `include` are checked. Imports are still
parsed for declarations, so errors in another module of the directory don't
count until you include it. The incremental sequence below relies on this.
**List every script in the directory before trusting the probe's `include`.**
The template above takes `*.sys.mjs` only, so a page script under `content/`, a
plain `.mjs` or a `.js` helper falls outside the measurement without any
warning. To see what the globs miss, list the directory's `.js` and `.mjs`
files, leaving out `test/` and `tests/`. In git, run `git ls-files --
"browser/components/<c>/*.js" "browser/components/<c>/*.mjs"` (double quotes,
which `cmd.exe` also honors). A pathspec's `*`
crosses directories, so start each pattern with the directory.

**A non-module script, such as one a page loads with a plain `<script>` tag, can
join the directory's project.** Each `.sys.mjs` has its own module scope, so the
script's top-level `var`s and functions collide with nothing. If a module
misspells a name and the misspelling matches one of the script's top-level
names, tsc reports nothing. Add the script to the existing `include` (e.g.
`content/*.js`) rather than adding a second `tsconfig.json` and a second linter
entry. tsc's `include` globs take `*`, `?` and `**` but no braces, so
`content/*.js` and `content/*.mjs` are two entries, and a pattern that matches
nothing yet is harmless as long as the project matches something (e.g. a
`**/*.mjs` entry, which also spans subdirectories that hold none). Further
reading: `docs/code-quality/typescript/enabling.md`, section "Include Patterns".

## Prove the project is checking something

**Commit your fixes before any measurement you undo by checking files out (in
git, `git checkout`; in jj, `jj restore`), which discards them too.**

**A project with an `include` glob that matches nothing exits 0, exactly like a
passing run**: the `checkRootOnly` plugin drops tsconfig errors, a misspelled
compiler option included (bug 2088944). So does one where you excluded more than
you meant.

**Never report a passing run without a positive control**, i.e. a
deliberate error that tsc should report: take a module known to fail out of
`exclude`, confirm its errors come back, put it back. Do this the first time the
project passes, and again after any edit to `include` / `exclude`. With nothing
excluded, append `/** @type {number} */ export const zzControl = "x";` to each
included module instead, expect one error per module, and delete the line again
by editing the file. A module that starts with `// @ts-nocheck` reports nothing
even when included, so the control has to be a module without it.

```
# edit tsconfig.json to drop <module> from "exclude", then:
./mach ts summary <dir>
# expect the module's known error count; restore the exclude entry afterwards
```

**A passing run after a type change can mean the value became `any`.** Probe it
inside the project: put a scratch `types/zz-probe.ts` in it with one `const _a:
number = <expr>;` per expression (`declare const w: BrowserWindow;` supplies a
value of a type). tsc's message for each line prints the type it inferred, and a
line with no error is `any` or `never`; a line with a message that prints `{}`
is just as unchecked. Delete the file afterwards. This takes under a minute
per project, less than reasoning through intersections and index signatures.

**Do not use `--listFiles` for this.** With `checkRootOnly`, excluded modules
still appear in the file list because imports are parsed for their declarations,
so a `--listFiles | grep <module>` hit "confirms" coverage of a file that is not
being checked.

## Read the number

**A low count can mean low coverage, not good health.** With `noImplicitAny:
false` an undocumented parameter is a silent `any` that raises nothing, so JSDoc
gaps suppress errors. The table measures one module before and after its JSDoc
was completed, when the module left the `valid-jsdoc` and `require-jsdoc`
rollout lists in `eslint-rollouts.config.mjs`. Those lists turn a rule off for
the files they name.

| | lines | errors |
| --- | --- | --- |
| before the JSDoc was completed | 8754 | 129 |
| after | 9087 | **216** (+87, +67%) |

Each type you write gives tsc something to check. A type name that matches no
declaration (e.g. `ExampleStateData`) is an error as soon as you write it. Do
not quote a raw count without saying how documented the file is, do not treat
"few errors" as "nearly ready", and measure after the documentation lands.
Measure the documentation per module with `./mach ts coverage <dir>`, which
reads the modules directly in `<dir>`, not its subdirectories, and prints how
many parameters tsc can type, out of the total; `--list` names each
function with an untyped one. Read the fraction the command prints, not the
file's state in `eslint-rollouts.config.mjs`, where a file a rollout block lists
in `files` has the rule off and one in its `ignores` has it on, and where the
jsdoc rules check only the comments a file has, not how many it lacks.

**The `lazy` object also hides errors, and the count does not show it.** A bare
object plus `ChromeUtils.defineESModuleGetters(lazy, ...)` types every `lazy.*`
as `any`, so a module can reach into a dozen others with none of it checked;
`XPCOMUtils.declareLazy` resolves each entry to a real type. Grep the directory
for both helpers before measuring. Without the conversion the count is an
undercount and the set of modules that "already pass" is provisional.

- **Convert every module that still uses `defineESModuleGetters`, a whole file
  at a time, in the working tree before you measure** (**Convert every lazy
  getter in a file at once; a partial conversion raises new errors** in
  `typescript-fix-errors/references/lazy-getters.md`). *Land the project
  passing, then register it with the linter* sets the commit order. Without the
  conversion the project checks nothing behind `lazy`.
- **Then probe each entry through the global `DeclaredLazy` type.** The
  `types/zz-probe.ts` probe cannot reach a module's `lazy` (*Prove the project
  is checking something*). Create `types/` for the probe if the component has
  none, and write one line per entry: `declare const l: DeclaredLazy<{ X:
  "resource://gre/modules/X.sys.mjs" }>; const _x: number = l.X;`. Probe a
  service entry as `{ S: { service: "@mozilla.org/…;1"; iid: typeof Ci.nsIFoo }
  }`, with the type where the module's own entry passes the value `Ci.nsIFoo`;
  without the `iid` the entry resolves to `never`, which is assignable to
  `number`, so the probe passes for the wrong reason. To tell `never` from `any`
  on a line with no error, add `l.X.zzNoSuchMember;`: it fails with TS2339 on
  `never` and passes on `any`.
- **Read `never` as a mapping failure.** An entry that probes as `never` names a
  URL missing from `tools/@types/generated/lib.gecko.modules.d.ts` or a key the
  module does not export: run `./mach ts update` (under *Land the project
  passing, then register it with the linter*) and probe again, and if it is
  still `never`, fix the key.
- **Read `any` or `{}` with the URL listed as a follow-up for the owning
  module.** Such an entry has an untyped export in the module that owns it, e.g.
  an object filled in at runtime or a JSDoc tag that changes what tsc takes the
  export for. Count this component's reads of it as unchecked and list it as a
  follow-up for that module, not for this rollout.
- **Leave a getter on the exported object, and list it.** The whole-file
  conversion covers `lazy` only: a lazy getter or pref the module defines on its
  own exported object (`ChromeUtils.defineLazyGetter(<Export>, …)`) is public
  API, so leave it, list it, and probe a read of it, since nothing declares the
  property.

Without the conversion, the CI lint job can also fail on someone else's commit:
when upstream converts a module to `declareLazy`, modules that already passed
can start failing.

**The `[name: string]: any` member of `Window` hides errors too, and an empty
`exclude` list hides them longest.** That index signature lets any property name
through. So every property that code adds to a window (e.g. `win.__exampleId`)
and every browser-window global read off a window value (e.g. `win.gBrowser`) is
`any`. So is any property read off a union with `Window` in it, even after an
`instanceof` check meant to rule the window out. Measure it at the start of the
rollout, not after you register the directory with the linter: delete the
signature inside `interface Window extends` in
`tools/@types/generated/lib.gecko.dom.d.ts` (the interface's last member,
`[name: string]: any;`; the file has several identical lines, so take the one
just before that interface's closing brace), run the project, restore the file,
and bucket what appears. Measure again once you fix the unresolved JSDoc names
(TS2304). A value typed with an unresolved name is `any` too, so the window
reads behind it stay hidden until the name resolves. If those modules stay
excluded, rename the names in the working tree only for the measurement, then
restore the files. Commit your fixes first (*Prove the project is checking
something*). The run raised 61 errors in one directory the linter already
passed. Fix them in three steps: move window IDs out of properties code added to
the window, type the reads of an option bag that also accepts a window, and type
the browser window as `BrowserWindow`. For the per-error fixes, read **A window
expando is unchecked `any`** in
`typescript-fix-errors/references/lazy-getters.md` for the window IDs and
`BrowserWindow`, and **A bag that also accepts a window cannot keep its nested
`@param` rows** in `typescript-fix-errors/references/option-bags.md` for the
bag.

**Class fields that tsc infers as `any` hide errors too.** A field initialized
to `null` or `undefined` types as `any`, one initialized to `[]`, `new Set()`,
`new Map()` or `new WeakMap()` as a collection of `any`, and one the constructor
assigns from an untyped parameter as `any`. Every read of such a field is
unchecked, and a field holding the window or the document leaves every lookup
made through it unchecked too. Type such fields with `@type` before you quote
the module's count. To find them, probe each field: `types/zz-probe.ts` cannot
reach a private one, so add a temporary method to the class that assigns each
field to a `/** @type {number} */` local, read the type off each TS2322, take a
line with no error as `any` unless the field holds a number, and delete the
method afterwards.

**So do `querySelectorAll` results.** The generated `lib.gecko.dom.d.ts` defines
`NodeListOf<T>` as `any`, so a loop over a `querySelectorAll` result checks
nothing, whatever the selector. Cast the result to `Iterable<ExampleElement>`
where the loop needs a type.

**Inventory how each module holds its state while you are there.** A module that
exports an object literal with its state in `_`-prefixed properties, or a frozen
export that forwards to an internal object, type-checks clean. Converting it to
a class checks nothing new: tsc infers a class field from its initializer
exactly as it infers a literal property, and seven such conversions in one
directory changed no error count. The conversion buys encapsulation: private
fields where other modules could reach `_` properties on an exported object, and
one object where a facade forwarded to an internal one (which was already
module-private). At the start of the rollout, decide whether its plan includes
these conversions, and list them if it does, so they don't turn up as follow-ups
once the `exclude` list is empty.

**Measure every module in the directory, not just the main one.** The
command's per-file counts tell you whether the project needs an `exclude` list.
Directories are reliably lopsided: most modules come in at zero and one or two
have many errors, so the measurement gives you the `exclude` list directly.

**Break the count down per file every time you quote a number, after the
rollout too.**
Measuring what is left in an excluded module means deleting the `exclude` list,
which puts every excluded module back in the run, so the total spans all of
them. Re-run the breakdown above before naming a figure, including late on, when
only one or two modules are left and the total looks like it must belong to the
last one.

**Read the one- and two-error modules before excluding them.** A module with a
single error can be a real defect (a getter reading a property its base class
never defines, which made a debug-logging branch permanently dead), so read it
before excluding.

## Bucket the errors: the mix, not the total, is the estimate

The command's lists per error code, per unresolved name and per type that lacks
a property are the buckets.

- **TS2304/TS2552 unresolved names** are reliably the largest group (~half).
  Sort them into piles that cost very different amounts. Old JSDoc spellings of
  real types (e.g. `integer`/`Integer`/`int`, `nsURI`, and any other unresolved
  name that has a real counterpart in the DOM or XPCOM types) need only a
  rename. Each rename turns an `any` into a real type and can raise errors in
  the code that reads it, so re-measure after the renames rather than
  subtracting them. **Custom-element names** need a declared element type: load
  `typescript-element-types`. Names that **exist nowhere** need
  a type written down for the first time. Names that are **real typedefs
  elsewhere in the directory** need only declaring, subject to the next bullet.
- **A typedef can be silently truncated, and the symptom is a TS2339 on a
  property you can see documented.** Resolving the name converts TS2304 into
  TS2339 on a now-visible-but-incomplete type, so the "just import the existing
  typedef" bucket saves work only if the target is intact. Check the target
  before promising the saving; the two shapes and the fix are under **`@typedef
  {Base} Name` with extra `@property` tags does not extend `Base`** in
  `typescript-fix-errors/references/dont-widen.md`, which also covers a stray
  block tag among the `@property` lines.
- **TS8032** is option bags: a `= {}` default with no documented properties, or
  a parent documented as a union (`{Window | object} aSource`) which TS won't
  accept as the root of `aSource.someKey`. Only a **destructured** bag errors,
  and a bag with one defaulted property reports against `{ that?: T }` rather
  than `{}`, so the `{}` row of the command's missing-property list undercounts
  it (**Only a *destructured* option bag raises anything** and **A bag that also
  accepts a window cannot keep its nested `@param` rows** in
  `typescript-fix-errors/references/option-bags.md`). Documenting a bag
  **unmasks** errors tsc was skipping in the code that reads it, so the total
  drops by less than you fixed; budget for that rather than reading it as a
  regression.
- **An error that contradicts a generator's input means a stale typelib**, e.g.
  a `record({ example_count: n })` error against a plain `string` Glean extra
  that metrics.yaml declares `quantity`. Regenerate `lib.gecko.glean.d.ts` with
  the single-target build under *Land the project passing, then register it with
  the linter*.
- **TS2339** on `Event`, `EventTarget` or `Element` usually comes from
  `handleEvent` and similar handlers. Narrow the type or cast it.
- **TS2683 `'this' implicitly has type 'any'`** is usually a false positive, a
  function invoked with a foreign receiver. Annotate `@this`, don't restructure
  (**Give `@this {T}` to a method that runs with a receiver other than the
  surrounding class** in
  `typescript-fix-errors/references/classes-and-this.md`).
- **TS2322 on an assignment to an existing `let`** is usually the promise-chain
  idiom, which a `declareLazy` conversion surfaces (fix under the rule that
  starts the same way in `typescript-fix-errors/references/lazy-getters.md`).
- The rest are genuine mismatches, and a useful fraction are **real defects**
  worth their own bugs: params no signature accepts, string-typed fields
  assigned booleans, `async` methods annotated with a non-`Promise` return, dead
  branches reading a property the receiver never had.

## Declare cross-module types in `types/*.ts`, not per-module `@import`

The in-tree convention is an ambient declarations file in the component's
`types/`, which every module in the project uses without importing it
(`docs/code-quality/typescript/enabling.md`, section "Shared Declarations", says
so). Alias existing typedefs there:

```ts
type ExampleItemData = import("../ExampleItem.sys.mjs").ExampleItemData;
```

**The file must stay non-module, and a second project consuming it needs it in
its own `include`.** A bare `type` or `interface` is global, so another
component's project can see it, but only if that project's tsconfig
`include` names the file. One top-level `export` makes the file a module and
every declaration in it stops being global, breaking the component that owned
it. An inline `import("...")` *type* does not make the file a module. A JSDoc
`@import` in a non-module script is global in the same way, so in a component
without `types/` a typedef that a non-module script imports already reaches
every module in the project, and a per-module `@import` of it is redundant.

**Editing a shared declaration re-checks only its own project in a local run**,
so dropping or retyping a member can break a consuming project that `./mach lint
-l typescript <path>` never runs, and CI misses it when the file sits in an
unlisted directory. Check each consumer with `./mach ts check <dir>`, or every
listed project with `./mach lint -l typescript .`.

**Build a type for a global object from a namespace that declares its members,
not from `typeof globalThis`.** `typeof globalThis` describes the consuming
project's own global scope, so the members have to be declared as globals there.
That can collide with a page script's own top-level declaration, e.g. `const {
AppConstants } = …` (TS2451). It also lets a bare `gBrowser` resolve in system
modules where it does not exist, and it omits the `declare const` globals.
Instead, `tools/@types/browser-window-globals.d.ts` holds `declare namespace
BrowserWindow { var gBrowser: …; … }` and `type BrowserWindow = ChromeWindow &
typeof BrowserWindow`; it is a global script, not a module, and a type alias and
a namespace can share a name. A consuming project names the file in its tsconfig
`include` and uses `BrowserWindow` with no alias. `browser-window.d.ts` declares
the real globals. It references the namespace file and types each global as
`BrowserWindow["name"]`. So a new global needs one line in each file, because
TypeScript cannot turn a type's members into global bindings. Type a new member
from its module where one exists. Where a global is a class instance (e.g.
`gBrowser`), declare a type of the class's name beside the value, or
`{Tabbrowser}` in JSDoc resolves to the value and gives you the constructor's
type. System modules the window imports (e.g. `AppConstants`, `SessionStore`)
stay out of the namespace: `browser-window.d.ts` types them straight from their
modules, and code holding a window value imports them itself (**Import a system
module rather than reaching it through an object that holds it** in
`typescript-fix-errors/references/classes-and-this.md`), so each costs one line.
Before taking a member out, grep for reads of it off a window value: a read of a
missing member falls through `Window`'s index signature to `any` with no error.
A `type` inside the namespace is a scoped alias that `typeof BrowserWindow`
leaves out, so keep helper types (e.g. `Tabbrowser`, `MozTabbrowserTab`) there;
at the top level of the script they would become global types in every including
project and clash with ones declared elsewhere. The namespace also exists as a
value to tsc, so `BrowserWindow.gBrowser` type-checks and throws at runtime;
nothing writes it. A member declared on one side of the intersection keeps its
type despite `Window`'s string index signature on the other.

**An import type in a shared declarations file loads that module into every
consuming project.** The module's own errors stay hidden behind `checkRootOnly`,
but tsc still spends time reading it: typing `gBrowser` and `gURLBar` took one
consuming project's run from 13s to 19s. Time the consumers before and after.
This is why `browser-window-globals.d.ts` is opted into per project rather than
referenced from `tools/@types/index.d.ts`, which every project loads.

**If you alias a typedef that another patch adds and that patch has not landed,
make its Phabricator revision the parent of yours.** Pointed at a module that
does not define the name, the alias resolves to nothing and the project fails,
and an unlinked revision leaves the landing order to whoever lands it. Aliasing
the name to `any` in the meantime keeps the project passing. Switching to the
real type is then a one-line follow-up.

**Aliasing a name to `any` because its module does not export the class is a
finding, not a workaround.** A type you cannot name is usually another
component's implementation detail that reached yours unnoticed. File the removal
against that component and keep the `any` until the field goes; exporting the
class to satisfy an annotation makes the leak permanent.

## Before hand-writing a domain type, look for an existing spec

The spec can be a JSON Schema validated at runtime, an IDL file or a Rust
struct. Duplicating it in JSDoc creates a second definition that drifts from
the one the code enforces. Such domain types are often the largest single
bucket. Prefer generating a `.d.ts` from
the schema over hand-writing, and decide up front who owns the generated file
and what regenerates it.

## Land the project passing, then register it with the linter

**An empty `exclude` list is not the end of the rollout.** It means every file
is checked, not that every value is typed: the unreported errors under *Read
the number* survive it. Write the plan's definition of done against what those
measurements found (no properties code adds to a window, and no browser-window
globals, read through the
`Window` index signature), and give each finding a numbered step from the start.

**Land the project with the linter passing from the first patch, with everything
that fails in `exclude`, then remove entries as files are fixed**, one or two
modules per bug. In the first landing, fix only real defects and the modules
with a few errors; a module with errors that need a batch of annotations goes in
`exclude` even when the fixes look quick, and its fixes become a bug of their
own. Landing it passing keeps CI meaningful throughout and each bug
reviewable by the module's owners.

**Land the first patch as a short series under one bug**, in this order:

1. The `declareLazy` conversion of the modules the project will check, as one
   behaviour-neutral commit that also corrects the JSDoc the conversion
   contradicts. `declareLazy` types a preference by its `default`, so give a
   pref entry that had none the value its default file sets
   (`browser/app/profile/firefox.js`, or for a toolkit pref
   `modules/libpref/init/all.js` or `modules/libpref/init/StaticPrefList.yaml`),
   and say so in the commit message.
2. Each real defect the measurement found, in a commit of its own, so it can be
   reviewed and backed out apart from the linter registration.
3. The `tsconfig.json`, both linter registrations and the few behaviour-neutral
   fixes that take the checked modules to zero, together. Name the checked
   modules in the commit message, because `exclude` lists only the rest and the
   diff does not show them. The probe's paths are relative to
   `artifacts/ts-probe/`, one level less deep than a `browser/components/<c>/`
   directory. A verbatim copy of the probe makes tsc throw `Cannot find module`
   for the plugin, and a copy with only `extends` and the plugin path corrected
   has an `include` that matches nothing and passes.

Convert the excluded modules in a separate commit after the checked ones. The
measurement needs every module converted, so convert them all in the working
tree, measure, and split off the excluded modules' conversion when you commit.
That
commit checks nothing until those modules leave `exclude`, so it can just as
well be the first commit of the follow-up bug. After that, each bug removes a
module's `exclude` entry in the same commit as the fixes that let it pass.

Budget for real code changes, not just annotations, e.g. making an inherited
method consistently `async`, or swapping a map-like object for a `Map`. Those
need their own review and risk assessment, so don't fold them into an
"annotations only" pitch.

To register the directory, add it to **both**
`tools/lint/typescript.yml` and the `files-changed` list in
`taskcluster/kinds/source-test/mozlint.yml`; the config comments require them to
stay in sync. Each directory takes two `files-changed` globs, `<dir>/**/*.*js`
and `<dir>/**/*.ts`; copy a neighbour's pair. The list in `typescript.yml` is
alphabetical, and its comment allows only directories that pass, so add it in
the same patch that makes it pass. The lint driver maps each changed path to a
project by `commonpath`, so any file under the directory triggers a run of the
whole project, while the project still only checks what `include` lists.

**`./mach ts check <dir>` is not a drop-in for the probe.** A passing run prints
nothing at all, the same as a run that checked nothing, so only the positive
control tells them apart. Verify with `./mach lint -l typescript <dir>` too, and
with the positive control above. After editing `typescript.yml`, run the
positive control through `./mach lint -l typescript <dir>`, not only through the
script. The linter prints `0 problems` for a directory that `typescript.yml`
does not list, and so for a misspelled entry too; only a control error it
reports shows the registration took.

Check whether the module is listed in `tools/@types/generated/tspaths.json` and
`tools/@types/generated/lib.gecko.modules.d.ts`; `./mach ts update` regenerates
both. Commit only your modules' entries: on a tree that is not freshly
generated, the run also rewrites other components' entries, so revert those.
`tspaths.json` maps each `resource://` and `chrome://` URL on its own, which
other typed projects need to resolve it, and every `moz-src:///` URL through one
wildcard, so a `moz-src:///` module never has an entry there and grepping for it
finds nothing. `lib.gecko.modules.d.ts` lists modules under every scheme and
lets an `XPCOMUtils.declareLazy` entry for one resolve to a type. Often they are
already there. A module that nothing imports by URL, such as an actor registered
through `esModuleURI`, needs neither and gets neither.

**`./mach ts update` regenerates every checked-in typelib under
`tools/@types/generated/`, `lib.gecko.glean.d.ts` included.** It reads the
source tree, not an objdir, so it works in an artifact build. Read its diff
before committing: hunks beyond what your change reaches mean the committed copy
lags the tree, because other patches changed its inputs without regenerating
it. The full copy is still correct, but your patch then includes those hunks,
so revert them or say so in the commit message.
