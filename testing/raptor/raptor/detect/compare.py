# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Reports on the comparison of the two builds of a detect mode run."""

import json
import os
from datetime import datetime, timezone
from pathlib import Path

from base_python_support import test_platform_from_label
from logger.logger import RaptorLogger
from mozperfcommon.detect import regression_help
from mozperfcommon.expected_changes import find_expected_change, load_expected_changes
from mozperfcommon.perfherder import PerfherderClient
from mozperfcommon.utils import get_ci_revision, signature_key

from .base_detect_mode import (
    COMPARED,
    DETECTOR_NAME,
    INCONCLUSIVE,
    NO_CHANGE,
    SKIPPED,
    VALUE_ONLY,
)

LOG = RaptorLogger(component="raptor-detect")

DETECT_COMPARISON_FILE = "detect-comparison.json"


def get_build_info(binary):
    """Returns what is known about the build that a binary comes from."""
    import mozversion

    info = {"binary": binary}
    try:
        version = mozversion.get_version(binary=binary)
    except Exception as e:
        LOG.info(f"Could not get the build information of {binary}: {e}")
        return info
    for field in ("version", "buildid", "changeset", "repository"):
        info[field] = version.get(f"application_{field}")
    return info


def summarize(comparisons):
    """Counts the outcomes of the comparisons of the two builds."""
    summary = {
        "regression": 0,
        "improvement": 0,
        NO_CHANGE: 0,
        INCONCLUSIVE: 0,
        VALUE_ONLY: 0,
        SKIPPED: 0,
    }
    for comparison in comparisons:
        if comparison["status"] == COMPARED:
            direction = comparison["direction"]
            summary[direction] = summary.get(direction, 0) + 1
        else:
            summary[comparison["status"]] += 1
    return summary


def _get_push_date():
    """Returns the date that the revision being tested was pushed on. Today
    outside of CI, or when Treeherder can't tell."""
    revision = get_ci_revision()
    project = os.environ.get("RAPTOR_TASK_PROJECT")
    if revision and project:
        try:
            client = PerfherderClient(repository=project)
            return client.get_push_time(revision).date()
        except Exception as e:
            LOG.warning(f"Failed to get the push date of {revision}, using today: {e}")
    return datetime.now(timezone.utc).date()


def mark_expected_changes(comparisons, application, mode):
    """Sets the bug of the expected change on the regressions that are listed in
    the expected changes YAML (see mozperfcommon.expected_changes), on the
    platform of the task, for a revision pushed before they expire. Those
    don't fail the run.

    :param list comparisons: The comparisons of the two builds.
    :param str application: The application that was tested.
    :param DetectMode mode: The detect mode that the builds were run with.
    """
    regressions = [
        comparison
        for comparison in comparisons
        if comparison.get("direction") == "regression"
    ]
    if not regressions:
        return
    try:
        expected_changes = load_expected_changes()
    except Exception as e:
        LOG.warning(f"Failed to load the expected changes, none are used: {e}")
        return

    platform = test_platform_from_label(os.environ.get("RAPTOR_TASK_LABEL", ""))
    push_date = _get_push_date()
    for comparison in regressions:
        # The entries list the extra options of a run without a detect mode.
        extra_options = [
            option
            for option in comparison["extraOptions"]
            if option != f"detect-{mode.name}"
        ]
        expected_change = find_expected_change(
            expected_changes,
            signature_key(
                comparison["suite"], comparison["subtest"], extra_options, application
            ),
            platform,
            push_date,
        )
        if expected_change:
            comparison["expected_change"] = expected_change["bug"]


def _get_comparison_artifact():
    """Returns the name of the comparison artifact, with its link in a task."""
    artifact = f"public/test_info/{DETECT_COMPARISON_FILE}"
    task_id = os.environ.get("TASK_ID")
    run_id = os.environ.get("RUN_ID")
    root_url = os.environ.get("TASKCLUSTER_ROOT_URL")
    if not (task_id and run_id and root_url):
        return f"{artifact} artifact"
    return (
        f"{artifact} artifact: {root_url.rstrip('/')}/api/queue/v1/task/"
        f"{task_id}/runs/{run_id}/artifacts/{artifact}"
    )


