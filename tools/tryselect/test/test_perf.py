# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import contextlib
import copy
import json
import os
import pathlib
from unittest import mock

import mozunit
import pytest
from tryselect import push
from tryselect.selectors import perf as perf_selector
from tryselect.selectors.perf import (
    MAX_PERF_TASKS,
    InvalidCategoryException,
    InvalidRegressionDetectorQuery,
    PerfParser,
    UnsupportedRepoException,
    run,
)
from tryselect.selectors.perf_preview import plain_display
from tryselect.selectors.perfselector.classification import (
    ClassificationEnum,
    awsy_test_finder,
    check_for_chrome,
    check_for_custom_car,
    check_for_live_sites,
    check_for_profile,
    check_for_safari,
    check_for_safari_tp,
    perftest_test_finder,
    raptor_test_finder,
    talos_test_finder,
)
from tryselect.selectors.perfselector.perfcomparators import (
    ABComparator,
    NoComparableTasks,
)
from tryselect.selectors.perfselector.perfpushinfo import PerfPushInfo

here = pathlib.Path(__file__).absolute().parent
FTG_SAMPLE_PATH = here / "full-task-graph-perf-test.json"

TASKS = [
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-motionmark-animometer-1-3",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-wasm-firefox-wasm-godot-optimizing",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-webaudio",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-speedometer2",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-wasm-firefox-wasm-misc",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-jetstream2",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-ares6",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-wasm-firefox-wasm-misc-optimizing",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-sunspider",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-matrix-react-bench",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-wasm-firefox-wasm-godot-baseline",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-twitch-animation",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-assorted-dom",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-stylebench",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-wasm-firefox-wasm-misc-baseline",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-motionmark-htmlsuite-1-3",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-firefox-unity-webgl",
    "test-linux1804-64-shippable-qr/opt-browsertime-benchmark-wasm-firefox-wasm-godot",
    "test-linux1804-64-shippable-qr/opt-browsertime-amazon",
]


# Create mock copies of the classification enums so that production changes
# don't need test changes. The PerfParser changes for more static categories
# follow these below.
class Platforms(ClassificationEnum):
    ANDROID_A55 = {"value": "android-a55", "index": 0}
    ANDROID = {"value": "android", "index": 1}
    WINDOWS = {"value": "windows", "index": 2}
    LINUX = {"value": "linux", "index": 3}
    MACOSX = {"value": "macosx", "index": 4}
    DESKTOP = {"value": "desktop", "index": 5}


class Apps(ClassificationEnum):
    FIREFOX = {"value": "firefox", "index": 0}
    CHROME = {"value": "chrome", "index": 1}
    GECKOVIEW = {"value": "geckoview", "index": 2}
    FENIX = {"value": "fenix", "index": 3}
    CHROME_M = {"value": "chrome-m", "index": 4}
    SAFARI = {"value": "safari", "index": 5}
    CHROMIUM_RELEASE = {"value": "custom-car", "index": 6}
    CHROMIUM_RELEASE_M = {"value": "cstm-car-m", "index": 7}
    SAFARI_TP = {"value": "safari-tp", "index": 8}


class Suites(ClassificationEnum):
    RAPTOR = {"value": "raptor", "index": 0}
    TALOS = {"value": "talos", "index": 1}
    AWSY = {"value": "awsy", "index": 2}
    PERFTEST = {"value": "perftest", "index": 3}


class Variants(ClassificationEnum):
    BYTECODE_CACHED = {"value": "bytecode-cached", "index": 0}
    LIVE_SITES = {"value": "live-sites", "index": 1}
    PROFILING = {"value": "profiling", "index": 2}
    SWR = {"value": "swr", "index": 3}


# Patch at a global level since we shouldn't need any other settings
perf_selector.Platforms = Platforms
perf_selector.Apps = Apps
perf_selector.Suites = Suites
perf_selector.Variants = Variants

TEST_PLATFORMS = {
    Platforms.ANDROID_A55.value: {
        "query": {
            Suites.PERFTEST.value: "'android 'a55",
            "default": "'android 'a55 'shippable 'aarch64",
        },
        "platform": Platforms.ANDROID.value,
    },
    Platforms.ANDROID.value: {
        # The android, and android-a55 queries are expected to be the same,
        # we don't want to run the tests on other mobile platforms.
        "query": {
            Suites.PERFTEST.value: "'android",
            "default": "'android 'a55 'shippable 'aarch64",
        },
        "platform": Platforms.ANDROID.value,
    },
    Platforms.WINDOWS.value: {
        "query": {
            Suites.PERFTEST.value: "'windows",
            "default": "!-32 !10-64 ^test-windows 'shippable",
        },
        "platform": Platforms.DESKTOP.value,
    },
    Platforms.LINUX.value: {
        "query": {
            Suites.PERFTEST.value: "'linux",
            "default": "!clang 'linux 'shippable",
        },
        "platform": Platforms.DESKTOP.value,
    },
    Platforms.MACOSX.value: {
        "query": {
            Suites.PERFTEST.value: "'macosx",
            "default": "'osx 'shippable",
        },
        "platform": Platforms.DESKTOP.value,
    },
    Platforms.DESKTOP.value: {
        "query": {
            Suites.PERFTEST.value: "!android",
            "default": "!android 'shippable !-32 !clang",
        },
        "platform": Platforms.DESKTOP.value,
    },
}

TEST_APPS = {
    Apps.FIREFOX.value: {
        "query": "!chrom !geckoview !fenix !safari !m-car !safari-tp",
        "platforms": [Platforms.DESKTOP.value],
    },
    Apps.CHROME.value: {
        "query": "'chrome",
        "negation": "!chrom",
        "restriction": check_for_chrome,
        "platforms": [Platforms.DESKTOP.value],
    },
    Apps.GECKOVIEW.value: {
        "query": "'geckoview",
        "negation": "!geckoview",
        "platforms": [Platforms.ANDROID.value],
    },
    Apps.FENIX.value: {
        "query": "'fenix",
        "negation": "!fenix",
        "platforms": [Platforms.ANDROID.value],
    },
    Apps.CHROME_M.value: {
        "query": "'chrome-m",
        "negation": "!chrom",
        "restriction": check_for_chrome,
        "platforms": [Platforms.ANDROID.value],
    },
    Apps.SAFARI.value: {
        "query": "'safari",
        "negation": "!safari",
        "restriction": check_for_safari,
        "platforms": [Platforms.MACOSX.value],
    },
    Apps.SAFARI_TP.value: {
        "query": "'safari-tp",
        "negation": "!safari-tp",
        "restriction": check_for_safari_tp,
        "platforms": [Platforms.MACOSX.value],
    },
    Apps.CHROMIUM_RELEASE.value: {
        "query": "'m-car",
        "negation": "!m-car",
        "restriction": check_for_custom_car,
        "platforms": [
            Platforms.LINUX.value,
            Platforms.WINDOWS.value,
            Platforms.MACOSX.value,
        ],
    },
    Apps.CHROMIUM_RELEASE_M.value: {
        "query": "'m-car",
        "negation": "!m-car",
        "restriction": check_for_custom_car,
        "platforms": [Platforms.ANDROID.value],
    },
}

TEST_SUITES = {
    Suites.RAPTOR.value: {
        "apps": list(TEST_APPS.keys()),
        "platforms": list(TEST_PLATFORMS.keys()),
        "variants": [
            Variants.LIVE_SITES.value,
            Variants.PROFILING.value,
            Variants.BYTECODE_CACHED.value,
        ],
        "task-specifier": "browsertime",
        "task-test-finder": raptor_test_finder,
        "framework": 13,
    },
    Suites.TALOS.value: {
        "apps": [Apps.FIREFOX.value],
        "platforms": [Platforms.DESKTOP.value],
        "variants": [
            Variants.PROFILING.value,
            Variants.SWR.value,
        ],
        "task-specifier": "talos",
        "task-test-finder": talos_test_finder,
        "framework": 1,
    },
    Suites.AWSY.value: {
        "apps": [Apps.FIREFOX.value],
        "platforms": [Platforms.DESKTOP.value],
        "variants": [],
        "task-specifier": "awsy",
        "task-test-finder": awsy_test_finder,
        "framework": 4,
    },
    Suites.PERFTEST.value: {
        "apps": list(TEST_APPS.keys()),
        "platforms": list(TEST_PLATFORMS.keys()),
        "variants": [],
        "task-specifier": "perftest",
        "task-test-finder": perftest_test_finder,
        "framework": 15,
    },
}

TEST_VARIANTS = {
    Variants.BYTECODE_CACHED.value: {
        "query": "'bytecode",
        "negation": "!bytecode",
        "platforms": [Platforms.DESKTOP.value],
        "apps": [Apps.FIREFOX.value],
    },
    Variants.LIVE_SITES.value: {
        "query": "'live",
        "negation": "!live",
        "restriction": check_for_live_sites,
        "platforms": [Platforms.DESKTOP.value, Platforms.ANDROID.value],
        "apps": list(PerfParser.apps.keys()),
    },
    Variants.PROFILING.value: {
        "query": "'profil",
        "negation": "!profil",
        "restriction": check_for_profile,
        "platforms": [Platforms.DESKTOP.value, Platforms.ANDROID.value],
        "apps": [Apps.FIREFOX.value, Apps.GECKOVIEW.value, Apps.FENIX.value],
    },
    Variants.SWR.value: {
        "query": "'swr",
        "negation": "!swr",
        "platforms": [Platforms.DESKTOP.value],
        "apps": [Apps.FIREFOX.value],
    },
}

