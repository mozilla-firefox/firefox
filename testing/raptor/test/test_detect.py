import datetime
import json
import sys
import threading
from argparse import ArgumentParser, Namespace
from pathlib import Path
from unittest import mock

import mozunit
import pytest
import yaml

# need this so the raptor unit tests can find raptor/raptor classes
here = Path(__file__).absolute().parent
raptor_dir = str(here.parent / "raptor")
sys.path.insert(0, raptor_dir)

import detect
from cmdline import DETECT_MODES, create_parser, verify_options
from perftest import Perftest
from results import BrowsertimeResultsHandler


class FakeComparison:
    def __init__(self, base, new, lower_is_better):
        self.base = base
        self.new = new
        self.lower_is_better = lower_is_better
        self.described = False
        # Stands in for the size of the change.
        self.changed = abs(sum(new) - sum(base)) / max(sum(base), 1) >= 0.4

    def as_dict(self):
        direction = "no change"
        if self.changed:
            is_lower = sum(self.new) < sum(self.base)
            is_better = is_lower == self.lower_is_better
            direction = "improvement" if is_better else "regression"
        return {
            "base": list(self.base),
            "new": list(self.new),
            "base_count": len(self.base),
            "new_count": len(self.new),
            "base_median": float(self.base[0]),
            "new_median": float(self.new[0]),
            "delta_percentage": float("nan"),
            "pvalue": 0.5,
            "cliffs_delta": None,
            "direction": direction,
            "described": self.described,
        }


class FakeDetector:
    def detect_changes(self, groups=None, lower_is_better=True):
        return FakeComparison(groups[0], groups[1], lower_is_better)

    def describe_distributions(self, comparison, groups=None):
        comparison.described = True
        return comparison


def perfherder_data(subtests, **suite):
    return {
        "framework": {"name": "browsertime"},
        "suites": [
            {
                "name": "speedometer3",
                "extraOptions": ["fission", "detect-sequence", "webrender"],
                "lowerIsBetter": False,
                "unit": "score",
                "subtests": subtests,
                **suite,
            }
        ],
    }


def subtest(name, replicates, **kwargs):
    return {
        "name": name,
        "replicates": replicates,
        "lowerIsBetter": True,
        "unit": "ms",
        **kwargs,
    }


def by_name(comparisons):
    return {comparison["subtest"]: comparison for comparison in comparisons}


def test_compare_matches_subtests():
    base = perfherder_data(
        [subtest("same", [1, 2, 3]), subtest("slower", [1, 2, 3])], value=10
    )
    new = perfherder_data(
        [
            subtest("slower", [4, 5, 6]),
            subtest("same", [1, 2, 3]),
            subtest("only-in-new", [1, 2, 3]),
            subtest("higher-is-better", [4, 5, 6], lowerIsBetter=False),
            subtest("no-replicates", []),
        ],
        value=12,
    )
    base["suites"][0]["subtests"].append(subtest("higher-is-better", [1, 2, 3]))
    base["suites"][0]["subtests"].append(subtest("no-replicates", [1]))
    base["suites"][0]["subtests"].append(subtest("only-in-base", [1, 2, 3]))

    comparisons = by_name(
        detect.DetectMode().compare(base, new, detector=FakeDetector())
    )

    assert comparisons["same"]["status"] == detect.COMPARED
    assert comparisons["same"]["direction"] == detect.INCONCLUSIVE
    assert not comparisons["same"]["described"]

    assert comparisons["slower"]["direction"] == "regression"
    assert comparisons["slower"]["described"]
    assert comparisons["slower"]["suite"] == "speedometer3"
    assert comparisons["slower"]["unit"] == "ms"
    # Values that can't be written as JSON are dropped.
    assert comparisons["slower"]["delta_percentage"] is None

    assert comparisons["higher-is-better"]["direction"] == "improvement"
    assert comparisons["higher-is-better"]["lowerIsBetter"] is False

    assert comparisons["only-in-new"]["status"] == detect.SKIPPED
    assert comparisons["only-in-new"]["reason"] == "missing from the base results"
    # What the new build stopped producing is reported too.
    assert comparisons["only-in-base"]["status"] == detect.SKIPPED
    assert comparisons["only-in-base"]["reason"] == "missing from the new results"
    assert comparisons["only-in-base"]["unit"] == "ms"
    assert comparisons["no-replicates"]["status"] == detect.SKIPPED

    # The suite only has a single value from each build.
    assert comparisons[None]["status"] == detect.VALUE_ONLY
    assert comparisons[None]["delta_percentage"] == pytest.approx(20)
    assert comparisons[None]["unit"] == "score"

    assert detect.summarize(comparisons.values()) == {
        "regression": 1,
        "improvement": 1,
        detect.NO_CHANGE: 0,
        detect.INCONCLUSIVE: 1,
        detect.VALUE_ONLY: 1,
        detect.SKIPPED: 3,
    }


