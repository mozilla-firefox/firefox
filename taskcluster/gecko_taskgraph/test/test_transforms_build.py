# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import pytest
from mozunit import main

from gecko_taskgraph.test.conftest import FakeParameters
from gecko_taskgraph.transforms.build import (
    collapse_unified_builds,
    disable_clang_plugins,
    resolve_keyed_by_project,
    use_profile_data,
)
from gecko_taskgraph.transforms.build import use_artifact as use_artifact_transform


def unified_build():
    return {
        "name": "macosx64-shippable/opt",
        "attributes": {"shippable": True},
        "index": {"job-name": "macosx64-opt"},
        "worker": {"env": {}, "max-run-time": 1800},
        "mozconfig": None,
        "run": {"job-script": "taskcluster/scripts/misc/unify.sh"},
        "dependencies": {
            "x64": "build-macosx64-x64-shippable/opt",
            "aarch64": "build-macosx64-aarch64-shippable/opt",
        },
        "fetches": {
            "x64": [{"artifact": "target.dmg", "dest": "x64"}],
            "aarch64": [{"artifact": "target.dmg", "dest": "aarch64"}],
        },
    }


def opt_build():
    return {
        "name": "build-linux64/opt",
        "worker": {"env": {}},
    }


def debug_build():
    dbg_build = opt_build()
    platform, _, kind = dbg_build["name"].rpartition("/")
    assert kind == "opt"
    dbg_build["name"] = "/".join((platform, "debug"))
    return dbg_build


def per_arch_build(arch, package_tests=True):
    env = {"MOZ_AUTOMATION_PACKAGE_TESTS": "1"} if package_tests else {}
    return {
        "name": f"macosx64-{arch}-shippable/opt",
        "attributes": {},
        "index": {"job-name": f"macosx64-{arch}-opt"},
        "worker": {"env": env, "max-run-time": 7200},
        "mozconfig": {"variant": "nightly"},
        "run": {"config": ["builds/releng_base_mac_64_cross_builds.py"]},
        "fetches": {"toolchain": ["linux64-clang"]},
    }


def run(run_transform, use_artifact, package_tests=True):
    jobs = [
        per_arch_build("x64", package_tests),
        per_arch_build("aarch64", package_tests),
        unified_build(),
    ]
    params = FakeParameters({
        "try_task_config": {"use-artifact-builds": use_artifact},
    })
    return list(
        run_transform(collapse_unified_builds, jobs, kind="build", params=params)
    )[-1]


def test_collapse_unified_build(run_transform):
    job = run(run_transform, use_artifact=True)
    assert "dependencies" not in job
    assert "job-script" not in job["run"]
    assert job["run"]["config"] == ["builds/releng_base_mac_64_cross_builds.py"]
    assert job["fetches"] == {"toolchain": ["linux64-clang"]}
    assert job["worker"]["env"]["MOZ_AUTOMATION_PACKAGE_TESTS"] == "1"
    assert job["worker"]["max-run-time"] == 7200
    assert job["mozconfig"] == {"variant": "nightly"}


def run_disable_clang_plugins(run_transform):
    jobs = [
        opt_build(),
        debug_build(),
    ]
    return list(run_transform(disable_clang_plugins, jobs, kind="build"))


def test_disable_clang_plugins(run_transform):
    jobs = run_disable_clang_plugins(run_transform)
    for job in jobs:
        worker_env = job["worker"]["env"]
        if job["name"].endswith("/opt"):
            assert "DISABLE_CLANG_PLUGIN" in worker_env, job
        elif job["name"].endswith("/debug"):
            assert "DISABLE_CLANG_PLUGIN" not in worker_env, job
        else:
            assert False, "unsupported configuration for that test"


@pytest.mark.parametrize(
    "use_artifact,package_tests",
    (
        pytest.param(False, True, id="artifact-builds-disabled"),
        pytest.param(True, False, id="tests-not-packaged"),
    ),
)
def test_unified_build_left_alone(run_transform, use_artifact, package_tests):
    job = run(run_transform, use_artifact, package_tests)
    assert job == unified_build()


def linux_build():
    return {
        "name": "linux64/opt",
        "attributes": {},
        "index": {"job-name": "linux64-opt"},
        "treeherder": {"symbol": "B"},
        "worker": {"env": {"MOZ_AUTOMATION_PACKAGE_TESTS": "1"}},
        "use-sccache": True,
        "fetches": {
            "toolchain": [
                "linux64-clang",
                "linux64-rust",
                "linux64-rust-size",
                "linux64-node",
                "linux64-sccache",
                "sysroot-x86_64-linux-gnu",
                "onnxruntime-x86_64-linux-gnu",
            ],
            "fetch": ["windows-rs"],
        },
    }


@pytest.mark.parametrize("use_artifact", (True, False))
def test_use_artifact_toolchains(run_transform, use_artifact):
    params = FakeParameters({
        "try_task_config": {"use-artifact-builds": use_artifact},
    })
    [job] = run_transform(
        use_artifact_transform, [linux_build()], kind="build", params=params
    )
    if use_artifact:
        assert job["use-sccache"] is False
        assert job["fetches"]["toolchain"] == ["linux64-node"]
        assert job["fetches"]["fetch"] == []
        assert job["worker"]["env"]["USE_ARTIFACT"] == "1"
    else:
        assert job == linux_build()
    assert "MOZ_ARTIFACT_JOB" not in job["worker"]["env"]