TEST_CATEGORIES = {
    "Pageload": {
        "query": {
            Suites.RAPTOR.value: ["'browsertime 'tp6"],
        },
        "suites": [Suites.RAPTOR.value],
        "tasks": [],
        "description": "",
    },
    "Pageload (essential)": {
        "query": {
            Suites.RAPTOR.value: ["'browsertime 'tp6 'essential"],
        },
        "variant-restrictions": {Suites.RAPTOR.value: []},
        "suites": [Suites.RAPTOR.value],
        "tasks": [],
        "description": "",
    },
    "Responsiveness": {
        "query": {
            Suites.RAPTOR.value: ["'browsertime 'responsive"],
        },
        "suites": [Suites.RAPTOR.value],
        "variant-restrictions": {Suites.RAPTOR.value: []},
        "tasks": [],
        "description": "",
    },
    "Benchmarks": {
        "query": {
            Suites.RAPTOR.value: ["'browsertime 'benchmark"],
        },
        "suites": [Suites.RAPTOR.value],
        "variant-restrictions": {Suites.RAPTOR.value: []},
        "tasks": [],
        "description": "",
    },
    "DAMP (Devtools)": {
        "query": {
            Suites.TALOS.value: ["'talos 'damp"],
        },
        "suites": [Suites.TALOS.value],
        "tasks": [],
        "description": "",
    },
    "Talos PerfTests": {
        "query": {
            Suites.TALOS.value: ["'talos"],
        },
        "suites": [Suites.TALOS.value],
        "tasks": [],
        "description": "",
    },
    "Resource Usage": {
        "query": {
            Suites.TALOS.value: ["'talos 'xperf | 'tp5"],
            Suites.RAPTOR.value: ["'power 'osx"],
            Suites.AWSY.value: ["'awsy"],
        },
        "suites": [Suites.TALOS.value, Suites.RAPTOR.value, Suites.AWSY.value],
        "platform-restrictions": [Platforms.DESKTOP.value],
        "variant-restrictions": {
            Suites.RAPTOR.value: [],
            Suites.TALOS.value: [],
        },
        "app-restrictions": {
            Suites.RAPTOR.value: [Apps.FIREFOX.value],
            Suites.TALOS.value: [Apps.FIREFOX.value],
        },
        "tasks": [],
        "description": "",
    },
    "Graphics, & Media Playback": {
        "query": {
            # XXX This might not be an exhaustive list for talos atm
            Suites.TALOS.value: ["'talos 'svgr | 'bcv | 'webgl"],
            Suites.RAPTOR.value: ["'browsertime 'youtube-playback"],
        },
        "suites": [Suites.TALOS.value, Suites.RAPTOR.value],
        "variant-restrictions": {Suites.RAPTOR.value: []},
        "tasks": [],
        "description": "",
    },
    "Machine Learning": {
        "query": {
            Suites.PERFTEST.value: ["'perftest '-ml-"],
        },
        "suites": [Suites.PERFTEST.value],
        "platform-restrictions": [
            Platforms.DESKTOP.value,
            Platforms.LINUX.value,
            Platforms.MACOSX.value,
            Platforms.WINDOWS.value,
        ],
        "app-restrictions": {
            Suites.PERFTEST.value: [
                Apps.FIREFOX.value,
            ],
        },
        "tasks": [],
        "description": (
            "A set of tests used to test machine learning performance in Firefox."
        ),
    },
}


@pytest.fixture(autouse=True)
def selection_history_file(tmp_path, monkeypatch):
    path = tmp_path / "try_perf_selection_history.json"
    monkeypatch.setattr(perf_selector, "history_file", path)
    return path


@contextlib.contextmanager
def category_reset():
    try:
        original_categories = PerfParser.categories
        yield
    finally:
        PerfParser.categories = original_categories


def setup_perfparser():
    PerfParser.categories = TEST_CATEGORIES
    PerfParser.variants = TEST_VARIANTS
    PerfParser.suites = TEST_SUITES
    PerfParser.platforms = TEST_PLATFORMS
    PerfParser.apps = TEST_APPS
    PerfParser.push_info = PerfPushInfo()


@pytest.mark.parametrize(
    "category_options, expected_counts, unique_categories, missing",
    [
        # Default should show the premade live category, but no chrome or android
        # The benchmark desktop category should be visible in all configurations
        # except for when there are requested apps/variants/platforms
        (
            {},
            96,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload macosx": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Resource Usage desktop": {
                    "awsy": ["'awsy", "!android 'shippable !-32 !clang"],
                    "raptor": [
                        "'power 'osx",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                    "talos": [
                        "'talos 'xperf | 'tp5",
                        "!android 'shippable !-32 !clang",
                        "!profil",
                        "!swr",
                    ],
                },
                "Machine Learning desktop firefox": {
                    "perftest": [
                        "'perftest '-ml-",
                        "!android",
                        "!chrom !geckoview !fenix !safari !m-car !safari-tp",
                    ],
                },
            },
            [
                "Responsiveness android-p2 geckoview",
            ],
        ),  # Default settings
        (
            {"live_sites": True},
            110,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload macosx": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "!bytecode",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload macosx live-sites": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "'live",
                        "!bytecode",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                },
            },
            [
                "Responsiveness android-p2 geckoview",
                "Benchmarks desktop firefox profiling",
                "Talos desktop live-sites",
                "Talos desktop profiling+swr",
                "Benchmarks desktop firefox live-sites+profiling"
                "Benchmarks desktop firefox live-sites",
            ],
        ),
        (
            {"live_sites": True, "safari": True},
            116,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!profil",
                        "!chrom",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload macosx safari": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "'safari",
                        "!bytecode",
                        "!profil",
                    ]
                },
                "Pageload macosx safari live-sites": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "'safari",
                        "'live",
                        "!bytecode",
                        "!profil",
                    ],
                },
            },
            [
                "Pageload linux safari",
                "Pageload desktop safari",
            ],
        ),
        (
            {"safari-tp": True},
            96,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload macosx": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
            },
            [
                "Pageload linux safari-tp",
                "Pageload windows safari-tp",
                "Pageload desktop safari-tp",
            ],
        ),
        (
            {"live_sites": True, "chrome": True},
            146,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!profil",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload macosx live-sites": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'osx 'shippable",
                        "'live",
                        "!bytecode",
                        "!profil",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                },
            },
            [
                "Responsiveness android-p2 geckoview",
                "Firefox Pageload linux chrome",
                "Talos PerfTests desktop swr",
            ],
        ),
        (
            {"android": True},
            96,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                },
                "Responsiveness android-a55 geckoview": {
                    "raptor": [
                        "'browsertime 'responsive",
                        "'android 'a55 'shippable 'aarch64",
                        "'geckoview",
                        "!live",
                        "!profil",
                    ],
                },
            },
            [
                "Responsiveness android-a55 chrome-m",
                "Firefox Pageload android",
            ],
        ),
        (
            {"android": True, "chrome": True},
            126,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!live",
                        "!profil",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                },
                "Responsiveness android-a55 chrome-m": {
                    "raptor": [
                        "'browsertime 'responsive",
                        "'android 'a55 'shippable 'aarch64",
                        "'chrome-m",
                        "!live",
                        "!profil",
                    ],
                },
            },
            ["Responsiveness android-p2 chrome-m", "Resource Usage android"],
        ),
        (
            {"android": True, "chrome": True, "profile": True},
            164,
            {
                "Benchmarks desktop": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!android 'shippable !-32 !clang",
                        "!bytecode",
                        "!live",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Talos PerfTests desktop profiling": {
                    "talos": [
                        "'talos",
                        "!android 'shippable !-32 !clang",
                        "'profil",
                        "!swr",
                    ]
                },
            },
            [
                "Resource Usage desktop profiling",
                "DAMP (Devtools) desktop chrome",
                "Resource Usage android",
            ],
        ),
        (
            {"android": True, "fenix": True},
            96,
            {
                "Pageload android-a55": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'android 'a55 'shippable 'aarch64",
                        "!live",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ]
                },
                "Pageload android-a55 fenix": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'android 'a55 'shippable 'aarch64",
                        "'fenix",
                        "!live",
                        "!profil",
                    ]
                },
            },
            [
                "Resource Usage desktop profiling",
                "DAMP (Devtools) desktop chrome",
                "Resource Usage android",
            ],
        ),
        # Show all available windows tests, no other platform should exist
        # including the desktop catgeory
        (
            {"requested_platforms": ["windows"]},
            16,
            {
                "Benchmarks windows firefox": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "!-32 !10-64 ^test-windows 'shippable",
                        "!chrom !geckoview !fenix !safari !m-car !safari-tp",
                        "!bytecode",
                        "!live",
                        "!profil",
                    ]
                },
            },
            [
                "Resource Usage desktop",
                "Benchmarks desktop",
                "Benchmarks linux firefox bytecode-cached+profiling",
            ],
        ),
        # Can't have fenix on the windows platform
        (
            {"requested_platforms": ["windows"], "requested_apps": ["fenix"]},
            0,
            {},
            ["Benchmarks desktop"],
        ),
        # There should be no global categories available, only fenix
        (
            {
                "requested_platforms": ["android"],
                "requested_apps": ["fenix"],
                "android": True,
            },
            10,
            {
                "Pageload android fenix": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'android 'a55 'shippable 'aarch64",
                        "'fenix",
                        "!live",
                        "!profil",
                    ],
                }
            },
            ["Benchmarks desktop", "Pageload (live) android"],
        ),
        # Test with multiple apps
        (
            {
                "requested_platforms": ["android"],
                "requested_apps": ["fenix", "geckoview"],
                "android": True,
            },
            15,
            {
                "Benchmarks android geckoview": {
                    "raptor": [
                        "'browsertime 'benchmark",
                        "'android 'a55 'shippable 'aarch64",
                        "'geckoview",
                        "!live",
                        "!profil",
                    ],
                },
                "Pageload android fenix": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'android 'a55 'shippable 'aarch64",
                        "'fenix",
                        "!live",
                        "!profil",
                    ],
                },
            },
            [
                "Benchmarks desktop",
                "Pageload android fenix live-sites",
            ],
        ),
        # Variants are inclusive, so we'll see the variant alongside the
        # base here for fenix
        (
            {
                "requested_variants": ["live-sites"],
                "requested_apps": ["fenix"],
                "android": True,
            },
            24,
            {
                "Pageload android-a55 fenix": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'android 'a55 'shippable 'aarch64",
                        "'fenix",
                        "!profil",
                    ],
                },
                "Pageload android-a55 fenix live-sites": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "'android 'a55 'shippable 'aarch64",
                        "'fenix",
                        "'live",
                        "!profil",
                    ],
                },
            },
            [
                "Benchmarks desktop",
                "Pageload (live) android",
                "Pageload android-p2 fenix live-sites",
            ],
        ),
        # We should only see the base and the live-site variants here for windows
        (
            {
                "requested_variants": ["live-sites"],
                "requested_platforms": ["windows"],
                "android": True,
            },
            18,
            {
                "Responsiveness windows firefox": {
                    "raptor": [
                        "'browsertime 'responsive",
                        "!-32 !10-64 ^test-windows 'shippable",
                        "!chrom !geckoview !fenix !safari !m-car !safari-tp",
                        "!bytecode",
                        "!profil",
                    ],
                },
                "Pageload windows live-sites": {
                    "raptor": [
                        "'browsertime 'tp6",
                        "!-32 !10-64 ^test-windows 'shippable",
                        "'live",
                        "!bytecode",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                },
                "Graphics, & Media Playback windows": {
                    "raptor": [
                        "'browsertime 'youtube-playback",
                        "!-32 !10-64 ^test-windows 'shippable",
                        "!bytecode",
                        "!profil",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                    "talos": [
                        "'talos 'svgr | 'bcv | 'webgl",
                        "!-32 !10-64 ^test-windows 'shippable",
                        "!profil",
                        "!swr",
                    ],
                },
                "Machine Learning windows": {
                    "perftest": [
                        "'perftest '-ml-",
                        "'windows",
                        "!chrom",
                        "!safari",
                        "!m-car",
                        "!safari-tp",
                    ],
                },
            },
            [
                "Benchmarks desktop",
                "Pageload (live) android",
                "Talos desktop live-sites",
                "Talos android",
                "Graphics, & Media Playback windows live-sites",
            ],
        ),
    ],
)
def test_category_expansion(
    category_options, expected_counts, unique_categories, missing
):
    # Set the categories, and variants to expand
    setup_perfparser()

    # Expand the categories, then either check if the unique_categories,
    # exist or are missing from the categories
    expanded_cats = PerfParser.get_categories(**category_options)

    assert len(expanded_cats) == expected_counts
    assert not any([expanded_cats.get(ucat, None) is not None for ucat in missing])
    assert all([
        expanded_cats.get(ucat, None) is not None for ucat in unique_categories.keys()
    ])

    # Ensure that the queries are as expected
    for cat_name, cat_query in unique_categories.items():
        # Don't use get here because these fields should always exist
        assert cat_query == expanded_cats[cat_name]["queries"]


