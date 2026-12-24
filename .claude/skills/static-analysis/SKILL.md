---
name: static-analysis
description: Run clang-tidy on Firefox C/C++ code with `./mach static-analysis`, fix or suppress its diagnostics, or reproduce the `cpp(clang-tidy)` CI / Phabricator review-bot findings locally.
---

# Static analysis with clang-tidy

Firefox's C/C++ static analyzer is clang-tidy, driven by `./mach static-analysis`. The
same command runs in CI as the `source-test-clang-tidy` task (Treeherder symbol
`cpp(clang-tidy)`), whose results the Phabricator review bot posts on revisions. Docs:
`docs/code-quality/static-analysis/existing.md`.

The enabled checks and their options live in `tools/clang-tidy/config.yaml`. They
are a curated list of upstream clang-tidy checks; the Firefox-specific checks in
`build/clang-plugin` are a separate thing, run at build time (see below).

`./mach lint` does not run clang-tidy. C/C++ formatting (`clang-format`), Rust
(`clippy`) and the other linters go through mozlint: use the `mozlint` skill for those.
A C++ patch usually needs both `./mach lint` and `./mach static-analysis check`.

## Running it

```shell
./mach static-analysis check path/to/File.cpp            # one file
./mach static-analysis check 'dom/media/**/*.cpp'         # glob, quoted so mach expands it
./mach static-analysis check --outgoing                   # files changed in outgoing commits (git, jj, hg)
./mach static-analysis print-checks                       # checks enabled by default
```

Useful options of `check`:

- `--checks, -c` — clang-tidy check syntax, replacing the default list: a
  comma-separated list of globs, where a `-` prefix removes the matching checks and
  `-*` removes all of them, e.g. `--checks='-*,modernize-use-nullptr'` runs only
  `modernize-use-nullptr`.
- `--fix, -f` — apply the checkers' fix-its. Not every checker has one, and not all
  fix-its are correct, especially when several checkers fix the same code area; review
  the resulting diff and run `./mach format` afterwards.
- `--header-filter, -h-f` — regex of headers to report diagnostics from. By default only
  the files passed on the command line are reported.
- `--output, -o FILE` with `--format json|text` — write the results to a file. Prefer
  this, or redirecting to a file in `artifacts/`, over piping the output through
  filters.
- `--jobs, -j` — parallelism, defaults to the CPU count.
- `--verbose, -v` — full output; see below.

## Output when run by an agent

When mach detects a coding agent (`CLAUDECODE`, `CODEX_SANDBOX`, `GEMINI_CLI` or
`OPENCODE` set), `check` prints only the clang-tidy diagnostics, the
"N warnings present." summary and errors. The export build progress, the
`run-clang-tidy` command line, phase timings and per-warning summary lines are hidden.
A clean run is just the "AI agent detected" notice and "0 warnings present.".

Switch to the full output with `--verbose` placed after the subcommand, e.g.
`./mach static-analysis check --verbose dom/animation/*.cpp`. Do this when the run
fails without a clear error (for example a broken export build or compilation database),
when no file seems to be analyzed, or to see the exact clang-tidy invocation. The
verbose output is long: redirect it to a file in `artifacts/` and read the relevant
part.

## What to expect

- The first run downloads clang-tidy into `~/.mozbuild/clang-tools`. It refuses to run
  if the installed version doesn't match `package_version` in `config.yaml`; run
  `./mach bootstrap` to update it.
- It needs a configured objdir. It generates `$OBJDIR/static-analysis/compile_commands.json`
  and runs the export tiers so generated headers exist; this can take several minutes
  the first time, but no full build is needed. Results reflect the mozconfig in use
  (platform, debug/opt, enabled features).
- Only files present in the compilation database are analyzed: sources built under the
  current configuration, plus non-generated headers listed in `EXPORTS` or
  `SOURCE_HEADERS`. Paths matched by `.clang-format-ignore` (third-party code) are
  skipped. If nothing is left, it logs "There are no files eligible for analysis" and
  exits 0, which is easy to mistake for a clean result. For another header, pass a
  `.cpp` that includes it with `--header-filter` matching the header.
- Headers listed under `header_skiplist` in `config.yaml` never produce diagnostics.
- Warnings are treated as errors, so the command exits non-zero when anything is
  reported.
- Without a path or `--outgoing`, it analyzes the whole tree, which takes hours. Don't do
  that unless asked.

## Handling findings

- Fix the code when the finding is valid; this is the default expectation of reviewers.
- For a genuine false positive, prefer fixing the checker upstream in clang-tidy. Only
  as a last resort, suppress it narrowly with `// NOLINT(check-name)` on the line or
  `// NOLINTNEXTLINE(check-name)` above it, always naming the check.
- Don't edit `tools/clang-tidy/config.yaml` to silence a finding. Changes there (adding
  or tuning a check) go to the `#static-analysis-reviewers` group; the procedure for
  adding a check is in the header comment of that file.

## Firefox-specific checks (clang plugin)

The checks in `build/clang-plugin` (enforcing annotations such as `MOZ_CAN_RUN_SCRIPT`
or `MOZ_NON_OWNING_REF` from `mfbt/Attributes.h`) are not run by `mach static-analysis`. They run
during compilation when the mozconfig has `ac_add_options --enable-clang-plugin` (add
`--enable-clang-plugin-alpha` for experimental checks), and fail the build like compiler
errors. It requires building with clang. Most CI builds enable it, so a local build
with it reproduces those failures.
Writing new checks is covered in `docs/code-quality/static-analysis/writing-new/`.

## In CI

To get the same results as the review bot without submitting to Phabricator, push the
task to try: `./mach try fuzzy --query 'source-test-clang-tidy'`. The task analyzes
only the changed files and uploads `public/code-review/clang-tidy.json`.