def test_compare_summarizes_browser_cycles():
    warmup = detect.DETECT_WARMUP_CYCLES
    cycles = warmup + 8
    # Each of the browser cycles starts with a slow replicate, and the warm-up
    # ones are slower than the 8 that follow them.
    base = perfherder_data([
        subtest("per-cycle", [50 + cycle for cycle in range(cycles)]),
        subtest("in-cycle", [99, 30, 31] * warmup + [90, 10, 11] * 8),
        subtest("uneven", [90, 10, 11] * cycles + [10]),
    ])
    new = perfherder_data([
        subtest("per-cycle", [60 + cycle for cycle in range(cycles)]),
        subtest("in-cycle", [99, 32, 33] * warmup + [95, 12, 13] * 8),
        subtest("uneven", [95, 12, 13] * cycles + [12]),
    ])

    comparisons = by_name(
        detect.DetectMode().compare(
            base, new, detector=FakeDetector(), browser_cycles={"speedometer3": cycles}
        )
    )

    assert comparisons["in-cycle"]["compared"] == detect.BROWSER_CYCLES
    assert comparisons["in-cycle"]["base"] == [11] * 8
    assert comparisons["in-cycle"]["new"] == [13] * 8
    assert comparisons["per-cycle"]["compared"] == detect.BROWSER_CYCLES
    assert comparisons["per-cycle"]["base"] == [
        50 + cycle for cycle in range(warmup, cycles)
    ]
    # These can't be split evenly into the browser cycles.
    assert comparisons["uneven"]["compared"] == detect.REPLICATES
    assert comparisons["uneven"]["base_count"] == 3 * cycles + 1


@pytest.mark.parametrize(
    "cycles, compared",
    [(4, 4), (8, 8), (12, 8), (13, 8), (14, 9), (25, 20), (40, 35)],
)
def test_compare_leaves_enough_browser_cycles_after_the_warmup(cycles, compared):
    base = perfherder_data([subtest("per-cycle", list(range(cycles)))])
    new = perfherder_data([subtest("per-cycle", list(range(cycles)))])

    comparisons = by_name(
        detect.DetectMode().compare(
            base, new, detector=FakeDetector(), browser_cycles={"speedometer3": cycles}
        )
    )

    assert comparisons["per-cycle"]["base"] == list(range(cycles))[-compared:]
    assert comparisons["per-cycle"]["new_count"] == compared


@pytest.mark.parametrize("browser_cycles", [None, {}, {"speedometer3": 1}])
def test_compare_replicates_without_browser_cycles(browser_cycles):
    base = perfherder_data([subtest("in-cycle", [90, 10, 11] * 4)])
    new = perfherder_data([subtest("in-cycle", [95, 12, 13] * 4)])

    comparisons = by_name(
        detect.DetectMode().compare(
            base, new, detector=FakeDetector(), browser_cycles=browser_cycles
        )
    )

    assert comparisons["in-cycle"]["compared"] == detect.REPLICATES
    assert comparisons["in-cycle"]["base"] == [90, 10, 11] * 4


def test_compare_browser_cycles_with_mozdetect():
    pytest.importorskip("mozdetect")

    # A 4% change, in replicates that spread by much more than that within
    # each of the browser cycles.
    spread = [30, -8, 4, -6, 9, -3, 7, -9, 2, -5]
    cycles = detect.DETECT_BROWSER_CYCLES
    base_replicates = [
        100 + cycle % 3 + offset for cycle in range(cycles) for offset in spread
    ]
    base = perfherder_data([subtest("slower", base_replicates)])
    new = perfherder_data([subtest("slower", [value + 4 for value in base_replicates])])

    without_cycles = by_name(detect.DetectMode().compare(base, new))
    with_cycles = by_name(
        detect.DetectMode().compare(base, new, browser_cycles={"speedometer3": cycles})
    )

    assert without_cycles["slower"]["direction"] == "no change"
    assert with_cycles["slower"]["direction"] == "regression"
    assert with_cycles["slower"]["base_count"] == cycles - detect.DETECT_WARMUP_CYCLES