@pytest.mark.parametrize(
    "category_options, call_counts",
    [
        (
            {},
            0,
        ),
        (
            {"non_pgo": True},
            88,
        ),
    ],
)
def test_category_expansion_with_non_pgo_flag(category_options, call_counts):
    PerfParser.categories = TEST_CATEGORIES
    PerfParser.variants = TEST_VARIANTS

    expanded_cats = PerfParser.get_categories(**category_options)

    non_shippable_count = 0
    for cat_name in expanded_cats:
        queries = str(expanded_cats[cat_name].get("queries", None))
        if "!shippable !nightlyasrelease" in queries and "'shippable" not in queries:
            non_shippable_count += 1

    assert non_shippable_count == call_counts


@pytest.mark.parametrize(
    "options, call_counts, log_ind, expected_log_message",
    [
        (
            {},
            [10, 2, 2, 10, 2, 1],
            2,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=13\n"
            ),
        ),
        (
            {"query": "'Pageload 'linux 'firefox"},
            [10, 2, 2, 10, 2, 1],
            2,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=13\n"
            ),
        ),
        (
            {"cached_revision": "cached_base_revision"},
            [10, 1, 1, 11, 2, 0],
            3,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=cached_base_revision&newRev=revision&"
                "baseRepo=try&newRepo=try&framework=13\n"
            ),
        ),
        (
            {"dry_run": True},
            [10, 1, 1, 4, 2, 0],
            2,
            (
                "If you need any help, you can find us in the #perf-help Matrix channel:\n"
                "https://matrix.to/#/#perf-help:mozilla.org\n"
            ),
        ),
        (
            {"cached_revision": "cached_base_revision", "single_run": True},
            [10, 1, 1, 4, 2, 0],
            2,
            (
                "If you need any help, you can find us in the #perf-help Matrix channel:\n"
                "https://matrix.to/#/#perf-help:mozilla.org\n"
            ),
        ),
        (
            {"show_all": True},
            [1, 2, 2, 8, 2, 1],
            0,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=1\n"
            ),
        ),
        (
            {"show_all": True, "query": "'shippable !32 speedometer 'firefox"},
            [1, 2, 2, 8, 2, 1],
            0,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=1\n"
            ),
        ),
        (
            {"single_run": True},
            [10, 1, 1, 4, 2, 0],
            2,
            (
                "If you need any help, you can find us in the #perf-help Matrix channel:\n"
                "https://matrix.to/#/#perf-help:mozilla.org\n"
            ),
        ),
        (
            {"detect_changes": True},
            [11, 2, 2, 10, 2, 1],
            2,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=13\n"
            ),
        ),
        (
            {"tests": ["amazon"]},
            [7, 2, 2, 10, 2, 1],
            2,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=13\n"
            ),
        ),
        (
            {"tests": ["amazon"], "alert": "000"},
            [0, 2, 2, 9, 2, 1],
            1,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=1\n"
            ),
        ),
        (
            {"tests": ["amazon"], "show_all": True},
            [1, 2, 2, 8, 2, 1],
            0,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-results?"
                "baseRev=revision&newRev=revision&baseRepo=try&newRepo=try&framework=1\n"
            ),
        ),
    ],
)
@pytest.mark.skipif(os.name == "nt", reason="fzf not installed on host")
def test_full_run(options, call_counts, log_ind, expected_log_message):
    with mock.patch("tryselect.selectors.perf.push_to_try") as ptt, mock.patch(
        "tryselect.selectors.perf.run_fzf"
    ) as fzf, mock.patch(
        "tryselect.selectors.perf.get_repository_object", new=mock.MagicMock()
    ), mock.patch(
        "tryselect.selectors.perf.LogProcessor.revision",
        new_callable=mock.PropertyMock,
        return_value="revision",
    ) as logger, mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision",
    ) as ccr, mock.patch(
        "tryselect.selectors.perf.PerfParser.save_revision_treeherder"
    ) as srt, mock.patch(
        "tryselect.selectors.perf.print",
    ) as perf_print, mock.patch(
        "tryselect.selectors.perf.PerfParser.set_categories_for_test"
    ) as tests_mock, mock.patch("tryselect.selectors.perf.requests") as requests_mock:

        def test_mock_func(*args, **kwargs):
            """Used for testing any --test functionality."""
            PerfParser.categories = {
                "test 1": {
                    "query": {"raptor": ["test 1"]},
                    "suites": ["raptor"],
                    "tasks": [],
                    "description": "",
                },
                "test 2": {
                    "query": {"raptor": ["test 2"]},
                    "suites": ["raptor"],
                    "tasks": [],
                    "description": "",
                },
                "amazon": {
                    "query": {"raptor": ["amazon"]},
                    "suites": ["raptor"],
                    "tasks": [],
                    "description": "",
                },
            }
            fzf.side_effect = [
                ["", ["test 1 windows firefox"]],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
            ]
            return ["task 1", "task 2", "amazon"]

        tests_mock.side_effect = test_mock_func

        get_mock = mock.MagicMock()
        get_mock.status_code.return_value = 200
        get_mock.json.return_value = {"tasks": ["task 1", "task 2"]}
        requests_mock.get.return_value = get_mock

        fzf_side_effects = [
            ["", ["Benchmarks linux"]],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", ["Perftest Change Detector"]],
        ]
        # Number of side effects for fzf should always be greater than
        # or equal to the number of calls expected
        assert len(fzf_side_effects) >= call_counts[0]

        fzf.side_effect = fzf_side_effects
        ccr.return_value = options.get("cached_revision", None)
        ptt.return_value = None

        options["push_to_vcs"] = True
        with category_reset():
            run(**options)

        assert fzf.call_count == call_counts[0]
        assert ptt.call_count == call_counts[1]
        assert logger.call_count == call_counts[2]
        assert perf_print.call_count == call_counts[3]
        assert ccr.call_count == call_counts[4]
        assert srt.call_count == call_counts[5]
        assert perf_print.call_args_list[log_ind][0][0] == expected_log_message

        reuse_messages = [
            call[0][0]
            for call in perf_print.call_args_list
            if call[0] and call[0][0].startswith("Reusing the cached base push")
        ]
        if "cached_revision" in options and not (
            options.get("dry_run") or options.get("single_run")
        ):
            assert len(reuse_messages) == 1
            assert "cached_base_revision" in reuse_messages[0]
            assert "--clear-cache" in reuse_messages[0]
        else:
            assert not reuse_messages

        base_revision = options.get("cached_revision", "revision")
        new_commit_message = ptt.call_args[0][1]
        has_base_push = not (options.get("dry_run") or options.get("single_run"))
        assert (
            f"\n\nPerf base revision={base_revision}\nPerf framework="
            in new_commit_message
        ) == has_base_push

        if options.get("alert"):
            assert new_commit_message.startswith(
                f"Perf alert summary id={options['alert']}\n"
                "Alert summary: https://treeherder.mozilla.org/perfherder/alerts"
                f"?id={options['alert']}"
            )


