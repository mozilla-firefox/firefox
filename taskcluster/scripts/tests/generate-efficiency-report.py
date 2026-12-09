#!/usr/bin/env python3
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


import argparse
import base64
import importlib.util
import json
import logging
import re
import tempfile
from html import escape
from pathlib import Path
from urllib.parse import quote

MAX_FAILURES = 25
ROOT = Path(__file__).resolve().parents[3]
EFFPRETTY = (
    ROOT
    / "mobile/android/fenix/app/src/androidTest/java/org/mozilla/fenix/ui/efficiency/devtools/effpretty/effpretty.py"
)
SHOT = re.compile(r"\[SHOT\] (eff-[a-f0-9-]+\.png)")


def load_module(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def read_failures(logcat, effpretty):
    failures = []
    current = None
    painter = effpretty.Painter("off")
    tags = {tag.split(":")[0] for tag in effpretty.LOGCAT_TAGS}
    with logcat.open(encoding="utf-8", errors="replace") as source:
        for raw in source:
            kind, tag, payload = effpretty.parse(raw)
            if kind == "testrunner":
                marker = re.match(
                    r"(started|failed|ignored|assumption failed|finished): (.+)",
                    payload,
                )
                if marker:
                    action, name = marker.groups()
                    if action in {"ignored", "assumption failed", "finished"}:
                        if current and current["name"] == name:
                            current = None
                        continue
                    if (
                        action == "started"
                        or current is None
                        or current["name"] != name
                    ):
                        if current and current["status"] == "Incomplete":
                            failures.append(current)
                        current = {
                            "name": name,
                            "lines": [],
                            "screenshots": [],
                            "source": logcat,
                            "status": "Incomplete",
                        }
                    if action == "failed" and current["status"] != "Failed":
                        current["status"] = "Failed"
                        failures.append(current)
            if (
                current is None
                or kind in {"events", "androidruntime"}
                or tag == "EffScreenDump"
            ):
                continue
            if tag not in tags and kind != "structured":
                continue
            rendered = effpretty.render(raw, painter, "tag")
            if rendered:
                current["lines"].append(rendered)
            shot = SHOT.search(payload) if kind == "structured" else None
            if shot:
                current["screenshots"].append(shot[1])
    if current and current["status"] == "Incomplete":
        failures.append(current)
    return failures


def generate_report(artifacts, output, warnings=(), results=None):
    effpretty = load_module(EFFPRETTY)
    failures = []
    logcats = sorted(
        path
        for name in ("logcat", "logcat.txt")
        for path in artifacts.rglob(name)
        if path.is_file()
        and not (name == "logcat.txt" and path.with_name("logcat").is_file())
    )
    for logcat in logcats:
        failures.extend(read_failures(logcat, effpretty))
    parts = [
        """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Failed and incomplete tests</title>
<style>
body { margin: 1rem; font-family: sans-serif; overflow-wrap: anywhere; }
section { margin-block: 2rem; }
.log-and-screenshot { display: flex; gap: 1rem; align-items: start; }
pre { flex: 1; min-inline-size: 0; margin: 0; overflow: auto; white-space: pre; line-height: 1.5; }
img { inline-size: 30%; max-inline-size: 360px; block-size: auto; }
</style><body><h1>Failed and incomplete tests</h1>"""
    ]
    matrix_file = (results or artifacts) / "matrix_ids.json"
    if matrix_file.is_file():
        try:
            matrices = json.loads(matrix_file.read_text())
            roots = sorted({
                matrix["gcsPath"].removeprefix("gs://").rstrip("/").rsplit("/", 1)[0]
                for matrix in matrices.values()
                if matrix.get("gcsPath")
            })
            for root in roots:
                url = "https://console.cloud.google.com/storage/browser/" + quote(
                    root, safe="/"
                )
                parts.append(
                    f'<p><a href="{escape(url)}">Matrix results root: {escape(root)}</a></p>'
                )
        except (OSError, ValueError) as error:
            warnings = [*warnings, str(error)]
    for warning in warnings:
        parts.append("<p>Artifact collection warning: " + escape(warning) + "</p>")
    if not logcats:
        parts.append("<p>No logcat files were available.</p>")
    elif not failures:
        parts.append(
            "<p>No failed or incomplete tests were recorded in the collected logs.</p>"
        )
    if len(failures) > MAX_FAILURES:
        parts.append(
            f"<p>Showing the first {MAX_FAILURES} of {len(failures)} failed or incomplete tests; remaining tests omitted to limit file size.</p>"
        )
    for failure in failures[:MAX_FAILURES]:
        parts.append(
            "<section><h2>"
            + failure["status"]
            + ": "
            + escape(failure["name"])
            + '</h2><div class="log-and-screenshot"><pre tabindex="0" aria-label="Structured log">'
        )
        parts.append(escape("\n".join(failure["lines"])))
        parts.append("</pre>")
        for name in reversed(failure["screenshots"]):
            candidates = list(failure["source"].parent.rglob(name))
            if len(candidates) == 1:
                encoded = base64.b64encode(candidates[0].read_bytes()).decode("ascii")
                parts.append(
                    f'<img src="data:image/png;base64,{encoded}" alt="Last recorded screenshot for this test">'
                )
                break
        else:
            parts.append("<p>No screenshot available.</p>")
        parts.append("</div></section>")
    parts.append("</body></html>")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text("\n".join(parts), encoding="utf-8")
    logging.info(
        "Report: %d logcats, %d failed or incomplete tests, %d shown, %d bytes",
        len(logcats),
        len(failures),
        min(len(failures), MAX_FAILURES),
        output.stat().st_size,
    )


def main():
    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(
        description="Report up to 25 failed or incomplete tests with logs and screenshots."
    )
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    output = args.output or args.results.parent / "HtmlEfficiencyReport.html"
    if args.fetch:
        with tempfile.TemporaryDirectory(prefix="efficiency-report-") as directory:
            artifacts = Path(directory)
            try:
                collector = load_module(
                    Path(__file__).with_name("copy-artifacts-from-ftl.py")
                )
                warnings = collector.fetch_efficiency_artifacts(args.results, artifacts)
            except (OSError, ValueError) as error:
                warnings = [str(error)]
            generate_report(artifacts, output, warnings, args.results)
    else:
        generate_report(args.results, output)


if __name__ == "__main__":
    main()
