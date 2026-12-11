# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

from copy import deepcopy

import pytest
from mozunit import main
from pytest_taskgraph import make_task

from gecko_taskgraph.test.conftest import FakeTransformConfig
from gecko_taskgraph.transforms import job as job_transforms  # noqa: F401
from gecko_taskgraph.transforms import task as task_transforms
from gecko_taskgraph.transforms.beetmover_push_to_release import (
    make_beetmover_push_to_release_description,
)
from gecko_taskgraph.util.partners import merge_partner_configs


@pytest.mark.parametrize("replace_repack_partners", [False, True])
def test_merge_partner_configs_preserves_unrelated_entries(replace_repack_partners):
    first = {
        "release-partner-repack": {
            "acme": {
                "one": {"build_number": 1, "locales": ["en-US", "de"]},
                "sibling": {"build_number": 1},
            },
            "other": {"two": {"build_number": 2}},
        },
        "release-partner-attribution": {
            "defaults": {"source": "old", "medium": "distribution"},
            "configs": [{"campaign": "first", "content": "one", "build_number": 1}],
        },
    }
    second = {
        "release-partner-repack": {
            "acme": {"one": {"build_number": 8, "locales": ["en-US"]}},
            "new": {"three": {"build_number": 9}},
        },
        "release-partner-attribution": {
            "defaults": {"source": "new"},
            "configs": [{"campaign": "second", "content": "two", "build_number": 9}],
        },
    }
    original = deepcopy(first)
    result = merge_partner_configs(
        [first, second], replace_repack_partners=replace_repack_partners
    )
    expected_repacks = {
        "acme": {"one": {"build_number": 8, "locales": ["en-US"]}},
        "other": {"two": {"build_number": 2}},
        "new": {"three": {"build_number": 9}},
    }
    if not replace_repack_partners:
        expected_repacks["acme"]["sibling"] = {"build_number": 1}
    assert result["release-partner-repack"] == expected_repacks
    assert result["release-partner-attribution"]["configs"] == [
        {
            "campaign": "first",
            "content": "one",
            "build_number": 1,
            "source": "old",
            "medium": "distribution",
        },
        {"campaign": "second", "content": "two", "build_number": 9, "source": "new"},
    ]
    assert first == original
    from urllib.parse import parse_qs

    from gecko_taskgraph.util.partners import generate_attribution_code

    attribution = result["release-partner-attribution"]
    codes = [
        parse_qs(generate_attribution_code(attribution["defaults"], entry))
        for entry in attribution["configs"]
    ]
    assert codes[0]["source"] == ["old"]
    assert codes[0]["medium"] == ["distribution"]
    assert codes[1]["source"] == ["new"]


@pytest.fixture
def upload_config():
    checksums = make_task(
        label="checksums", kind="release-generate-checksums-beetmover"
    )
    return FakeTransformConfig(
        kind="release-beetmover-push-to-release",
        params={
            "target_tasks_method": "push_desktop",
            "release_partner_config": {
                "release-partner-repack": {
                    "acme": {
                        "one": {
                            "publish_to_releases": True,
                            "platforms": ["win32-shippable"],
                            "locales": ["en-US"],
                            "build_number": 7,
                            "upload_tasks": ["uploaded-partner"],
                        }
                    }
                }
            },
            "release_partners": [],
        },
        kind_dependencies_tasks={"checksums": checksums},
    )


def test_push_uses_recorded_upload_ids(upload_config, mocker):
    upload_config.kind_dependencies_tasks["upload"] = make_task(
        label="upload", kind="release-partner-repack-beetmover"
    )
    upload_config.params["existing_tasks"] = {"upload": "uploaded-partner"}
    mocker.patch.object(
        task_transforms,
        "get_release_config",
        return_value={"version": "160.0", "build_number": 2},
    )
    task = {
        "worker": {"product": "firefox"},
        "dependencies": {"checksums": "checksums", "upload": "upload"},
    }
    result = {}
    task_transforms.build_beetmover_push_to_release_payload(upload_config, task, result)
    assert task["dependencies"] == {"checksums": "checksums"}
    assert result["dependencies"] == ["uploaded-partner"]
    assert result["payload"]["partner_config"] == {
        "release-partner-repack": {
            "acme": {"one": {"build_number": 7, "publish_to_releases": True}}
        }
    }


@pytest.mark.parametrize("uploads", [None, [], "task", [None]])
def test_missing_recorded_uploads_are_rejected(upload_config, uploads):
    from gecko_taskgraph.util.partner_releases import get_partner_upload_tasks

    config = upload_config.params["release_partner_config"]
    config["release-partner-repack"]["acme"]["one"]["upload_tasks"] = uploads
    with pytest.raises(ValueError, match="No supplied uploads for acme/one"):
        get_partner_upload_tasks(config, require_uploads=True)