@pytest.mark.parametrize(
    "options, call_counts, log_ind, expected_log_message",
    [
        (
            {"tests": ["amazon"], "show_all": True},
            [1, 2, 0, 8, 2, 1],
            0,
            (
                "\n!!!NOTE!!!\n You'll be able to find a performance comparison "
                "here once the tests are complete (the autodetected framework "
                "selection may not show all of your tests):\n"
                " https://perf.compare/compare-lando-results?"
                "landoInstance=lando-test&baseLando=42&newLando=43&"
                "baseRepo=try&newRepo=try&framework=1\n"
            ),
        ),
    ],
)
@pytest.mark.skipif(os.name == "nt", reason="fzf not installed on host")
def test_full_run_lando(
    mock_push_to_lando_try, options, call_counts, log_ind, expected_log_message
):
    with mock_push_to_lando_try as ptt_lando, mock.patch(
        "tryselect.selectors.perf.should_push_to_vcs",
        return_value=False,
    ), mock.patch("tryselect.selectors.perf.push_to_try") as ptt, mock.patch(
        "tryselect.selectors.perf.run_fzf"
    ) as fzf, mock.patch(
        "tryselect.selectors.perf.get_repository_object", new=mock.MagicMock()
    ), mock.patch(
        "tryselect.selectors.perf.LogProcessor.revision",
        new_callable=mock.PropertyMock,
        return_value="revision",
    ) as logger, mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision",
    ) as ccr, mock.patch(
        "tryselect.selectors.perf.PerfParser.save_revision_treeherder"
    ) as srt, mock.patch(
        "tryselect.selectors.perf.print",
    ) as perf_print, mock.patch(
        "tryselect.selectors.perf.PerfParser.set_categories_for_test"
    ) as tests_mock, mock.patch("tryselect.selectors.perf.requests") as requests_mock:

        def test_mock_func(*args, **kwargs):
            """Used for testing any --test functionality."""
            PerfParser.categories = {
                "test 1": {
                    "query": {"raptor": ["test 1"]},
                    "suites": ["raptor"],
                    "tasks": [],
                    "description": "",
                },
                "test 2": {
                    "query": {"raptor": ["test 2"]},
                    "suites": ["raptor"],
                    "tasks": [],
                    "description": "",
                },
                "amazon": {
                    "query": {"raptor": ["amazon"]},
                    "suites": ["raptor"],
                    "tasks": [],
                    "description": "",
                },
            }

            fzf.side_effect = [
                ["", ["test 1 windows firefox"]],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
                ["", TASKS],
            ]
            return ["task 1", "task 2", "amazon"]

        tests_mock.side_effect = test_mock_func

        get_mock = mock.MagicMock()
        get_mock.status_code.return_value = 200
        get_mock.json.return_value = {"tasks": ["task 1", "task 2"]}
        requests_mock.get.return_value = get_mock

        # Get the Lando return data from the fixture, and use it to build the return
        # values for the subsequent calls to PTT
        ptt_lando_job = ptt_lando.return_value
        ptt_lando_job2 = ptt_lando_job.copy()
        ptt_lando_job2["lando_job_id"] += 1
        ptt.side_effect = [ptt_lando_job, ptt_lando_job2]

        fzf_side_effects = [
            ["", ["Benchmarks linux"]],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", ["Perftest Change Detector"]],
        ]
        # Number of side effects for fzf should always be greater than
        # or equal to the number of calls expected
        assert len(fzf_side_effects) >= call_counts[0]

        fzf.side_effect = fzf_side_effects
        ccr.return_value = options.get("cached_revision", None)

        options["push_to_vcs"] = False
        with category_reset():
            run(**options)

        assert fzf.call_count == call_counts[0]
        assert ptt.call_count == call_counts[1]
        assert logger.call_count == call_counts[2]
        assert perf_print.call_count == call_counts[3]
        assert ccr.call_count == call_counts[4]
        assert srt.call_count == call_counts[5]
        assert perf_print.call_args_list[log_ind][0][0] == expected_log_message
        assert ptt.call_args[0][1].endswith(
            "\n\nPerf base lando job=lando-test/42\nPerf framework=1"
        )


@pytest.mark.parametrize(
    "push_info, push_to_vcs, expected",
    [
        ({}, True, ""),
        ({}, False, ""),
        (
            {"base_revision": "2b04563b5", "framework": 13},
            True,
            "\n\nPerf base revision=2b04563b5\nPerf framework=13",
        ),
        (
            {"base_lando_commit_id": 42, "lando_instance": "lando-test"},
            True,
            "",
        ),
        (
            {
                "base_lando_commit_id": 42,
                "lando_instance": "lando-test",
                "framework": 1,
            },
            False,
            "\n\nPerf base lando job=lando-test/42\nPerf framework=1",
        ),
        # With a cached base push, nothing was pushed yet to learn the instance from.
        (
            {"base_lando_commit_id": 42, "framework": 1},
            False,
            "\n\nPerf base lando job=lando-current/42\nPerf framework=1",
        ),
        ({"base_revision": "2b04563b5"}, False, ""),
    ],
)
def test_get_base_push_info(push_info, push_to_vcs, expected):
    with mock.patch(
        "tryselect.selectors.perf.PerfParser.determine_lando_instance",
        return_value="lando-current",
    ), mock.patch.object(PerfParser, "push_info", PerfPushInfo(**push_info)):
        assert PerfParser.get_base_push_info(push_to_vcs) == expected


@pytest.mark.parametrize(
    "options, call_counts, log_ind, expected_log_message, expected_failure",
    [
        (
            {"detect_changes": True},
            [11, 0, 0, 2, 1],
            1,
            (
                "Executing raptor queries: 'browsertime 'benchmark, !clang 'linux "
                "'shippable, !bytecode, !live, !profil, !chrom, !safari, !m-car, !safari-tp"
            ),
            InvalidRegressionDetectorQuery,
        ),
    ],
)
@pytest.mark.skipif(os.name == "nt", reason="fzf not installed on host")
def test_change_detection_task_injection_failure(
    options,
    call_counts,
    log_ind,
    expected_log_message,
    expected_failure,
):
    setup_perfparser()

    with mock.patch("tryselect.selectors.perf.push_to_try") as ptt, mock.patch(
        "tryselect.selectors.perf.run_fzf"
    ) as fzf, mock.patch(
        "tryselect.selectors.perf.get_repository_object", new=mock.MagicMock()
    ), mock.patch(
        "tryselect.selectors.perf.LogProcessor.revision",
        new_callable=mock.PropertyMock,
        return_value="revision",
    ) as logger, mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision"
    ) as ccr, mock.patch(
        "tryselect.selectors.perf.print",
    ) as perf_print:
        fzf_side_effects = [
            ["", ["Benchmarks linux"]],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
            ["", TASKS],
        ]
        assert len(fzf_side_effects) >= call_counts[0]

        fzf.side_effect = fzf_side_effects

        with pytest.raises(expected_failure):
            run(**options)

        assert fzf.call_count == call_counts[0]
        assert ptt.call_count == call_counts[1]
        assert logger.call_count == call_counts[2]
        assert perf_print.call_count == call_counts[3]
        assert ccr.call_count == call_counts[4]
        assert perf_print.call_args_list[log_ind][0][0] == expected_log_message


@pytest.mark.parametrize(
    "query, should_fail",
    [
        (
            {
                "query": {
                    # Raptor has all variants available so it
                    # should fail on this category
                    "raptor": ["browsertime 'live"],
                }
            },
            True,
        ),
        (
            {
                "query": {
                    # Awsy has no variants defined so it shouldn't fail
                    # on a query like this
                    "awsy": ["browsertime 'live"],
                }
            },
            False,
        ),
    ],
)
def test_category_rules(query, should_fail):
    # Set the categories, and variants to expand
    PerfParser.categories = {"test-live": query}
    PerfParser.variants = TEST_VARIANTS

    if should_fail:
        with pytest.raises(InvalidCategoryException):
            PerfParser.run_category_checks()
    else:
        assert PerfParser.run_category_checks()

    # Reset the categories, and variants to expand
    PerfParser.categories = TEST_CATEGORIES
    PerfParser.variants = TEST_VARIANTS


@pytest.mark.parametrize(
    "args, load_data, return_value, call_counts, exists_cache_file",
    [
        (
            (
                [],
                "base_commit",
            ),
            {
                "base_commit": [
                    {
                        "base_revision_treeherder": "2b04563b5",
                        "date": "2023-03-31",
                        "tasks": [],
                    },
                ],
            },
            "2b04563b5",
            [1, 0],
            True,
        ),
        (
            (
                ["task-a"],
                "subset_base_commit",
            ),
            {
                "subset_base_commit": [
                    {
                        "base_revision_treeherder": "2b04563b5",
                        "date": "2023-03-31",
                        "tasks": ["task-a", "task-b"],
                    },
                ],
            },
            "2b04563b5",
            [1, 0],
            True,
        ),
        (
            ([], "not_exist_cached_base_commit"),
            {
                "base_commit": [
                    {
                        "base_revision_treeherder": "2b04563b5",
                        "date": "2023-03-31",
                        "tasks": [],
                    },
                ],
            },
            None,
            [1, 0],
            True,
        ),
        (
            (
                ["task-a", "task-b"],
                "superset_base_commit",
            ),
            {
                "superset_base_commit": [
                    {
                        "base_revision_treeherder": "2b04563b5",
                        "date": "2023-03-31",
                        "tasks": ["task-a"],
                    },
                ],
            },
            None,
            [1, 0],
            True,
        ),
        (
            ([], None),
            {},
            None,
            [1, 1],
            True,
        ),
        (
            ([], None),
            {},
            None,
            [0, 0],
            False,
        ),
    ],
)
def test_check_cached_revision(
    args, load_data, return_value, call_counts, exists_cache_file
):
    with mock.patch("tryselect.selectors.perf.json.load") as load, mock.patch(
        "tryselect.selectors.perf.json.dump"
    ) as dump, mock.patch(
        "tryselect.selectors.perf.pathlib.Path.is_file"
    ) as is_file, mock.patch("tryselect.selectors.perf.pathlib.Path.open"):
        load.return_value = load_data
        is_file.return_value = exists_cache_file
        result = PerfParser.check_cached_revision(*args)

        assert load.call_count == call_counts[0]
        assert dump.call_count == call_counts[1]
        assert result == return_value


