(pgo)=

# Profile Guided Optimization

{abbr}`PGO (Profile Guided Optimization)` is the process of adding
probes to a compiled binary, running said binary, then using the
run-time information to *recompile* the binary to make it faster.

On this page, *profile data* is that run-time information: the execution
counts that the instrumented binary writes to `.profraw` files, merged into a
`.profdata` file. It is unrelated to a Firefox user profile and to a profile
recorded by the Firefox Profiler.

## How PGO Builds Work

The supported interface for invoking a PGO build is to add `MOZ_PGO=1` to
configure flags and then build. e.g. in your mozconfig:

```
ac_add_options MOZ_PGO=1
```

Then:

```
$ ./mach build
```

This is roughly equivalent to:

```
#. Perform a build with *--enable-profile-generate* in $topobjdir/instrumented
#. Perform a run of the instrumented binaries with build/pgo/profileserver.py
#. Perform a build with *--enable-profile-use* in $topobjdir
```

## PGO in CI

In CI, the three steps are separate tasks:

```{mermaid}
flowchart LR
    instr["instrumented-build-*<br/>--enable-profile-generate"]
    profile["generate-profile-*<br/>training run"]
    final["builds with use-pgo<br/>--enable-profile-use"]
    instr -- "instrumented binary" --> profile
    profile -- "merged.profdata" --> final
```

1. `instrumented-build-*` builds Firefox with instrumentation.
2. `generate-profile-*` runs {searchfox}`build/pgo/profileserver.py` on that
   build, with a temporary user profile whose prefs come from the
   `profileserver` entry of {searchfox}`testing/profiles/profiles.json`. It
   serves {searchfox}`build/pgo/index.html` locally, which loads a
   fixed corpus:
   - {searchfox}`layout and form pages <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#211>`
   - {searchfox}`SunSpider <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#222>`
   - {searchfox}`Talos singletons <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#249>`
   - {searchfox}`Speedometer <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#299>`
   - {searchfox}`Web Audio <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#313>`
   - {searchfox}`image decoding <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#318>`
   - {searchfox}`JetStream 3 <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#332>`, from the
     {searchfox}`pgo-extended-corpus <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:taskcluster/kinds/fetch/benchmarks.yml#54>`
     fetch

   The task fails if the training run doesn't finish or reports an error, if
   Firefox crashes, or if the log contains `LLVM Profile Error`. Each process
   writes a `.profraw` file, and `llvm-profdata merge` combines them into
   `merged.profdata`.
3. Every build task with `use-pgo` rebuilds Firefox with profile data. With
   `use-pgo: true`, it uses the data of the `generate-profile-*` task with the
   same name. Otherwise, the value names the task whose data it uses, so
   several builds share the same data: the devedition, `*-reproduced` and
   Android `*-shippable-lite` builds, and `linux64-aarch64-shippable`, which
   uses the x86_64 data of `linux64-shippable`.

### Android

The Android `generate-profile-*` tasks run
{searchfox}`testing/mozharness/scripts/android_emulator_pgo.py` instead of
`profileserver.py`. It installs the instrumented GeckoView test runner in an
Android emulator, starts it through Marionette with the same `profileserver`
prefs, and loads `build/pgo/index.html?android=true` from a server on the host.

With `android=true`, `index.html` trains on a smaller corpus:

- {searchfox}`layout and form pages <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#211>`: run
- {searchfox}`SunSpider <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#222>`: run
- Talos singletons: skipped
- {searchfox}`Speedometer <firefox-main/rev/04739ed73236cc66af22c18efbf8451012af2241:build/pgo/index.html#299>`: run
- Web Audio: skipped
- image decoding: skipped
- JetStream 3: skipped, even though the tasks fetch `pgo-extended-corpus`

The emulator depends on the architecture:

- `android-x86_64-*`: an x86_64 emulator on a Linux worker with KVM.
- `android-aarch64-*`: an arm64 emulator on a macOS arm64 worker.
- `android-arm-*`: an x86 emulator, which runs the ARM build through
  translation. It is too slow for the benchmarks to finish, so
  `pgo_slow_emulator` in its mozharness config adds `slowEmulator=true` to
  the query. The two Speedometer benchmarks then run for a fixed 6 minutes,
  and not finishing is no longer a training error.

The task uploads a screen recording of the training run, `pgo-training.mp4`,
or `pgo-training-partial.mp4` if ADB timed out. On the ARM emulator, which
runs Android 11, `screenrecord` stops after 3 minutes, so the recording only
covers the start of the training run.

### sccache and PGO

- The instrumented build uses sccache only outside release branches, such as
  on try and autoland (`use-sccache` is keyed by release level in
  `taskcluster/kinds/instrumented-build/kind.yml`). On release branches,
  nothing proves that a cached object came from a trusted build. A tampered
  object could make the training run write malformed profile data, which
  would then need a bug in clang to change the final build (bug 1583368).
