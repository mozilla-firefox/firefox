# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.


from typing import Optional

from taskgraph.transforms.base import TransformSequence
from taskgraph.util.copy import deepcopy
from taskgraph.util.schema import Schema, optionally_keyed_by, resolve_keyed_by
from taskgraph.util.treeherder import join_symbol, split_symbol

from gecko_taskgraph.transforms.test import TestDescriptionSchema
from gecko_taskgraph.util.perftest import (
    DETECT_TASK_SUFFIX,
    is_detect_task,
    is_external_browser,
)

transforms = TransformSequence()
task_transforms = TransformSequence()

SP3_CRITICAL_TESTS = [
    "test-windows11-64-24h2-shippable/opt-browsertime-benchmark-firefox-speedometer3",
    "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3",
    "test-macosx1500-aarch64-shippable/opt-browsertime-benchmark-firefox-speedometer3",
    "test-android-hw-a55-14-0-aarch64-shippable/opt-browsertime-benchmark-speedometer3-mobile-fenix",
]

# The detect modes run the tests on two builds, and make the ones that restart
# the browser run more browser cycles.
DETECT_MODE_MAX_RUN_TIME = 10800  # seconds
MULTI_BUILD_SCRIPT = "raptor_multi_build_script.py"

DETECT_TASK_TEST_NAMES = ("browsertime-benchmark-firefox-speedometer3",)
DETECT_TASK_PLATFORMS = (
    "linux2404-64-shippable/opt",
    "macosx1500-aarch64-shippable/opt",
    "windows11-64-24h2-shippable/opt",
)
DETECT_TASK_MODE = "sequence"

# Tests that run on the Speedometer 3 harness, and therefore share its native
# profiling setup, its power measurements and its longer run times.
SPEEDOMETER_3_HARNESS_TEST_NAMES = ("speedometer3", "speedometer-experimental")


def uses_speedometer_3_harness(test):
    return any(
        name in test.get("test-name", "") for name in SPEEDOMETER_3_HARNESS_TEST_NAMES
    )


class RaptorSchema(Schema, kw_only=True):
    activity: Optional[optionally_keyed_by("app", str, use_msgspec=True)] = None  # type: ignore
    apps: Optional[  # type: ignore
        optionally_keyed_by("test-platform", "subtest", list[str], use_msgspec=True)
    ] = None
    binary_path: Optional[optionally_keyed_by("app", str, use_msgspec=True)] = None  # type: ignore
    run_visual_metrics: Optional[  # type: ignore
        optionally_keyed_by("app", "test-platform", bool, use_msgspec=True)
    ] = None
    subtests: Optional[  # type: ignore
        optionally_keyed_by(
            "app", "test-platform", "variant", list[object], use_msgspec=True
        )
    ] = None
    test: Optional[str] = None
    test_url_param: Optional[  # type: ignore
        optionally_keyed_by("subtest", "test-platform", str, use_msgspec=True)
    ] = None
    lull_schedule: Optional[  # type: ignore
        optionally_keyed_by("subtest", "test-platform", str, use_msgspec=True)
    ] = None
    network_conditions: Optional[  # type: ignore
        optionally_keyed_by("subtest", list[object], use_msgspec=True)
    ] = None


class RaptorDescriptionSchema(Schema, forbid_unknown_fields=False, kw_only=True):
    # Raptor specific configs.
    raptor: Optional[RaptorSchema] = None
    # Configs defined in the 'test_description_schema'.
    max_run_time: Optional[  # type: ignore
        optionally_keyed_by(
            "app",
            "subtest",
            "test-platform",
            TestDescriptionSchema.__annotations__["max_run_time"],
            use_msgspec=True,
        )
    ] = None
    run_on_projects: Optional[  # type: ignore
        optionally_keyed_by(
            "app",
            "test-name",
            "raptor.test",
            "subtest",
            "variant",
            TestDescriptionSchema.__annotations__["run_on_projects"],
            use_msgspec=True,
        )
    ] = None
    variants: TestDescriptionSchema.__annotations__["variants"] = None
    target: Optional[  # type: ignore
        optionally_keyed_by(
            "app", TestDescriptionSchema.__annotations__["target"], use_msgspec=True
        )
    ] = None
    tier: Optional[  # type: ignore
        optionally_keyed_by(
            "app",
            "raptor.test",
            "subtest",
            "variant",
            TestDescriptionSchema.__annotations__["tier"],
            use_msgspec=True,
        )
    ] = None
    test_name: TestDescriptionSchema.__annotations__["test_name"]  # noqa: F821
    test_platform: TestDescriptionSchema.__annotations__["test_platform"]  # noqa: F821
    require_signed_extensions: TestDescriptionSchema.__annotations__[
        "require_signed_extensions"  # noqa: F821
    ]
    treeherder_symbol: TestDescriptionSchema.__annotations__["treeherder_symbol"]  # noqa: F821


