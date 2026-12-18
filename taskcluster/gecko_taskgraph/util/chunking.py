# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


"""Utility functions to handle test chunking."""

import functools
import logging
import os
import re
import traceback
from abc import ABCMeta, abstractmethod

from manifestparser import TestManifest
from manifestparser.filters import chunk_by_runtime, tags
from mozinfo.platforminfo import PlatformInfo
from moztest.resolve import TEST_SUITES, TestManifestLoader, TestResolver
from requests.exceptions import RetryError
from taskgraph.util import json
from taskgraph.util.taskcluster import get_artifact_from_index
from taskgraph.util.yaml import load_yaml

from gecko_taskgraph import TEST_CONFIGS
from gecko_taskgraph.util.bugbug import (
    SUPPORTED_PROJECTS,
    BugbugTimeoutException,
    get_confidence_threshold,
    get_push_schedules,
    get_selection_parameters,
    is_try_auto,
)

logger = logging.getLogger(__name__)
here = os.path.abspath(os.path.dirname(__file__))

_CHUNK_SUFFIX_RE = re.compile(r"-\d+$")
resolver = TestResolver.from_environment(cwd=here, loader_cls=TestManifestLoader)

VARIANTS_YML = os.path.join(TEST_CONFIGS, "variants.yml")
TEST_VARIANTS = {}
if os.path.exists(VARIANTS_YML):
    TEST_VARIANTS = load_yaml(VARIANTS_YML)

# Maps each wpt subsuite to the test-path prefixes it owns. A test is bound to
# a subsuite when its path starts with one of these prefixes. For example, the
# "webrtc" entry covers webrtc, webrtc-stats, webrtc-encoded-transform, etc. A
# task is identified as belonging to a subsuite when the subsuite name is a
# substring of the task name. Tests under one of these prefixes that lack the
# matching subsuite tag are excluded from all CI jobs, which is an error the
# wpt-subsuite-tagging linter should catch. On that subject:
# ******** THIS MUST STAY IN SYNC with WPT_SUBSUITES in
# tools/lint/wpt-subsuite-tagging/__init__.py.
WPT_SUBSUITES = {
    "canvas": ["html/canvas"],
    "webgpu": ["webgpu"],
    "webcodecs": [
        "webcodecs",
        "media-source/mse-for-webcodecs",
    ],
    "eme": ["encrypted-media"],
    "webrtc": ["webrtc"],
}


def get_test_tags(config, env):
    tags = json.loads(
        config.params["try_task_config"].get("env", {}).get("MOZHARNESS_TEST_TAG", "[]")
    )
    tags.extend(env.get("MOZHARNESS_TEST_TAG", []))
    return list(set(tags))


