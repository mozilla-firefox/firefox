# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import getpass
import json
import logging
import os
import re
import subprocess
import urllib.error
import urllib.parse
import urllib.request

import yaml
from mach.decorators import Command, CommandArgument
from mach.util import UserError

BUGZILLA_API_URL = "https://bugzilla.mozilla.org/rest"
NSS_TRACKER_BUG = 1816499
UPLIFT_BUG_RE = re.compile(
    r"^Upgrade Firefox (?P<major>\d+)(?P<minor>\.\d+)? to NSS (?P<nss>\d+(?:\.\d+)+)$"
)
OVERWRITABLE_STATUSES = ("---", "affected", "fix-optional")
FIXED_STATUSES = ("fixed", "verified")


def get_blocking_bug():
    securitydir = os.path.dirname(__file__)
    with open(os.path.join(securitydir, "nss", "moz.yaml")) as f:
        manifest = yaml.load(f, Loader=yaml.BaseLoader)
    if "updatebot" not in manifest:
        raise UserError("moz.yaml must have an updatebot section")
    updatebot = manifest["updatebot"]
    if "tasks" not in manifest["updatebot"]:
        raise UserError("updatebot section of moz.yaml must have tasks")
    tasks = updatebot["tasks"]
    vendoring_task = [
        task for task in tasks if "type" in task and task["type"] == "vendoring"
    ]
    if len(vendoring_task) != 1:
        raise UserError(
            "updatebot section of moz.yaml must have exactly one vendoring task"
        )
    vendoring_task = vendoring_task[0]
    if "blocking" not in vendoring_task:
        raise UserError(
            "vendoring task of updatebot section of moz.yaml must have a blocking bug"
        )
    return vendoring_task["blocking"]


def tag_nss_version(tag):
    """Convert an RTM tag to a dotted version, e.g. 'NSS_3_125_1_RTM' to '3.125.1'."""
    m = re.fullmatch(r"NSS_(\d+(?:_\d+)+)_RTM", tag)
    return m.group(1).replace("_", ".") if m else None


def next_nss_version(tag):
    """Convert a minor release tag to the next dotted version, e.g. 'NSS_3_123_RTM' to '3.124'.

    Returns None for point releases."""
    version = tag_nss_version(tag)
    if version is None:
        return None
    parts = version.split(".")
    if len(parts) != 2:
        return None
    return f"{parts[0]}.{int(parts[1]) + 1}"


def read_browser_config(name):
    securitydir = os.path.dirname(__file__)
    with open(os.path.join(securitydir, "..", "browser", "config", name)) as f:
        return f.read().strip()


def bugzilla_request(method, path, api_key=None, payload=None, params=None):
    url = BUGZILLA_API_URL + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if api_key:
        req.add_header("X-BUGZILLA-API-KEY", api_key)
    try:
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read())
    except urllib.error.HTTPError as e:
        raise UserError(f"Bugzilla API error {e.code}: {e.read().decode()}") from e
    except urllib.error.URLError as e:
        raise UserError(f"Bugzilla request failed: {e.reason}") from e


def get_api_key():
    api_key = os.environ.get("BUGZILLA_API_KEY")
    if api_key:
        return api_key
    print("Get an API key from https://bugzilla.mozilla.org/userprefs.cgi?tab=apikey")
    api_key = getpass.getpass("Bugzilla API key: ")
    if not api_key:
        raise UserError("No API key provided")
    return api_key


def create_next_nss_uplift_bug(bug, api_key):
    return bugzilla_request("POST", "/bug", api_key, bug)["id"]