transforms.add_validate(RaptorDescriptionSchema)


@transforms.add
def set_defaults(config, tests):
    for test in tests:
        test.setdefault("raptor", {}).setdefault("run-visual-metrics", False)
        yield test


@transforms.add
def split_apps(config, tests):
    app_symbols = {
        "chrome": "ChR",
        "chrome-m": "ChR",
        "fenix": "fenix",
        "refbrow": "refbrow",
        "safari": "Saf",
        "safari-tp": "STP",
        "custom-car": "CaR",
        "cstm-car-m": "CaR",
    }

    for test in tests:
        resolve_keyed_by(test, "raptor.apps", item_name=test["test-name"])
        apps = test["raptor"].pop("apps", None)
        if not apps:
            yield test
            continue

        for app in apps:
            # Only firefox, geckoview, fenix, chrome-m and cstm-car-m get variant tasks.
            if app not in [
                "firefox",
                "fenix",
                "chrome-m",
                "cstm-car-m",
            ] and test["attributes"].get("unittest_variant"):
                continue

            atest = deepcopy(test)
            suffix = f"-{app}"
            atest["app"] = app
            atest["description"] += f" on {app.capitalize()}"

            name = atest["test-name"] + suffix
            atest["test-name"] = name
            atest["try-name"] = name

            if app in app_symbols:
                group, symbol = split_symbol(atest["treeherder-symbol"])
                group += f"-{app_symbols[app]}"
                atest["treeherder-symbol"] = join_symbol(group, symbol)

            yield atest


@transforms.add
def handle_keyed_by_prereqs(config, tests):
    """
    Only resolve keys for prerequisite fields here since the
    these keyed-by options might have keyed-by fields
    as well.
    """
    for test in tests:
        resolve_keyed_by(
            test,
            "raptor.subtests",
            item_name=test["test-name"],
            variant=test["attributes"].get("unittest_variant"),
        )
        yield test


@transforms.add
def split_raptor_subtests(config, tests):
    for test in tests:
        # For tests that have 'subtests' listed, we want to create a separate
        # test job for every subtest (i.e. split out each page-load URL into its own job)
        subtests = test["raptor"].pop("subtests", None)
        if not subtests:
            if all(
                p not in test["test-platform"]
                for p in ("macosx1400", "macosx1500", "macosx2700")
            ):
                yield test
            continue

        for chunk_number, subtest in enumerate(subtests):
            # Create new test job
            chunked = deepcopy(test)
            chunked["chunk-number"] = 1 + chunk_number
            chunked["subtest"] = subtest
            chunked["subtest-symbol"] = subtest
            if isinstance(chunked["subtest"], list):
                chunked["subtest"] = subtest[0]
                chunked["subtest-symbol"] = subtest[1]
            chunked = resolve_keyed_by(
                chunked, "tier", chunked["subtest"], defer=["variant"]
            )
            yield chunked


@transforms.add
def handle_keyed_by(config, tests):
    fields = [
        "raptor.test-url-param",
        "raptor.run-visual-metrics",
        "raptor.activity",
        "raptor.binary-path",
        "raptor.lull-schedule",
        "raptor.network-conditions",
        "limit-platforms",
        "fetches.fetch",
        "fetches.toolchain",
        "max-run-time",
        "run-on-projects",
        "target",
        "tier",
        "mozharness.extra-options",
    ]
    for test in tests:
        for field in fields:
            resolve_keyed_by(
                test, field, item_name=test["test-name"], defer=["variant"]
            )
        yield test