def test_compare_only_matches_suites_with_same_options():
    base = perfherder_data([subtest("fcp", [1, 2, 3])])
    new = perfherder_data([subtest("fcp", [4, 5, 6])])
    new["suites"][0]["extraOptions"] = [
        "fission",
        "detect-sequence",
        "webrender",
        "warm",
    ]

    comparisons = detect.DetectMode().compare(base, new, detector=FakeDetector())

    assert [comparison["status"] for comparison in comparisons] == [detect.SKIPPED] * 2
    assert [comparison["reason"] for comparison in comparisons] == [
        "missing from the base results",
        "missing from the new results",
    ]
    assert [comparison["subtest"] for comparison in comparisons] == [None, None]


def test_compare_with_mozdetect():
    pytest.importorskip("mozdetect")

    base_replicates = [100 + (i % 5) for i in range(20)]
    base = perfherder_data([
        subtest("regressed", base_replicates),
        subtest("unchanged", base_replicates),
        subtest("improved", base_replicates, lowerIsBetter=False),
    ])
    new = perfherder_data([
        subtest("regressed", [value + 20 for value in base_replicates]),
        subtest("unchanged", list(reversed(base_replicates))),
        subtest(
            "improved",
            [value + 20 for value in base_replicates],
            lowerIsBetter=False,
        ),
    ])

    comparisons = by_name(detect.DetectMode().compare(base, new))

    assert comparisons["regressed"]["direction"] == "regression"
    assert comparisons["regressed"]["delta_percentage"] > 0
    assert comparisons["regressed"]["median_diff_ci"] is not None
    assert comparisons["unchanged"]["direction"] == "no change"
    assert comparisons["improved"]["direction"] == "improvement"
    json.dumps(list(comparisons.values()), allow_nan=False)


def test_compare_is_inconclusive_without_enough_samples():
    base = perfherder_data([
        subtest("few-cycles", [90, 10, 11] * 4),
        subtest("few-replicates", [10] * 7),
        subtest("few-but-changed", [10] * 7),
        subtest("enough", [10] * 9),
    ])
    new = perfherder_data([
        subtest("few-cycles", [95, 12, 13] * 4),
        subtest("few-replicates", [11] * 7),
        subtest("few-but-changed", [20] * 7),
        subtest("enough", [11] * 9),
    ])

    comparisons = by_name(
        detect.DetectMode().compare(
            base, new, detector=FakeDetector(), browser_cycles={"speedometer3": 4}
        )
    )

    # The cycles are compared even when there are too few of them to tell.
    assert comparisons["few-cycles"]["compared"] == detect.BROWSER_CYCLES
    assert comparisons["few-cycles"]["base"] == [11] * 4
    assert comparisons["few-cycles"]["direction"] == detect.INCONCLUSIVE
    assert comparisons["few-replicates"]["direction"] == detect.INCONCLUSIVE
    assert comparisons["few-but-changed"]["direction"] == "regression"
    assert comparisons["enough"]["direction"] == detect.NO_CHANGE
    assert detect.summarize(comparisons.values())[detect.INCONCLUSIVE] == 2


def test_compare_has_no_delta_from_a_base_of_zero():
    class ZeroDelta(FakeComparison):
        def as_dict(self):
            return {**super().as_dict(), "delta_percentage": 0.0}

    class Detector(FakeDetector):
        def detect_changes(self, groups=None, lower_is_better=True):
            return ZeroDelta(groups[0], groups[1], lower_is_better)

    base = perfherder_data([subtest("zero", [0] * 8), subtest("fcp", [10] * 8)])
    new = perfherder_data([subtest("zero", [5] * 8), subtest("fcp", [20] * 8)])

    comparisons = by_name(detect.DetectMode().compare(base, new, detector=Detector()))

    assert comparisons["zero"]["direction"] == "regression"
    assert comparisons["zero"]["delta_percentage"] is None
    assert comparisons["fcp"]["delta_percentage"] == 0.0


def test_compare_drops_values_that_are_not_finite_from_lists():
    class Interval(FakeComparison):
        def as_dict(self):
            return {
                **super().as_dict(),
                "median_diff_ci": (float("nan"), 1.5),
                "bounds": [float("inf"), {"low": float("-inf")}],
            }

    class Detector(FakeDetector):
        def detect_changes(self, groups=None, lower_is_better=True):
            return Interval(groups[0], groups[1], lower_is_better)

    base = perfherder_data([subtest("fcp", [10] * 8)])
    new = perfherder_data([subtest("fcp", [20] * 8)])

    comparisons = by_name(detect.DetectMode().compare(base, new, detector=Detector()))

    assert comparisons["fcp"]["median_diff_ci"] == [None, 1.5]
    assert comparisons["fcp"]["bounds"] == [None, {"low": None}]
    json.dumps(list(comparisons.values()), allow_nan=False)


