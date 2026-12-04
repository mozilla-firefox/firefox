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
