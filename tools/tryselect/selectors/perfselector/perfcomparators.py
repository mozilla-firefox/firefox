# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this file,
# You can obtain one at http://mozilla.org/MPL/2.0/.

import importlib
import inspect
import json
import math
import pathlib

BUILTIN_COMPARATORS = {}

# An AB task's label is the label of the task it derives from, with one of
# these suffixes.
AB_SUFFIXES = ("-ab", "-ba")


class ComparatorNotFound(Exception):
    """Raised when we can't find the specified comparator.

    Triggered when either the comparator name is incorrect for a builtin one,
    or when a path to a specified comparator cannot be found.
    """

    pass


class GithubRequestFailure(Exception):
    """Raised when we hit a failure during PR link parsing."""

    pass


class BadComparatorArgs(Exception):
    """Raised when the args given to the comparator are incorrect."""

    pass


class NoComparableTasks(Exception):
    """Raised when a comparator can't compare any of the selected tasks."""

    pass


def comparator(comparator_klass):
    BUILTIN_COMPARATORS[comparator_klass.__name__] = comparator_klass
    return comparator_klass


@comparator
class BasePerfComparator:
    def __init__(self, vcs, compare_commit, current_revision_ref, comparator_args):
        """Initialize the standard/default settings for Comparators.

        :param vcs object: Used for updating the local repo.
        :param compare_commit str: The base revision found for the local repo.
        :param current_revision_ref str: The current revision of the local repo.
        :param comparator_args list: List of comparator args in the format NAME=VALUE.
        """
        self.vcs = vcs
        self.compare_commit = compare_commit
        self.current_revision_ref = current_revision_ref
        self.comparator_args = comparator_args

        # Used to ensure that the local repo gets cleaned up appropriately on failures
        self._updated = False

    @property
    def reuses_base_push(self):
        """Whether a cached base push from an earlier run can be reused.

        Custom comparators change what the base push runs, so by default only
        the default comparator reuses it.
        """
        return type(self) is BasePerfComparator

    @classmethod
    def check_options(cls, push_info, **kwargs):
        """Return why this comparator can't be used with these options, or None.

        This runs before the task selection.

        :param push_info PerfPushInfo: Knows the Treeherder repo of the pushes.
        :param kwargs: The options of mach try perf.
        """
        return None

    def select_tasks(self, selected_tasks, try_config_params, full_task_set_path):
        """Choose the tasks that the base and the new push run.

        :param selected_tasks list: The labels of the selected tasks.
        :param try_config_params dict: The try config, which can be modified.
        :param full_task_set_path pathlib.Path: The full task set, as JSON.
        :return: A tuple of the base push's and the new push's task labels.
        :raises NoComparableTasks: If no selected task can be compared.
        """
        return selected_tasks, selected_tasks

    def setup_new_try_config(self, try_config_params, base_revision):
        """Add information about the base push to the new push's try config.

        :param try_config_params dict: The new push's try config.
        :param base_revision str: The base push's revision, or None if there
            is no base push or its revision isn't known.
        """
        pass

    def comparison_note(self, perfcompare_url, push_info):
        """Return the note that tells where to find the comparison.

        :param perfcompare_url str: The PerfCompare link of the two pushes.
        :param push_info PerfPushInfo: The pushes that were made.
        """
        return (
            "You'll be able to find a performance comparison here once the tests "
            "are complete (the autodetected framework selection may not show all "
            f"of your tests):\n {perfcompare_url}"
        )

    def setup_base_revision(self, extra_args):
        """Setup the base try run/revision.

        In this case, we update to the repo to the base revision and
        push that to try. The extra_args can be used to set additional
        arguments for Raptor (not available for other harnesses).

        :param extra_args list: A list of extra arguments to pass to the try tasks.
        """
        self.vcs.update(self.compare_commit)
        self._updated = True

    def teardown_base_revision(self):
        """Teardown the setup for the base revision."""
        if self._updated:
            self.vcs.update(self.current_revision_ref)
            self._updated = False

    def setup_new_revision(self, extra_args):
        """Setup the new try run/revision.

        Note that the extra_args are reset between the base, and new revision runs.

        :param extra_args list: A list of extra arguments to pass to the try tasks.
        """
        pass

    def teardown_new_revision(self):
        """Teardown the new run/revision setup."""
        pass

    def teardown(self):
        """Teardown for failures.

        This method can be used for ensuring that the repo is cleaned up
        when a failure is hit at any point in the process of doing the
        new/base revision setups, or the pushes to try.
        """
        self.teardown_base_revision()


