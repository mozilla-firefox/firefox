# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Finds the base build of a Raptor detect mode.

A detect mode tests two builds in the same task, on the same machine: the build
of the push the task belongs to, and a base build to compare it against. Which
build the base is depends on where the task runs:

    * On try, it's the build that is the closest to the revision the try push
      is based on, on the project that this revision landed on: autoland, or
      mozilla-central.
    * Everywhere else, it's the build that was tested the last time the task
      ran successfully on an earlier push.
"""

import datetime
import http.client
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

TREEHERDER_URL = "https://treeherder.mozilla.org"
DEFAULT_ROOT_URL = "https://firefox-ci-tc.services.mozilla.com"
USER_AGENT = "mozharness-raptor-detect"

TRY_PROJECT = "try"
# The projects whose builds a try push can be compared against.
TRUNK_PROJECTS = ("autoland", "mozilla-central")

# How far back to look for the previous run of a task, in days. The windows
# are tried in order so that the common case only needs a small query.
PREVIOUS_RUN_WINDOWS = (2, 14, 60)

# How far from the push of the base revision to look for a build, in
# Treeherder push IDs. Those are shared by all the projects, so the windows
# hold far fewer pushes of a given project than their sizes.
PUSH_WINDOWS = (500, 2000, 5000)

MAX_JOBS = 2000

ARTIFACT_URL = re.compile(
    r"^(?P<prefix>.*/task/)(?P<task_id>[^/]+)(?P<artifact>/(runs/\d+/)?artifacts/.+)$"
)


class DetectBaseBuildError(Exception):
    pass


class NoPreviousRunError(DetectBaseBuildError):
    """The task has no earlier successful run to take a base build from."""


def fetch_json(url, attempts=3, sleeptime=5):
    """Returns the JSON found at a URL."""
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as e:
            if e.code < 500 or attempt == attempts:
                raise
        except (http.client.HTTPException, OSError):
            if attempt == attempts:
                raise
        time.sleep(sleeptime)


def task_revision(task):
    """Returns the revision that Treeherder knows the push of a task by.

    GECKO_HEAD_REV is the revision that the task checked out, which can be the
    Git commit of a push to a Mercurial repository.
    """
    env = task.get("payload", {}).get("env", {})
    return env.get("MOZ_SOURCE_CHANGESET") or env.get("GECKO_HEAD_REV")


class DetectBaseBuildFinder:
    def __init__(
        self, task_id, installer_url, root_url=None, fetch=fetch_json, log=None
    ):
        """
        :param str task_id: The ID of the task that the tests run in.
        :param str installer_url: The URL of the installer of the build being tested.
        :param str root_url: The root URL of the Taskcluster deployment.
        :param fetch: Called with a URL, returns the JSON found there.
        :param log: Called with messages about the search.
        """
        self.task_id = task_id
        self.installer_url = installer_url
        self.root_url = (root_url or DEFAULT_ROOT_URL).rstrip("/")
        self._fetch = fetch
        self._log = log or (lambda msg: None)

    def find(self):
        """Finds the base build for the task.

        :return dict: The `installer_url` of the base build, along with the
            `project`, `revision`, and `task_id` it comes from, and a
            `description` of how it was picked. On try, `exact` tells whether
            it's a build of the base revision of the push.
        """
        if not self.task_id:
            raise DetectBaseBuildError("not running in a task")

        task = self._task(self.task_id)
        project = task.get("tags", {}).get("project")
        if not project:
            raise DetectBaseBuildError(f"task {self.task_id} has no project")

        if project == TRY_PROJECT:
            build = self._find_closest_trunk_build(task)
        else:
            build = self._find_previous_run_build(task, project)

        self._log(
            f"Detect mode base build: {build['description']} "
            f"({build['project']} {build['revision']}, task {build['task_id']})"
        )
        return build

    def _task(self, task_id):
        return self._fetch(f"{self.root_url}/api/queue/v1/task/{task_id}")

    def _treeherder(self, project, endpoint, **params):
        query = urllib.parse.urlencode(params)
        return self._fetch(
            f"{TREEHERDER_URL}/api/project/{project}/{endpoint}/?{query}"
        ).get("results", [])

    def _push(self, project, **params):
        pushes = self._treeherder(project, "push", count=1, **params)
        return pushes[0] if pushes else None

    def _push_revision(self, project, push_id):
        try:
            return self._fetch(
                f"{TREEHERDER_URL}/api/project/{project}/push/{push_id}/"
            ).get("revision")
        except (http.client.HTTPException, OSError, ValueError) as e:
            self._log(f"Could not get the revision of push {push_id} on {project}: {e}")
            return None

    def _successful_jobs(self, project, label, **params):
        jobs = self._treeherder(
            project,
            "jobs",
            job_type_name=label,
            result="success",
            state="completed",
            count=MAX_JOBS,
            **params,
        )
        if len(jobs) >= MAX_JOBS:
            # Treeherder returns them in no particular order, so the one that
            # is looked for may be among those that were left out.
            raise DetectBaseBuildError(
                f"too many {label} jobs were found on {project} to pick one from"
            )
        return jobs

    def _find_previous_run_build(self, task, project):
        """Finds the build tested by the last successful run of the task."""
        label = task["metadata"]["name"]
        head_rev = task_revision(task)
        if not head_rev:
            raise DetectBaseBuildError(f"task {self.task_id} has no head revision")

        push = self._push(project, revision=head_rev)
        if push is None:
            raise DetectBaseBuildError(
                f"no push was found for {head_rev} on {project} in Treeherder"
            )

        now = datetime.datetime.now(datetime.timezone.utc)
        jobs = []
        for days in PREVIOUS_RUN_WINDOWS:
            since = now - datetime.timedelta(days=days)
            jobs = self._successful_jobs(
                project,
                label,
                push_id__lt=push["id"],
                start_time__gt=since.strftime("%Y-%m-%dT%H:%M:%S"),
            )
            if jobs:
                break
        if not jobs:
            raise NoPreviousRunError(
                f"{label} has not run successfully on an earlier {project} push "
                f"in the last {PREVIOUS_RUN_WINDOWS[-1]} days"
            )

        job = max(jobs, key=lambda job: (job["push_id"], job["start_timestamp"]))
        previous_task = self._task(job["task_id"])
        env = previous_task.get("payload", {}).get("env", {})
        try:
            installer_url = json.loads(env["EXTRA_MOZHARNESS_CONFIG"])["installer_url"]
        except (KeyError, ValueError):
            raise DetectBaseBuildError(
                f"the previous run of {label} (task {job['task_id']}) has no installer"
            )

        return {
            "installer_url": installer_url,
            "project": project,
            "revision": task_revision(previous_task),
            "task_id": job["task_id"],
            "description": f"the build tested by the previous run of {label}",
        }

    @staticmethod
    def _closest_job(jobs, push_id):
        # Between two builds that are as far from the push, take the older
        # one: it holds nothing that the push lacks.
        return min(
            jobs,
            key=lambda job: (abs(job["push_id"] - push_id), job["push_id"] > push_id),
        )

    def _find_closest_trunk_build(self, task):
        """Finds the trunk build that is the closest to the base of a try push."""
        decision_env = self._task(task["taskGroupId"]).get("payload", {}).get("env", {})
        base_rev = decision_env.get("GECKO_BASE_REV")
        if not base_rev:
            raise DetectBaseBuildError("the base revision of the push is unknown")

        match = ARTIFACT_URL.match(self.installer_url or "")
        if not match:
            raise DetectBaseBuildError(
                f"the installer is not a task artifact: {self.installer_url}"
            )
        build_label = self._task(match.group("task_id"))["metadata"]["name"]

        pushes = []
        for preference, project in enumerate(TRUNK_PROJECTS):
            push = self._push(project, commit_revision=base_rev)
            if push is not None:
                pushes.append((push["id"], preference, project))
        if not pushes:
            raise DetectBaseBuildError(
                f"no push was found for {base_rev} on "
                f"{' or '.join(TRUNK_PROJECTS)} in Treeherder"
            )

        # Push IDs are shared by the projects, so the lowest one is the push
        # that the base revision landed with. The push it's found in on the
        # other project merged it there, along with changes that the try push
        # may not have, which makes it a fallback.
        job = None
        for push_id, _, project in sorted(pushes):
            jobs = []
            for window in PUSH_WINDOWS:
                jobs = self._successful_jobs(
                    project,
                    build_label,
                    push_id__gte=push_id - window,
                    push_id__lte=push_id + window,
                )
                if jobs:
                    break
            if jobs:
                job = self._closest_job(jobs, push_id)
                break

        if job is None:
            raise DetectBaseBuildError(
                f"no {build_label} build was found near {base_rev} on "
                f"{' or '.join(TRUNK_PROJECTS)}"
            )

        revision = self._push_revision(project, job["push_id"])
        return {
            "installer_url": (
                f"{match.group('prefix')}{job['task_id']}{match.group('artifact')}"
            ),
            "project": project,
            "revision": revision,
            "task_id": job["task_id"],
            "exact": revision == base_rev,
            "description": (
                f"the closest {build_label} build to the base revision {base_rev}"
            ),
        }
