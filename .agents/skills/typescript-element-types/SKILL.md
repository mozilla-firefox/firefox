---
name: typescript-element-types
description: Use when tsc cannot find a Firefox custom element or its members (`Property 'x' does not exist on type 'MozExampleItem'`), when typing an element class loaded through `Services.scriptloader.loadSubScript`, when choosing between a hand-written interface, a bare `XULElement` and `any`, or when retiring an interface that overrides a class's own JSDoc.
allowed-tools:
  - Bash(./mach ts summary:*)
  - Bash(./mach node .claude/skills/typescript-element-types/scripts/compare-interface-class.mjs:*)
  - Bash(./mach node .agents/skills/typescript-element-types/scripts/compare-interface-class.mjs:*)
  - Bash(./mach lint -l typescript:*)
---

# Type a custom element tsc cannot see

An element class loaded with `Services.scriptloader.loadSubScript` never reaches
tsc, so the checker sees no class and every member access on it is an error.
Converting the script to a module fixes this, and it is a separate task
(`browser/docs/BrowserWindowScripts.md`). The interfaces below are a workaround
until then.

## Choose what to declare the element as

You have four options, and each leaves a different number of tsc errors. Three
of them rank like this, fewest errors first:

    any  <  hand-written interfaces extending XULElement  <  bare XULElement

Here more errors is the better outcome, because each error is a check that ran.
`any` leaves the fewest because it checks nothing; every element error it
"fixes" is a check given up. Write interfaces, even though they leave more
errors than `any`. Bare `XULElement` declares none of the element's own members,
so `item.exampleChild` becomes an error too. For an HTML custom element, read
`HTMLElement` for `XULElement` throughout.

The fourth option is pointing at the real classes from converted modules, and it
also leaves fewer errors than bare `XULElement`. Before you estimate the cost of
a conversion, check which declaration is missing.
`tools/@types/lib.gecko.augmentations.d.ts` declares `MozXULElement`,
`MozHTMLElement`, `MozElements` and `MozBrowser` globally. If an element's base
class is not declared, tsc loses every DOM member the element inherits. So
elements with a declared base (e.g. `MozHTMLElement`, `MozElements.TabsBase`,
`MozElements.MozTab`) are cheap to type now, and elements with an
undeclared base are expensive. An interface extending `XULElement` doesn't
depend on which bases are declared.

Every class `tools/@types/lib.gecko.augmentations.d.ts` declares lists only the
members that other projects use: `MozXULElement`, `MozHTMLElement`, `MozTabbox`
and the tab bases `MozElements.TabsBase` and `MozElements.MozTab`, which
`toolkit/content/widgets/tabbox.js` defines. Add a member when its absence
causes an error, after finding where the runtime defines it. A member can come
from a base these declarations flatten onto `MozXULElement`, such as
`MozElements.BaseText` or `MozElements.BaseControl` in
`toolkit/content/customElements.js`, so the class body has no such member; name
that base in the declaration's comment, as `TabsBase`'s does, or a reviewer
comparing against the class body finds nothing there. Declare an
attribute-reflecting accessor as the base writes it, e.g. `get image(): string |
null; set image(val: string);` for one returning `getAttribute("image")`: the
file is shared with projects where `strictNullChecks` is on. Every project loads
`lib.gecko.augmentations.d.ts` through `tools/@types/index.d.ts`, so verify an
edit there with `./mach lint -l typescript .`. That run checks what the edit
does to the consuming files, not the file itself. For the file's own errors, see
**A declaration file is checked only by its own project** in
`typescript-verify-patch`.

**Make a toolkit base method that takes a callback generic in its element
type.** Toolkit cannot name a browser element. A parameter declared `Element`
types every caller's callback parameter as `Element`, so `item.exampleFlag`
inside a `filter` becomes an error. Add a type parameter that tsc infers from an
argument the caller passes (`findNextExampleItem<T extends
MozExampleBase>(startItem: T, …)`), so the callback and the return value take
the caller's element type.

**The missing declaration blocks the type alias, not the conversion.**
Converting an element with an undeclared base costs nothing extra. tsc reads the
new `.mjs` only because `types/*.ts` imports it, so `include` doesn't list it,
and the `checkRootOnly` plugin doesn't report errors in it. The rename and the
conversion to a module can land before the base is declared. For the same
reason, you don't have to declare a file's bare window globals before another
file can import it.

**Measure your own counts; don't reuse numbers from another component or
revision.** Counts differ between components, because the interfaces help more
in a component that uses elements heavily. They also change between revisions of
one component. The gaps between the options' counts are far more stable than the
counts. If a gap changes, suspect that you measured something different, not
that the component changed. Measure on a clean tree. In-progress fixes look like
a change in the component, and a module with one or two errors drops to zero as
soon as you touch it.