def test_compare_drops_single_values_that_are_not_finite():
    base = perfherder_data([], value=float("nan"))
    new = perfherder_data([], value=12.0)

    comparisons = by_name(
        detect.DetectMode().compare(base, new, detector=FakeDetector())
    )

    assert comparisons[None]["status"] == detect.VALUE_ONLY
    assert comparisons[None]["base_value"] is None
    assert comparisons[None]["new_value"] == 12.0
    assert comparisons[None]["delta_percentage"] is None
    json.dumps(list(comparisons.values()), allow_nan=False)


def test_compare_skips_measurement_that_fails():
    class Detector(FakeDetector):
        def detect_changes(self, groups=None, **kwargs):
            if None in groups[1]:
                raise TypeError("bad replicate")
            return super().detect_changes(groups=groups, **kwargs)

    base = perfherder_data([subtest("bad", [1, 2, 3]), subtest("fcp", [1, 2, 3])])
    new = perfherder_data([subtest("bad", [1, None, 3]), subtest("fcp", [4, 5, 6])])

    comparisons = by_name(detect.DetectMode().compare(base, new, detector=Detector()))

    assert comparisons["bad"]["status"] == detect.SKIPPED
    assert comparisons["bad"]["reason"] == "TypeError: bad replicate"
    assert comparisons["fcp"]["direction"] == "regression"


def test_get_detector_without_mozdetect():
    with mock.patch.dict(sys.modules, {"mozdetect": None}):
        with pytest.raises(detect.DetectError, match="mozdetect is required"):
            detect.get_detector()


def test_get_detector_when_mozdetect_fails_to_load(tmp_path, monkeypatch):
    (tmp_path / "mozdetect").mkdir()
    (tmp_path / "mozdetect" / "__init__.py").write_text(
        'raise ValueError("numpy.dtype size changed")\n'
    )
    monkeypatch.syspath_prepend(str(tmp_path))
    monkeypatch.delitem(sys.modules, "mozdetect", raising=False)

    with pytest.raises(
        detect.DetectError, match="ValueError: numpy.dtype size changed"
    ):
        detect.get_detector()


def test_compare_and_report(tmp_path):
    base = perfherder_data([subtest("fcp", [1, 2, 3])])
    new = perfherder_data([subtest("fcp", [4, 5, 6])])

    with mock.patch(
        "detect.base_detect_mode.get_detector", return_value=FakeDetector()
    ):
        failures = detect.compare_and_report(
            base,
            new,
            str(tmp_path),
            {"binary": "base"},
            {"binary": "new"},
            detect.SequenceMode(),
        )

    with (tmp_path / detect.DETECT_COMPARISON_FILE).open() as f:
        report = json.load(f)
    assert failures == {"speedometer3": ["fcp"]}
    assert report["failures"] == failures
    assert report["base"] == {"binary": "base"}
    assert report["new"] == {"binary": "new"}
    assert report["mode"] == "sequence"
    assert report["summary"]["regression"] == 1
    assert [comparison["subtest"] for comparison in report["comparisons"]] == ["fcp"]


def test_compare_and_report_writes_the_comparison_before_logging_it(tmp_path):
    data = perfherder_data([subtest("fcp", [100] * 8)])

    with mock.patch(
        "detect.base_detect_mode.get_detector", return_value=FakeDetector()
    ), mock.patch("detect.compare.log_comparisons", side_effect=KeyError("pvalue")):
        with pytest.raises(KeyError):
            detect.compare_and_report(
                data, data, str(tmp_path), {}, {}, detect.SequenceMode()
            )

    with (tmp_path / detect.DETECT_COMPARISON_FILE).open() as f:
        assert json.load(f)["mode"] == "sequence"


def test_compare_and_report_compares_with_the_mode(tmp_path):
    class Mode(detect.DetectMode):
        name = "other"

        def compare(self, base_data, new_data, browser_cycles=None):
            return []

    data = perfherder_data([subtest("fcp", [100] * 8)])

    assert detect.compare_and_report(data, data, str(tmp_path), {}, {}, Mode()) == {}
    with (tmp_path / detect.DETECT_COMPARISON_FILE).open() as f:
        report = json.load(f)
    assert report["mode"] == "other"
    assert report["comparisons"] == []


