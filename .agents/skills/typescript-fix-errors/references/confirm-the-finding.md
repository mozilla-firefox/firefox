# Confirm the finding before you act on it

- **Before acting on a "property does not exist" finding, confirm which
  implementation the call site reaches.** Gecko ships same-named APIs with
  different contracts: `console.createInstance()` returns the WebIDL
  `ConsoleInstance` (`dom/chrome-webidl/ConsoleInstance.webidl`). Its
  `shouldLog` takes a **capitalized** `ConsoleLogLevel` enum and rejects an
  invalid value. `toolkit/modules/Console.sys.mjs` exports a separate JS
  `ConsoleAPI` keyed on **lowercase** names that returns false for anything
  else. Trace each call site to its constructor. When you probe the runtime,
  build the object the way the call sites do, not by importing the class that
  looks right. If an in-tree test asserts the opposite of your conclusion, stop
  and recheck.
- **When many call sites disagree with one generated declaration, suspect the
  declaration.** The shape is a cluster of identical assignability errors at
  call sites that all look correct, against a type that came out of a generator.
  Check whether the generator's own input already has the type it is discarding,
  and if it does, widen there: a union with the wire type fixes every consumer
  in the tree. The fix needs a second reviewer group and a regenerated typelib
  in the same commit. Show those reviewers that the coercion is part of the
  contract, not an accident. Glean event extras
  are an example: metrics.yaml declares each extra `string`, `boolean` or
  `quantity`, and the recording call stringifies over WebIDL, so the generated
  types are `string|boolean` and `string|number` rather than `string`.
- **The answer to "property does not exist" is sometimes deletion.** Before
  declaring an undeclared property, check that anything still writes it: a read
  left behind by a removed feature raises the same error as a live expando, and
  a declaration enshrines the dead branch as API. `searchfox-cli -q <name>`
  finds every occurrence in the tree, and `git log -S <name>` finds the commit
  that introduced it. That commit's bug usually names the feature that has since
  gone.
- **A property that the reading module never writes can still be live, because
  another module sets it on an object it passes along.** Search the whole tree
  for writers before you delete the read, not just the reading module and its
  imports: a key handler that reads `event.exampleHandled` may depend on a
  listener in another component that sets it. Declare such a property as an
  optional member of the parameter's type: `@param {KeyboardEvent & {
  exampleHandled?: boolean }} aEvent`. The same intersection narrows an event's
  `target`, e.g. `@param {CustomEvent & { target: MozExampleItem }} aEvent`.
- **A call that needs an argument only to satisfy tsc may be a call that does
  nothing.** Before computing a value nobody passed, read what the callee does
  with this call. Say a caller calls `event.discard()` and then
  `event.record(null, {})`: `record()` returns at once without the state
  `discard()` just cleared, so computing the argument tsc asks for would type a
  dead call. Delete the call and say in the commit message why it did nothing,
  so the reviewer can check that.
- **A runtime conversion added to satisfy a parameter's type is a behavior
  change.** When an argument's type does not match the parameter's, read what
  the callee uses from it before converting the value. For example, a fix that
  looked up a store to turn an `ExampleSearchProvider` into the
  `PartialExampleSearchProvider` a method declared added a silent return for
  when the store was not yet initialized, though the method read only
  `provider.id`, which both types have. Type the parameter to what the code
  reads (a union, or a `Pick` of the members) and leave the runtime alone.
- **In a patch meant to fix types, check every hunk that is not an annotation
  against the base.** Annotations and casts change no behavior; a changed call,
  operator, argument or guard does, and among dozens of type hunks it reads as
  part of the typing. List the hunks that touch code outside comments and casts
  (`git diff <base>` and skip the JSDoc lines) and justify each one, or revert
  it.
- **A null guard or `?.` added only to silence "possibly null" is a behavior
  change too.** Under `strictNullChecks`, an early return or an optional chain
  turns a path that used to throw into one that quietly does nothing. The
  producer's doc comment counts as evidence: where it says the value is null
  only in a case that cannot arise at this site, no real path yields null. Where
  no real path yields null,
  drop the guard: cast to the non-null type, or leave the error where a
  declaration claims null wrongly (**When many call sites disagree with one
  generated declaration, suspect the declaration**). Choose between the two by
  counting the sites: grep the project's saved tsc output for the same message
  about the same name, then leave the error where the declaration is wrong at
  many sites, and cast where this site is the exception. tsc does not apply a
  narrowing of a property or a `let` inside a function created after it (e.g. a
  callback, a listener, a nested function), so a null error there needs neither:
  copy the narrowed value into a `const` and use the local inside the function.
  Keep a guard only where a real path reaches it, and say in the commit message
  which path that is.
