---
name: taskgraph-review
description: Use this skill when reviewing or writing patches to gecko_taskgraph or android_taskgraph transforms, taskcluster/kinds YAML or taskcluster/config.yml.
---

# Guidelines for taskgraph patches

Most taskgraph bustage comes from code that the patch does not touch: another kind that uses the same transform, a list that names every platform, a check that runs over the whole graph. For each change, search `taskcluster/` at the patch's base revision for the places that depend on it, as described below. Where a finding depends on exact behaviour, read the code named in the rule rather than relying on this summary. Upstream `taskgraph` and `mozilla-taskgraph` are pinned in `taskcluster/requirements.in` and are not in this tree.

## 1. Search beyond the changed lines

- **Shared transforms.** A transform runs on every task of every kind that lists its module. Before adding a filter or an assertion, find those kinds (search `taskcluster/kinds` for the module name) and check that each task has the fields the code reads. A field can hold a list or a `by-<attr>` mapping in some kinds; perftest `platform`, for example, can be a list.
- **Removals and renames.** When a patch removes or renames a key, attribute, symbol, treeherder group, alias, schema class, variant or platform, search for the remaining uses in `taskcluster/kinds`, `taskcluster/test_configs`, `taskcluster/config.yml`, tests and docs.
- **Keyed values.** Every value a `by-<attr>:` mapping can receive needs a branch or a `default`. When a patch removes a branch, it must also remove that value from the lists that produce it, such as a task's `variants:`.
- **New platforms.** Add a new build platform to the per-platform lists of the kinds downstream of it (`only-for-build-platforms` and `not-for-build-platforms` in signing, repackage and notarization kinds). A test platform whose suites require signed builds needs a `build-signing-label` in `taskcluster/test_configs/test-platforms.yml`.
- **Graph verifications.** When a patch adds, removes or filters tasks, read the checks in `taskcluster/gecko_taskgraph/util/verify.py` that inspect those tasks. For example, `verify_test_packaging` in `taskcluster/gecko_taskgraph/util/verify.py` fails when a non-shippable build sets `MOZ_AUTOMATION_PACKAGE_TESTS` but no test task depends on it, so dropping test tasks can break the build kind.
- **Values derived from names.** Some transforms build secrets, index routes or symbols from a task's name. `_get_secret_index` in `taskcluster/android_taskgraph/transforms/build_android_app.py` names secrets this way. A new or renamed task must match what those transforms expect.
- **Parameters.** A new parameter must agree with `get_defaults` in `taskcluster/gecko_taskgraph/parameters.py` and with `PER_PROJECT_PARAMETERS` in `taskcluster/gecko_taskgraph/decision.py`, including its value format (for example a full `refs/heads/...` ref where code expects one).
- **Release level.** Aliases keyed `by-release-level` resolve to `staging` on every project outside `RELEASE_PROJECTS` in `taskcluster/gecko_taskgraph/util/attributes.py`, including autoland. A task there that needs a production worker or a level-3 scope gets a staging worker.

## 2. Checks that fail graph generation or the docs build

Catching these in review avoids a backout.

- **Treeherder.** A group symbol needs a `treeherder.group-names` entry in `taskcluster/config.yml`; without one, `build_task` in `taskcluster/gecko_taskgraph/transforms/task.py` raises. The group and the symbol must each stay within 25 characters, including the infixes a transform adds (platform, locale, phase).
- **Documentation.** New kinds, parameters, task attributes and `run.using` values need entries in `taskcluster/docs/kinds.md`, `taskcluster/docs/parameters.md`, `taskcluster/docs/attributes.md` and `taskcluster/docs/transforms/job.md` (`verify_docs` in `taskcluster/gecko_taskgraph/util/verify.py`).
- **Docstrings.** Sphinx renders `gecko_taskgraph` docstrings, so they must be valid reStructuredText. An indented example needs a `::` or `.. code-block::` line before it, and glob text such as `**/*.json` needs double backticks.
- **Projects.** `try` must not appear in `run-on-projects` (`verify_run_known_projects` in `taskcluster/gecko_taskgraph/util/verify.py`). An empty `run-on-projects` keeps a task out of the default target tasks, but a dependent task or a target-tasks method such as release promotion can still select it.

## 3. Conventions

- **Transforms.** Transform functions `yield` their tasks. Attach a schema with `transforms.add_validate(...)` before the first `@transforms.add` function. New schemas subclass msgspec `Schema` with `kw_only=True`; do not add `LegacySchema` uses. The `Schema` default renames fields to kebab-case, so a schema whose keys keep underscores needs `rename=None`, as `GeckoParametersSchema` has.
- **Task data.** Set one key with `.setdefault()`; assigning a whole dict drops keys a kind already set. When one input yields several tasks, deep-copy each output. The graph must not depend on set order or unsorted input (`taskcluster/test/test_determinism.py`).
- **Values from parameters.** Put a `{placeholder}` in the kind YAML and fill it with `task_context` rather than building values with f-strings in Python. Prefer a `by-<attr>:` key resolved with `resolve_keyed_by` over a new branch in Python.
- **Kind YAML.** Kinds list their transforms explicitly, normally ending with `gecko_taskgraph.transforms.task`; nothing adds it for you. Field keys are kebab-case, and `taskcluster/docs/attributes.md` is authoritative for attribute names. Values shared by all tasks of a kind belong in `task-defaults`. `kind-dependencies` lists every kind whose tasks the transforms read.
- **Workers and scopes.** Use worker aliases from `workers.aliases` in `taskcluster/config.yml`, and do not add aliases that no task uses. Use `{level}` in `worker-type` and `scopes`. Give a job a top-level `secrets` list rather than writing a `secrets:get:` scope by hand. Request caches with `use-caches`; `check_run_task_caches` in `taskcluster/gecko_taskgraph/transforms/task.py` checks their names.
- **Reuse.** Before writing a new transform or helper, check `from_deps`, `task_context`, `matrix` and `chunking` from upstream, and `taskcluster/gecko_taskgraph/util/dependencies.py`, `taskcluster/gecko_taskgraph/util/chunking.py` and `taskcluster/gecko_taskgraph/util/cached_tasks.py` in this tree.
- **Variants and test configs.** Combine existing variants with `+` (for example `webrender-sw+no-fission`) rather than defining a variant that repeats another's flags. When a platform or variant changes, update the matching entries in `taskcluster/test_configs` rather than deleting them.
- **Downloads.** Fetch third-party files through a `fetch` kind (see `taskcluster/kinds/fetch/python-wheels.yml`) and depend on that task, rather than hardcoding URLs in a transform.
