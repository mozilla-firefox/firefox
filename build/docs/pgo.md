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