def test_push_depends_on_uploads_created_in_the_same_graph(upload_config, mocker):
    from gecko_taskgraph.transforms import beetmover_push_to_release as push
    from gecko_taskgraph.transforms.release_deps import add_dependencies

    mocker.patch.object(push, "get_beetmover_bucket_scope", return_value="bucket")
    mocker.patch.object(push, "add_scope_prefix", return_value="action")
    mocker.patch.object(
        task_transforms,
        "get_release_config",
        return_value={"version": "160.0b2", "build_number": 1},
    )
    upload_config.params["target_tasks_method"] = "ship_desktop"
    upload_config.params["release_partner_config"]["release-partner-repack"]["acme"][
        "one"
    ].pop("upload_tasks")
    upload_config.kind_dependencies_tasks["new-upload"] = make_task(
        label="new-upload",
        kind="release-partner-repack-beetmover",
        attributes={"shipping_product": "firefox", "shipping_phase": "promote"},
    )
    job = {
        "name": "firefox-push-to-release",
        "product": "firefox",
        "shipping-product": "firefox",
        "shipping-phase": "push",
        "treeherder-platform": "firefox/opt",
    }
    job = next(add_dependencies(upload_config, [job]))
    description = next(make_beetmover_push_to_release_description(upload_config, [job]))
    definition = next(
        push.make_beetmover_push_to_release_worker(upload_config, [description])
    )

    result = {}
    task_transforms.build_beetmover_push_to_release_payload(
        upload_config, definition, result
    )
    assert definition["dependencies"] == {"new-upload": "new-upload"}
    assert "dependencies" not in result
    assert result["payload"]["partner_config"] == {
        "release-partner-repack": {
            "acme": {"one": {"build_number": 7, "publish_to_releases": True}}
        }
    }


def test_uploads_with_colliding_labels_keep_distinct_producers(mocker):
    from gecko_taskgraph.util.partner_releases import (
        get_partner_upload_tasks,
        record_partner_upload_tasks,
    )

    configs = []
    for campaign, number, task_id in [
        ("first", 3, "first-upload"),
        ("second", 4, "second-upload"),
    ]:
        config = {
            "release-partner-attribution": {
                "defaults": {},
                "configs": [
                    {
                        "campaign": campaign,
                        "content": "one",
                        "build_number": number,
                        "publish_to_releases": True,
                        "platforms": ["win32-shippable"],
                    }
                ],
            }
        }
        graph = {
            "same-label": {
                "kind": "release-partner-attribution-beetmover",
                "task": {
                    "payload": {
                        "upstreamArtifacts": [
                            {
                                "locale": f"partner-repacks/{campaign}/one/v{number}/win32/en-US"
                            }
                        ]
                    }
                },
            }
        }
        record_partner_upload_tasks(config, graph, {"same-label": task_id})
        configs.append(config)
    config = FakeTransformConfig(
        params={
            "target_tasks_method": "push_desktop",
            "release_partner_config": merge_partner_configs(configs),
            "release_partners": [],
        }
    )
    assert get_partner_upload_tasks(config.params["release_partner_config"]) == [
        "first-upload",
        "second-upload",
    ]
    mocker.patch.object(
        task_transforms,
        "get_release_config",
        return_value={"version": "160.0", "build_number": 2},
    )
    result = {}
    task_transforms.build_beetmover_push_to_release_payload(
        config, {"worker": {"product": "firefox"}}, result
    )
    assert result["dependencies"] == ["first-upload", "second-upload"]
    assert result["payload"]["partner_config"] == {
        "release-partner-attribution": {
            "configs": [
                {
                    "campaign": campaign,
                    "content": "one",
                    "build_number": build_number,
                    "publish_to_releases": True,
                }
                for campaign, build_number in [("first", 3), ("second", 4)]
            ]
        }
    }


def test_unscheduled_source_upload_is_rejected():
    from gecko_taskgraph.util.partner_releases import record_partner_upload_tasks

    config = {
        "release-partner-repack": {
            "acme": {"one": {"build_number": 7, "publish_to_releases": True}}
        }
    }
    graph = {
        "missing": {
            "kind": "release-partner-repack-beetmover",
            "task": {
                "payload": {
                    "upstreamArtifacts": [
                        {"locale": "partner-repacks/acme/one/v7/win32/en-US"}
                    ]
                }
            },
        }
    }
    with pytest.raises(ValueError, match="was not scheduled"):
        record_partner_upload_tasks(config, graph, {})


if __name__ == "__main__":
    main()