@transforms.add
def handle_network_conditions(config, tests):
    for test in tests:
        conditions = test["raptor"].pop("network-conditions", None)
        if not conditions:
            yield test
            continue

        for condition in conditions:
            new_test = deepcopy(test)
            network_type, packet_loss_rate = condition

            new_test.pop("chunk-number")
            subtest = new_test.pop("subtest")
            new_test["raptor"]["test"] = subtest

            group, _ = split_symbol(new_test["treeherder-symbol"])
            new_group = f"{group}-{network_type}"
            subtest_symbol = f"{new_test['subtest-symbol']}-{packet_loss_rate}"
            new_test["treeherder-symbol"] = join_symbol(new_group, subtest_symbol)

            mozharness = new_test.setdefault("mozharness", {})
            extra_options = mozharness.setdefault("extra-options", [])

            extra_options.extend([
                f"--browsertime-arg=network_type={network_type}",
                f"--browsertime-arg=pkt_loss_rate={packet_loss_rate}",
            ])

            new_test["test-name"] += f"-{subtest}-{network_type}-{packet_loss_rate}"
            new_test["try-name"] += f"-{subtest}-{network_type}-{packet_loss_rate}"
            new_test["description"] += (
                f" on {subtest} with {network_type} network type and "
                f" {packet_loss_rate} loss rate"
            )

            yield new_test

        yield test


@transforms.add
def split_page_load_by_url(config, tests):
    for test in tests:
        # `chunk-number` and 'subtest' only exists when the task had a
        # definition for `subtests`
        chunk_number = test.pop("chunk-number", None)
        subtest = test.get(
            "subtest"
        )  # don't pop as some tasks need this value after splitting variants
        subtest_symbol = test.pop("subtest-symbol", None)

        if not chunk_number or not subtest:
            yield test
            continue

        if len(subtest_symbol) > 10 and "ytp" not in subtest_symbol:
            raise Exception(
                f"Treeherder symbol {subtest_symbol} is larger than 10 char! "
                "Please use a different symbol."
            )

        if test["test-name"].startswith("browsertime-"):
            test["raptor"]["test"] = subtest

            # Remove youtube-playback in the test name to avoid duplication
            test["test-name"] = test["test-name"].replace("youtube-playback-", "")
        else:
            # Legacy raptor-tp6 test name; all current raptor tests are browsertime-*
            test["raptor"]["test"] = "raptor-tp6-" + subtest + "-{}".format(test["app"])

        # Only run the subtest/single URL
        test["test-name"] += f"-{subtest}"
        test["try-name"] += f"-{subtest}"

        # Set treeherder symbol and description
        group, _ = split_symbol(test["treeherder-symbol"])
        test["treeherder-symbol"] = join_symbol(group, subtest_symbol)
        test["description"] += f" on {subtest}"

        yield test


@transforms.add
def modify_extra_options(config, tests):
    for test in tests:
        test_name = test.get("test-name", None)

        if "first-install" in test_name:
            # First-install tests should never use conditioned profiles
            extra_options = test.setdefault("mozharness", {}).setdefault(
                "extra-options", []
            )

            for i, opt in enumerate(extra_options):
                if "conditioned-profile" in opt:
                    if i:
                        extra_options.pop(i)
                    break

        if "-widevine" in test_name:
            extra_options = test.setdefault("mozharness", {}).setdefault(
                "extra-options", []
            )
            for i, opt in enumerate(extra_options):
                if "--conditioned-profile=settled" in opt:
                    if i:
                        extra_options[i] += "-youtube"
                    break

        if "unity-webgl" in test_name:
            # Disable the extra-profiler-run for unity-webgl tests.
            extra_options = test.setdefault("mozharness", {}).setdefault(
                "extra-options", []
            )
            for i, opt in enumerate(extra_options):
                if "extra-profiler-run" in opt:
                    if i:
                        extra_options.pop(i)
                    break

        if "jetstream" in test_name and test.get("app", "") in ("chrome", "custom-car"):
            # Bug 1996836 - Disable jetstream 2/3 extra profile runs
            extra_options = test.setdefault("mozharness", {}).setdefault(
                "extra-options", []
            )
            for i, opt in enumerate(extra_options):
                if "extra-profiler-run" in opt:
                    extra_options.pop(i)
                    break

        yield test