def parse_uplift_bug(bug_id, tag, api_key):
    """Validate the uplift bug against the tag and the checkout.

    Returns (firefox_major, status_field) for a bug summary such as
    'Upgrade Firefox 163 to NSS 3.135' or, on an ESR branch,
    'Upgrade Firefox 153.7 to NSS 3.125.1'."""
    summary = bugzilla_request(
        "GET", f"/bug/{bug_id}", api_key, params={"include_fields": "summary"}
    )["bugs"][0]["summary"]
    m = UPLIFT_BUG_RE.match(summary)
    if not m:
        raise UserError(
            f"Bug {bug_id} summary {summary!r} does not look like "
            "'Upgrade Firefox X to NSS Y'. Rename it, or pass --bug."
        )
    nss_version = tag_nss_version(tag)
    if m["nss"] != nss_version:
        raise UserError(
            f"Bug {bug_id} is for NSS {m['nss']}, but the tag is NSS {nss_version}."
        )
    major = int(m["major"])
    checkout_major = int(read_browser_config("version.txt").split(".")[0])
    if major != checkout_major:
        raise UserError(
            f"Bug {bug_id} is for Firefox {major}, but this checkout is Firefox {checkout_major}."
        )
    if read_browser_config("version_display.txt").endswith("esr"):
        field = f"cf_status_firefox_esr{major}"
    elif m["minor"]:
        raise UserError(
            f"Bug {bug_id} looks like an ESR uplift, but this is not an ESR checkout."
        )
    else:
        field = f"cf_status_firefox{major}"
    try:
        bugzilla_request(
            "GET", f"/field/bug/{field}", params={"include_fields": "name"}
        )
    except UserError as e:
        raise UserError(f"Bugzilla has no {field} field") from e
    return major, field


def release_note_bugs(nss_version):
    """Return the bugs in the vendored NSS release notes, or None if they are missing."""
    path = os.path.join(
        os.path.dirname(__file__),
        "nss",
        "doc",
        "src",
        "releases",
        f"nss_{nss_version.replace('.', '_')}.md",
    )
    if not os.path.exists(path):
        return None
    with open(path) as f:
        changes = f.read().partition(f"## Changes in NSS {nss_version}")[2]
    if not changes:
        return None
    return sorted({
        int(bug) for bug in re.findall(r"^- Bug (\d+)", changes, re.MULTILINE)
    })


def set_status_flags(command_context, field, bug_ids, api_key):
    current = {}
    for i in range(0, len(bug_ids), 100):
        chunk = bug_ids[i : i + 100]
        data = bugzilla_request(
            "GET",
            "/bug",
            api_key,
            params={
                "id": ",".join(map(str, chunk)),
                "include_fields": f"id,{field}",
                "permissive": 1,
            },
        )
        current.update({bug["id"]: bug.get(field) for bug in data["bugs"]})

    to_set = [b for b in bug_ids if current.get(b) in OVERWRITABLE_STATUSES]
    already = [b for b in bug_ids if current.get(b) in FIXED_STATUSES]
    other = {
        b: current[b]
        for b in bug_ids
        if current.get(b) and b not in to_set and b not in already
    }
    unavailable = [b for b in bug_ids if b in current and current[b] is None]
    inaccessible = [b for b in bug_ids if b not in current]

    print("\n" + "=" * 60)
    print(f"{len(bug_ids)} bug(s) in the release notes:")
    print(f"  {len(already)} already {'/'.join(FIXED_STATUSES)}")
    for b, value in other.items():
        print(f"  Bug {b}: skipped, {field} is {value!r}")
    for b in unavailable:
        print(f"  Bug {b}: skipped, {field} is not available")
    for b in inaccessible:
        print(f"  Bug {b}: skipped, not accessible")
    if not to_set:
        print("Nothing to set.")
        print("=" * 60 + "\n")
        return
    print(f"Bugs to set {field}=fixed: {', '.join(map(str, to_set))}")
    answer = input(f"Set {field}=fixed on {len(to_set)} bug(s)? [y/N] ").strip().lower()
    print("=" * 60 + "\n")
    if answer not in ("y", "yes"):
        return

    failed = []
    for b in to_set:
        try:
            bugzilla_request("PUT", f"/bug/{b}", api_key, {field: "fixed"})
        except UserError as e:
            failed.append(b)
            command_context.log(
                logging.ERROR,
                "nss_uplift",
                {"bug": b, "error": str(e)},
                "Bug {bug}: {error}",
            )
    command_context.log(
        logging.INFO,
        "nss_uplift",
        {"field": field, "count": len(to_set) - len(failed)},
        "Set {field}=fixed on {count} bug(s)",
    )
    if failed:
        command_context.log(
            logging.WARNING,
            "nss_uplift",
            {"field": field, "bugs": ", ".join(map(str, failed))},
            "Failed to set {field}=fixed on: {bugs}",
        )


