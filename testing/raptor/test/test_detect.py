import json
import sys
from pathlib import Path
from unittest import mock

import mozunit
import pytest

# need this so the raptor unit tests can find raptor/raptor classes
here = Path(__file__).absolute().parent
raptor_dir = str(here.parent / "raptor")
sys.path.insert(0, raptor_dir)

import detect
from cmdline import DETECT_MODES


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
    # Each of the 8 browser cycles starts with a slow replicate.
    base = perfherder_data([
        subtest("per-cycle", [50 + cycle for cycle in range(8)]),
        subtest("in-cycle", [90, 10, 11] * 8),
        subtest("uneven", [90, 10, 11] * 8 + [10]),
    ])
    new = perfherder_data([
        subtest("per-cycle", [60 + cycle for cycle in range(8)]),
        subtest("in-cycle", [95, 12, 13] * 8),
        subtest("uneven", [95, 12, 13] * 8 + [12]),
    ])

    comparisons = by_name(
        detect.DetectMode().compare(
            base, new, detector=FakeDetector(), browser_cycles={"speedometer3": 8}
        )
    )

    assert comparisons["in-cycle"]["compared"] == detect.BROWSER_CYCLES
    assert comparisons["in-cycle"]["base"] == [11] * 8
    assert comparisons["in-cycle"]["new"] == [13] * 8
    assert comparisons["per-cycle"]["compared"] == detect.BROWSER_CYCLES
    assert comparisons["per-cycle"]["base"] == [50 + cycle for cycle in range(8)]
    # These can't be split evenly into the browser cycles.
    assert comparisons["uneven"]["compared"] == detect.REPLICATES
    assert comparisons["uneven"]["base_count"] == 25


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
    base_replicates = [
        100 + cycle % 3 + offset for cycle in range(20) for offset in spread
    ]
    base = perfherder_data([subtest("slower", base_replicates)])
    new = perfherder_data([subtest("slower", [value + 4 for value in base_replicates])])

    without_cycles = by_name(detect.DetectMode().compare(base, new))
    with_cycles = by_name(
        detect.DetectMode().compare(base, new, browser_cycles={"speedometer3": 20})
    )

    assert without_cycles["slower"]["direction"] == "no change"
    assert with_cycles["slower"]["direction"] == "regression"
    assert with_cycles["slower"]["base_count"] == 20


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
    ])
    new = perfherder_data([
        subtest("slower", [150] * 8),
        subtest("slowest", [200] * 8),
        subtest("faster", [50] * 8),
        subtest("same", [100] * 8),
    ])
    comparisons = detect.DetectMode().compare(base, new, detector=FakeDetector())

    assert detect.DetectMode().find_failures(comparisons, min_regressions) == expected


def test_detect_modes_are_the_ones_of_the_cmdline():
    assert set(detect.MODES) == set(DETECT_MODES)


def test_sequence_mode_runs_the_new_build_first():
    runs = []
    detect.SequenceMode().run({}, ["cmd"], lambda *run: runs.append(run))
    assert runs == [(detect.NEW_BUILD, ["cmd"]), (detect.BASE_BUILD, ["cmd"])]


if __name__ == "__main__":
    mozunit.main()