- The builds that use profile data never use sccache: `use_profile_data` in
  `taskcluster/gecko_taskgraph/transforms/build.py` rejects `use-sccache` on
  them. The profile data changes on every push, and it is part of the cache
  key, so the cache would only miss.

## Context-sensitive PGO

Regular PGO instruments the code before inlining, so the counts of an inlined
function are those of all its callers together. Context-sensitive PGO adds a
second instrumentation, after inlining: the counts are then those of each copy
of the function, in the context it was inlined into. The final build optimizes
with both profiles, merged into a single `.profdata` file. Unlike BOLT, which
only handles ELF binaries, it also works on Windows and macOS.

### Configure options

`--enable-cs-profile-generate` instruments the build for context-sensitive PGO,
instead of `--enable-profile-generate`. It requires clang, and needs the profile
of the regular instrumented build in `--with-pgo-profile-path`:

```
ac_add_options --enable-cs-profile-generate
ac_add_options --with-pgo-profile-path=/path/to/merged.profdata
```

The final build then uses the merged profile with `--enable-profile-use`, as
with regular PGO.

### With LTO

With LTO, thin or full, the context-sensitive instrumentation happens at link
time, so set the same `MOZ_LTO` as the final build: the instrumentation then
sees the code the final build optimizes. `rustc` doesn't support
context-sensitive PGO, but with cross-language LTO, Rust code gets the
instrumentation at link time like C++ code.

### Context-sensitive PGO in CI

The `win64-shippable` and `macosx64-aarch64-shippable` builds add two tasks to
the three PGO steps. In the diagram, each frame is a task, and the boxes are the
steps it runs.

```{mermaid}
:caption: The context-sensitive profile is collected on top of the regular one, and the builds that set use-cs-pgo use the merged profile.

---
config:
  flowchart:
    wrappingWidth: 400
---
%% wrappingWidth works around https://github.com/mermaid-js/mermaid/issues/5785,
%% which makes Firefox drop labels containing long words.
flowchart TD
    subgraph instr["instrumented-build-*"]
        build1["Build<br/><i>--enable-profile-generate</i>"]
    end
    subgraph gen["generate-profile-*"]
        train1["profileserver.py<br/><i>PGO training corpus</i>"]
        merge1["llvm-profdata merge"]
    end
    subgraph csinstr["cs-instrumented-build-*"]
        build2["Build<br/><i>--enable-cs-profile-generate, LTO</i>"]
    end
    subgraph csgen["generate-cs-profile-*"]
        train2["profileserver.py<br/><i>PGO training corpus</i>"]
        merge2["llvm-profdata merge<br/><i>with the regular profile</i>"]
    end
    subgraph final["builds with use-cs-pgo"]
        build3["Build<br/><i>--enable-profile-use, LTO</i>"]
    end
    subgraph other["other builds with use-pgo"]
        build4["Build<br/><i>--enable-profile-use</i>"]
    end
    build1 -- "1: instrumented build" --> train1
    train1 -- "2: .profraw files" --> merge1
    merge1 -- "3: merged.profdata" --> build2
    build2 -- "4: instrumented build" --> train2
    train2 -- "5: .profraw files" --> merge2
    merge1 -- "6: merged.profdata" --> merge2
    merge2 -- "7: merged.profdata, with context-sensitive records" --> build3
    merge1 -- "merged.profdata" --> build4
    classDef step fill:#dbeafe,stroke:#1e40af,color:#1a1a1a
    class build1,train1,merge1,build2,train2,merge2,build3,build4 step
```

1. `instrumented-build-*` builds Firefox with the regular instrumentation, as
   in [PGO in CI](/build/buildsystem/pgo.md#pgo-in-ci).
2. `generate-profile-*` runs the training corpus on it.
3. It merges the `.profraw` files into `merged.profdata`, which
   `cs-instrumented-build-*` fetches and passes to
   `--with-pgo-profile-path`. Its mozconfig, the `cs-profile-generate`
   variant, otherwise starts from the `nightly` one, so that the code matches
   the final build as closely as possible. It still defines
   `MOZ_PROFILE_GENERATE`, which the sandbox needs to let child processes
   write their profile data.
4. `generate-cs-profile-*` runs the same training corpus, through
   {searchfox}`build/pgo/profileserver.py`, on that build.
5. Each process writes a `.profraw` file with the context-sensitive counts.
6. With `MOZ_CS_PGO` set, `profileserver.py` merges them with the profile of
   `generate-profile-*`. Its Perfherder results get a `cs` extra option, to
   keep them apart from those of `generate-profile-*`.
7. The builds that set `use-cs-pgo` use that profile. These are the shippable
   builds and their reproduced copies, which check that they are
   reproducible. The devedition builds have different code, which the
   context-sensitive records wouldn't match, so they keep the regular profile
   like the other builds with `use-pgo`.
