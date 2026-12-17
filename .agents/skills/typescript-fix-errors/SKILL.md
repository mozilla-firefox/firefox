---
name: typescript-fix-errors
description: Use for a specific tsc error in a Firefox `checkJs` module, to learn what it means and which annotation fixes it (e.g. `TS2683 'this' implicitly has type any`, a `declareLazy` entry resolved to `never`, a destructured option bag tsc rejects, a refused cast `TS2352`, `@type {object}` where a shape was wanted), or when tsc and jsdoc disagree about an annotation.
allowed-tools:
  - Bash(./mach ts summary:*)
  - Bash(searchfox-cli:*)
  - Bash(./mach node .claude/skills/typescript-fix-errors/scripts/check-private-this.mjs:*)
  - Bash(./mach node .agents/skills/typescript-fix-errors/scripts/check-private-this.mjs:*)
  - Bash(./mach python .claude/skills/typescript-fix-errors/scripts/docs_source.py:*)
  - Bash(./mach python .agents/skills/typescript-fix-errors/scripts/docs_source.py:*)
  - Bash(./mach lint -l eslint:*)
  - Bash(git log:*)
---

# Fix an individual TypeScript error

Use this skill for an error when its message does not point at the fix. To size
a directory's work or sort its errors by cause, use `typescript-rollout`. For a
custom element tsc cannot see or a member it lacks (e.g. `Property 'x' does not
exist on type 'MozExampleItem'`), or an element class loaded with
`Services.scriptloader.loadSubScript`, load `typescript-element-types`.

**Read the project's effective `noImplicitAny` and `strictNullChecks` first,**
since several rules below depend on them. Most projects set both to `false`
explicitly. A project that leaves `strict` unset gets both on, because
TypeScript 6 defaults `strict` to `true`, and `tsc --showConfig` does not print
a defaulted option. TS18047, TS18048 or TS2531 in the output also mean null
checks are on, and so does a TS2322 on a `/** @type {number} */ let p = null;`
probe in one of the project's files.

To compare a file's errors before and after a change, save tsc's output before
it with `./mach ts summary <project-dir> --save artifacts/ts-probe/base.txt`,
then list what the change added or removed with `./mach ts summary <project-dir>
--diff artifacts/ts-probe/base.txt`, which reads only files that `--save` wrote.
Pass the directory holding the project's own `tsconfig.json`, so its settings
apply. For the base state (the commit below the patch), start from a clean tree,
check out the base's copy of the file, save, and restore your copy (in git, `git
checkout <base> -- <file>` and `git checkout HEAD -- <file>`; in jj, `jj restore
--from <base> <file>` and `jj restore --from @- <file>` from a new empty
change). The summary lists only the files with the most errors, so pass
`--full-lists` for one file's count. Finish with `./mach lint -l eslint --fix
<file>`, since prettier rewraps a cast that an edit lengthened.

**To see what tsc resolved a name or an API's parameter to, assign it to a `/**
@type {number} */` variable.** The TS2322 message prints the inferred type, and
no error on a non-number means `any`, which checks nothing. Probe before relying
on a type you did not write, and delete the probe afterwards. For a type with no
value at hand (e.g. `Parameters<typeof f>[0]`), assign `/** @type {T} */ (/**
@type {any} */ (null))`; a direct cast of `null` adds a TS2352 of its own.

**The sections below index the rules by symptom; each line is a rule's first
sentence.** Open the reference file the section names and read the rule before
you apply it, since the conditions and the fix are there.

## Lazy getters and runtime-defined properties

Rules in `.agents/skills/typescript-fix-errors/references/lazy-getters.md`:

- **Whether `lazy` is typed depends on which helper built it (convert the file
  to `declareLazy` before you count its errors).**
- **Convert every lazy getter in a file at once; a partial conversion raises new
  errors.**
- **A lazily imported module is a value, not a type namespace.**
- **TS2322 on an assignment to an existing `let` is usually the promise-chain
  idiom**
- **A property defined on `this` at runtime does not exist for tsc, whichever
  helper defines it.**
- **A smart getter that replaces itself fails, because tsc types a getter-only
  member as read-only.**
- **Declare an expando (a property that code adds to an object at runtime) that
  another module sets with a JSDoc-only line in the constructor**
- **An expando a module sets on DOM elements it creates takes a named
  intersection typedef.**
- **Moving an expando into a `data-*` attribute is not a typing fix.**
- **Before declaring a flag that one module sets on an element for another to
  read, check whether it needs to live on the element at all.**
- **A `declareLazy` entry that comes out `never` is a mapping failure, not a
  defect in the code that reads it.**
- **A window expando is unchecked `any`, and declaring it does not change
  that.**

## Classes, receivers and `this`

Rules in
`.agents/skills/typescript-fix-errors/references/classes-and-this.md`:

- **A base class calling hooks that only its subclasses define declares them
  `@abstract`.**
- **Give `@this {T}` to a method that runs with a receiver other than the
  surrounding class, or to a function that raises TS2683.**
- **Import a system module rather than reaching it through an object that holds
  it.**
- **After a scripted rewrite into private fields, check every receiver: tsc does
  not.**
- **A member that code looks up by a computed name (e.g. `this[name]`, or a
  dispatch table keyed by strings) cannot be `#private`.**