@pytest.mark.parametrize(
    "cached_lando_instance, current_lando_instance, expected_return",
    [
        # Cache from old lando, current push on new lando -> miss
        ("lando-prod", "lando-prod-2025", None),
        # Cache from new lando, current push on old lando -> miss
        ("lando-prod-2025", "lando-prod", None),
        # Both on the same (new) lando -> hit
        ("lando-prod-2025", "lando-prod-2025", "2b04563b5"),
    ],
)
def test_check_cached_revision_lando_instance_change(
    cached_lando_instance, current_lando_instance, expected_return
):
    load_data = {
        "lando_base_commit": [
            {
                "base_revision_treeherder": "2b04563b5",
                "date": "2023-03-31",
                "tasks": [],
                "lando": True,
                "lando_instance": cached_lando_instance,
            },
        ],
    }
    with mock.patch("tryselect.selectors.perf.json.load") as load, mock.patch(
        "tryselect.selectors.perf.json.dump"
    ), mock.patch(
        "tryselect.selectors.perf.pathlib.Path.is_file"
    ) as is_file, mock.patch("tryselect.selectors.perf.pathlib.Path.open"), mock.patch(
        "tryselect.selectors.perf.PerfParser.determine_lando_instance",
        return_value=current_lando_instance,
    ):
        load.return_value = load_data
        is_file.return_value = True

        result = PerfParser.check_cached_revision(
            [], "lando_base_commit", push_to_vcs=False
        )

        assert result == expected_return


@pytest.mark.parametrize(
    "args, call_counts, exists_cache_file",
    [
        (
            ["base_commit", "base_revision_treeherder"],
            [0, 1],
            False,
        ),
        (
            ["base_commit", "base_revision_treeherder"],
            [1, 1],
            True,
        ),
    ],
)
def test_save_revision_treeherder(args, call_counts, exists_cache_file):
    with mock.patch("tryselect.selectors.perf.json.load") as load, mock.patch(
        "tryselect.selectors.perf.json.dump"
    ) as dump, mock.patch(
        "tryselect.selectors.perf.pathlib.Path.is_file"
    ) as is_file, mock.patch("tryselect.selectors.perf.pathlib.Path.open"):
        is_file.return_value = exists_cache_file

        PerfParser.push_info.base_revision = "base_revision_treeherder"
        PerfParser.save_revision_treeherder(TASKS, args[0], True)

        assert load.call_count == call_counts[0]
        assert dump.call_count == call_counts[1]


@pytest.mark.parametrize(
    "total_tasks, options, call_counts, expected_log_message, expected_failure",
    [
        (
            MAX_PERF_TASKS + 1,
            {},
            [1, 0, 0, 1],
            (
                "\n\n----------------------------------------------------------------------------------------------\n"
                f"You have selected {MAX_PERF_TASKS + 1} total test runs! (selected tasks({MAX_PERF_TASKS + 1}) * rebuild"
                f" count(1) \nThese tests won't be triggered as the current maximum for a single ./mach try "
                f"perf run is {MAX_PERF_TASKS}. \nIf this was unexpected, please file a bug in Testing :: Performance."
                "\n----------------------------------------------------------------------------------------------\n\n"
            ),
            True,
        ),
        (
            MAX_PERF_TASKS,
            {"show_all": True},
            [9, 0, 0, 8],
            (
                "For more information on the performance tests, see our "
                "PerfDocs here:\nhttps://source.firefox.dev/docs/testing/perfdocs/"
            ),
            False,
        ),
        (
            int((MAX_PERF_TASKS + 2) / 2),
            {
                "show_all": True,
                "try_config_params": {"try_task_config": {"rebuild": 2}},
            },
            [1, 0, 0, 1],
            (
                "\n\n----------------------------------------------------------------------------------------------\n"
                f"You have selected {int((MAX_PERF_TASKS + 2) / 2) * 2} total test runs! (selected tasks("
                f"{int((MAX_PERF_TASKS + 2) / 2)}) * rebuild"
                f" count(2) \nThese tests won't be triggered as the current maximum for a single ./mach try "
                f"perf run is {MAX_PERF_TASKS}. \nIf this was unexpected, please file a bug in Testing :: Performance."
                "\n----------------------------------------------------------------------------------------------\n\n"
            ),
            True,
        ),
        (0, {}, [1, 0, 0, 1], ("No tasks selected"), True),
    ],
)
def test_max_perf_tasks(
    total_tasks,
    options,
    call_counts,
    expected_log_message,
    expected_failure,
):
    setup_perfparser()

    with mock.patch("tryselect.selectors.perf.push_to_try") as ptt, mock.patch(
        "tryselect.selectors.perf.print",
    ) as perf_print, mock.patch(
        "tryselect.selectors.perf.LogProcessor.revision",
        new_callable=mock.PropertyMock,
        return_value="revision",
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try",
        new_callable=mock.MagicMock,
    ) as perf_push_to_try_mock, mock.patch(
        "tryselect.selectors.perf.PerfParser.get_perf_tasks"
    ) as get_perf_tasks_mock, mock.patch(
        "tryselect.selectors.perf.PerfParser.get_tasks"
    ) as get_tasks_mock, mock.patch(
        "tryselect.selectors.perf.run_fzf"
    ) as fzf, mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap", return_value=mock.MagicMock()
    ):
        tasks = [f"a-task-{i}" for i in range(total_tasks)]
        get_tasks_mock.return_value = set(tasks)
        get_perf_tasks_mock.return_value = set(tasks), [], []

        PerfParser.push_info.finished_run = not expected_failure

        options["push_to_vcs"] = True
        run(**options)

        assert perf_push_to_try_mock.call_count == 0 if expected_failure else 1
        assert ptt.call_count == call_counts[1]
        assert perf_print.call_count == call_counts[3]
        assert fzf.call_count == 0
        assert perf_print.call_args_list[-1][0][0] == expected_log_message


def test_get_tasks_unions_multiple_queries():
    with mock.patch("tryselect.selectors.perf.run_fzf") as run_fzf_mock:
        run_fzf_mock.side_effect = [
            ["query-a", ["task-a"]],
            ["query-b", ["task-b"]],
        ]

        queries = []
        selected_tasks = PerfParser.get_tasks(
            [], queries, ["'query-a", "'query-b"], {"task-a", "task-b", "task-c"}
        )

        assert selected_tasks == {"task-a", "task-b"}
        assert run_fzf_mock.call_count == 2
        # Each query is forwarded to fzf through the `-f` filter flag.
        assert [call.args[0][-1] for call in run_fzf_mock.call_args_list] == [
            "'query-a",
            "'query-b",
        ]
        assert queries == ["query-a", "query-b"]


@pytest.mark.skipif(os.name == "nt", reason="fzf not installed on host")
def test_show_all_unions_multiple_queries():
    setup_perfparser()

    with mock.patch("tryselect.selectors.perf.push_to_try"), mock.patch(
        "tryselect.selectors.perf.print"
    ), mock.patch(
        "tryselect.selectors.perf.LogProcessor.revision",
        new_callable=mock.PropertyMock,
        return_value="revision",
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try",
        new_callable=mock.MagicMock,
    ) as perf_push_to_try_mock, mock.patch(
        "tryselect.selectors.perf.run_fzf"
    ) as run_fzf_mock, mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap", return_value=mock.MagicMock()
    ):
        run_fzf_mock.side_effect = [
            ["query-a", ["task-a"]],
            ["query-b", ["task-b"]],
        ]

        PerfParser.push_info.finished_run = True

        run(show_all=True, query=["'query-a", "'query-b"], push_to_vcs=True)

        assert run_fzf_mock.call_count == 2
        assert perf_push_to_try_mock.call_args.args[0] == {"task-a", "task-b"}


def test_build_category_description():
    base_cmd = ["--preview", '-t "{+f}"']

    with mock.patch("tryselect.selectors.perf.json.dump") as dump:
        PerfParser.build_category_description(base_cmd, "")

        assert dump.call_count == 1
        assert str(base_cmd).count("-d") == 1
        assert str(base_cmd).count("-l") == 1


@pytest.mark.parametrize(
    "options, call_count",
    [
        ({}, [1, 1, 2]),
        ({"show_all": True}, [0, 0, 1]),
    ],
)
def test_preview_description(options, call_count):
    with mock.patch("tryselect.selectors.perf.PerfParser.perf_push_to_try"), mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap"
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_perf_tasks"
    ) as get_perf_tasks, mock.patch(
        "tryselect.selectors.perf.PerfParser.get_tasks"
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.build_category_description"
    ) as bcd:
        get_perf_tasks.return_value = [], [], []

        run(**options)

        assert bcd.call_count == call_count[0]

    base_cmd = ["--preview", '-t "{+f}"']
    option = base_cmd[base_cmd.index("--preview") + 1].split(" ")
    description, line = None, None
    if call_count[0] == 1:
        PerfParser.build_category_description(base_cmd, "")
        option = base_cmd[base_cmd.index("--preview") + 1].split(" ")
        description = option[option.index("-d") + 1]
        line = "Current line"

    taskfile = option[option.index("-t") + 1]

    with mock.patch("tryselect.selectors.perf_preview.open"), mock.patch(
        "tryselect.selectors.perf_preview.pathlib.Path.open"
    ), mock.patch("tryselect.selectors.perf_preview.json.load") as load, mock.patch(
        "tryselect.selectors.perf_preview.print"
    ) as preview_print:
        load.return_value = {line: "test description"}

        plain_display(taskfile, description, line)

        assert load.call_count == call_count[1]
        assert preview_print.call_count == call_count[2]