def report_expected_changes(tmp_path, monkeypatch, expected_changes_path, project=""):
    monkeypatch.setenv("PERF_EXPECTED_CHANGES_PATH", str(expected_changes_path))
    monkeypatch.setenv("RAPTOR_TASK_PROJECT", project)
    monkeypatch.setenv(
        "RAPTOR_TASK_LABEL",
        "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-speedometer3",
    )
    base = perfherder_data([subtest("fcp", [1, 2, 3]), subtest("lcp", [1, 2, 3])])
    new = perfherder_data([subtest("fcp", [4, 5, 6]), subtest("lcp", [4, 5, 6])])
    new["application"] = {"name": "firefox"}

    with mock.patch(
        "detect.base_detect_mode.get_detector", return_value=FakeDetector()
    ):
        failures = detect.compare_and_report(
            base, new, str(tmp_path), {}, {}, detect.SequenceMode()
        )
    with (tmp_path / detect.DETECT_COMPARISON_FILE).open() as f:
        return failures, by_name(json.load(f)["comparisons"])


@pytest.mark.parametrize(
    "entry, expected",
    [
        ({}, {}),
        ({"test": "fcp"}, {"speedometer3": ["lcp"]}),
        ({"platform": "linux1804-*", "application": "firefox"}, {}),
        # The extra option of the detect mode is not one that the entries list.
        ({"extra_options": ["fission", "webrender"]}, {}),
        ({"platform": "windows11-*"}, {"speedometer3": ["fcp", "lcp"]}),
        ({"application": "chrome"}, {"speedometer3": ["fcp", "lcp"]}),
        ({"expires": datetime.date(2020, 1, 1)}, {"speedometer3": ["fcp", "lcp"]}),
    ],
)
def test_expected_changes_do_not_fail(tmp_path, monkeypatch, entry, expected):
    expected_changes_path = tmp_path / "expected_changes.yml"
    expected_changes_path.write_text(
        yaml.safe_dump([
            {
                "bug": 1234567,
                "suite": "speedometer3",
                "expires": datetime.date(2099, 1, 1),
                **entry,
            }
        ])
    )

    failures, comparisons = report_expected_changes(
        tmp_path, monkeypatch, expected_changes_path
    )

    assert failures == expected
    for name, comparison in comparisons.items():
        # The comparison still says that it's a regression.
        assert comparison["direction"] == "regression"
        if name in expected.get("speedometer3", []):
            assert "expected_change" not in comparison
        else:
            assert comparison["expected_change"] == 1234567


@pytest.mark.parametrize(
    "push_time, expected",
    [
        ({"return_value": datetime.datetime(2019, 12, 31)}, {}),
        # Without the push date, the entry is checked against today.
        ({"side_effect": ValueError("no push")}, {"speedometer3": ["fcp", "lcp"]}),
    ],
)
def test_expected_changes_expire_from_the_push_date(
    tmp_path, monkeypatch, push_time, expected
):
    expected_changes_path = tmp_path / "expected_changes.yml"
    expected_changes_path.write_text(
        "[{bug: 1234567, suite: speedometer3, expires: 2020-01-01}]"
    )
    monkeypatch.setenv("MOZ_SOURCE_CHANGESET", "abcdef")

    with mock.patch("detect.compare.PerfherderClient") as client:
        client.return_value.get_push_time.configure_mock(**push_time)
        failures, _ = report_expected_changes(
            tmp_path, monkeypatch, expected_changes_path, project="try"
        )

    assert failures == expected
    client.assert_called_once_with(repository="try")
    client.return_value.get_push_time.assert_called_once_with("abcdef")


def test_regressions_fail_when_expected_changes_cannot_be_loaded(tmp_path, monkeypatch):
    failures, comparisons = report_expected_changes(
        tmp_path, monkeypatch, tmp_path / "missing.yml"
    )

    assert failures == {"speedometer3": ["fcp", "lcp"]}
    assert "expected_change" not in comparisons["fcp"]