def guess_mozinfo_from_task(task, repo="", app_version="", test_tags=[]):
    """Attempt to build a mozinfo dict from a task definition.

    This won't be perfect and many values used in the manifests will be missing. But
    it should cover most of the major ones and be "good enough" for chunking in the
    taskgraph.

    Args:
        task (dict): A task definition.

    Returns:
        A dict that can be used as a mozinfo replacement.
    """
    setting = task["test-setting"]
    runtime_keys = setting["runtime"].keys()

    platform_info = PlatformInfo(setting)

    info = {
        "debug": platform_info.debug,
        "bits": platform_info.bits,
        "asan": setting["build"].get("asan", False),
        "tsan": setting["build"].get("tsan", False),
        "ccov": setting["build"].get("ccov", False),
        "mingwclang": setting["build"].get("mingwclang", False),
        "nightly_build": "a1"
        in app_version,  # https://searchfox.org/firefox-main/source/build/moz.configure/init.configure#1101
        "release_or_beta": "a" not in app_version,
        "repo": repo,
    }
    # the following are used to evaluate reftest skip-if
    info["webrtc"] = not info["mingwclang"]
    info["opt"] = (
        not info["debug"] and not info["asan"] and not info["tsan"] and not info["ccov"]
    )
    info["os"] = platform_info.os

    # crashreporter is disabled for asan / tsan builds
    if info["asan"] or info["tsan"]:
        info["crashreporter"] = False
    else:
        info["crashreporter"] = True

    info["appname"] = "fennec" if info["os"] == "android" else "firefox"
    info["buildapp"] = "browser"
    info["sync"] = info["appname"] == "firefox"

    # TODO processor being deprecated by arch, remove once finished.
    info["processor"] = info["arch"] = platform_info.arch

    # guess toolkit
    if info["os"] == "android":
        info["toolkit"] = "android"
    elif info["os"] == "win":
        info["toolkit"] = "windows"
    elif info["os"] == "mac":
        info["toolkit"] = "cocoa"
    else:
        info["toolkit"] = "gtk"
        info["display"] = platform_info.display or "x11"

    info["os_version"] = platform_info.os_version

    for variant in TEST_VARIANTS:
        tag = TEST_VARIANTS[variant].get("mozinfo", "")
        if tag == "":
            continue

        value = variant in runtime_keys

        if variant == "1proc":
            value = not value
        elif "fission" in variant:
            value = any(
                "1proc" not in key or "no-fission" not in key for key in runtime_keys
            )
            if "no-fission" not in variant:
                value = not value
        elif tag == "xorigin":
            value = any("xorigin" in key for key in runtime_keys)

        info[tag] = value

    # wpt has canvas, webgpu, and webrtc as tags, lets find those
    if "web-platform-tests" in task["test-name"]:
        for tag in WPT_SUBSUITES.keys():
            if tag in task["test-name"]:
                info[tag] = True
            else:
                info[tag] = False

    # NOTE: as we are using an array here, frozenset() cannot work with a 'list'
    # this is cast to a string
    info["tag"] = json.dumps(test_tags)

    info["automation"] = True
    return info


def _strip_job_name(job_name):
    # Implicit parts of job names that are always present for certain
    # platforms but not included in the suite name by the task graph.
    # Strip these (along with chunk numbers) from job names before matching.

    name = _CHUNK_SUFFIX_RE.sub("", job_name)
    return name.replace("-geckoview-", "-")


@functools.cache
def _load_manifest_runtimes_data():
    index_route = "gecko.v2.mozilla-central.latest.source.test-info-manifest-timings"
    return get_artifact_from_index(index_route, "public/manifests-runtimes.json")


@functools.cache
def _stripped_job_name_map():
    job_names = _load_manifest_runtimes_data().get("jobNames", [])
    result = {}
    for j in job_names:
        result.setdefault(_strip_job_name(j), []).append(j)
    return result


@functools.cache
def _manifest_runtimes_by_job_name():
    data = _load_manifest_runtimes_data()
    job_names = data.get("jobNames", [])
    by_job = {}
    for manifest_name, info in data.get("manifests", {}).items():
        for jidx, runtimes in zip(info["jobs"], info["runtimes"]):
            by_job.setdefault(job_names[jidx], []).append((manifest_name, runtimes))
    return by_job