@pytest.mark.parametrize(
    "tests, tasks_found, categories_produced",
    [
        (["amazon"], 2, 1),
        (["speedometer2"], 1, 1),
        (["webaudio", "speedometer2"], 3, 2),
        (["webaudio", "tp5n"], 3, 2),
        (["xperf"], 1, 1),
        (["awsy"], 1, 1),
        (["awsy", "tp5n", "amazon"], 4, 3),
        (["awsy", "tp5n", "xperf"], 2, 3),
        (["non-existent"], 0, 0),
    ],
)
def test_test_selection(tests, tasks_found, categories_produced):
    with mock.patch(
        "tryselect.selectors.perfselector.classification.pathlib"
    ), mock.patch(
        "tryselect.selectors.perfselector.classification.json"
    ) as mocked_json, mock.patch(
        "tryselect.selectors.perfselector.classification.ScriptInfo"
    ):

        def mocked_json_load(*args, **kwargs):
            return {
                "suites": {
                    "xperf": {
                        "tests": ["tp5n"],
                    }
                }
            }

        mocked_json.load.side_effect = mocked_json_load

        with category_reset():
            all_tasks = PerfParser.set_categories_for_test(FTG_SAMPLE_PATH, tests)

            assert len(all_tasks) == tasks_found
            assert len(PerfParser.categories) == categories_produced


@pytest.mark.parametrize(
    "tests, tasks_found, categories_produced",
    [
        (["perftest_finder_ml_engine_perf.js"], 1, 1),
        (["perftest/test/finder/path"], 1, 1),
        (["perftest/test/finder/path/perftest_finder_ml_engine_perf.js"], 1, 1),
        (["background-resource"], 1, 1),
    ],
)
def test_perftest_test_selection(tests, tasks_found, categories_produced):
    with mock.patch("pathlib.Path.is_file", return_value=True), mock.patch(
        "tryselect.selectors.perfselector.classification.ScriptInfo"
    ) as mock_script_info, mock.patch(
        "mozperftest.argparser.PerftestArgumentParser.parse_known_args"
    ) as mock_parse_args:
        mock_si_instance = mock_script_info.return_value
        mock_si_instance.get.return_value = "background-resource"
        mock_si_instance.script = pathlib.Path(
            "perftest/test/finder/path/perftest_finder_ml_engine_perf.js"
        )

        class DummyArgs:
            tests = [
                "testing/performance/android-resource/main-background.sh",
            ]

        mock_parse_args.return_value = (DummyArgs(), [])

        with category_reset():
            all_tasks = PerfParser.set_categories_for_test(FTG_SAMPLE_PATH, tests)

            assert len(all_tasks) == tasks_found
            assert len(PerfParser.categories) == categories_produced


def test_unknown_framework():
    setup_perfparser()
    PerfParser.get_majority_framework(["unknown"])
    assert PerfParser.push_info.framework == 1


EXPANDED_CATEGORIES = {
    "Critical Desktop Performance desktop firefox": {
        "try-config-defaults": {"per-task-rebuild": {"speedometer3": 20}},
    },
    "Benchmarks desktop firefox": {
        "try-config-defaults": {},
    },
}


SP3_TASK = "browsertime-benchmark-firefox-speedometer3"


@pytest.mark.parametrize(
    "selected_categories, tasks, try_config_params, expected_rebuild",
    [
        (
            ["Critical Desktop Performance desktop firefox"],
            [SP3_TASK],
            {},
            {SP3_TASK: 20},
        ),
        (
            ["Critical Desktop Performance desktop firefox"],
            [SP3_TASK],
            {"try_task_config": {"rebuild": 5}},
            5,
        ),
        (
            [
                "Critical Desktop Performance desktop firefox",
                "Benchmarks desktop firefox",
            ],
            [SP3_TASK, "browsertime-benchmark-firefox-motionmark"],
            {},
            {SP3_TASK: 20},
        ),
    ],
)
def test_category_default_rebuild(
    selected_categories, tasks, try_config_params, expected_rebuild
):
    with category_reset():
        from tryselect.selectors.perfselector.classification import (
            ClassificationProvider,
        )

        PerfParser.categories = ClassificationProvider().categories

        with mock.patch(
            "tryselect.selectors.perf.PerfParser.perf_push_to_try"
        ) as perf_push_to_try_mock, mock.patch(
            "tryselect.selectors.perf.fzf_bootstrap", return_value=mock.MagicMock()
        ), mock.patch(
            "tryselect.selectors.perf.PerfParser.get_perf_tasks"
        ) as get_perf_tasks_mock, mock.patch(
            "tryselect.selectors.perf.PerfParser.get_tasks"
        ), mock.patch(
            "tryselect.selectors.perf.PerfParser.get_majority_framework"
        ), mock.patch(
            "tryselect.selectors.perf.PerfParser.build_category_description"
        ), mock.patch(
            "tryselect.selectors.perf.PerfParser.get_categories",
            return_value=EXPANDED_CATEGORIES,
        ):
            get_perf_tasks_mock.return_value = tasks, selected_categories, []

            run(try_config_params=try_config_params, push_to_vcs=True)

            assert perf_push_to_try_mock.call_count == 1
            actual_try_config = perf_push_to_try_mock.call_args[0][3]
            task_config = (actual_try_config or {}).get("try_task_config", {})
            actual_rebuild = task_config.get("rebuild", 1)
            assert actual_rebuild == expected_rebuild


def test_worker_override_argument():
    parser = PerfParser()
    args = parser.parse_args([
        "--worker-override",
        "t-linux-netperf-1804=releng-hardware/test-pool",
    ])
    assert args.worker_overrides == ["t-linux-netperf-1804=releng-hardware/test-pool"]

    with mock.patch(
        "gecko_taskgraph.util.workertypes.get_worker_type",
        return_value=("releng-hardware", "gecko-t-linux-netperf-1804"),
    ):
        try_config = parser.task_configs["worker-overrides"].try_config(**vars(args))
    assert try_config == {
        "worker-overrides": {
            "t-linux-netperf-1804": "releng-hardware/test-pool",
        }
    }


@pytest.mark.parametrize(
    "worker_types, expected_tasks",
    [
        ([], ["task-netperf", "task-talos"]),
        (["t-linux-netperf-1804"], ["task-netperf"]),
    ],
)
def test_worker_type_filters_perf_tasks(tmp_path, worker_types, expected_tasks):
    (tmp_path / "full_task_set").write_text(
        json.dumps({
            "task-netperf": {"task": {"workerType": "t-linux-netperf-1804"}},
            "task-talos": {"task": {"workerType": "t-linux-talos-1804"}},
        })
    )
    try_config_params = {"try_task_config": {}}
    if worker_types:
        try_config_params["try_task_config"]["worker-types"] = worker_types

    with mock.patch("tryselect.selectors.perf.PerfParser.perf_push_to_try"), mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap"
    ), mock.patch(
        "tryselect.selectors.perf.setup_tasks_for_fzf",
        return_value=(["task-netperf", "task-talos"], str(tmp_path)),
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_tasks", return_value=[]
    ) as get_tasks:
        run(show_all=True, try_config_params=try_config_params)

    assert list(get_tasks.call_args[0][3]) == expected_tasks


def test_detect_tasks_are_left_out_of_the_categories(tmp_path):
    tasks = [
        "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3",
        "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3-detect",
    ]
    with mock.patch("tryselect.selectors.perf.PerfParser.perf_push_to_try"), mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap"
    ), mock.patch(
        "tryselect.selectors.perf.setup_tasks_for_fzf",
        return_value=(tasks, str(tmp_path)),
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.build_category_description"
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_perf_tasks", return_value=([], [], [])
    ) as get_perf_tasks:
        run()

    assert get_perf_tasks.call_args[0][1] == tasks[:1]


def test_worker_type_without_matching_tasks(tmp_path):
    (tmp_path / "full_task_set").write_text(
        json.dumps({"task-talos": {"task": {"workerType": "t-linux-talos-1804"}}})
    )
    with mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try"
    ) as push, mock.patch("tryselect.selectors.perf.fzf_bootstrap"), mock.patch(
        "tryselect.selectors.perf.setup_tasks_for_fzf",
        return_value=(["task-talos"], str(tmp_path)),
    ), mock.patch("tryselect.selectors.perf.PerfParser.get_tasks") as get_tasks:
        run(
            show_all=True,
            try_config_params={"try_task_config": {"worker-types": ["other-worker"]}},
        )

    assert get_tasks.call_count == 0
    assert push.call_count == 0


def test_worker_override_new_only_argument():
    args = PerfParser().parse_args([
        "--worker-override",
        "t-linux-talos-1804=releng-hardware/talos-pool",
        "--worker-override-new-only",
        "t-linux-netperf-1804=releng-hardware/test-pool",
    ])
    assert args.worker_overrides == [
        "t-linux-talos-1804=releng-hardware/talos-pool",
        "t-linux-netperf-1804=releng-hardware/test-pool",
    ]
    assert args.worker_override_new_only == [
        "t-linux-netperf-1804=releng-hardware/test-pool"
    ]


