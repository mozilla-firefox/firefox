import os
import sys
from argparse import Namespace
from unittest import mock

import mozunit
import pytest

here = os.path.abspath(os.path.dirname(__file__))
raptor_dir = os.path.join(os.path.dirname(here), "raptor")
support_dir = os.path.join(os.path.dirname(here), "browsertime", "support-scripts")
sys.path.insert(0, raptor_dir)
sys.path.insert(0, support_dir)

from browsertime_pageload import PageloadSupport
from results import MissingResultsError


@pytest.fixture(autouse=True)
def quiet_logger():
    """Raptor's logger isn't initialized in unit tests."""
    with mock.patch("logger.logger.RaptorLogger.info"):
        with mock.patch("logger.logger.RaptorLogger.warning"):
            yield


def _support(app="firefox", perfstats=True, chimera=False):
    support = PageloadSupport()
    support.setup_test(
        {
            "measure": ["fcp", "loadtime", "largestContentfulPaint"],
            "perfstats": perfstats,
        },
        Namespace(
            app=app,
            chimera=chimera,
            browsertime_visualmetrics=False,
            extra_summary_methods=[],
            power_test=False,
        ),
    )
    return support


def _cycle(fcp=100, loadtime=200, lcp=300):
    timings = {"loadEventEnd": loadtime, "paintTiming": {}}
    if fcp:
        timings["paintTiming"]["first-contentful-paint"] = fcp
    if lcp:
        timings["largestContentfulPaint"] = {"renderTime": lcp}
    return {"timings": timings}


def _raw_result(cycles, power=False):
    return {
        "browserScripts": cycles,
        "statistics": {"timings": {}},
        "geckoPerfStats": [{"MajorGC": i} for i in range(len(cycles))],
        "android": {"power": [{"powerUsage": 1000000}] * len(cycles)} if power else {},
        "info": {"url": "https://example.com"},
    }


def _handle(support, cycles, last_result=True, raw_results=None, power=False):
    bt_result = {"measurements": {}, "statistics": {}}
    support.handle_result(
        bt_result,
        _raw_result(cycles, power=power),
        last_result=last_result,
        raw_results=raw_results,
    )
    return bt_result["measurements"]


def _handle_run(support, results):
    raw_results = [_raw_result(cycles) for cycles in results]
    return [
        _handle(
            support,
            cycles,
            last_result=i == len(results) - 1,
            raw_results=raw_results,
        )
        for i, cycles in enumerate(results)
    ]


def test_all_cycles_kept():
    measurements = _handle(_support(), [_cycle(), _cycle(loadtime=210)])
    assert measurements["loadtime"] == [200, 210]
    assert measurements["largestContentfulPaint"] == [300, 300]
    assert measurements["perfstat-MajorGC"] == [0, 1]


def test_cycle_missing_lcp_dropped_from_every_metric():
    measurements = _handle(
        _support(),
        [_cycle(loadtime=200), _cycle(loadtime=210, lcp=None), _cycle(loadtime=220)],
    )
    assert measurements["loadtime"] == [200, 220]
    assert measurements["largestContentfulPaint"] == [300, 300]
    assert measurements["perfstat-MajorGC"] == [0, 2]


def test_more_than_one_skipped_cycle_fails():
    with pytest.raises(MissingResultsError):
        _handle(_support(), [_cycle(), _cycle(lcp=None), _cycle(lcp=None)])


def test_skipped_cycles_counted_across_results():
    support = _support()
    _handle(support, [_cycle(lcp=None)], last_result=False)
    _handle(support, [_cycle()], last_result=False)
    with pytest.raises(MissingResultsError):
        _handle(support, [_cycle(lcp=None)])


def test_all_cycles_skipped_fails():
    with pytest.raises(MissingResultsError):
        _handle(_support(), [_cycle(lcp=None)])


def test_firefox_missing_fcp_is_skipped():
    measurements = _handle(_support(), [_cycle(), _cycle(fcp=None), _cycle()])
    assert measurements["fcp"] == [100, 100]
    assert measurements["loadtime"] == [200, 200]


def test_non_firefox_without_fcp_keeps_cycles():
    measurements = _handle(_support(app="chrome"), [_cycle(fcp=None), _cycle(fcp=None)])
    assert "fcp" not in measurements
    assert measurements["loadtime"] == [200, 200]


def test_non_firefox_warm_cycle_missing_fcp_is_skipped():
    with pytest.raises(MissingResultsError):
        _handle_run(
            _support(app="chrome"),
            [[_cycle()], [_cycle(fcp=None)], [_cycle(fcp=None)]],
        )


def test_non_firefox_warm_cycle_missing_fcp_dropped_from_every_metric():
    measurements = _handle_run(
        _support(app="chrome"),
        [[_cycle(fcp=None)], [_cycle()], [_cycle()]],
    )
    assert measurements[0] == {}
    assert measurements[1]["fcp"] == [100]
    assert measurements[1]["loadtime"] == [200]


def test_chimera_counts_cold_and_warm_load_as_one_cycle():
    support = _support(chimera=True)
    cold = [_cycle(), _cycle(lcp=None), _cycle()]
    warm = [_cycle(), _cycle(lcp=None), _cycle()]
    cold_measurements, warm_measurements = _handle_run(support, [cold, warm])
    assert cold_measurements["loadtime"] == [200, 200]
    assert warm_measurements["loadtime"] == [200, 200]


def test_chimera_cold_and_warm_misses_in_different_cycles_fail():
    support = _support(chimera=True)
    cold = [_cycle(), _cycle(lcp=None), _cycle()]
    warm = [_cycle(), _cycle(), _cycle(lcp=None)]
    with pytest.raises(MissingResultsError):
        _handle_run(support, [cold, warm])


def test_chimera_cold_and_warm_results_stay_separate():
    support = _support(chimera=True)
    cold = [_cycle(loadtime=100), _cycle(loadtime=110)]
    warm = [_cycle(loadtime=50), _cycle(loadtime=60)]
    cold_measurements, warm_measurements = _handle_run(support, [cold, warm])
    assert cold_measurements["loadtime"] == [100, 110]
    assert warm_measurements["loadtime"] == [50, 60]


def test_power_dropped_with_skipped_cycle():
    measurements = _handle(
        _support(), [_cycle(), _cycle(lcp=None), _cycle()], power=True
    )
    assert measurements["powerUsage"] == [1.0, 1.0]


def test_result_with_all_cycles_skipped_adds_no_power():
    support = _support()
    measurements = _handle(support, [_cycle(lcp=None)], last_result=False, power=True)
    assert "powerUsage" not in measurements


def test_visual_metrics_dropped_with_skipped_cycle():
    support = _support()
    support.browsertime_visualmetrics = True
    support.measure.append("SpeedIndex")
    raw_result = _raw_result([_cycle(), _cycle(lcp=None), _cycle()])
    raw_result["visualMetrics"] = [{"SpeedIndex": 10 + i} for i in range(3)]
    raw_result["statistics"]["visualMetrics"] = {"SpeedIndex": {"median": 11}}
    bt_result = {"measurements": {}, "statistics": {}}
    support.handle_result(bt_result, raw_result, last_result=True)
    assert bt_result["measurements"]["SpeedIndex"] == [10, 12]


if __name__ == "__main__":
    mozunit.main()
