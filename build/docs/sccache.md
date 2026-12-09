(sccache)=

# sccache in automation

[sccache](https://github.com/mozilla/sccache) is a compiler cache. Firefox
builds in automation use it to cache C, C++ and Rust compilations in cloud
storage, so a compilation done by one build can be reused by the next ones.

To use sccache for local builds, see the
[sccache section of the build options](/setup/configuring_build_options.md#sccache).
To distribute compilations over several machines, see {ref}`sccache-dist`.

## Enabling sccache for a task

A task opts in with `use-sccache: true` in its definition, which most build
tasks in `taskcluster/kinds/build/` do. The task must also fetch an sccache
toolchain (`linux64-sccache`, `macosx64-sccache`, `win64-sccache`, ...).
For these tasks, the task transforms:

- set `USE_SCCACHE=1`, and `SCCACHE_GCS_PROJECT` to the GCP project of the
  buckets,
- enable the Taskcluster proxy and add the
  `assume:project:taskcluster:<trust-domain>:level-<level>-sccache-buckets`
  scope, which gives access to the buckets of the task's level,
- set `SCCACHE_IDLE_TIMEOUT=0`, so the sccache server doesn't shut down in
  the middle of a build.

Every other task gets `SCCACHE_DISABLE=1`. sccache is also disabled for
artifact builds, which don't compile anything, and on the `toolchains`
repository, where each push uses a different compiler. Builds that use
profile data can't use it either, see [sccache and PGO](pgo.md#sccache-and-pgo).

## Choosing the bucket

`build/mozconfig.cache`, included by `build/mozconfig.common`, picks the bucket
from the location of the worker, as given by `TASKCLUSTER_WORKER_LOCATION`:

- on GCP, the bucket is `sccache-l<level>-<region>`, for example
  `sccache-l3-us-central1`. sccache reads and writes it with credentials for
  the service account of the same name, fetched from the Taskcluster auth
  service through the proxy (`SCCACHE_GCS_CREDENTIALS_URL`). Because of the
  length limit on service account names, `northamerica` is shortened to `na`
  in the account name (bug 1882374).
- on AWS, the bucket is `taskcluster-level-<level>-sccache-<region>`, with
  credentials from the auth service's S3 endpoint
  (`AWS_IAM_CREDENTIALS_URL`).

Each level has its own buckets, so try pushes (level 1) can't write to the
cache used by autoland and mozilla-central (level 3). Each region also has its
own bucket.

If `USE_SCCACHE` is set but no bucket could be found, the build fails.

## Running the sccache server

`build/mozconfig.cache` sets `MOZBUILD_MANAGE_SCCACHE_DAEMON` to the sccache
binary from the fetched toolchain. `client.mk` then starts the sccache server
before the build, so it inherits the make jobserver, and stops it at the end.
The server log is uploaded as the `sccache.log` artifact.

## Statistics

`build/mozconfig.cache` sets `SCCACHE_VERBOSE_STATS`, so at the end of the
build the statistics are printed in the log between `===SCCACHE STATS===`
markers, and uploaded as the `sccache-stats.json` artifact. mozharness reports
these to Perfherder:

- the hit rate, as `sccache percent hit`, and per language as
  `sccache percent hit <lang>`,
- the cache errors, as `sccache cache_errors`, `sccache cache_read_errors` and
  `sccache cache_write_errors`,
- the requests that can't be cached, as `sccache requests_not_cacheable`.

## Updating sccache

The sccache version is the `sccache` fetch in
`taskcluster/kinds/fetch/toolchains.yml`, and the toolchains are built by the
tasks in `taskcluster/kinds/toolchain/sccache.yml`. See
{ref}`build-toolchains` and {ref}`build-toolchains-update-policy`.