def get_failure_help():
    """Returns what a developer should do about the regressions that failed a
    detect mode run in CI."""
    return regression_help(
        "These results are significantly worse than those of the base build "
        "that was tested in the same task.",
        [
            "- Check the comparison of the two builds in the log of the task, and "
            f"in its {_get_comparison_artifact()}"
        ],
    )


def _format_number(value, fmt=".2f", suffix=""):
    if value is None:
        return "-"
    return f"{value:{fmt}}{suffix}"


def log_comparisons(comparisons):
    """Logs the comparisons of the two builds as a table."""
    rows = [
        (
            "measurement",
            "base",
            "new",
            "delta",
            "p-value",
            "cliff's delta",
            "compared (base/new)",
            "result",
        )
    ]
    for comparison in comparisons:
        name = comparison["suite"]
        if comparison["subtest"]:
            name = f"{name} {comparison['subtest']}"

        if comparison["status"] == COMPARED:
            result = comparison["direction"]
            if comparison.get("expected_change"):
                result += f" (expected, bug {comparison['expected_change']})"
            rows.append((
                name,
                _format_number(comparison["base_median"]),
                _format_number(comparison["new_median"]),
                _format_number(comparison["delta_percentage"], "+.2f", "%"),
                _format_number(comparison["pvalue"], ".4f"),
                _format_number(comparison["cliffs_delta"], "+.2f"),
                f"{comparison['base_count']}/{comparison['new_count']} "
                f"{comparison['compared']}",
                result,
            ))
        elif comparison["status"] == VALUE_ONLY:
            rows.append((
                name,
                _format_number(comparison["base_value"]),
                _format_number(comparison["new_value"]),
                _format_number(comparison["delta_percentage"], "+.2f", "%"),
                "-",
                "-",
                "-",
                "not tested (single value)",
            ))
        else:
            rows.append((
                name,
                "-",
                "-",
                "-",
                "-",
                "-",
                "-",
                f"skipped ({comparison['reason']})",
            ))

    widths = [max(len(row[i]) for row in rows) for i in range(len(rows[0]))]
    LOG.info(f"Comparison of the base and new builds (mozdetect {DETECTOR_NAME}):")
    for row in rows:
        LOG.info(
            "  ".join(
                cell.ljust(width) if i == 0 else cell.rjust(width)
                for i, (cell, width) in enumerate(zip(row, widths))
            )
        )

    LOG.info(
        "Detect summary: "
        + ", ".join(
            f"{count} {outcome}" for outcome, count in summarize(comparisons).items()
        )
    )


def compare_and_report(
    base_data,
    new_data,
    output_dir,
    base_build,
    new_build,
    mode,
    browser_cycles=None,
    min_regressions=None,
):
    """Compares the two builds of a detect mode run, and reports on the comparison.

    The comparison is written to a file in `output_dir`, and logged.

    :param dict base_data: The perfherder data of the base build.
    :param dict new_data: The perfherder data of the new build.
    :param str output_dir: The directory to write the comparison into.
    :param dict base_build: Information about the base build.
    :param dict new_build: Information about the new build.
    :param DetectMode mode: The detect mode that the builds were run with,
        it's what compares their results.
    :param dict browser_cycles: The number of browser cycles that each suite ran.
    :param dict min_regressions: How many measurements of a suite have to
        regress for the run to fail, for the suites that set it.

    :return dict: The measurements that regressed, for each of the suites that
        regressed enough for the run to fail.
    """
    comparisons = mode.compare(base_data, new_data, browser_cycles=browser_cycles)
    mark_expected_changes(
        comparisons, new_data.get("application", {}).get("name"), mode
    )
    failures = mode.find_failures(comparisons, min_regressions)

    # Written first, so that it's there when the comparison fails to be logged.
    output_path = Path(output_dir, DETECT_COMPARISON_FILE)
    with output_path.open("w") as f:
        json.dump(
            {
                "detector": DETECTOR_NAME,
                "mode": mode.name,
                "base": base_build,
                "new": new_build,
                "summary": summarize(comparisons),
                "failures": failures,
                "comparisons": comparisons,
            },
            f,
            indent=2,
            allow_nan=False,
        )

    log_comparisons(comparisons)
    if not any(comparison["status"] == COMPARED for comparison in comparisons):
        LOG.warning("None of the measurements of the two builds could be compared.")
    LOG.info(f"The comparison of the builds can be found at: {output_path}")

    return failures