@transforms.add
def add_extra_options(config, tests):
    for test in tests:
        mozharness = test.setdefault("mozharness", {})
        if test.get("app", "") == "chrome-m":
            mozharness["tooltool-downloads"] = "internal"

        extra_options = mozharness.setdefault("extra-options", [])

        # Adding device name if we're on android
        test_platform = test["test-platform"]
        if test_platform.startswith("android-hw-a55"):
            extra_options.append("--device-name=a55")
        elif test_platform.startswith("android-hw-p6"):
            extra_options.append("--device-name=p6_aarch64")
        elif test_platform.startswith("android-hw-s24"):
            extra_options.append("--device-name=s24_aarch64")

        if test["raptor"].pop("run-visual-metrics", False):
            extra_options.append("--browsertime-video")
            extra_options.append("--browsertime-visualmetrics")
            test["attributes"]["run-visual-metrics"] = True

        if "app" in test:
            extra_options.append(
                "--app={}".format(test["app"])
            )  # don't pop as some tasks need this value after splitting variants

        if "activity" in test["raptor"]:
            extra_options.append("--activity={}".format(test["raptor"].pop("activity")))

        if "binary-path" in test["raptor"]:
            extra_options.append(
                "--binary-path={}".format(test["raptor"].pop("binary-path"))
            )

        if "test" in test["raptor"]:
            extra_options.append("--test={}".format(test["raptor"].pop("test")))

        if test["require-signed-extensions"]:
            extra_options.append("--is-release-build")

        if "test-url-param" in test["raptor"]:
            param = test["raptor"].pop("test-url-param")
            if not param == []:
                extra_options.append(
                    "--test-url-params={}".format(param.replace(" ", ""))
                )

        if (
            "android-hw-p6" in test_platform or "android-hw-s24" in test_platform
        ) and not test["test-name"].startswith("browsertime-power-"):
            # Bug 2089570 - USB power meters are disabled on p6 and s24
            if "--power-test" in extra_options:
                extra_options.remove("--power-test")
        elif "windows" in test_platform and (
            uses_speedometer_3_harness(test) or "tp6" in test["test-name"]
        ):
            extra_options.append("--power-test")

        extra_options.append("--project={}".format(config.params.get("project")))

        yield test


@transforms.add
def modify_mozharness_configs(config, tests):
    for test in tests:
        if not is_external_browser(test["app"]):
            yield test
            continue

        test_platform = test["test-platform"]
        mozharness = test.setdefault("mozharness", {})
        if "mac" in test_platform:
            mozharness["config"] = ["raptor/mac_external_browser_config.py"]
        elif "windows" in test_platform:
            mozharness["config"] = ["raptor/windows_config.py"]
        elif "linux" in test_platform:
            mozharness["config"] = ["raptor/linux_external_browser_config.py"]
        elif "android" in test_platform:
            test["target"] = "target.tar.xz"
            mozharness["config"] = ["raptor/android_hw_external_browser_config.py"]

        yield test


@transforms.add
def handle_lull_schedule(config, tests):
    # Setup lull schedule attribute here since the attributes
    # can't have any keyed by settings
    for test in tests:
        if "lull-schedule" in test["raptor"]:
            lull_schedule = test["raptor"].pop("lull-schedule")
            if lull_schedule:
                test.setdefault("attributes", {})["lull-schedule"] = lull_schedule
        yield test


@transforms.add
def apply_raptor_device_optimization(config, tests):
    # Bug 1919389
    # For now, only change the back stop optimization strategy for A55 devices
    for test in tests:
        if test["test-platform"].startswith("android-hw-a55"):
            test["optimization"] = {"perf-cadence-backstop": None}
        yield test