## Write the interfaces

Get the member list by measuring, not by reading the class. Declare the
interfaces empty, run the command below, and group the missing members by
receiver:

```
./mach ts summary <dir> --members MozExampleItem
```

The member list counts `TS2551` as well as `TS2339`. tsc reports a member with a
name close to an existing one as `TS2551`, with a "Did you mean" suffix, so a
count of `TS2339` alone misses it.

Expect that run to show the highest count you will see, because an empty
`interface X extends XULElement {}` is structurally the same as `XULElement`.
Fill in the members and run it again. A member declared with the wrong type or
arity raises its own error, so each run shows you the remaining mistakes.

**Check which projects already declare these.** Projects that use the element
often write their own incompatible stubs (e.g. a one-member `declare class`, a
`type` alias). Once two or three projects do, write one shared declaration
first, because nobody can fix their element errors until it exists.

**Nothing can import a `@typedef` in a subscript-loaded script**, since the
script is not a module. When a module in another project needs the shape,
declare a global type alias of the same name in the shared element declarations
file, so both projects resolve the same shape (e.g. `ExampleItemStateData` in
`browser/components/example/types/elements.ts`). Once the script
becomes a module, alias the typedef through `import()`.

**Nothing checks an interface against the class it describes, so compare them
member by member.** Run this in every project that includes the interface:

```
./mach node .claude/skills/typescript-element-types/scripts/compare-interface-class.mjs <project-dir> MozExampleItem <path>/example-item.js
```

It works on a subscript before the conversion, since it reads an in-memory copy
of the class taken out of its `{ }` block, and it writes no file. It needs
`node_modules/typescript`; install it with `./mach eslint --setup`. It lists the
members with differing types, with both types; those with a differing `readonly`
or optional modifier, where a getter without a setter counts as `readonly`; the
interface members the class lacks; and the members the class adds. Close every
difference and every missing member before the swap. A member only the class has
widens what the projects see but cannot raise an error. Two members that are
both `any` compare equal, so declare neither side as `any`. Two types that print
the same differ in a name one side cannot resolve, typically a type that only
the owning project declares. Declare it in a file every consuming project
includes, or name it through `import("…")`. The gaps can close before the
conversion, in a commit of their own: the bullets under **The class then has to
state what only the interface stated** and **Check the class's own JSDoc** below
apply to the subscript too. For a member the class has only a getter for and the
interface declares writable, look for a write first, by grepping `\.name = `
across the tree and keeping the hits where the receiver can hold the element:
none means the interface member becomes `readonly`, and one means the class
needs a setter, since a write to a getter-only member throws. An element no
class owns has nothing to compare; that list says what it keeps.

## Retire an interface once the element is a module

**Retype the element in its own commit, on top of the conversion.** Follow
`browser/docs/BrowserWindowScripts.md` for the conversion: why an element goes
in a per-window `.mjs`, the commits that keep the file's history, and the ESLint
globals. tsc reports the converted module's own errors only if the
project's `include` matches it, as tabbrowser's `content/*.mjs` does. Otherwise
only the files that use the element check it, through the alias and the base
declaration (see **A base declaration cannot live in the component** below).

Estimate the cost per element, not for the whole set. Pointing an alias at a
real class that extends the already-declared `MozXULElement` costs only the real
annotation bugs the interface hid. The high cost comes from the undeclared base,
not from the conversion.

**Retiring an interface costs less than typing a receiver that was `any`.** An
interface already declared a member list, so the class only has to match it.
Typing a receiver that had no declaration is unbounded, because every access
through it went unchecked until now. Keep the two in separate commits. Only the
first can change another project's count, since only it changes what an existing
name resolves to.

**A base declaration cannot live in the component.**
`tools/@types/lib.gecko.augmentations.d.ts` declares `MozElements` as a
`Readonly<{…}>` object type rather than an interface, so a component's own
`types/*.ts` cannot add a member to it. Only that file can declare a base class
under `MozElements`. It affects the whole tree, so keep it in its own commit and
ask the reviewers of the file that defines the base class, e.g.
`toolkit/content/customElements.js` for `MozElements.BaseText`, to review it.

**The class then has to state what only the interface stated.** tsc reports
these kinds of gap as soon as the alias points at the class:

