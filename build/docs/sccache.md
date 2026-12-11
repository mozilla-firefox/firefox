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

On GCP, `build/mozconfig.cache` also sets `SCCACHE_SKIP_CACHE_CHECK=1`. At
startup, sccache normally checks that it can write by writing a single
`.sccache_check` object to the bucket. GCS allows only about one write per
second to the same object, so when many builds start at once the check fails
with a 429 and sccache runs the whole build read-only. Every cache miss then
counts as a cache write error. Writes that really fail still show up in the
`cache_write_errors` metric.

### Reading the other region's bucket

On GCP, builds run in both `us-central1` and `us-east1`. If each region only
read its own bucket, a change would be compiled once in each of them.

So for these two regions, `build/mozconfig.cache` also sets the other region's
bucket as a fallback, with `SCCACHE_GCS_FALLBACK_BUCKET` and the credentials
of its service account in `SCCACHE_GCS_FALLBACK_CREDENTIALS_URL`. When a
compilation misses in the local bucket, sccache looks it up in the fallback
bucket, and on a hit, copies the result into the local bucket. Writes only go
to the local bucket: sccache only reads the fallback bucket, but the
credentials it gets for it can write to it.

```{mermaid}
sequenceDiagram
    participant B as Build in us-east1
    participant L as sccache-l3-us-east1
    participant F as sccache-l3-us-central1
    B->>L: lookup
    L-->>B: miss
    B->>F: lookup (read-only)
    alt hit
        F-->>B: object
        B->>L: copy object
    else miss
        F-->>B: miss
        B->>B: compile
        B->>L: write result
    end
```

The fallback bucket is always of the same level as the local one, so a try
build (level 1) never reads the level 3 caches.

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