@functools.cache
def get_runtimes(platform, suite_name):
    if not suite_name or not platform:
        raise TypeError("suite_name and platform cannot be empty.")

    manifest_runtimes = {}

    # Helper to insert -shippable before suffixes like -qr, -lite
    def add_shippable(platform_str):
        if "/opt" not in platform_str or "-shippable" in platform_str:
            return None

        parts = platform_str.rsplit("/", 1)  # ["windows10-64-2009-qr", "opt"]
        platform_part = parts[0]

        # Move suffixes after -shippable
        suffixes_to_move = ["-qr", "-lite"]
        base = platform_part
        suffix = ""
        for s in suffixes_to_move:
            if platform_part.endswith(s):
                base = platform_part[: -len(s)]
                suffix = s
                break

        return f"{base}-shippable{suffix}/{parts[1]}"

    # Build platform candidates to try (exact match first, then fallbacks)
    platform_candidates = [platform]

    # Fallback 1: Add -shippable for /opt builds
    shippable = add_shippable(platform)
    if shippable:
        platform_candidates.append(shippable)

    # Fallback 2: Remove -devedition (devedition jobs may not run on mozilla-central)
    if "-devedition" in platform:
        without_devedition = platform.replace("-devedition", "")
        platform_candidates.append(without_devedition)
        shippable = add_shippable(without_devedition)
        if shippable:
            platform_candidates.append(shippable)

    # Fallback 3: Remove -enterprise (enterprise jobs run the same tests)
    if "-enterprise" in platform:
        without_enterprise = platform.replace("-enterprise", "")
        platform_candidates.append(without_enterprise)
        shippable = add_shippable(without_enterprise)
        if shippable:
            platform_candidates.append(shippable)
    matched_jobs = []
    used_platform = None

    # Try each platform candidate until we find jobs
    for candidate in platform_candidates:
        expected = f"test-{candidate}-{suite_name}"
        matching = _stripped_job_name_map().get(expected, [])
        if matching:
            matched_jobs = matching
            used_platform = candidate
            break

    if not matched_jobs:
        logger.warning(
            f"get_runtimes({platform}, {suite_name}): No jobs found. Tried candidates: {platform_candidates}"
        )
        return {}

    by_job = _manifest_runtimes_by_job_name()
    per_manifest = {}
    for job_name in matched_jobs:
        for manifest_name, runtimes in by_job.get(job_name, ()):
            per_manifest.setdefault(manifest_name, []).extend(runtimes)

    for manifest_name, all_runtimes in per_manifest.items():
        all_runtimes.sort()
        mid = len(all_runtimes) // 2
        if len(all_runtimes) % 2 == 0:
            median = (all_runtimes[mid - 1] + all_runtimes[mid]) / 2
        else:
            median = all_runtimes[mid]
        # Convert from milliseconds to seconds
        manifest_runtimes[manifest_name] = median / 1000

    # Log if we used a fallback
    if used_platform != platform:
        logger.debug(
            f"get_runtimes({platform}, {suite_name}): Using fallback platform {used_platform}, matched {len(matched_jobs)} jobs, found {len(manifest_runtimes)} manifests"
        )
    elif len(manifest_runtimes) == 0:
        logger.warning(
            f"get_runtimes({platform}, {suite_name}): Matched {len(matched_jobs)} jobs but found 0 manifests"
        )

    return manifest_runtimes


@functools.cache
def _included_runtimes(platform, suite_name):
    """Map each ".toml" manifest to the runtimes of the "<manifest>:<included>"
    keys of `get_runtimes(platform, suite_name)`, in iteration order."""
    included = {}
    for key, value in get_runtimes(platform, suite_name).items():
        pos = key.find(":")
        while pos != -1:
            parent = key[:pos]
            if parent.endswith(".toml"):
                included.setdefault(parent, []).append(value)
            pos = key.find(":", pos + 1)
    return included


def resolve_manifest_runtimes(platform, suite_name, manifests):
    """Match manifests to their runtimes, aggregating included sub-manifests.

    Runtime data keys can be either "manifest.toml" for direct matches or
    "manifest.toml:included.toml" for included sub-manifests. This function
    aggregates both into a single runtime per parent manifest.

    Args:
        platform (str): Platform used to find runtime info.
        suite_name (str): Suite used to find runtime info.
        manifests (iterable): Manifest paths to look up.

    Returns:
        A dict mapping manifest paths to their total runtime in seconds.
        Manifests with no runtime data are omitted.
    """
    all_runtimes = get_runtimes(platform, suite_name)
    included_runtimes = _included_runtimes(platform, suite_name)
    runtimes = {}
    for manifest in manifests:
        total_runtime = 0
        found = False

        if manifest in all_runtimes:
            total_runtime += all_runtimes[manifest]
            found = True

        if manifest in included_runtimes:
            for value in included_runtimes[manifest]:
                total_runtime += value
            found = True

        if found:
            runtimes[manifest] = total_runtime

    return runtimes


