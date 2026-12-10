# JSDoc has a second and third audience

- **Ask whether the file is a docs source before you weigh what
  sphinx-js makes of its type syntax.** Run this from the checkout:

  ```
  ./mach python .claude/skills/typescript-fix-errors/scripts/docs_source.py <path>
  ```

  It names the covering `js_source_paths` entry, the pages with a directive for
  the file's symbols, any comment jsdoc drops whole over a type it cannot
  parse, and any type expression jsdoc still rejects in it, which on a clean
  tree is none. Don't check with `./mach doc`: a build takes minutes and
  reports a rejected type expression nowhere.
- **The same comments feed tsc, eslint's jsdoc rules and, if the module has a
  generated API page, sphinx-js, and they disagree about type syntax.** tsc and
  eslint disagree whether or not the file has a page. `{integer}` is accepted by
  jsdoc and eslint, is more precise than `{number}`, and renders as "integer" on
  the API page, but TypeScript rejects it. tsc does not read Closure's record
  syntax as an object with string keys either: `{{[string]: any}}` raises an
  error, so write `Record<string, any>`. If `docs_source.py` names a page for
  the file, sphinx-js disagrees too. jsdoc's own parser rejects much TypeScript
  syntax (e.g. tuples, indexed access, predicates), but
  `docs/jsdoc-plugins/accept-typescript-types.mjs` quotes every expression it
  rejects on a type tag, so each reaches the page as written. Write them as
  TypeScript wants. `{?T}` and `{T|null}` are the same type to tsc and both
  satisfy lint, but jsdoc drops the nullability from `?T`'s doclet, so the page
  renders it non-nullable; write `{T|null}`. Before rewriting annotations
  wholesale in such a file, read the section "Types jsdoc parses differently" of
  the `documentation` skill's `references/js-api-references.md`.
