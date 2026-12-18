# TypeScript typelibs

This linter checks that the generated TypeScript declarations in
{searchfox}`tools/@types <tools/@types>` match what `./mach ts update`
produces from the current source tree. It regenerates them into a
temporary directory and reports each checked in file that differs.

## Run Locally

```{eval-rst}
.. parsed-literal::

    $ mach lint --linter typescript-typelibs .
```

## Fixing Errors

Run `./mach lint --linter typescript-typelibs --fix .` or `./mach ts update`,
and commit the updated files under `tools/@types`.
See [Updating Gecko Type Definitions](../../typescript/index.md#updating-gecko-type-definitions).

## Sources

- {searchfox}`Configuration (YAML) <tools/lint/typescript-typelibs.yml>`
- {searchfox}`Source <tools/lint/typescript-typelibs/__init__.py>`