@pytest.mark.parametrize(
    "overrides, new_only, expected_base_overrides, expected_cache_calls",
    [
        ({}, [], None, 1),
        (
            {"t-linux-netperf-1804": "test-pool"},
            [],
            {"t-linux-netperf-1804": "test-pool"},
            0,
        ),
        (
            {"t-linux-netperf-1804": "test-pool"},
            ["t-linux-netperf-1804=test-pool"],
            None,
            0,
        ),
        (
            {"t-linux-netperf-1804": "test-pool", "t-linux-talos-1804": "talos-pool"},
            ["t-linux-netperf-1804=test-pool"],
            {"t-linux-talos-1804": "talos-pool"},
            0,
        ),
    ],
)
def test_worker_override_new_only(
    overrides, new_only, expected_base_overrides, expected_cache_calls
):
    task_config = {"worker-overrides": dict(overrides)} if overrides else {}
    with mock.patch("tryselect.selectors.perf.get_repository_object"), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_revisions_to_run",
        return_value=("base", "new"),
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision", return_value=None
    ) as check_cache, mock.patch(
        "tryselect.selectors.perf.PerfParser.save_revision_treeherder"
    ) as save_cache, mock.patch(
        "tryselect.selectors.perf.push_to_try",
        return_value={"lando_instance": "lando", "lando_job_id": 1},
    ), mock.patch("tryselect.selectors.perf.generate_try_task_config") as gttc:
        PerfParser.perf_push_to_try(
            ["task"],
            [],
            [],
            {"try_task_config": task_config},
            False,
            False,
            [],
            "BasePerfComparator",
            [],
            None,
            False,
            None,
            new_only,
        )

    base_config, new_config = (
        call.kwargs["params"]["try_task_config"] for call in gttc.call_args_list
    )
    assert new_config.get("worker-overrides") == (overrides or None)
    assert base_config.get("worker-overrides") == expected_base_overrides
    assert check_cache.call_count == expected_cache_calls
    assert save_cache.call_count == expected_cache_calls


def test_perf_push_to_try_uses_returned_revisions():
    with mock.patch("tryselect.selectors.perf.get_repository_object"), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_revisions_to_run",
        return_value=("base", "new"),
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision", return_value=None
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.save_revision_treeherder"
    ), mock.patch(
        "tryselect.selectors.perf.push_to_try",
        side_effect=[{"revision": "basesha"}, {"revision": "newsha"}],
    ) as ptt, mock.patch(
        "tryselect.selectors.perf.generate_try_task_config"
    ), mock.patch.object(PerfParser, "push_info", PerfPushInfo(framework=1)):
        PerfParser.perf_push_to_try(
            ["task"],
            [],
            [],
            {"try_task_config": {}},
            False,
            False,
            [],
            "BasePerfComparator",
            [],
            None,
            True,
            None,
        )

        assert ptt.call_count == 2
        assert PerfParser.push_info.base_revision == "basesha"
        assert PerfParser.push_info.new_revision == "newsha"
        assert "Perf base revision=basesha" in ptt.call_args[0][1]


@pytest.mark.parametrize(
    "remote, push_to_vcs, expected_push_to_vcs, expected_repo, expected_try_run",
    [
        pytest.param(
            "https://github.com/mozilla-firefox/firefox-dev",
            False,
            True,
            "firefox-dev",
            "https://treeherder.mozilla.org/jobs?repo=firefox-dev&revision=newsha",
            id="firefox-dev",
        ),
        pytest.param(
            "ssh://hg.mozilla.org/try",
            False,
            False,
            "try",
            "https://treeherder.mozilla.org/jobs?repo=try&landoInstance=lando&landoCommitID=2",
            id="hg-lando",
        ),
        pytest.param(
            "ssh://hg.mozilla.org/try",
            True,
            True,
            "try",
            "https://treeherder.mozilla.org/jobs?repo=try&revision=newsha",
            id="hg-direct",
        ),
    ],
)
def test_run_resolves_try_remote(
    remote, push_to_vcs, expected_push_to_vcs, expected_repo, expected_try_run
):
    def fake_run(**kwargs):
        PerfParser.push_info.base_revision = "basesha"
        PerfParser.push_info.new_revision = "newsha"
        PerfParser.push_info.lando_instance = "lando"
        PerfParser.push_info.base_lando_commit_id = 1
        PerfParser.push_info.new_lando_commit_id = 2

    push.vcs.get_remote_url.return_value = None
    push._is_hg_try.cache_clear()
    with mock.patch("tryselect.push.MACH_TRY_PUSH_TO_VCS", False), mock.patch(
        "tryselect.selectors.perf.get_try_remote", return_value=remote
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.run", side_effect=fake_run
    ) as perf_run, mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision"
    ), mock.patch("tryselect.selectors.perf.print") as perf_print, mock.patch.object(
        PerfParser, "push_info", PerfPushInfo(framework=1)
    ):
        run(push_to_vcs=push_to_vcs)

        assert perf_run.call_args.kwargs["push_to_vcs"] == expected_push_to_vcs
        assert PerfParser.push_info.repo == expected_repo
    push._is_hg_try.cache_clear()

    output = "".join(c.args[0] for c in perf_print.call_args_list)
    if expected_push_to_vcs:
        assert (
            "https://perf.compare/compare-results?baseRev=basesha&newRev=newsha&"
            f"baseRepo={expected_repo}&newRepo={expected_repo}&framework=1"
        ) in output
    assert f"Local revision's try run: {expected_try_run}\n" in output


def test_run_rejects_unsupported_try_remote():
    push.vcs.get_remote_url.return_value = None
    push._is_hg_try.cache_clear()
    with mock.patch("tryselect.push.MACH_TRY_PUSH_TO_VCS", False), mock.patch(
        "tryselect.selectors.perf.get_try_remote",
        return_value="https://github.com/someone/firefox",
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.run"
    ) as perf_run, mock.patch.object(
        PerfParser, "push_info", PerfPushInfo(framework=1)
    ):
        with pytest.raises(UnsupportedRepoException):
            run()
    push._is_hg_try.cache_clear()

    perf_run.assert_not_called()


def make_tasks(i):
    return [f"task-{i}-a", f"task-{i}-b"]


def make_categories(i, defaults=None):
    return {
        f"category {i} {name}": {
            "tasks": [f"task-{i}-{name}"],
            "try-config-defaults": defaults or {},
        }
        for name in ("a", "b")
    }


def test_get_perf_tasks_categories():
    setup_perfparser()
    categories = {
        "Pageload linux": {
            "queries": {"raptor": ["'tp6"]},
            "tasks": [],
            "try-config-defaults": {"rebuild": 4},
        },
        "Benchmarks linux": {"queries": {"raptor": ["'benchmark"]}, "tasks": []},
    }
    with mock.patch(
        "tryselect.selectors.perf.run_fzf",
        side_effect=[("", ["Pageload linux"]), ("'tp6", TASKS[:2])],
    ):
        tasks, selected_categories, _ = PerfParser.get_perf_tasks(
            [], set(TASKS), categories
        )

    assert tasks == set(TASKS[:2])
    assert selected_categories == {
        "Pageload linux": {
            "tasks": sorted(TASKS[:2]),
            "try-config-defaults": {"rebuild": 4},
        }
    }


def test_save_selection_history(selection_history_file):
    for i in range(12):
        PerfParser.save_selection(make_tasks(i), make_categories(i))
    PerfParser.save_selection(make_tasks(5), make_categories(5))

    history = json.loads(selection_history_file.read_text())
    assert len(history) == perf_selector.MAX_SELECTION_HISTORY
    assert history == [
        {"date": mock.ANY, "tasks": make_tasks(i), "categories": make_categories(i)}
        for i in [5, 11, 10, 9, 8, 7, 6, 4, 3, 2]
    ]


def test_list_selection_history():
    with mock.patch("tryselect.selectors.perf.print") as perf_print:
        run(list_again=True)
        assert perf_print.call_args_list[0][0][0] == (
            "No perf selections found in history."
        )

    PerfParser.save_selection(make_tasks(0), {})
    PerfParser.save_selection(make_tasks(1), make_categories(1))
    with mock.patch("tryselect.selectors.perf.print") as perf_print, mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try"
    ) as perf_push_to_try_mock:
        run(list_again=True)
        lines = [call[0][0] for call in perf_print.call_args_list]
        assert lines[0].startswith("0. [")
        assert lines[0].endswith("] (2 tasks) category 1 a, category 1 b")
        assert lines[1:3] == ["    task-1-a", "    task-1-b"]
        assert lines[3].startswith("1. [")
        assert lines[3].endswith("] (2 tasks) ")
        assert perf_push_to_try_mock.call_count == 0


@pytest.mark.parametrize(
    "options, categories, fzf_input, fzf_output, expected_tasks, expected_categories",
    [
        (
            {"again": True},
            make_categories(1),
            None,
            None,
            ["task-1-a", "task-1-b"],
            make_categories(1),
        ),
        ({"again_index": 1}, {}, None, None, ["task-0-a", "task-0-b"], {}),
        (
            {"edit_again": True},
            make_categories(1),
            ["category 1 a", "category 1 b"],
            ["category 1 b"],
            ["task-1-b"],
            {"category 1 b": {"tasks": ["task-1-b"], "try-config-defaults": {}}},
        ),
        (
            {"edit_again": True},
            {},
            ["task-1-a", "task-1-b"],
            ["task-1-b"],
            ["task-1-b"],
            {},
        ),
    ],
)
def test_again(
    selection_history_file,
    options,
    categories,
    fzf_input,
    fzf_output,
    expected_tasks,
    expected_categories,
):
    PerfParser.save_selection(make_tasks(0), {})
    PerfParser.save_selection(make_tasks(1), categories)
    history = selection_history_file.read_text()

    try_config_params = {"try_task_config": {"rebuild": 5}}
    with mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try"
    ) as perf_push_to_try_mock, mock.patch(
        "tryselect.selectors.perf.setup_tasks_for_fzf"
    ) as setup_tasks_mock, mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap", return_value="fzf"
    ) as fzf_bootstrap_mock, mock.patch(
        "tryselect.selectors.perf.run_fzf", return_value=["", fzf_output]
    ) as fzf:
        PerfParser.run(
            try_config_params=try_config_params,
            single_run=True,
            extra_args=["verbose"],
            **options,
        )

        assert setup_tasks_mock.call_count == 0
        assert fzf_bootstrap_mock.call_count == int(bool(fzf_input))
        assert fzf.call_count == int(bool(fzf_input))
        if fzf_input:
            assert fzf.call_args[0][1] == fzf_input

        assert perf_push_to_try_mock.call_count == 1
        args = perf_push_to_try_mock.call_args[0]
        assert args[0] == expected_tasks
        assert args[1] == expected_categories
        assert args[3] == try_config_params
        assert args[5] is True
        assert args[6] == ["verbose"]

    assert selection_history_file.read_text() == history


