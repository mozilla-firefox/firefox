# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Reports on the comparison of the two builds of a detect mode run."""

import json
from pathlib import Path

from logger.logger import RaptorLogger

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
            rows.append((
                name,
                _format_number(comparison["base_median"]),
                _format_number(comparison["new_median"]),
                _format_number(comparison["delta_percentage"], "+.2f", "%"),
                _format_number(comparison["pvalue"], ".4f"),
                _format_number(comparison["cliffs_delta"], "+.2f"),
                f"{comparison['base_count']}/{comparison['new_count']} "
                f"{comparison['compared']}",
                comparison["direction"],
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