@pytest.mark.parametrize(
    "min_regressions, expected",
    [
        (None, {"speedometer3": ["slower", "slowest"]}),
        ({"speedometer3": 2}, {"speedometer3": ["slower", "slowest"]}),
        ({"speedometer3": 3}, {}),
        # The suites that don't set it fail from their first regression.
        ({"other": 3}, {"speedometer3": ["slower", "slowest"]}),
    ],
)
def test_find_failures(min_regressions, expected):
    base = perfherder_data([
        subtest("slower", [100] * 8),
        subtest("slowest", [100] * 8),
        subtest("faster", [100] * 8),
        subtest("same", [100] * 8),
        subtest("cpuTime", [100] * 8),
    ])
    new = perfherder_data([
        subtest("slower", [150] * 8),
        subtest("slowest", [200] * 8),
        subtest("faster", [50] * 8),
        subtest("same", [100] * 8),
        # A regression that doesn't count.
        subtest("cpuTime", [150] * 8),
    ])
    comparisons = detect.DetectMode().compare(base, new, detector=FakeDetector())

    assert detect.DetectMode().find_failures(comparisons, min_regressions) == expected


def verify_detect_options(**options):
    defaults = {
        "app": "firefox",
        "gecko_profile": False,
        "page_cycles": 1,
        "page_timeout": 60000,
        "debug": "True",
        "chimera": False,
        "browsertime_video": False,
        "browsertime_visualmetrics": False,
        "fission": True,
        "test_bytecode_cache": False,
        "webext": False,
        "extra_prefs": [],
        "benchmark_repository": None,
        "benchmark_revision": None,
        "benchmark_branch": None,
        "post_startup_delay": None,
        "power_test": False,
        "simpleperf": False,
    }
    verify_options(ArgumentParser(), Namespace(**{**defaults, **options}))


def test_detect_mode_options(tmp_path):
    binary = tmp_path / "firefox"
    binary.touch()
    base_binary = tmp_path / "base" / "firefox"
    base_binary.parent.mkdir()
    base_binary.touch()

    verify_detect_options(
        binary=str(binary), detect_mode="sequence", base_binary=str(base_binary)
    )

    for options in (
        # The mode, and the base build go together.
        {"detect_mode": "sequence", "base_binary": None},
        {"detect_mode": None, "base_binary": str(base_binary)},
        {"detect_mode": "sequence", "base_binary": str(tmp_path / "missing")},
        # The two builds can't share an install directory.
        {"detect_mode": "sequence", "base_binary": str(binary)},
        {
            "detect_mode": "sequence",
            "base_binary": str(base_binary),
            "gecko_profile": True,
        },
        {
            "detect_mode": "sequence",
            "base_binary": str(base_binary),
            "app": "chrome",
        },
    ):
        with pytest.raises(SystemExit):
            verify_detect_options(**{"binary": str(binary), **options})


def test_detect_mode_has_to_be_known():
    parser = create_parser()
    args = parser.parse_args(["--test", "speedometer3", "--detect-mode", "sequence"])
    assert args.detect_mode == "sequence"
    with pytest.raises(SystemExit):
        parser.parse_args(["--test", "speedometer3", "--detect-mode", "unknown"])


def test_detect_modes_are_the_ones_of_the_cmdline():
    assert set(detect.MODES) == set(DETECT_MODES)


def test_sequence_mode_runs_the_new_build_first():
    runs = []
    detect.SequenceMode().run({}, ["cmd"], lambda *run: runs.append(run))
    assert runs == [(detect.NEW_BUILD, ["cmd"]), (detect.BASE_BUILD, ["cmd"])]


@pytest.fixture
def detect_browsertime(ConcreteBrowsertime, browsertime_options, tmp_path, monkeypatch):
    monkeypatch.setenv("MOZ_UPLOAD_DIR", str(tmp_path))
    with mock.patch("detect.get_detector", return_value=FakeDetector()):
        return ConcreteBrowsertime(
            detect_mode="sequence",
            base_binary="path/to/base",
            **browsertime_options,
        )


def test_detect_base_command(detect_browsertime, mock_test, tmp_path):
    cmd = [
        "node",
        "browsertime.js",
        "--firefox.binaryPath",
        "path/to/new",
        "--resultDir",
        "new-results",
        "--iterations",
        "5",
    ]
    results_root = tmp_path / "browsertime-results"
    stale_results = results_root / detect.DETECT_BASE_DIR / mock_test["name"]
    stale_results.mkdir(parents=True)

    base_cmd = detect_browsertime._compose_detect_base_cmd(mock_test, cmd)

    assert base_cmd == [
        "node",
        "browsertime.js",
        "--firefox.binaryPath",
        "path/to/base",
        "--resultDir",
        str(stale_results),
        "--iterations",
        "5",
    ]
    assert cmd[3] == "path/to/new"
    assert not stale_results.exists()
    assert detect_browsertime.results_handler.result_dir_for_test(mock_test) == str(
        results_root / mock_test["name"]
    )