@pytest.mark.parametrize(
    "options, try_config_params, expected_rebuild",
    [
        ({"again": True}, None, 4),
        ({"edit_again": True}, None, 4),
        ({"again": True}, {"try_task_config": {"rebuild": 2}}, 2),
    ],
)
def test_again_category_defaults(options, try_config_params, expected_rebuild):
    PerfParser.save_selection(make_tasks(1), make_categories(1, {"rebuild": 4}))

    with mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try"
    ) as perf_push_to_try_mock, mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap", return_value="fzf"
    ), mock.patch(
        "tryselect.selectors.perf.run_fzf", return_value=["", ["category 1 a"]]
    ):
        PerfParser.run(try_config_params=try_config_params, **options)

        assert perf_push_to_try_mock.call_args[0][3] == {
            "try_task_config": {"rebuild": expected_rebuild}
        }


@pytest.mark.parametrize("index", [2, -1])
def test_again_invalid_index(index):
    PerfParser.save_selection(make_tasks(0), {})
    with mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try"
    ) as perf_push_to_try_mock, mock.patch(
        "tryselect.selectors.perf.print"
    ) as perf_print:
        PerfParser.run(again_index=index)
        assert perf_push_to_try_mock.call_count == 0
        assert perf_print.call_args[0][0].startswith(f"Invalid --index {index}")


@pytest.mark.parametrize("dry_run", [True, False])
def test_selection_saved_on_push(selection_history_file, tmp_path, dry_run):
    setup_perfparser()
    with mock.patch(
        "tryselect.selectors.perf.PerfParser.perf_push_to_try"
    ) as perf_push_to_try_mock, mock.patch(
        "tryselect.selectors.perf.setup_tasks_for_fzf",
        return_value=(TASKS, str(tmp_path)),
    ), mock.patch(
        "tryselect.selectors.perf.fzf_bootstrap", return_value="fzf"
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_perf_tasks",
        return_value=(set(TASKS[:2]), make_categories(1, {"rebuild": 4}), ["'query"]),
    ), mock.patch("tryselect.selectors.perf.PerfParser.build_category_description"):
        PerfParser.run(
            dry_run=dry_run,
            try_config_params={"try_task_config": {"env": {"FOO": "1"}}},
            extra_args=["verbose"],
        )
        assert perf_push_to_try_mock.call_count == 1

    if dry_run:
        assert not selection_history_file.exists()
        return

    history = json.loads(selection_history_file.read_text())
    assert len(history) == 1
    assert history[0]["tasks"] == sorted(TASKS[:2])
    assert history[0]["categories"] == make_categories(1, {"rebuild": 4})


AB_LABEL = "test-linux2404-64-shippable/opt-browsertime-benchmark-firefox-speedometer3"
AB_BUILD = "build-linux64-shippable/opt"
OTHER_LABEL = "test-linux2404-64-shippable/opt-browsertime-amazon"


def test_drop_ab_tasks():
    tasks = [AB_LABEL, f"{AB_LABEL}-ab", f"{AB_LABEL}-ba", OTHER_LABEL, "foo-ab"]
    assert PerfParser.drop_ab_tasks(tasks) == [AB_LABEL, OTHER_LABEL, "foo-ab"]


def write_full_task_set(path):
    path.write_text(
        json.dumps({
            AB_LABEL: {"dependencies": {"build": AB_BUILD}},
            f"{AB_LABEL}-ab": {},
            f"{AB_LABEL}-ba": {},
            OTHER_LABEL: {"dependencies": {"build": AB_BUILD}},
        })
    )
    return path


def test_ab_comparator_select_tasks(tmp_path):
    full_task_set = write_full_task_set(tmp_path / "full_task_set")
    comparator = ABComparator(None, None, None, [])
    try_config_params = {"try_task_config": {"rebuild": 4}}
    assert comparator.select_tasks(
        [AB_LABEL, OTHER_LABEL], try_config_params, full_task_set
    ) == (
        sorted([AB_BUILD, OTHER_LABEL]),
        sorted([OTHER_LABEL, f"{AB_LABEL}-ab", f"{AB_LABEL}-ba"]),
    )
    assert try_config_params["try_task_config"]["rebuild"] == {OTHER_LABEL: 4}
    comparator.setup_new_try_config(try_config_params, None)
    assert try_config_params["try_task_config"]["rebuild"] == {
        OTHER_LABEL: 4,
        f"{AB_LABEL}-ab": 2,
        f"{AB_LABEL}-ba": 2,
    }
    with pytest.raises(NoComparableTasks):
        comparator.select_tasks([OTHER_LABEL], {}, full_task_set)


@pytest.mark.parametrize(
    "repo, new_only, rejected",
    [
        ("firefox-dev", [], False),
        ("try", [], True),
        ("firefox-dev", ["t-linux=pool"], True),
    ],
)
def test_ab_comparator_check_options(repo, new_only, rejected):
    error = ABComparator.check_options(
        PerfPushInfo(repo=repo), worker_override_new_only=new_only
    )
    assert bool(error) == rejected


def test_ab_adds_profiling_variant():
    variants = ["base"]
    with mock.patch.object(
        PerfParser, "push_info", PerfPushInfo(repo="firefox-dev")
    ), mock.patch("tryselect.selectors.perf.fzf_bootstrap", return_value=None):
        PerfParser.run(ab=True, requested_variants=variants)
    assert variants == ["base", "profiling"]


@pytest.mark.parametrize(
    "rebuild, expected_base, expected_new",
    [
        (None, None, None),
        (
            10,
            {OTHER_LABEL: 10},
            {OTHER_LABEL: 10, f"{AB_LABEL}-ab": 5, f"{AB_LABEL}-ba": 5},
        ),
        (
            3,
            {OTHER_LABEL: 3},
            {OTHER_LABEL: 3, f"{AB_LABEL}-ab": 2, f"{AB_LABEL}-ba": 2},
        ),
        ({AB_LABEL: 4}, None, {f"{AB_LABEL}-ab": 2, f"{AB_LABEL}-ba": 2}),
    ],
)
def test_ab_comparator_split_rebuild(rebuild, expected_base, expected_new):
    counts = ABComparator._split_rebuild(rebuild, [OTHER_LABEL], [AB_LABEL])
    for push_counts, expected in zip(counts, (expected_base, expected_new)):
        try_config = {}
        ABComparator._set_rebuild(try_config, push_counts)
        assert try_config.get("rebuild") == expected


def test_ab_rejects_comparator():
    with mock.patch("tryselect.selectors.perf.fzf_bootstrap") as fzf:
        PerfParser.run(ab=True, comparator="BenchmarkComparator")
    fzf.assert_not_called()


@pytest.mark.parametrize("single_run", [False, True])
def test_perf_push_to_try_ab(single_run, tmp_path):
    full_task_set = write_full_task_set(tmp_path / "full_task_set")
    with mock.patch("tryselect.selectors.perf.get_repository_object"), mock.patch(
        "tryselect.selectors.perf.PerfParser.get_revisions_to_run",
        return_value=("base", "new"),
    ), mock.patch(
        "tryselect.selectors.perf.PerfParser.check_cached_revision", return_value=None
    ) as check_cache, mock.patch(
        "tryselect.selectors.perf.PerfParser.save_revision_treeherder"
    ) as save_cache, mock.patch(
        "tryselect.selectors.perf.push_to_try",
        side_effect=[{"revision": "b" * 40}, {"revision": "n" * 40}],
    ) as ptt, mock.patch(
        "tryselect.selectors.perf.generate_try_task_config",
        side_effect=lambda method, tasks, params=None: {
            "tasks": list(tasks),
            "params": copy.deepcopy(params),
        },
    ), mock.patch.object(PerfParser, "push_info", PerfPushInfo()):
        PerfParser.perf_push_to_try(
            [AB_LABEL, OTHER_LABEL],
            [],
            [],
            {"try_task_config": {"rebuild": 4}},
            False,
            single_run,
            [],
            "ABComparator",
            [],
            None,
            True,
            None,
            full_task_set_path=full_task_set,
        )

    pushed = [call.kwargs["try_task_config"] for call in ptt.call_args_list]
    new = pushed[-1]
    assert new["params"]["try_task_config"]["rebuild"] == {
        OTHER_LABEL: 4,
        f"{AB_LABEL}-ab": 2,
        f"{AB_LABEL}-ba": 2,
    }
    assert new["tasks"] == sorted([OTHER_LABEL, f"{AB_LABEL}-ab", f"{AB_LABEL}-ba"])
    if single_run:
        assert len(pushed) == 1
        assert "ab" not in new["params"]["try_task_config"]
    else:
        base = pushed[0]
        assert base["tasks"] == sorted([OTHER_LABEL, AB_BUILD])
        assert "ab" not in base["params"]["try_task_config"]
        assert base["params"]["try_task_config"]["rebuild"] == {OTHER_LABEL: 4}
        assert new["params"]["try_task_config"]["ab"] == {"base-revision": "b" * 40}
        # The cache records what the base push ran: the builds, not the tests.
        assert check_cache.call_args.args[0] == base["tasks"]
        assert save_cache.call_args.args[0] == base["tasks"]


if __name__ == "__main__":
    mozunit.main()