@task_transforms.add
def add_scopes_and_proxy(config, tasks):
    for task in tasks:
        task.setdefault("worker", {})["taskcluster-proxy"] = True
        task.setdefault("scopes", []).append(
            "secrets:get:project/perftest/gecko/level-{level}/perftest-login"
        )
        yield task


@task_transforms.add
def setup_lull_schedule(config, tasks):
    for task in tasks:
        attrs = task.setdefault("attributes", {})
        if attrs.get("lull-schedule", None) is not None:
            # Move the lull schedule attribute into the extras
            # so that it can be accessible through mozci
            lull_schedule = attrs.pop("lull-schedule")
            task.setdefault("extra", {})["lull-schedule"] = lull_schedule
        yield task


@task_transforms.add
def setup_autoland_retriggers(config, tasks):

    def _allow_task_duplicates(label):
        if "android" in label or is_detect_task(label):
            return False
        if any(sp3_test in label for sp3_test in SP3_CRITICAL_TESTS):
            return True
        return False

    for task in tasks:
        attrs = task.setdefault("attributes", {})
        if config.params["project"] == "autoland" and _allow_task_duplicates(
            task["label"]
        ):
            attrs["task_duplicates"] = 12
        yield task


@task_transforms.add
def setup_task_env(config, tasks):
    """Sets up the env for the tasks."""
    for task in tasks:
        env = task.setdefault("worker", {}).setdefault("env", {})

        # Tell the harness which task it is running as, and on which project,
        # for critical alerting
        env["RAPTOR_TASK_LABEL"] = task["label"]
        env["RAPTOR_TASK_PROJECT"] = config.params["project"]

        # Prevent power meter reset on lambdatest tasks
        if task["worker"]["os"] == "linux-lambda":
            env["DISABLE_USB_POWER_METER_RESET"] = "1"

        yield task


@task_transforms.add
def setup_internal_artifacts(config, tasks):
    for task in tasks:
        if (
            task["worker"]["os"] == "linux-bitbar"
            or task["worker"]["os"] == "linux-lambda"
        ):
            task["worker"].setdefault("artifacts", []).append({
                "name": "perftest",
                "path": "workspace/build/perftest",
                "type": "directory",
            })
        else:
            task["worker"].setdefault("artifacts", []).append({
                "name": "perftest",
                "path": "build/perftest",
                "type": "directory",
            })
        yield task


@transforms.add
def add_simpleperf(config, tests):
    app_packages = {
        "fenix": "org.mozilla.fenix",
    }

    def _setup_simpleperf_profiling(test):
        extra_options = test.setdefault("mozharness", {}).setdefault(
            "extra-options", []
        )
        extra_options.extend([
            "--simpleperf",
            "--browsertime-arg=androidSimpleperf=$MOZ_FETCHES_DIR/android-simpleperf",
        ])
        app_data_dir = (
            f"/storage/emulated/0/Android/data/{app_packages[test.get('app')]}/files"
        )
        extra_options.extend([
            "--setenv MOZ_USE_PERFORMANCE_MARKER_FILE=1",
            f"--setenv MOZ_PERFORMANCE_MARKER_DIR={app_data_dir}",
            f"--setenv PERF_SPEW_DIR={app_data_dir}",
            "--setenv IONPERF=func",
            "--setenv JIT_OPTION_onlyInlineSelfHosted=true",
        ])

        fetches = test.setdefault("fetches", {})
        fetches.setdefault("build", []).append({
            "artifact": "target.crashreporter-symbols.zip",
            "extract": False,
        })
        toolchains = [
            "linux64-android-simpleperf-linux-repack",
            "linux64-samply",
        ]
        toolchain_fetches = fetches.setdefault("toolchain", [])
        for toolchain in toolchains:
            if toolchain not in toolchain_fetches:
                toolchain_fetches.append(toolchain)

    for test in tests:
        app = test.get("app")
        if (
            app in app_packages
            and "speedometer3-mobile" in test.get("test-name", "")
            and (
                "no-fission"
                not in (test.get("attributes", {}).get("unittest_variant") or "")
            )
        ):
            np_test = deepcopy(test)
            np_test["test-name"] += "-native-profiling"
            np_test["try-name"] += "-native-profiling"
            _setup_simpleperf_profiling(np_test)

            # On autoland, run a copy of the Speedometer 3 a55 Fenix task
            # with native (Simpleperf) profiling

            is_autoland_job = (
                app == "fenix"
                and "a55" in test.get("test-platform", "")
                and test["attributes"].get("shippable", False)
            )

            if is_autoland_job:
                np_test["run-on-projects"] = ["autoland-only"]
            else:
                np_test["run-on-projects"] = []

            yield np_test

        yield test