def get_github_pull_request_info(link):
    """Returns information about a PR link.

    This method accepts a Github link in either of these formats:
        https://github.com/mozilla-mobile/firefox-android/pull/1627,
        https://github.com/mozilla-mobile/firefox-android/pull/1876/commits/17c7350cc37a4a85cea140a7ce54e9fd037b5365 #noqa

    and returns the Github link, revision, and branch of the commit.
    """
    from urllib.parse import urlparse

    import requests

    # Parse the url, and get all the necessary info
    parsed_url = urlparse(link)
    path_parts = parsed_url.path.strip("/").split("/")
    owner, repo = path_parts[0], path_parts[1]
    pr_number = path_parts[-1]

    if "/pull/" not in parsed_url.path:
        raise GithubRequestFailure(
            f"Link for Github PR is invalid (missing /pull/): {link}"
        )

    # Get the commit being targeted in the PR
    pr_commit = None
    if "/commits/" in parsed_url.path:
        pr_commit = path_parts[-1]
        pr_number = path_parts[-3]

    # Make the request, and get the PR info, otherwise,
    # raise an exception if the response code is not 200
    api_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_number}"
    response = requests.get(api_url)
    if response.status_code == 200:
        link_info = response.json()
        return (
            link_info["head"]["repo"]["html_url"],
            pr_commit if pr_commit else link_info["head"]["sha"],
            link_info["head"]["ref"],
        )

    raise GithubRequestFailure(
        f"The following url returned a non-200 status code: {api_url}"
    )


@comparator
class BenchmarkComparator(BasePerfComparator):
    def _get_benchmark_info(self, arg_prefix):
        # Get the flag from the comparator args
        benchmark_info = {"repo": None, "branch": None, "revision": None, "link": None}
        for arg in self.comparator_args:
            if arg.startswith(arg_prefix):
                _, settings = arg.split(arg_prefix)
                setting, val = settings.split("=")
                if setting not in benchmark_info:
                    raise BadComparatorArgs(
                        f"Unknown argument provided `{setting}`. Only the following "
                        f"are available (prefixed with `{arg_prefix}`): "
                        f"{list(benchmark_info.keys())}"
                    )
                benchmark_info[setting] = val

        # Parse the link for any required information
        if benchmark_info.get("link", None) is not None:
            (
                benchmark_info["repo"],
                benchmark_info["revision"],
                benchmark_info["branch"],
            ) = get_github_pull_request_info(benchmark_info["link"])

        return benchmark_info

    def _setup_benchmark_args(self, extra_args, benchmark_info):
        # Setup the arguments for Raptor
        extra_args.append(f"benchmark-repository={benchmark_info['repo']}")
        extra_args.append(f"benchmark-revision={benchmark_info['revision']}")

        if benchmark_info.get("branch", None):
            extra_args.append(f"benchmark-branch={benchmark_info['branch']}")

    def setup_base_revision(self, extra_args):
        """Sets up the options for a base benchmark revision run.

        Checks for a `base-link` in the
        command and adds the appropriate commands to the extra_args
        which will be added to the PERF_FLAGS environment variable.

        If that isn't provided, then you must provide the repo, branch,
        and revision directly through these (branch is optional):

            base-repo=https://github.com/mozilla-mobile/firefox-android
            base-branch=main
            base-revision=17c7350cc37a4a85cea140a7ce54e9fd037b5365

        If neither is provided, BadComparatorArgs is raised.

        TODO: Get the information automatically from a commit link. Github
        API doesn't provide the branch name from a link like that.
        """
        base_info = self._get_benchmark_info("base-")

        # If no options were provided, fail
        if not any(v is not None for v in base_info.values()):
            raise BadComparatorArgs(
                f"Could not find the correct base-revision arguments in: {self.comparator_args}"
            )

        self._setup_benchmark_args(extra_args, base_info)

    def setup_new_revision(self, extra_args):
        """Sets up the options for a new benchmark revision run.

        Same as `setup_base_revision`, except it uses
         `new-` as the prefix instead of `base-`.
        """
        new_info = self._get_benchmark_info("new-")

        # If no options were provided, fail
        if not any(v is not None for v in new_info.values()):
            raise BadComparatorArgs(
                f"Could not find the correct new-revision arguments in: {self.comparator_args}"
            )

        self._setup_benchmark_args(extra_args, new_info)


