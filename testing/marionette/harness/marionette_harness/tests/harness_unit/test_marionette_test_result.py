# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import mozunit
import pytest
from mozlog.structuredlog import StructuredLogger

from marionette_harness import MarionetteTestResult


@pytest.fixture
def empty_marionette_testcase():
    """Testable MarionetteTestCase class"""
    from marionette_harness import MarionetteTestCase

    class EmptyTestCase(MarionetteTestCase):
        def test_nothing(self):
            pass

    return EmptyTestCase


@pytest.fixture
def empty_marionette_test(mock_marionette, empty_marionette_testcase):
    return empty_marionette_testcase(
        lambda: mock_marionette, lambda: mock_httpd, "test_nothing"
    )


@pytest.mark.parametrize("has_crashed", [True, False])
def test_crash_is_recorded_as_error(empty_marionette_test, logger, has_crashed):
    """Number of errors is incremented by stopTest iff has_crashed is true"""
    # collect results from the empty test
    result = MarionetteTestResult(
        marionette=empty_marionette_test._marionette_weakref(),
        logger=logger,
        verbosity=1,
        stream=None,
        descriptions=None,
    )
    result.startTest(empty_marionette_test)
    assert len(result.errors) == 0
    assert len(result.failures) == 0
    assert result.testsRun == 1
    assert result.shouldStop is False
    result.addSuccess(empty_marionette_test)
    result.stopTest(empty_marionette_test)
    assert result.shouldStop == has_crashed
    if has_crashed:
        assert len(result.errors) == 1
    else:
        assert len(result.errors) == 0


def passing(test):
    pass


def failing(test):
    test.fail("in test")


def skipped(test):
    test.skipTest("not here")


def interrupted(test):
    raise KeyboardInterrupt()


def make_testcase(body, failing_teardown=False):
    # Imported and subclassed here so that pytest doesn't collect them.
    from marionette_harness import MarionetteTestCase

    class Case(MarionetteTestCase):
        def test_it(self):
            body(self)

        def tearDown(self):
            super().tearDown()
            if failing_teardown:
                raise Exception("in tearDown")

    return Case


@pytest.fixture
def run_testcase(request, mock_marionette):
    """Run the test of a testcase class with a real logger, and return the
    result object and the records logged for the test."""

    def run(
        testcase,
        expected="pass",
        has_crashed=False,
        result_modifiers=(),
        result_callbacks=(),
    ):
        mock_marionette.check_for_crash.return_value = has_crashed
        records = []
        logger = StructuredLogger(request.node.name)
        logger.add_handler(records.append)
        logger.suite_start([])
        result = MarionetteTestResult(
            marionette=mock_marionette,
            logger=logger,
            verbosity=1,
            stream=None,
            descriptions=None,
            result_callbacks=list(result_callbacks),
        )
        result.result_modifiers = list(result_modifiers)
        test = testcase(lambda: mock_marionette, {}, "test_it", expected=expected)
        try:
            test.run(result)
        finally:
            logger.suite_end()
            logger.remove_handler(records.append)
            run.records = [r for r in records if not r["action"].startswith("suite")]
        return result, run.records

    return run


def test_passing_test_is_reported_once(run_testcase):
    result, records = run_testcase(make_testcase(passing))
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "PASS"
    assert result.passed == 1
    assert len(result) == 1


def test_failure_then_teardown_error_is_one_result(run_testcase):
    result, records = run_testcase(make_testcase(failing, failing_teardown=True))
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "FAIL"
    assert records[1]["expected"] == "PASS"
    assert "in test" in records[1]["message"]
    assert "in tearDown" in records[1]["message"]
    assert "in failing" in records[1]["stack"]
    assert "in tearDown" in records[1]["stack"]
    assert len(result.failures) == 1
    assert len(result) == 1


def test_teardown_error_wins_over_skip(run_testcase):
    result, records = run_testcase(make_testcase(skipped, failing_teardown=True))
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "ERROR"
    assert records[1]["message"] == "Exception: in tearDown"
    assert len(result.errors) == 1
    assert len(result.skipped) == 0


def test_expected_failure_then_teardown_error_is_known_fail(run_testcase):
    result, records = run_testcase(
        make_testcase(failing, failing_teardown=True), expected="fail"
    )
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "FAIL"
    assert "expected" not in records[1]
    assert len(result.expectedFailures) == 1
    assert len(result) == 1