@transforms.add
def add_etw_profile(config, tests):

    def _setup_etw_profiling(test):

        extra_options = test.setdefault("mozharness", {}).setdefault(
            "extra-options", []
        )

        extra_options.extend([
            "--etw-profile",
            "--setenv ETW_ENABLED=1",
            "--setenv JIT_OPTION_enableStubFramePointers=true",
            "--setenv JIT_OPTION_onlyInlineSelfHosted=true",
            "--setenv JIT_OPTION_emitInterpreterEntryTrampoline=true",
        ])

        if test.get("app") in ["chrome", "custom-car"]:
            extra_options.extend([
                "--browsertime-arg=chrome.args=--enable-features=EnableEtwExports",
                "--browsertime-arg=chrome.args=--enable-benchmarking",
                "--browsertime-arg=chrome.args=--js-flags=--enable-etw-stack-walking",
                "--browsertime-arg=chrome.args=--js-flags=--interpreted-frames-native-stack",
                "--browsertime-arg=chrome.args=--js-flags=--no-turbo-inlining",
                "--browsertime-arg=chrome.args=--js-flags=--no-maglev-inlining",
                "--browsertime-arg=chrome.args=--js-flags=--no-compact-code-space",
            ])

        if uses_speedometer_3_harness(test):
            test["max-run-time"] = 4200  # seconds
            if "--extra-profiler-run" in extra_options:
                extra_options.remove("--extra-profiler-run")

        fetches = test.setdefault("fetches", {})

        toolchain_fetches = fetches.setdefault("toolchain", [])
        for toolchain in ("win64-samply", "profiler-node-tools"):
            if toolchain not in toolchain_fetches:
                toolchain_fetches.append(toolchain)

        if not is_external_browser(test["app"]):
            fetches.setdefault("build", []).append({
                "artifact": "target.crashreporter-symbols.zip",
                "extract": False,
            })

    for test in tests:
        if "win" in test.get("test-platform", "") and uses_speedometer_3_harness(test):
            np_test = deepcopy(test)
            np_test["test-name"] += "-native-profiling"
            np_test["try-name"] += "-native-profiling"
            _setup_etw_profiling(np_test)

            run_on_projects = test.get("run-on-projects", [])
            if "autoland" in run_on_projects or "trunk" in run_on_projects:
                # On Autoland, run duplicates of the following Windows tasks with native profiling:
                # - Sp3 on Firefox Windows 11 24H2 Shippable (trunk)
                # - Sp3 on Firefox Windows 11 24H2 Ref HW Shippable (trunk)
                # - Sp3 on Firefox Windows 11 24H2 NightlyAsRelease (autoland)
                np_test["run-on-projects"] = ["autoland-only"]
            else:
                np_test["run-on-projects"] = []

            yield np_test

        yield test


