# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import pytest
from mozunit import main

from gecko_taskgraph.transforms.profile_inputs import (
    make_cs_instrumented_builds,
    make_cs_profiles,
)


def shippable_build(**extra):
    return {
        "name": "linux64-shippable/opt",
        "description": "Linux64 Shippable",
        "attributes": {"shippable": True, "reproducible": True},
        "index": {"job-name": "linux64-opt", "type": "shippable"},
        "treeherder": {"symbol": "Bpgo(B)"},
        "run-on-projects": ["release"],
        "worker": {
            "env": {"MOZ_AUTOMATION_PACKAGE_TESTS": "1", "SOURCE_DATE_EPOCH": "1"}
        },
        **extra,
    }


@pytest.mark.parametrize(
    "use_pgo,profile",
    (
        (True, "generate-profile-linux64-shippable/opt"),
        ("linux64/opt", "generate-profile-linux64/opt"),
    ),
)
def test_cs_instrumented_build(run_transform, use_pgo, profile):
    build = shippable_build(**{
        "use-pgo": use_pgo,
        "use-cs-pgo": True,
        "mozconfig": {"platform": "linux64"},
        "run": {},
    })
    [task] = run_transform(make_cs_instrumented_builds, [build])
    assert task == {
        "name": "linux64-shippable/opt",
        "description": "Linux64 Shippable (context-sensitive PGO instrumented)",
        "attributes": {},
        "treeherder": {"symbol": "Bpgo(cs-instr)"},
        "run-on-projects": [],
        "mozconfig": {"platform": "linux64", "variant": "cs-profile-generate"},
        "dependencies": {"generate-profile": profile},
        "fetches": {"generate-profile": ["profdata.tar.xz"]},
        "run": {"extra-config": {"max_build_output_timeout": 3600}},
        "worker": {
            "env": {
                "SOURCE_DATE_EPOCH": "1",
                "PERFHERDER_EXTRA_OPTIONS": "cs-instrumented",
                "DISABLE_CLANG_PLUGIN": "1",
                "MOZ_LIMIT_NOFILE": "8192",
            }
        },
    }


def test_cs_instrumented_build_skipped(run_transform):
    assert not list(
        run_transform(
            make_cs_instrumented_builds, [shippable_build(**{"use-pgo": True})]
        )
    )


def generate_profile():
    return {
        "name": "win64-shippable/opt",
        "description": "Win64 Profile Generation",
        "index": {"job-name": "win64-profile"},
        "treeherder": {"symbol": "Bpgo(run)"},
        "run-on-projects": [],
    }


def test_cs_profile(run_transform):
    [task] = run_transform(
        make_cs_profiles,
        [generate_profile()],
        kind_dependencies_tasks={"cs-instrumented-build-win64-shippable/opt": None},
    )
    assert task == {
        "name": "win64-shippable/opt",
        "description": "Win64 Profile Generation (context-sensitive)",
        "treeherder": {"symbol": "Bpgo(cs-run)"},
        "run-on-projects": [],
    }


def test_cs_profile_without_instrumented_build(run_transform):
    assert not list(
        run_transform(
            make_cs_profiles, [generate_profile()], kind_dependencies_tasks={}
        )
    )


if __name__ == "__main__":
    main()