def test_crash_after_passing_test_is_one_error(run_testcase):
    result, records = run_testcase(make_testcase(passing), has_crashed=True)
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "ERROR"
    assert records[1]["message"] == "The application crashed during the test"
    assert result.passed == 0
    assert len(result.errors) == 1
    assert len(result) == 1


def test_crash_gets_the_debug_info_of_the_result_callbacks(run_testcase):
    def callback(test, status):
        return {"debug": status}

    _, records = run_testcase(
        make_testcase(passing), has_crashed=True, result_callbacks=[callback]
    )
    assert records[1]["status"] == "ERROR"
    assert records[1]["extra"]["debug"] == "ERROR"


def test_test_is_reported_when_crash_check_fails(run_testcase, mock_marionette):
    mock_marionette.check_for_crash.side_effect = Exception("boom")
    with pytest.raises(Exception, match="boom"):
        run_testcase(make_testcase(passing))
    records = run_testcase.records
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "PASS"
    assert mock_marionette.test_name is None


def test_driver_has_the_test_name_until_the_test_stops(run_testcase, mock_marionette):
    names = []

    def body(test):
        names.append(mock_marionette.test_name)

    def check_for_crash():
        names.append(mock_marionette.test_name)
        return True

    mock_marionette.check_for_crash.side_effect = check_for_crash
    _, records = run_testcase(make_testcase(body))
    assert names == [records[0]["test"]] * 2
    assert mock_marionette.test_name is None


def test_interrupted_test_gets_a_test_end(run_testcase):
    with pytest.raises(KeyboardInterrupt):
        run_testcase(make_testcase(interrupted))
    records = run_testcase.records
    assert [r["action"] for r in records] == ["test_start", "test_end"]
    assert records[1]["status"] == "ERROR"
    assert records[1]["message"] == "The test ended without a result"


def raising_modifier(*args):
    raise Exception("in modifier")


@pytest.mark.parametrize(
    "body,crash_check_error,pending",
    [
        (interrupted, None, KeyboardInterrupt),
        (passing, OSError("in crash check"), OSError),
    ],
)
def test_error_reporting_a_test_does_not_replace_a_pending_exception(
    run_testcase, mock_marionette, body, crash_check_error, pending
):
    mock_marionette.check_for_crash.side_effect = crash_check_error
    with pytest.raises(pending):
        run_testcase(make_testcase(body), result_modifiers=[raising_modifier])
    errors = [r for r in run_testcase.records if r.get("level") == "ERROR"]
    assert len(errors) == 1
    assert "in modifier" in errors[0]["stack"]


def test_error_reporting_a_test_is_raised_when_nothing_else_is(run_testcase):
    with pytest.raises(Exception, match="in modifier"):
        run_testcase(make_testcase(passing), result_modifiers=[raising_modifier])


def test_stack_and_message_of_a_result_are_on_separate_lines(
    empty_marionette_test, mock_marionette, logger
):
    mock_marionette.check_for_crash.return_value = False
    result = MarionetteTestResult(
        marionette=mock_marionette,
        logger=logger,
        verbosity=1,
        stream=None,
        descriptions=None,
    )
    stack = '  File "test_it.py", line 1, in test_it'
    result.startTest(empty_marionette_test)
    result._log_test_end(
        empty_marionette_test,
        "ERROR",
        expected="PASS",
        message="Exception: boom",
        stack=stack,
    )
    result.stopTest(empty_marionette_test)
    assert result[0].output == [stack, "Exception: boom"]
    assert result[0].reason == "Exception: boom"


@pytest.mark.parametrize(
    "body,expected,name",
    [
        (passing, "pass", "PASS"),
        (failing, "pass", "UNEXPECTED-FAIL"),
        (skipped, "pass", "SKIPPED"),
        (failing, "fail", "KNOWN-FAIL"),
        (passing, "fail", "UNEXPECTED-PASS"),
    ],
)
def test_result_modifiers_get_the_result_name(run_testcase, body, expected, name):
    received = []

    def modifier(t, result_expected, result_actual, output, context):
        received.append((result_expected, result_actual))
        return result_expected, result_actual, output, context

    run_testcase(make_testcase(body), expected=expected, result_modifiers=[modifier])
    assert received == [("PASS", name)]


if __name__ == "__main__":
    mozunit.main("-p", "no:terminalreporter", "--log-tbpl=-", "--capture", "no")