@transforms.add
def add_samply_profile(config, tests):
    def _setup_samply_profiling(test):
        extra_options = test.setdefault("mozharness", {}).setdefault(
            "extra-options", []
        )

        if uses_speedometer_3_harness(test):
            test["max-run-time"] = 4200  # seconds
            if "--extra-profiler-run" in extra_options:
                extra_options.remove("--extra-profiler-run")

        extra_options.extend([
            "--samply-profile",
        ])

        fetches = test.setdefault("fetches", {})
        toolchain = fetches.setdefault("toolchain", [])

        if "macos" in test.get("test-platform", ""):
            if "aarch64" in test.get("test-platform", ""):
                toolchains = [
                    "macosx64-aarch64-clang",
                    "macosx64-sdk-toolchain",
                    "macosx64-aarch64-samply",
                    "profiler-node-tools",
                ]
            else:
                toolchains = [
                    "macosx64-clang",
                    "macosx64-sdk-toolchain",
                    "macosx64-samply",
                    "profiler-node-tools",
                ]

            for tool in toolchains:
                if tool not in toolchain:
                    toolchain.append(tool)

        fetches.setdefault("build", []).append({
            "artifact": "target.crashreporter-symbols.zip",
            "extract": False,
        })

    for test in tests:
        if (
            uses_speedometer_3_harness(test)
            and "macos" in test.get("test-platform", "")
            and test.get("app") in ["firefox"]
        ):
            np_test = deepcopy(test)
            np_test["test-name"] += "-native-profiling"
            np_test["try-name"] += "-native-profiling"
            _setup_samply_profiling(np_test)

            run_on_projects = test.get("run-on-projects", [])
            if "autoland" in run_on_projects or "trunk" in run_on_projects:
                # On Autoland, run duplicates of the following macOS tasks with native profiling:
                # - Sp3 on Firefox macOS x86_64 Shippable base variant (trunk)
                # - Sp3 on Firefox macOS AArch64 Shippable  base variant (trunk)
                # - Sp3 on Firefox macOS x86_64 NightlyAsRelease base variant (autoland)
                np_test["run-on-projects"] = ["autoland-only"]
            else:
                np_test["run-on-projects"] = []

            yield np_test

        yield test


@transforms.add
def add_perf_profile(config, tests):
    def _setup_perf_profiling(test):
        extra_options = test.setdefault("mozharness", {}).setdefault(
            "extra-options", []
        )

        if uses_speedometer_3_harness(test):
            test["max-run-time"] = 4200  # seconds
            if "--extra-profiler-run" in extra_options:
                extra_options.remove("--extra-profiler-run")

        extra_options.extend([
            "--perf-profile",
        ])

        fetches = test.setdefault("fetches", {})
        toolchain = fetches.setdefault("toolchain", [])

        if "linux" in test.get("test-platform", ""):
            toolchains = ["linux64-samply", "profiler-node-tools"]
            for tool in toolchains:
                if tool not in toolchain:
                    toolchain.append(tool)

        fetches.setdefault("build", []).append({
            "artifact": "target.crashreporter-symbols.zip",
            "extract": False,
        })

    for test in tests:
        if (
            uses_speedometer_3_harness(test)
            and "linux" in test.get("test-platform", "")
            and test.get("app") == "firefox"
        ):
            np_test = deepcopy(test)
            np_test["test-name"] += "-native-profiling"
            np_test["try-name"] += "-native-profiling"
            _setup_perf_profiling(np_test)

            run_on_projects = test.get("run-on-projects", [])
            if "autoland" in run_on_projects or "trunk" in run_on_projects:
                # On Autoland, run duplicates of the following Linux tasks with native profiling:
                # - Sp3 on Firefox Linux Shippable base variant (trunk)
                # - Sp3 on Firefox Linux NightlyAsRelease base variant (autoland)
                np_test["run-on-projects"] = ["autoland-only"]
            else:
                np_test["run-on-projects"] = []

            yield np_test

        yield test


@transforms.add
def handle_native_profiling_symbol(config, tests):
    for test in tests:
        extra_options = test.get("mozharness", {}).get("extra-options", [])

        native_profiling_args = [
            "--simpleperf",
            "--etw-profile",
            "--samply-profile",
            "--perf-profile",
        ]

        if any(arg in extra_options for arg in native_profiling_args):
            group, symbol = split_symbol(test["treeherder-symbol"])
            test["treeherder-symbol"] = join_symbol(group, f"{symbol}-p")
        yield test


@transforms.add
def mark_ab_profiles_support(config, tests):
    """Mark the tasks that an AB task can be derived from.

    An AB task reuses one of these task definitions to run the test twice on
    the same machine, so that the two profiles can be compared without the
    machine-to-machine differences that separate tasks suffer from. See
    ``mozharness/mozilla/testing/raptor_ab.py``.

    Simpleperf is left out on purpose: ``simpleperf.py`` extracts symbols to a
    directory beside the zip that ``raptor_ab.py`` swaps between runs, so the
    second run would symbolicate against the first run's symbols.
    """
    profiling_args = ("--etw-profile", "--samply-profile", "--perf-profile")

    for test in tests:
        extra_options = test.get("mozharness", {}).get("extra-options", [])
        if (
            any(arg in extra_options for arg in profiling_args)
            and test.get("app") == "firefox"
            and uses_speedometer_3_harness(test)
        ):
            test.setdefault("attributes", {})["supports_ab_profiles"] = True
        yield test


