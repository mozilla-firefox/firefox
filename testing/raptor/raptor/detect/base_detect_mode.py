# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""The base of the detect modes: how the two builds are run, and compared."""

import math
import statistics
import threading

from logger.logger import RaptorLogger

LOG = RaptorLogger(component="raptor-detect")

DETECT_BASE_DIR = "detect-base"
DETECTOR_NAME = "mwu"

COMPARED = "compared"
VALUE_ONLY = "value-only"
SKIPPED = "skipped"
NO_CHANGE = "no change"
INCONCLUSIVE = "inconclusive"

REPLICATES = "replicates"
BROWSER_CYCLES = "browser cycles"

# The detector can't report a change from fewer samples than this, whatever
# the difference between them is.
MIN_SAMPLES = 8

# How many browser cycles the tests that restart the browser run at least on
# each build in a detect mode (includes warm up cycles).
DETECT_BROWSER_CYCLES = 25

# How many warm up cycles to do for the test.
DETECT_WARMUP_CYCLES = 5

# How many measurements of a test have to regress for the run to fail. A test
# sets another number with `detect_min_regressions` in its manifest.
DETECT_MIN_REGRESSIONS = 1

# Globally ignored metrics due to high false positive rates.
DETECT_IGNORED_MEASUREMENTS = ("cpuTime",)

NEW_BUILD = "new"
BASE_BUILD = "base"


class DetectError(Exception):
    pass


def _import_mozdetect():
    """Imports mozdetect from a thread of its own.

    Something that it depends on holds on to the stack it's first imported
    from. Importing it from where it's needed would keep the Raptor object on
    that stack alive until the interpreter shuts down, which is too late for
    its profile to be cleaned up.

    :return str: Why it could not be imported, empty if it was.
    """
    failures = []

    def _import():
        try:
            import mozdetect  # noqa: F401
        except Exception as e:
            # What it depends on can fail to load with more than ImportError.
            failures.append(f"{type(e).__name__}: {e}")

    thread = threading.Thread(target=_import, name="detect-mozdetect-import")
    thread.start()
    thread.join()
    return failures[0] if failures else ""


def get_detector():
    """Returns the mozdetect detector used to compare the two builds."""
    failure = _import_mozdetect()
    if failure:
        raise DetectError(
            "mozdetect is required by the detect modes, but it could not be imported "
            f"({failure}). Run again with --clean to rebuild the Raptor virtualenv "
            "with it."
        )
    from mozdetect import get_detectors

    return get_detectors("ci")[DETECTOR_NAME]()


def _finite(value):
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, dict):
        return {key: _finite(val) for key, val in value.items()}
    if isinstance(value, (list, tuple)):
        return [_finite(val) for val in value]
    return value


def _suite_key(suite):
    return (suite["name"], tuple(sorted(suite.get("extraOptions", []))))