@comparator
class ABComparator(BasePerfComparator):
    """Run the base and the new build back to back in one task on one machine.

    The new push runs the AB tasks of the selected tasks that have them, in
    place of those tasks, and the base push only runs the builds that those
    tasks test. The other selected tasks run on both pushes as usual.
    """

    reuses_base_push = True

    @classmethod
    def check_options(cls, push_info, worker_override_new_only=None, **kwargs):
        if push_info.repo == "try":
            return (
                "--ab needs a Git try remote. Add this to ~/.mozbuild/machrc:\n"
                "[try]\npushremote = git@github.com:mozilla-firefox/firefox-dev"
            )
        if worker_override_new_only:
            return (
                "--ab runs both builds in one task on one machine, so "
                "--worker-override-new-only can't be used."
            )
        return None

    def select_tasks(self, selected_tasks, try_config_params, full_task_set_path):
        with full_task_set_path.open() as f:
            full_task_set = json.load(f)
        tasks = sorted(
            task
            for task in selected_tasks
            if all(task + suffix in full_task_set for suffix in AB_SUFFIXES)
        )
        if not tasks:
            raise NoComparableTasks(
                "None of the selected tasks have AB tasks. For now, only "
                "Firefox desktop Speedometer native profiling tasks do."
            )
        ab_tasks = sorted(task + suffix for task in tasks for suffix in AB_SUFFIXES)
        builds = {full_task_set[task]["dependencies"]["build"] for task in tasks}
        other_tasks = sorted(set(selected_tasks) - set(tasks))
        try_config = (try_config_params or {}).setdefault("try_task_config", {})
        base_rebuild, self._new_rebuild = self._split_rebuild(
            try_config.get("rebuild"), other_tasks, tasks
        )
        self._set_rebuild(try_config, base_rebuild)
        return sorted(set(other_tasks) | builds), sorted(
            set(other_tasks) | set(ab_tasks)
        )

    @staticmethod
    def _split_rebuild(rebuild, other_tasks, tasks):
        """Return the rebuild counts of the base push and of the new push.

        On the new push, the rebuild count of each task is split between its
        two AB tasks. The builds that the base push needs run once.
        """
        rebuild = rebuild or 1

        def count(task):
            return rebuild.get(task, 1) if isinstance(rebuild, dict) else rebuild

        base_counts = {task: count(task) for task in other_tasks}
        new_counts = dict(base_counts)
        for task in tasks:
            for suffix in AB_SUFFIXES:
                new_counts[task + suffix] = math.ceil(count(task) / len(AB_SUFFIXES))
        return base_counts, new_counts

    @staticmethod
    def _set_rebuild(try_config, counts):
        counts = {task: n for task, n in counts.items() if n > 1}
        if counts:
            try_config["rebuild"] = counts
        else:
            try_config.pop("rebuild", None)

    def setup_new_try_config(self, try_config_params, base_revision):
        self._set_rebuild(
            try_config_params.setdefault("try_task_config", {}), self._new_rebuild
        )
        # The new push's decision task takes the base builds from this push.
        if base_revision:
            try_config_params.setdefault("try_task_config", {})["ab"] = {
                "base-revision": base_revision
            }

    def comparison_note(self, perfcompare_url, push_info):
        return (
            "The AB tasks on the new push test the builds of both pushes, and "
            "upload the profiles of both builds."
        )


def get_comparator(comparator):
    if comparator in BUILTIN_COMPARATORS:
        return BUILTIN_COMPARATORS[comparator]

    file = pathlib.Path(comparator)
    if not file.exists():
        raise ComparatorNotFound(
            f"Expected either a path to a file containing a comparator, or a "
            f"builtin comparator from this list: {BUILTIN_COMPARATORS.keys()}"
        )

    # Importing a source file directly
    spec = importlib.util.spec_from_file_location(name=file.name, location=comparator)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    members = inspect.getmembers(
        module,
        lambda c: (
            inspect.isclass(c)
            and issubclass(c, BasePerfComparator)
            and c != BasePerfComparator
        ),
    )

    if not members:
        raise ComparatorNotFound(
            f"The path {comparator} was found but it was not a valid comparator. "
            f"Ensure it is a subclass of BasePerfComparator and optionally contains the  "
            f"following methods: "
            f"{', '.join(inspect.getmembers(BasePerfComparator, predicate=inspect.ismethod))}"
        )

    return members[0][-1]