- **A module that registers itself as an `nsIObserver` cannot be a static
  class.**

## Confirm the finding before you act on it

Rules in
`.agents/skills/typescript-fix-errors/references/confirm-the-finding.md`:

- **Before acting on a "property does not exist" finding, confirm which
  implementation the call site reaches.**
- **When many call sites disagree with one generated declaration, suspect the
  declaration.**
- **The answer to "property does not exist" is sometimes deletion.**
- **A property that the reading module never writes can still be live, because
  another module sets it on an object it passes along.**
- **A call that needs an argument only to satisfy tsc may be a call that does
  nothing.**
- **A runtime conversion added to satisfy a parameter's type is a behavior
  change.**
- **In a patch meant to fix types, check every hunk that is not an annotation
  against the base.**
- **A null guard or `?.` added only to silence "possibly null" is a behavior
  change too.**

## Don't widen to make it pass

Rules in `.agents/skills/typescript-fix-errors/references/dont-widen.md`:

- **Widening a callback's return type is widening too.**
- **Deleting an annotation widens too.**
- **A widening annotation is not a fix, and `@type {object}` is the worst of
  them.**
- **That one-expression fix is behavior-neutral only when the object is the
  function's own.**
- **`@typedef {Base} Name` with extra `@property` tags does not extend `Base`.**
- **Cast and annotate to the most specific type the value can be, not the first
  one that compiles.**
- **A `@template` that only passes its argument's type through to the return
  adds nothing unless a checked caller reads the narrower return type.**
- **Annotate a bare container: it leaves every read unchecked, and the
  annotation usually adds no errors.**

## XPCOM and XPIDL types

Rules in `.agents/skills/typescript-fix-errors/references/xpcom-xpidl.md`:

- **An XPCOM instance used through more than one interface needs a named
  intersection.**
- **A typed DOM element handed to an `nsISupports` parameter needs a cast
  back.**
- **An XPIDL enum is reachable only through its interface's namespace.**
- **A JS object implementing an XPCOM interface must declare every member, and
  matching XPConnect's own conversions is behavior-neutral.**

## Option bags

Rules in `.agents/skills/typescript-fix-errors/references/option-bags.md`:

- **Only a *destructured* option bag raises anything.**
- **A bag that also accepts a window cannot keep its nested `@param` rows.**
- **A required property in a bag that defaults to `{}` errors at the default,
  not at the callers.**
- **A bag forwarded to another method raises TS2559, and the fix is deciding
  which bag the parameter is.**
- **A method that forwards to another class's method takes its types from that
  method.**
- **Never derive a type from a module's own object inside that module.**

## Casts, escape hatches and narrowing

Rules in
`.agents/skills/typescript-fix-errors/references/casts-and-narrowing.md`:

- **Hoist a cast-of-a-cast out of a condition into a destructured local.**
- **A `/** @type {T} */` on a `return` statement checks nothing.**
- **Type a listener or callback object you hand to an API by that API's
  parameter type, not with a `@param` on each method.**
- **An explicit `@type {any}` is a hole to justify, not a fix, and it belongs in
  `types/*.ts`, named.**
- **A cast TS rejects outright (TS2352) is a missing overload as often as a bad
  cast.**
- **Cast an `Element` to a union of element types, not to a mixin interface.**
- **`createXULElement` types its result by tag alone, so an element created with
  `is:` needs a cast.**
- **For an HTML element, `document.createElement(tag)` is already typed by tag
  name; use it before writing a `createElementNS` wrapper.**
- **`|undefined` is a no-op with `strictNullChecks` off, so it documents rather
  than checks.**
- **A JSDoc type predicate is the alternative to a cast at every narrowing
  site.**
- **Declare a member that a type never has as `undefined`.**

## JSDoc has a second and third audience

Rules in `.agents/skills/typescript-fix-errors/references/jsdoc-audiences.md`:

- **Ask whether the file is a docs source before you weigh what sphinx-js makes
  of its type syntax.**
- **The same comments feed tsc, eslint's jsdoc rules and, if the module has a
  generated API page, sphinx-js, and they disagree about type syntax.**