def update_blocking_bug(old_bug_id, new_bug_id):
    securitydir = os.path.dirname(__file__)
    moz_yaml_path = os.path.join(securitydir, "nss", "moz.yaml")
    with open(moz_yaml_path) as f:
        content = f.read()
    updated = re.sub(
        rf"(blocking:\s*){re.escape(str(old_bug_id))}\b",
        rf"\g<1>{new_bug_id}",
        content,
    )
    if updated == content:
        raise UserError("Could not find blocking bug number in moz.yaml to update")
    with open(moz_yaml_path, "w") as f:
        f.write(updated)


def commit_uplift(uplift_bug, tag):
    result = subprocess.run(
        [
            "git",
            "commit",
            "-a",
            "-m",
            f"Bug {uplift_bug} - upgrade NSS to {tag}. r=#nss-reviewers UPGRADE_NSS_RELEASE",
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    return result.returncode


@Command(
    "nss-uplift",
    category="devenv",
    description="Upgrade to a tagged release of NSS",
)
@CommandArgument(
    "tag",
    nargs=1,
    help="The tagged release or commit to upgrade to.",
)
@CommandArgument(
    "--bug",
    type=int,
    help="The uplift bug, e.g. for ESR or point releases. "
    "Defaults to the updatebot blocking bug in security/nss/moz.yaml.",
)
def nss_uplift(command_context, tag, bug=None):
    tag = tag[0]

    result = subprocess.run(
        ["git", "status", "--porcelain"], capture_output=True, text=True, check=True
    )
    if result.stdout.strip():
        raise UserError(
            "Working tree is not clean. Please commit or stash your changes."
        )

    blocking_bug = get_blocking_bug()
    uplift_bug = bug or blocking_bug
    nss_version = tag_nss_version(tag)

    if nss_version:
        api_key = get_api_key()
        fx_major, status_field = parse_uplift_bug(uplift_bug, tag, api_key)

    result = subprocess.run(
        ["./mach", "vendor", "security/nss/moz.yaml", "--revision", tag], check=True
    )

    if tag.startswith("NSS_"):
        with open("security/nss/TAG-INFO", "w") as f:
            f.write(tag)

    result = subprocess.run(
        ["git", "status", "--porcelain"], capture_output=True, text=True, check=True
    )
    assert result.returncode == 0
    if ".def" in result.stdout:
        command_context.log(
            logging.WARNING,
            "nss_uplift",
            {},
            "Changes in .def. We might have to change security/nss.symbols then manually",
        )

    if nss_version is None:
        return commit_uplift(uplift_bug, tag)

    fixed_bugs = release_note_bugs(nss_version)
    if fixed_bugs is None:
        command_context.log(
            logging.WARNING,
            "nss_uplift",
            {"version": nss_version, "field": status_field},
            "No release notes for NSS {version} in the vendored tree; set {field} manually",
        )
    else:
        fixed_bugs = [b for b in fixed_bugs if b != uplift_bug]
        set_status_flags(command_context, status_field, fixed_bugs, api_key)

    next_version = next_nss_version(tag)
    if next_version and not status_field.startswith("cf_status_firefox_esr"):
        new_bug = {
            "product": "Core",
            "component": "Security: PSM",
            "version": "unspecified",
            "summary": f"Upgrade Firefox {fx_major + 1} to NSS {next_version}",
            "type": "task",
            "priority": "P1",
            "severity": "N/A",
            "keywords": ["leave-open"],
            "blocks": [NSS_TRACKER_BUG],
        }
        print("\n" + "=" * 60)
        print(json.dumps(new_bug, indent=2))
        answer = input("Create this bug? [y/N] ").strip().lower()
        print("=" * 60 + "\n")
        if answer not in ("y", "yes"):
            command_context.log(
                logging.WARNING,
                "nss_uplift",
                {},
                "Create a bug for the next release, update the blocking bug for updatebot in security/nss/moz.yaml, and commit your changes",
            )
            return 0
        new_bug_id = create_next_nss_uplift_bug(new_bug, api_key)
        command_context.log(
            logging.INFO,
            "nss_uplift",
            {"bug_id": new_bug_id},
            "Created bug {bug_id}: https://bugzilla.mozilla.org/{bug_id}",
        )
        update_blocking_bug(blocking_bug, new_bug_id)

    return commit_uplift(uplift_bug, tag)