def test_detect_tests_are_copied_with_what_cannot_be(detect_browsertime):
    class SupportClass:
        def __init__(self):
            self.lock = threading.Lock()
            self.raw_result = [1]

    test = {"name": "speedometer3", "measure": ["fcp"], "support_class": SupportClass()}

    (base_test,) = detect_browsertime._copy_detect_tests([test])

    assert base_test["measure"] == ["fcp"]
    assert base_test["measure"] is not test["measure"]
    assert base_test["support_class"] is not test["support_class"]
    assert base_test["support_class"].raw_result == [1]
    assert base_test["support_class"].raw_result is not test["support_class"].raw_result
    assert base_test["support_class"].lock is test["support_class"].lock


@pytest.fixture
def playback_builds(detect_browsertime, tmp_path):
    new_dir = tmp_path / "new" / "firefox"
    base_dir = tmp_path / "base" / "firefox"
    (new_dir / "distribution").mkdir(parents=True)
    base_dir.mkdir(parents=True)
    detect_browsertime.config["binary"] = str(new_dir / "firefox")
    detect_browsertime.config["base_binary"] = str(base_dir / "firefox")
    return new_dir / "distribution" / "policies.json", base_dir


PLAYBACK_TEST = {"playback": "mitmproxy", "playback_pageset_manifest": "manifest"}


def test_detect_base_gets_its_own_playback(
    detect_browsertime, playback_builds, tmp_path
):
    policies, base_dir = playback_builds
    playback = mock.Mock(policies_dir=str(policies.parent), playback_mode="proxy")
    base_playback = mock.Mock(upload_dir=str(tmp_path / "upload"))

    with mock.patch("perftest.get_playback", return_value=playback):
        with mock.patch(
            "browsertime.base.get_playback", return_value=base_playback
        ) as get_base_playback:
            detect_browsertime.start_playback(dict(PLAYBACK_TEST))

    assert get_base_playback.call_args.args[0]["binary"] == str(base_dir / "firefox")
    assert detect_browsertime.config["binary"] != str(base_dir / "firefox")
    assert base_playback.upload_dir == str(tmp_path / "upload" / detect.DETECT_BASE_DIR)
    assert Path(base_playback.upload_dir).is_dir()
    base_playback.start.assert_called_once()

    with mock.patch.object(Perftest, "run_test_teardown"):
        detect_browsertime.run_test_teardown({})
    playback.stop.assert_called_once()
    base_playback.stop.assert_called_once()
    assert detect_browsertime.playback is None
    assert detect_browsertime._detect_base_playback is None


def test_detect_base_shares_direct_playback(detect_browsertime, playback_builds):
    policies, base_dir = playback_builds
    policies.write_text("certificate on")
    base_policies = base_dir / "distribution" / "policies.json"

    def stop():
        policies.write_text("certificate off")

    playback = mock.Mock(
        policies_dir=str(policies.parent), playback_mode="direct", stop=stop
    )
    with mock.patch("perftest.get_playback", return_value=playback):
        with mock.patch("browsertime.base.get_playback") as get_base_playback:
            detect_browsertime.start_playback(dict(PLAYBACK_TEST))
    get_base_playback.assert_not_called()
    assert base_policies.read_text() == "certificate on"

    with mock.patch.object(Perftest, "run_test_teardown"):
        detect_browsertime.run_test_teardown({})
    assert base_policies.read_text() == "certificate off"


def test_detect_base_playback_policies_next_to_the_binary_directory(
    detect_browsertime, tmp_path
):
    # On macOS, the binary is in Contents/MacOS and the policies in
    # Contents/Resources.
    new_dir = tmp_path / "new" / "Firefox.app" / "Contents"
    base_dir = tmp_path / "base" / "Firefox.app" / "Contents"
    detect_browsertime.config["binary"] = str(new_dir / "MacOS" / "firefox")
    detect_browsertime.config["base_binary"] = str(base_dir / "MacOS" / "firefox")
    policies_dir = new_dir / "Resources" / "distribution"
    detect_browsertime.playback = mock.Mock(policies_dir=str(policies_dir))

    assert detect_browsertime._detect_base_playback_policies() == (
        str(policies_dir / "policies.json"),
        str(base_dir / "Resources" / "distribution" / "policies.json"),
    )