def run_use_artifact(run_transform, job):
    params = FakeParameters({
        "try_task_config": {"use-artifact-builds": True},
    })
    [job] = run_transform(use_artifact_transform, [job], kind="build", params=params)
    return job


@pytest.mark.parametrize(
    "job_name",
    (
        "linux64-asan-opt",
        "linux64-tsan-opt",
        "win64-asan-opt",
    ),
)
def test_use_artifact_sanitizer(run_transform, job_name):
    build = linux_build()
    build["index"]["job-name"] = job_name
    job = run_use_artifact(run_transform, build)
    assert job["attributes"]["artifact-build"] is True
    assert job["treeherder"]["symbol"] == "Ba"
    assert job["worker"]["env"]["USE_ARTIFACT"] == "1"
    assert job["worker"]["env"]["MOZ_ARTIFACT_JOB"] == job_name


def test_use_artifact_no_full_crashsymbols(run_transform):
    build = linux_build()
    build["attributes"]["enable-full-crashsymbols"] = True
    job = run_use_artifact(run_transform, build)
    assert "enable-full-crashsymbols" not in job["attributes"]


def test_use_artifact_fuzzing_left_alone(run_transform):
    build = linux_build()
    build["index"]["job-name"] = "linux64-fuzzing-asan-opt"
    job = run_use_artifact(run_transform, build)
    assert "artifact-build" not in job["attributes"]
    assert "USE_ARTIFACT" not in job["worker"]["env"]


def keyed_by_project_build():
    return {
        "name": "linux64-enterprise/opt",
        "treeherder": {
            "tier": {
                "by-project": {
                    "enterprise-firefox": 1,
                    "enterprise-firefox-try": 1,
                    "default": 2,
                }
            }
        },
        "optimization": {
            "by-project": {
                "enterprise-firefox": None,
                "enterprise-firefox-try": None,
                "default": {"skip-unless-expanded": None},
            }
        },
        "worker": {
            "env": {
                "MOZ_AUTOMATION_PACKAGE_TESTS": {
                    "by-project": {
                        "enterprise-firefox": "1",
                        "enterprise-firefox-try": "1",
                        "default": None,
                    }
                },
                "MOZ_ENABLE_FULL_SYMBOLS": "1",
            }
        },
    }


@pytest.mark.parametrize(
    "project,expected",
    (
        pytest.param(
            "enterprise-firefox",
            {
                "name": "linux64-enterprise/opt",
                "treeherder": {"tier": 1},
                "worker": {
                    "env": {
                        "MOZ_AUTOMATION_PACKAGE_TESTS": "1",
                        "MOZ_ENABLE_FULL_SYMBOLS": "1",
                    }
                },
            },
            id="enterprise-firefox",
        ),
        pytest.param(
            "enterprise-firefox-try",
            {
                "name": "linux64-enterprise/opt",
                "treeherder": {"tier": 1},
                "worker": {
                    "env": {
                        "MOZ_AUTOMATION_PACKAGE_TESTS": "1",
                        "MOZ_ENABLE_FULL_SYMBOLS": "1",
                    }
                },
            },
            id="enterprise-firefox-try",
        ),
        pytest.param(
            "mozilla-central",
            {
                "name": "linux64-enterprise/opt",
                "treeherder": {"tier": 2},
                "optimization": {"skip-unless-expanded": None},
                "worker": {"env": {"MOZ_ENABLE_FULL_SYMBOLS": "1"}},
            },
            id="mozilla-central",
        ),
    ),
)
def test_resolve_keyed_by_project(run_transform, project, expected):
    [job] = run_transform(
        resolve_keyed_by_project,
        [keyed_by_project_build()],
        kind="build",
        params=FakeParameters({"project": project}),
    )
    assert job == expected


def test_resolve_keyed_by_project_keeps_unkeyed_null(run_transform):
    [job] = run_transform(
        resolve_keyed_by_project,
        [{"name": "searchfox", "optimization": None}],
        kind="build",
        params=FakeParameters({"project": "mozilla-central"}),
    )
    assert job == {"name": "searchfox", "optimization": None}


@pytest.mark.parametrize(
    "use_pgo,use_cs_pgo,expected",
    (
        (True, False, "generate-profile-win64-shippable/opt"),
        (True, True, "generate-cs-profile-win64-shippable/opt"),
        ("win64-shippable/opt", True, "generate-cs-profile-win64-shippable/opt"),
    ),
)
def test_use_profile_data(monkeypatch, run_transform, use_pgo, use_cs_pgo, expected):
    monkeypatch.setattr(
        "gecko_taskgraph.transforms.build.worker_type_implementation",
        lambda *args: ("docker-worker", "linux"),
    )
    build = {
        "name": "win64-shippable/opt",
        "attributes": {},
        "worker-type": "b-linux",
        "worker": {"env": {}},
        "use-pgo": use_pgo,
    }
    if use_cs_pgo:
        build["use-cs-pgo"] = True
    params = FakeParameters({"try_task_config": {}})
    [job] = run_transform(use_profile_data, [build], kind="build", params=params)
    assert "use-cs-pgo" not in job
    assert job["dependencies"]["generate-profile"] == expected


if __name__ == "__main__":
    main()