def chunk_manifests(suite, platform, chunks, manifests):
    """Run the chunking algorithm.

    Args:
        platform (str): Platform used to find runtime info.
        chunks (int): Number of chunks to split manifests into.
        manifests(list): Manifests to chunk.

    Returns:
        A list of length `chunks` where each item contains a list of manifests
        that run in that chunk.
    """
    runtimes = resolve_manifest_runtimes(platform, suite, manifests)

    # Log if some manifests are missing runtime data
    manifests_without_data = [m for m in manifests if m not in runtimes]
    if manifests_without_data and len(runtimes) > 0:
        missing_list = ", ".join(manifests_without_data[:5])
        if len(manifests_without_data) > 5:
            missing_list += f" ... and {len(manifests_without_data) - 5} more"
        logger.warning(
            f"chunk_manifests({suite}, {platform}): Missing runtime data for {len(manifests_without_data)}/{len(manifests)} manifests: {missing_list}"
        )

    # Separate manifests with 0 runtime from those with real data.
    # When we fall back to a similar platform's data, some manifests may
    # not exist in that fallback configuration and end up with 0ms.
    # Spread them evenly across chunks to limit the damage when they
    # actually take significant time.
    zero_runtime_manifests = sorted(m for m in manifests if runtimes.get(m, 0) == 0)
    nonzero_manifests = [m for m in manifests if runtimes.get(m, 0) != 0]

    cbr = chunk_by_runtime(None, chunks, runtimes)
    chunked = [c for _, c in cbr.get_chunked_manifests(nonzero_manifests)]

    for i, m in enumerate(zero_runtime_manifests):
        chunked[i % chunks].append(m)

    return chunked


# Exclude suites that don't support --tag to prevent manifests from
# being optimized out, which would result in no jobs being triggered.
# Note there's a similar list in desktop_unittest.py in
# DesktopUnittest's _query_abs_base_cmd method. The lists should be
# kept in sync.
SUITES_WITHOUT_TAG = {
    "crashtest",
    "crashtest-qr",
    "jsreftest",
    "reftest",
    "reftest-qr",
}


def get_active_tests(suite, tests, mozinfo):
    """Return the tests among `tests` that aren't skipped (by their manifest
    annotations or the test tags) in the configuration described by `mozinfo`,
    a dict returned by `guess_mozinfo_from_task`."""
    filters = []
    mozinfo_tags = json.loads(mozinfo.get("tag", "[]"))
    if suite not in SUITES_WITHOUT_TAG and mozinfo_tags:
        filters.extend([tags([x]) for x in mozinfo_tags])

    m = TestManifest()
    m.tests = tests
    return m.active_tests(disabled=False, exists=False, filters=filters, **mozinfo)


class BaseManifestLoader(metaclass=ABCMeta):
    def __init__(self, params):
        self.params = params

    @abstractmethod
    def get_manifests(self, flavor, subsuite, mozinfo):
        """Compute which manifests should run for the given flavor, subsuite and mozinfo.

        This function returns skipped manifests separately so that more balanced
        chunks can be achieved by only considering "active" manifests in the
        chunking algorithm.

        Args:
            flavor (str): The suite to run. Values are defined by the 'build_flavor' key
                in `moztest.resolve.TEST_SUITES`.
            subsuite (str): The subsuite to run or 'undefined' to denote no subsuite.
            mozinfo (frozenset): Set of data in the form of (<key>, <value>) used
                                 for filtering.

        Returns:
            A tuple of two manifest lists. The first is the set of active manifests (will
            run at least one test. The second is a list of skipped manifests (all tests are
            skipped).
        """


