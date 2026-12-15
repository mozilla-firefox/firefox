# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""The bundle rules aren't forced: make only reruns them when a file the
generators return as an input changes, so both generators must return their
inputs whether they run webpack and sass or reuse their previous output."""

import importlib.util
import os
from os import path
from unittest import mock

import mozunit
import pytest
from mozbuild.util import FileAvoidWrite

NEWTAB_DIR = path.abspath(path.join(path.dirname(__file__), path.pardir, path.pardir))


@pytest.fixture
def bundles():
    spec = importlib.util.spec_from_file_location(
        "build_newtab_bundles", path.join(NEWTAB_DIR, "build-newtab-bundles.py")
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with mock.patch.object(module, "_node", return_value="node"):
        with mock.patch.object(module, "_node_modules", return_value="node_modules"):
            yield module


def _write(file_path, content="generated"):
    os.makedirs(path.dirname(file_path), exist_ok=True)
    with open(file_path, "w") as f:
        f.write(content)


def _fake_webpack(reported):
    def run(argv, newtab_dir, node_modules, extra_env=None):
        out_dir = next(a for a in argv if a.startswith("outputPath=")).split("=", 1)[1]
        _write(path.join(out_dir, "vendor.bundle.js"))
        _write(path.join(out_dir, "activity-stream.bundle.js"))
        _write(extra_env["MOZ_WEBPACK_DEPS"], "\n".join(reported) + "\n")

    return mock.Mock(side_effect=run)


def _fake_sass(argv, newtab_dir, node_modules, extra_env=None):
    out_dir = argv[2].rsplit(":", 1)[1]
    _write(path.join(out_dir, "activity-stream.css"))
    _write(path.join(out_dir, "nova", "activity-stream.css"))


def _generate(generator, output_path):
    os.makedirs(path.dirname(output_path), exist_ok=True)
    with FileAvoidWrite(output_path, readmode="rb") as output:
        return generator(output)


def test_generate_js_returns_inputs(bundles, tmp_path):
    reported = path.join(tmp_path, "reported.mjs")
    _write(reported)
    output = path.join(tmp_path, "data", "content", "vendor.bundle.js")
    declared = bundles._declared_inputs(bundles._newtab_dir())

    webpack = _fake_webpack([reported])
    with mock.patch.object(bundles, "_run", webpack):
        built = _generate(bundles.generate_js, output)
        reused = _generate(bundles.generate_js, output)

    assert webpack.call_count == 1
    assert built == declared | {reported}
    assert reused == built


def test_generate_css_returns_inputs(bundles, tmp_path):
    output = path.join(tmp_path, "css", "activity-stream.css")
    declared = bundles._declared_inputs(bundles._newtab_dir())

    sass = mock.Mock(side_effect=_fake_sass)
    with mock.patch.object(bundles, "_run", sass):
        built = _generate(bundles.generate_css, output)
        reused = _generate(bundles.generate_css, output)

    assert sass.call_count == 1
    assert built == declared
    assert reused == built


if __name__ == "__main__":
    mozunit.main()