@transforms.add
def add_detect_tasks(config, tests):
    """Adds a task that runs a test in a detect mode.

    It's a copy of the task that runs the test, so the build being tested is
    measured the same way by the two. It only runs on autoland.
    """
    for test in tests:
        if (
            test["test-name"] not in DETECT_TASK_TEST_NAMES
            or test["test-platform"] not in DETECT_TASK_PLATFORMS
        ):
            yield test
            continue

        detect_test = deepcopy(test)
        detect_test["test-name"] += DETECT_TASK_SUFFIX
        detect_test["try-name"] += DETECT_TASK_SUFFIX
        group, symbol = split_symbol(detect_test["treeherder-symbol"])
        detect_test["treeherder-symbol"] = join_symbol(
            group, f"{symbol}{DETECT_TASK_SUFFIX}"
        )
        detect_test["mozharness"]["extra-options"].append(
            f"--detect-mode={DETECT_TASK_MODE}"
        )
        detect_test["run-on-projects"] = ["autoland-only"]
        yield detect_test

        yield test


@transforms.add
def handle_detect_mode(config, tests):
    """Runs the tasks that use a detect mode with the mozharness script that
    tests more than one build, and gives them the time that it takes.

    A detect mode is requested for a task with the --detect-mode mozharness
    option, or for all the tasks of a try push by setting
    MOZ_RAPTOR_DETECT_MODE in their environment. Only Firefox desktop tasks
    use them, and not the ones that profile the browser. A task that has the
    option without being one of those fails the generation of the task graph.
    """
    try_config = config.params.get("try_task_config", {})
    detect_push = bool(try_config.get("env", {}).get("MOZ_RAPTOR_DETECT_MODE"))
    # The tasks of a try push that uses the Gecko profiler only get the
    # --gecko-profile option from a transform that runs after this one.
    profiling_push = bool(try_config.get("gecko-profile"))
    profiling_args = (
        "--gecko-profile",
        "--etw-profile",
        "--samply-profile",
        "--perf-profile",
    )

    for test in tests:
        extra_options = test.get("mozharness", {}).get("extra-options", [])
        has_detect_mode = any(
            option.startswith("--detect-mode") for option in extra_options
        )
        can_detect = (
            test.get("app") == "firefox"
            and "android" not in test["test-platform"]
            and not any(arg in extra_options for arg in profiling_args)
        )
        # A task that has the option keeps the script that knows it on a push
        # that profiles, the script is what leaves its detect mode out then.
        if can_detect and (has_detect_mode or (detect_push and not profiling_push)):
            test["mozharness"]["script"] = MULTI_BUILD_SCRIPT
            test["max-run-time"] = max(test["max-run-time"], DETECT_MODE_MAX_RUN_TIME)
        elif has_detect_mode:
            raise Exception(
                f"{test['test-name']} has a detect mode, but it can't use one. "
                "They are only for the Firefox desktop tasks that don't profile "
                "the browser."
            )
        elif any(option.startswith("--extra-build") for option in extra_options):
            raise Exception(
                f"{test['test-name']} has an extra build to test, but it doesn't "
                "use a detect mode. Only the tasks that use one are run with "
                f"{MULTI_BUILD_SCRIPT}, which is what installs the extra builds."
            )
        yield test


@task_transforms.add
def setup_native_profiling_autoland_retriggers(config, tasks):
    for task in tasks:
        if config.params["project"] == "autoland":
            attrs = task.setdefault("attributes", {})
            raptor_try_name = attrs.get("raptor_try_name", "")
            if "native-profiling" in raptor_try_name and "task_duplicates" in attrs:
                attrs["task_duplicates"] = 1
        yield task