class DefaultLoader(BaseManifestLoader):
    """Load manifests using metadata from the TestResolver."""

    @functools.cache
    def get_tests(self, suite):
        suite_definition = TEST_SUITES[suite]
        return list(
            resolver.resolve_tests(
                flavor=suite_definition["build_flavor"],
                subsuite=suite_definition.get("kwargs", {}).get(
                    "subsuite", "undefined"
                ),
            )
        )

    @functools.cache
    def _get_all_manifests(self, suite):
        return frozenset(
            chunk_by_runtime.get_manifest(t) for t in self.get_tests(suite)
        )

    @functools.cache
    def _get_wpt_manifests(self, suite, subsuite, mozinfo_tags):
        manifests = set()

        # Subsuites only partition the (very large) testharness suite. The
        # reftest/crashtest/wdspec/print-reftest suites are not split, so
        # they keep every manifest; excluding subsuite paths here would drop
        # e.g. canvas reftests and webgpu crashtests from every job, since
        # the subsuite jobs only run testharness (see bug 2017833). Subsuites
        # whose tests can't run in these jobs (e.g. webgpu CTS reftests, which
        # need the webgpu job's --timeout-multiplier) are excluded at runtime
        # via --exclude-tag in kind.yml instead.
        if suite != "web-platform-tests":
            for t in self.get_tests(suite):
                if mozinfo_tags and not any(
                    x in t.get("tags", []) for x in mozinfo_tags
                ):
                    continue
                manifests.add(t["manifest"])
            return manifests

        if subsuite:
            prefixes = tuple(
                prefix
                for path in WPT_SUBSUITES[subsuite]
                for prefix in ("/" + path, "/_mozilla/" + path)
            )
        else:
            prefixes = tuple(
                prefix
                for paths in WPT_SUBSUITES.values()
                for path in paths
                for prefix in ("/" + path, "/_mozilla/" + path)
            )

        for t in self.get_tests(suite):
            if mozinfo_tags and not any(x in t.get("tags", []) for x in mozinfo_tags):
                continue

            manifest = t["manifest"]
            if manifest.startswith(prefixes) == bool(subsuite):
                manifests.add(manifest)
        return manifests

    @functools.cache
    def get_manifests(self, suite, frozen_mozinfo):
        mozinfo = dict(frozen_mozinfo)

        mozinfo_tags = json.loads(mozinfo.get("tag", "[]"))

        if "web-platform-tests" in suite:
            subsuite = None
            if suite == "web-platform-tests":
                subsuite = next(
                    (x for x in WPT_SUBSUITES.keys() if mozinfo.get(x)), None
                )
            manifests = self._get_wpt_manifests(suite, subsuite, tuple(mozinfo_tags))
            return {
                "active": list(manifests),
                "skipped": [],
                "other_dirs": {},
            }

        # No need to check suites like gtest, as all suites in compiled.yml
        # have test-manifest-loader set to null, meaning this function is never
        # called.
        assert suite not in ["gtest", "cppunittest", "jittest"]

        active_tests = get_active_tests(suite, self.get_tests(suite), mozinfo)

        active_manifests = {chunk_by_runtime.get_manifest(t) for t in active_tests}

        skipped_manifests = self._get_all_manifests(suite) - active_manifests
        return {
            "active": list(active_manifests),
            "skipped": list(skipped_manifests),
            "other_dirs": {},
        }


class BugbugLoader(DefaultLoader):
    """Load manifests using metadata from the TestResolver, and then
    filter them based on a query to bugbug, like the bugbug strategies selecting
    manifests do."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.timedout = False

    @functools.cache
    def get_manifests(self, suite, mozinfo):
        manifests = super().get_manifests(suite, mozinfo)

        # Don't prune any manifests if we're on a backstop push, bugbug doesn't
        # support the project or there was a timeout.
        if (
            self.params["backstop"]
            or self.params["project"] not in SUPPORTED_PROJECTS
            or self.timedout
        ):
            return manifests

        confidence_threshold, num_pushes = get_selection_parameters(self.params)
        try:
            data = get_push_schedules(self.params, num_pushes)
        except (BugbugTimeoutException, RetryError) as e:
            if is_try_auto(self.params):
                raise BugbugTimeoutException(
                    "`mach try auto` requires bugbug, which failed to select the "
                    "tests to run. Try again later, or use another selector."
                ) from e
            traceback.print_exc()
            logger.warning(
                "Failed to get the bugbug results, loading all test manifests."
            )
            self.timedout = True
            return self.get_manifests(suite, mozinfo)

        threshold = get_confidence_threshold(data, "groups", confidence_threshold)
        bugbug_manifests = {
            m for m, c in data.get("groups", {}).items() if c >= threshold
        }

        manifests["active"] = list(set(manifests["active"]) & bugbug_manifests)
        manifests["skipped"] = list(set(manifests["skipped"]) & bugbug_manifests)
        return manifests


manifest_loaders = {
    "bugbug": BugbugLoader,
    "default": DefaultLoader,
}

_loader_cache = {}


def get_manifest_loader(name, params):
    # Ensure we never create more than one instance of the same loader type for
    # performance reasons.
    if name in _loader_cache:
        return _loader_cache[name]

    loader = manifest_loaders[name](dict(params))
    _loader_cache[name] = loader
    return loader