class DetectMode:
    """How a test is run on the builds of a detect mode, and how their results
    are compared.

    A mode is picked with --detect-mode by its `name`, which has to be one of
    the DETECT_MODES of cmdline.py. It's used once it's added to the MODES of
    detect_mode.py.
    """

    name = None

    def run(self, test, cmd, run_build):
        """Runs a test on the builds.

        :param dict test: The test to run.
        :param list cmd: The browsertime command that runs the test on the
            build being tested.
        :param run_build: Called with NEW_BUILD, or BASE_BUILD, and the
            command of the build being tested to use. Runs that command on
            the build. Raises if the test fails on it.
        """
        raise NotImplementedError()

    def compare(self, base_data, new_data, detector=None, browser_cycles=None):
        """Compares the results of the two builds of a detect mode run.

        :param dict base_data: The perfherder data of the base build.
        :param dict new_data: The perfherder data of the new build.
        :param detector: The mozdetect detector to compare the replicates with.
        :param dict browser_cycles: The number of browser cycles that each suite ran.

        :return list: A comparison for each of the suites, and subtests of the
            two builds that could be compared.
        """
        if detector is None:
            detector = get_detector()

        base_suites = {
            _suite_key(suite): suite for suite in base_data.get("suites", [])
        }
        suites = [
            (base_suites.pop(_suite_key(new_suite), None), new_suite)
            for new_suite in new_data.get("suites", [])
        ]
        # What is left is what the new build stopped producing.
        suites.extend((base_suite, None) for base_suite in base_suites.values())
        comparisons = []

        for base_suite, new_suite in suites:
            suite = base_suite if new_suite is None else new_suite
            measurements = [(None, base_suite, new_suite)]
            if base_suite is not None and new_suite is not None:
                base_subtests = {
                    subtest["name"]: subtest
                    for subtest in base_suite.get("subtests", [])
                }
                for new_subtest in new_suite.get("subtests", []):
                    measurements.append((
                        new_subtest["name"],
                        base_subtests.pop(new_subtest["name"], None),
                        new_subtest,
                    ))
                # The same goes for the subtests that are left.
                measurements.extend(
                    (name, base_subtest, None)
                    for name, base_subtest in base_subtests.items()
                )

            for subtest_name, base, new in measurements:
                measurement = base if new is None else new
                lower_is_better = measurement.get(
                    "lowerIsBetter", suite.get("lowerIsBetter", True)
                )
                try:
                    comparison = self._compare_measurement(
                        detector,
                        base,
                        new,
                        lower_is_better,
                        browser_cycles=(browser_cycles or {}).get(suite["name"]),
                    )
                except Exception as e:
                    comparison = {
                        "status": SKIPPED,
                        "reason": f"{type(e).__name__}: {e}",
                    }
                if comparison is None:
                    continue
                comparisons.append({
                    "suite": suite["name"],
                    "subtest": subtest_name,
                    "extraOptions": suite.get("extraOptions", []),
                    "unit": measurement.get("unit", suite.get("unit")),
                    "lowerIsBetter": lower_is_better,
                    **comparison,
                })

        return comparisons

    def _compare_measurement(
        self, detector, base, new, lower_is_better, browser_cycles=None
    ):
        """Compares a measurement of the base build against the one of the new build.

        :param detector: The mozdetect detector to compare the replicates with.
        :param dict base: The suite, or subtest of the base build. None if the base
            build didn't produce it.
        :param dict new: The suite, or subtest of the new build. None if the new
            build didn't produce it.
        :param bool lower_is_better: Whether a drop in the measurement is an improvement.
        :param int browser_cycles: How many browser cycles the replicates come from.

        :return dict: The outcome of the comparison, None if there is nothing in
            the measurement to compare.
        """
        if base is None:
            return {"status": SKIPPED, "reason": "missing from the base results"}
        if new is None:
            return {"status": SKIPPED, "reason": "missing from the new results"}

        base_replicates = base.get("replicates") or []
        new_replicates = new.get("replicates") or []
        if base_replicates and new_replicates:
            compared = BROWSER_CYCLES
            groups = [
                self._summarize_browser_cycles(replicates, browser_cycles)
                for replicates in (base_replicates, new_replicates)
            ]
            if None in groups:
                compared = REPLICATES
                groups = [base_replicates, new_replicates]

            comparison = detector.detect_changes(
                groups=groups, lower_is_better=lower_is_better
            )
            if comparison is not None:
                if comparison.changed:
                    detector.describe_distributions(comparison, groups=groups)
                result = {
                    "status": COMPARED,
                    "compared": compared,
                    **_finite(comparison.as_dict()),
                }
                # Without enough samples the detector can't report a change, so
                # not finding one says nothing about the builds.
                if (
                    result["direction"] == NO_CHANGE
                    and min(len(group) for group in groups) < MIN_SAMPLES
                ):
                    result["direction"] = INCONCLUSIVE
                if not result.get("base_median"):
                    result["delta_percentage"] = None
                return result

        base_value, new_value = base.get("value"), new.get("value")
        if base_value is None or new_value is None:
            if "replicates" in new or "replicates" in base:
                return {"status": SKIPPED, "reason": "missing replicates"}
            return None

        # A single value from each build can't be tested, but the size of the
        # difference between them is still worth showing.
        return _finite({
            "status": VALUE_ONLY,
            "base_value": base_value,
            "new_value": new_value,
            "delta_percentage": (
                (new_value - base_value) / base_value * 100 if base_value else None
            ),
        })

    def _summarize_browser_cycles(self, replicates, browser_cycles):
        """Returns the median of the replicates of each browser cycle, without
        the warm-up ones.

        The replicates of a browser cycle come from the same browser session, so
        they are not independent samples of a build: they spread far more than the
        cycles do from each other, and what sets a session apart from another
        would be taken for a difference between the builds. The browser cycles are
        what gets compared when a test has more than one. That holds with fewer
        than MIN_SAMPLES of them too: the comparison is then inconclusive, the
        replicates are not compared in their place.

        :param list replicates: The replicates, in the order they were measured.
        :param int browser_cycles: How many browser cycles the replicates come from.

        :return list: The medians, or None if the replicates can't be split evenly
            into several browser cycles.
        """
        if not browser_cycles or browser_cycles < 2 or len(replicates) % browser_cycles:
            return None
        size = len(replicates) // browser_cycles
        warmup = max(0, min(DETECT_WARMUP_CYCLES, browser_cycles - MIN_SAMPLES))
        return [
            statistics.median(replicates[start : start + size])
            for start in range(warmup * size, len(replicates), size)
        ]

    def find_failures(self, comparisons, min_regressions=None):
        """Returns the suites that regressed enough for the run to fail. The
        regressions that are expected changes don't count.

        :param list comparisons: The comparisons of the two builds.
        :param dict min_regressions: How many measurements of a suite have to
            regress for it to fail, for the suites that set it.

        :return dict: The measurements that regressed, for each of those suites.
        """
        regressions = {}
        for comparison in comparisons:
            if (
                comparison["status"] == COMPARED
                and comparison["direction"] == "regression"
                and comparison["subtest"] not in DETECT_IGNORED_MEASUREMENTS
                and not comparison.get("expected_change")
            ):
                regressions.setdefault(comparison["suite"], []).append(
                    comparison["subtest"] or comparison["suite"]
                )

        failures = {}
        for suite, names in regressions.items():
            needed = (min_regressions or {}).get(suite, DETECT_MIN_REGRESSIONS)
            LOG.info(
                f"{suite} regressed in {len(names)} measurement(s), "
                f"the run fails from {needed}: {', '.join(names)}"
            )
            if len(names) >= needed:
                failures[suite] = names
        return failures