- A property that another module adds to the element (e.g. a marker property, a
  cached element) needs a JSDoc-only declaration in the constructor, `/** @type
  {T} */ this.name;`, which writes nothing at runtime (**Declare an expando …
  with a JSDoc-only line in the constructor** in
  `typescript-fix-errors/references/lazy-getters.md` says why not a class field,
  and what to use where `no-unused-expressions` is on). Take `T` from what the
  writers assign, found by grepping `\.name = ` across the tree, rather than
  copying the interface's `any`. A member holding another subscript-loaded
  element (e.g. a `<moz-example-panel>`) stays `any` until that element is
  declared too.
- A member the interface declares as never set (`exampleFlag?: undefined`),
  which code reads off a union and takes as falsy, becomes a getter on the class
  that returns the constant, typed `@returns {false}` or `@returns {null}`, and
  the interface member becomes `readonly exampleFlag: false` (or `null`) to
  match, so the two compare equal until the swap. Take the constant from the
  type the union's other members declare for it: `false` for a boolean, `null`
  for an object or `null`. The getter changes what a read sees, so check every
  read first: **Declare a member that a type never has as `undefined`** in
  `typescript-fix-errors/references/casts-and-narrowing.md` lists what to grep
  for and the fallback.
- An element no class owns, e.g. a plain child that a class creates and
  decorates, keeps its interface, or takes the named intersection typedef from
  **An expando a module sets on DOM elements it creates** in
  `typescript-fix-errors/references/lazy-getters.md`.
- A getter returning `this.closest(...)` or `this.parentElement` infers
  `Element`, where the interface had named the real element type. Give the
  getter `@returns` and cast the expression. The missing type shows up as a run
  of `Property 'x' does not exist on type 'Element'` errors in the projects that
  use the element, and none of them names the getter.
- A union the interface spelled out becomes a `@typedef` outside the class body,
  at the top of the file, and the member that requires it names it. The setter
  that interpolates the value decides which values the union needs. While the
  interface still declares the union under a global name, the class can name
  that until the conversion.
- A `@typedef` written inside a method's JSDoc is not exported, so
  `import("…").ThatName` fails with `TS2694` however correct the typedef looks.
  Move it to module scope.

**Check each consuming project before landing.** A declarations file can have
consuming projects outside its own directory, which list it in their tsconfig
`include`. Retiring an interface changes what their names resolve to. A local
`./mach lint -l typescript <dir>` checks only this directory's project (*Declare
cross-module types* in `typescript-rollout`). Before the conversion exists,
`compare-interface-class.mjs` in each consuming project stands in for the swap:
with no type, modifier or missing-member difference left, only the members the
class adds change what the project sees. After the conversion, apply the
class-derived end state on top of the consuming project's base and rerun its
project. The swap leaves
its errors unchanged only if the conversion typed everything the interface
declared. Annotate a private field and its setter in the same commit, or the
consuming project fails with no hint why. Judge the swap on error sets, not
counts: save the consuming project's output before the swap with `./mach ts
summary --save FILE`, and compare the run after it with `--diff FILE`, since a
fixed
error and a new one leave the total unchanged. An identical error set still does
not prove the class matches the interface. A member the class leaves untyped
resolves to `any` and raises nothing, and so does a JSDoc type name that only
the owning project declares, so run `compare-interface-class.mjs` in each
consuming project as well. A consuming project that already fails, or that
`tools/lint/typescript.yml` leaves out, gets no CI check that means anything, so
this diff is the only check it gets.

**Check for a merge before turning an interface into a type alias.** Another
project can reopen the interface to add members of its own (e.g. a project that
adds two test-only markers to `MozExampleItem`), and an alias cannot take a
merge. Both projects then raise `TS2300 Duplicate identifier`, which a local run
over the directory that owns the declarations file does not show. Grep the
`types/` directory of every consuming project for `interface <Name>` first. Fix
it in the consuming project. For write-only markers that a test reads,
`Object.assign(el, { marker: value })` sets the same properties and needs no
declaration.

**Aliasing by relative path needs no `./mach ts update` run.** An
`import("../content/example-items.mjs").MozExampleItems`
 resolves through the
filesystem, so `tspaths.json` and `lib.gecko.modules.d.ts` stay untouched.

**The alias keeps the file a global script, and consuming projects depend on
that.** A type-only `import("…").Name` does not make a `.ts` declarations file a
module, so the names stay global and every consuming project keeps resolving
them without a qualifier. A real top-level `import` or `export` statement in
that file would make all of them disappear at once, in every project that
includes it.

**Check the class's own JSDoc.** Annotations that resolved to nothing while the
interface overrode them now take effect: e.g. a `@returns` naming a type that
never existed, a `[]` placed inside a union instead of around it. A project that
passes does not mean the class was already right: tsc does not check a subscript
no project includes, so the comparator's list of differing types is where these
show before the conversion.
