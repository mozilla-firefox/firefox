# Vendoring Third Party Components

The firefox source tree vendors many third party dependencies. This document
describes both the expectations when adding vendored dependencies, and the
practical side of how to use our vendoring infrastructure.

```{toctree}
:maxdepth: 1

licensing
```

## Expectations Around Vendoring

When you vendor in new code, ownership expectations are similar to those when
you write your own code. We expect you to:

- check the suitability of the vendored code as compared to available
  alternatives;
- check licensing suitability;
- check the vendored code is maintained in its source location;
- check for auditing results where the language/vendoring system supports this;
- commit to keeping it updated (especially but not limited to security updates).

Where vendored packages are depended on by several parts of our codebase and
several teams, that responsibility is shared between those teams. In these
situations, please proactively organize between the teams to avoid "tragedy
of the commons" type situations where nobody takes responsibility for ongoing
ownership of the vendored dependency.

To ensure the vendored code stays up-to-date, consider making use of `updatebot`
(detailed below). This will allow you to review automatically created vendoring
updates, including running trypushes to verify the updates do not break things.

Otherwise, you will need to set up reminders or a push-based
notification for new releases.

For rust crates, we also run `cargo deny` in automation, which will lead to bugs
filed when/where crates are missing critical security updates. This can help
you stay on top of security issues but does not cover other updates.

## Vendoring Architecture
The build system provides a normalized way to keep track of:

1. The upstream source license, location and revision

2. (Optionally) The upstream source modification, including

   1. Mozilla-specific patches
   2. Custom update actions, such as excluding some files, moving files around
      etc.

This is done through a descriptive `moz.yaml` file added to the third
party sources, and the use of:

```sh
./mach vendor [options] ./path/to/moz.yaml
```

to interact with it.

## Template `moz.yaml` file

```{literalinclude} template.yaml
:language: text
```

## Adding a New Library

A `moz.yaml` vendors into its own directory (or its `vendor-directory`), and
`mach vendor` deletes everything there that `keep` does not list before
unpacking. Each library therefore needs a directory of its own, even when two
are built together.

Once the new manifest reproduces the tree you intend to commit:

- add it to a group's `members` in
  `taskcluster/kinds/source-test/vendor-verify.yml`; the `vendor(coverage)` job
  fails when a vendored manifest is not listed in any group;
- add the directory to `tools/rewriting/ThirdPartyPaths.txt`, the list linters
  and formatters treat as third-party code;
- declare its license for `about:license` and the SBOM, as described in
  {doc}`licensing`;
- check that re-vendoring at the pinned revision reproduces the committed tree,
  which is what the vendor-verify job does:

  ```sh
  ./mach python taskcluster/scripts/misc/verify-vendored-library.py path/to/moz.yaml
  ```

  Run it on a clean checkout: it restores the whole working tree between
  libraries.

## Common Vendoring Operations

Update to the latest upstream revision:

```sh
./mach vendor /path/to/moz.yaml
```

Check for latest revision, returning no output if it is up-to-date, and a
version identifier if it needs to be updated:

```sh
./mach vendor /path/to/moz.yaml --check-for-update
```

Vendor a specific revision:

```sh
./mach vendor /path/to/moz.yaml -r $REVISION --force
```

## Vendoring Stages

An update is an ordered list of stages, and each stage becomes one commit. Most
libraries are just upstream, so they have a single `fetch` stage and need no
`stages` key at all. Others say what follows the fetch:

```yaml
vendoring:
  stages:
    - name: fetch
    - name: patches
      patches:
        - patches/*.patch
```

A library with one stage is vendored with `./mach vendor path/to/moz.yaml`. One
with several needs `--stage`:

- `--stage all` runs every stage in order and commits after each one, with the
  stage's commit message, which you can reword afterwards. It needs a working
  directory without uncommitted changes. A stage that changes nothing isn't
  committed.
- `--stage <name>`, or `--stage <number>` counting from 1, runs just that stage,
  on top of the working directory, and doesn't commit. Later stages build on the
  earlier ones, so run them in order.

Each stage has either a list of `patches` or a list of `actions`. After each
stage, `mach vendor` registers its changes with version control and adds the
files the stage added (and removes the ones it removed) in `moz.build` files.
The first stage then records the new revision in `moz.yaml`; later stages use the
revision recorded there. The `moz.build` and `moz.yaml` edits are registered with
version control too. A later stage can put back a file an earlier one removed,
such as a source that only a local patch adds, so a removed file that can't be
taken out of its `moz.build` file (for example because it is listed in a file the
`moz.build` file includes) is only an error if it is still gone after the last
stage.

### The `fetch` stage

The `fetch` stage brings in upstream, so it must come first. It is either bare
(`- name: fetch`), or has `actions` that include exactly one `fetch` action, which
marks where upstream is fetched and unpacked. Actions before it run on the
current tree, and actions after it can use `{tmpextractdir}`, the unpacked
upstream, as well as the vendored files.

This lets patches that must be applied before code generation, or before anything
is committed, go in the fetch stage:

```yaml
  stages:
    - name: fetch
      actions:
        - action: fetch
        - action: apply-patches
          patches:
            - patches/*.patch
        - action: run-script
          script: '{yaml_dir}/generate.py'
          cwd: '{yaml_dir}'
```

Libraries that bring in upstream with their own script skip the fetch with
`skip-steps: [fetch]`, and have no `fetch` stage. Their first stage, which must be
named `import`, runs the script:

```yaml
  skip-steps: [fetch]
  stages:
    - name: import
      actions:
        - action: run-script
          script: 'import.py'
          args: ['{revision}']
          cwd: '{yaml_dir}'
```

### Patches

A stage's `patches`, and the `apply-patches` action, apply each patch with
`patch -p1` in the vendor directory (or the action's `directory`). A patch that
doesn't apply makes `mach vendor` fail with `Could not apply <patch>` and the
rejected hunks. Updatebot uses this to find patches it can rebase, so put patches
in `patches` or `apply-patches` rather than running `patch` yourself.

To apply patches among other actions, such as before regenerating files, use an
`apply-patches` action in a stage's `actions`.

### Commit messages

By default, the first stage's commit is "Update <library> to <revision>", a stage
that applies patches is "Apply mozilla <stage> patches for <library>" ("Apply
mozilla patches for <library>" for a stage named `patches`), and any other is
"Stage <stage> for <library>". A stage's `title` replaces its message.