def test_playback_policies_without_detect_mode(
    ConcreteBrowsertime, browsertime_options
):
    browsertime = ConcreteBrowsertime(**browsertime_options)
    assert browsertime.detect_mode is None
    browsertime.playback = mock.Mock(policies_dir="path/to/policies")
    assert browsertime._detect_base_playback_policies() is None


def test_detect_results_are_tagged(detect_browsertime, tmp_path):
    assert "detect-sequence" in detect_browsertime.results_handler.build_extra_options()

    handler = BrowsertimeResultsHandler(
        {"app": "firefox"}, root_results_dir=str(tmp_path / "other-results")
    )
    assert "detect-sequence" not in handler.build_extra_options()


def process_detect_results(browsertime, tests, base_output):
    base_handler = mock.Mock()
    base_handler.summarize.return_value = (base_output, [])
    browsertime.results_handler.detect_base_handler = mock.Mock(
        return_value=base_handler
    )
    with mock.patch.object(Perftest, "process_results", return_value=True):
        with mock.patch(
            "detect.base_detect_mode.get_detector", return_value=FakeDetector()
        ):
            return browsertime.process_results(tests), base_handler


def test_detect_results_are_compared(detect_browsertime, mock_test, tmp_path):
    detect_browsertime.results_handler.summarized_results = perfherder_data([
        subtest("fcp", [4, 5, 6])
    ])
    base_output = mock.Mock(
        summarized_results=perfherder_data([subtest("fcp", [1, 2, 3])])
    )
    tests = [mock_test]

    with mock.patch(
        "detect.compare_and_report", wraps=detect.compare_and_report
    ) as report:
        success, base_handler = process_detect_results(
            detect_browsertime, tests, base_output
        )

    assert success
    assert report.call_args.kwargs["browser_cycles"] == {mock_test["name"]: 1}
    assert report.call_args.kwargs["mode"] is detect_browsertime.detect_mode
    assert report.call_args.kwargs["min_regressions"] == {}
    assert detect_browsertime.results_handler.detect_failures == {
        "speedometer3": ["fcp"]
    }
    # The base build is processed from its own copy of the tests.
    base_tests = base_handler.summarize.call_args.args[1]
    assert base_tests == tests
    assert base_tests[0] is not tests[0]
    with (tmp_path / detect.DETECT_COMPARISON_FILE).open() as f:
        assert json.load(f)["summary"]["regression"] == 1


def test_detect_results_fail_from_the_regressions_of_the_test(
    detect_browsertime, mock_test, tmp_path
):
    detect_browsertime.results_handler.summarized_results = perfherder_data([
        subtest("fcp", [4, 5, 6])
    ])
    base_output = mock.Mock(
        summarized_results=perfherder_data([subtest("fcp", [1, 2, 3])])
    )
    mock_test["name"] = "speedometer3"
    mock_test["detect_min_regressions"] = "2"

    success, _ = process_detect_results(detect_browsertime, [mock_test], base_output)

    assert success
    assert detect_browsertime.results_handler.detect_failures == {}
    with (tmp_path / detect.DETECT_COMPARISON_FILE).open() as f:
        assert json.load(f)["summary"]["regression"] == 1


def test_detect_fails_without_base_results(detect_browsertime, mock_test, tmp_path):
    detect_browsertime.results_handler.summarized_results = perfherder_data([
        subtest("fcp", [4, 5, 6])
    ])

    success, _ = process_detect_results(detect_browsertime, [mock_test], None)

    assert not success
    assert not (tmp_path / detect.DETECT_COMPARISON_FILE).exists()


@pytest.mark.parametrize(
    "env, link",
    [
        ({}, ""),
        ({"TASK_ID": "abc", "RUN_ID": "1"}, ""),
        (
            {
                "TASK_ID": "abc",
                "RUN_ID": "1",
                "TASKCLUSTER_ROOT_URL": "https://tc.example.com/",
            },
            ": https://tc.example.com/api/queue/v1/task/abc/runs/1/artifacts/"
            "public/test_info/detect-comparison.json",
        ),
    ],
)
def test_get_failure_help(monkeypatch, env, link):
    for name in ("TASK_ID", "RUN_ID", "TASKCLUSTER_ROOT_URL"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)

    lines = detect.get_failure_help().splitlines()

    assert "base build" in lines[0]
    assert any(
        line.endswith(f"in its public/test_info/detect-comparison.json artifact{link}")
        for line in lines
    )
    assert "testing/performance/common/expected_changes.yml" in lines[-1]


if __name__ == "__main__":
    mozunit.main()
