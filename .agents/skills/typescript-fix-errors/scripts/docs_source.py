# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Answer whether a JS file reaches firefox-source-docs, and what its JSDoc does
to the rendered page. Run from anywhere in a mozilla-central checkout.

    ./mach python <this script> <path>...

For each path, it reports whether `docs/config.yml`'s `js_source_paths` covers
the file, as an entry itself or as a file directly inside an entry's directory
(jsdoc does not recurse), and which pages carry a `js:autoclass` /
`js:autofunction` directive, in MyST or rST form, for a symbol it defines. A
file it does not cover cannot reach a page.

For a covered file, it also reports each problem it finds in the file's JSDoc,
under one of these labels:

- `DROPPED`: a comment jsdoc discarded whole over a type it could not parse
  (seen on `@extends`). The symbol loses its documentation silently.
- `UNPARSEABLE`: a type expression jsdoc rejects. `accept-typescript-types.mjs`
  quotes every expression jsdoc rejects on the type tags it knows, so a clean
  tree has none. The member still renders, its row for that tag renders empty,
  and nothing in the build output says so.
- `UNNAMEABLE`: a doclet jsdoc could not name, which collides with the class's
  own doclet in sphinx_js's lookup and aborts `./mach doc` with "More than one
  object matches the path suffix". `docs/jsdoc-plugins/skip-private-members.mjs`
  suppresses the shapes it knows, so this fires only on another.
- `DUPLICATE`: two documented doclets with one longname, which take the same
  path in sphinx_js's lookup and abort `./mach doc` with `PathsTaken`, e.g. a
  documented getter and setter for one property, or `this.x` documented in two
  methods. `docs/jsdoc-plugins/skip-anonymous-locals.mjs` and
  `skip-type-casts.mjs` suppress the shapes nobody documents on purpose, so
  this fires only on another.

Costs well under a second against one file, where a docs build costs minutes and
reports only the two problems that abort it. Exits 2 when a path is missing or
outside a checkout. A per-file jsdoc run is not the tree-wide analysis sphinx_js
performs, so treat a clean result as evidence, not proof.
"""

import json
import os
import posixpath
import re
import shutil
import subprocess
import sys

SKIP_DIRS = {".git", ".hg", ".jj", "node_modules"}
# The includePattern in docs/jsdoc.json.
JS_FILE = re.compile(r"\.m?jsm?$")


def find_root(start):
    """Return the checkout root at or above `start`, the first directory with a
    `docs/config.yml`, or None."""
    at = os.path.abspath(start)
    while True:
        if os.path.exists(os.path.join(at, "docs", "config.yml")):
            return at
        parent = os.path.dirname(at)
        if parent == at:
            return None
        at = parent


def find_node():
    """Return the node executable mach uses, or the one on PATH outside mach."""
    try:
        from mozbuild.nodeutil import find_node_executable

        node = find_node_executable()[0]
    except ImportError:
        node = shutil.which("node")
    if not node:
        sys.exit("no node found; run this through ./mach python")
    return node


def source_paths(root):
    """Return the `js_source_paths` entries of `docs/config.yml`."""
    import yaml

    with open(os.path.join(root, "docs", "config.yml")) as f:
        return yaml.safe_load(f).get("js_source_paths") or []


def run_jsdoc(root, relpath):
    """jsdoc's doclets for one file, and the tags it refused to parse."""
    jsdoc = os.path.join(root, "node_modules", "jsdoc", "jsdoc.js")
    if not os.path.exists(jsdoc):
        sys.exit(
            f"{jsdoc} not found: install the checkout's node_modules with"
            " `./mach eslint --setup`"
        )
    proc = subprocess.run(
        [
            find_node(),
            jsdoc,
            "-c",
            "jsdoc.json",
            "-X",
            os.path.join(root, relpath),
        ],
        cwd=os.path.join(root, "docs"),
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    unparseable, dropped = [], []
    for raw in re.split(r"(?:^|\n)ERROR: ", proc.stderr)[1:]:
        record = raw.replace("\n", " ")
        m = re.search(
            r'in line (\d+) with tag title "(\w+)" and text "(\{[^"]*\})', record
        )
        if m:
            unparseable.append(m.groups())
            continue
        m = re.match(
            r'cannot create a doclet for the comment ".*": Invalid type'
            r' expression "(.*?)": Expected',
            record,
        )
        if m:
            dropped.append(m.group(1))
    try:
        return json.loads(proc.stdout), unparseable, dropped
    except ValueError:
        return None, unparseable, dropped


DIRECTIVE = re.compile(r"js:auto(?:class|function)(?:\}|::)\s*(\S+)")


def directive_lines(root):
    """Lines of the tracked docs pages that hold `js:auto`, as `page:line:text`."""
    proc = subprocess.run(
        ["git", "grep", "-n", "-F", "js:auto", "--", "*.md", "*.rst"],
        cwd=root,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if proc.returncode in (0, 1):
        return proc.stdout.splitlines()
    # Not a git checkout: walk the source tree instead.
    lines = []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [
            d for d in dirnames if d not in SKIP_DIRS and not d.startswith("obj")
        ]
        for name in filenames:
            if not name.endswith((".md", ".rst")):
                continue
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, root).replace(os.sep, "/")
            with open(path, encoding="utf-8", errors="replace") as f:
                for n, text in enumerate(f, 1):
                    if "js:auto" in text:
                        lines.append(f"{rel}:{n}:{text}")
    return lines


def directives(root, rel, names):
    """Pages carrying an autoclass/autofunction directive for one of `names`.

    A directive may qualify the name by the file, as in `RustAutofill.sys.Address`
    or `EventUtils.synthesizeMouse`."""
    if not names:
        return {}
    stem = os.path.basename(rel)
    stem = stem[: stem.rindex(".")]
    prefixes = [""] + [p + "." for p in {stem, stem.split(".")[0]}]
    pages = {}
    for line in directive_lines(root):
        page = line.split(":", 1)[0]
        for match in DIRECTIVE.findall(line):
            target = match.rsplit("/", 1)[-1]
            if any(
                target.startswith(p)
                and re.split(r"[.#~]", target[len(p) :])[0] in names
                for p in prefixes
            ):
                pages[page] = pages.get(page, 0) + 1
    return pages


def covering_entry(paths, key, isdir):
    """The `js_source_paths` entry that feeds `key` to jsdoc, which does not
    recurse: the path itself, or for a file, its directory."""
    lowered = {p.rstrip("/").lower(): p for p in paths}
    if key.lower() in lowered:
        return lowered[key.lower()]
    if isdir:
        return None
    return lowered.get(posixpath.dirname(key).lower())


def main():
    args = sys.argv[1:]
    if args == ["--help"]:
        print(__doc__)
        sys.exit(0)
    if not args:
        print(__doc__)
        sys.exit(2)
    status = 0

    for arg in args:
        if not os.path.exists(arg):
            print(
                f"{arg}: no such path -- a relative path resolves against the"
                f" current directory, not the checkout root"
            )
            status = 2
            continue
        root = find_root(arg)
        if not root:
            print(f"{arg}: not inside a checkout with docs/config.yml")
            status = 2
            continue
        rel = os.path.relpath(os.path.abspath(arg), root).replace(os.sep, "/")
        isdir = os.path.isdir(arg)
        if not isdir and not JS_FILE.search(rel):
            print(f"{rel}: not a docs source (jsdoc reads only .js, .mjs, .jsm)")
            continue
        entry = covering_entry(source_paths(root), rel, isdir)
        if not entry:
            print(f"{rel}: not a docs source")
            continue
        print(f"{rel}: docs source via {entry}")

        if isdir:
            continue
        found, unparseable, dropped = run_jsdoc(root, rel)
        for expr in dict.fromkeys(dropped):
            print(
                f'  DROPPED comment with type "{expr}" -- jsdoc discards the'
                " whole doclet, so its symbol renders undocumented or not at all"
            )
        seen = {}
        for line, tag, text in unparseable:
            seen.setdefault((tag, text), line)
        for (tag, text), line in seen.items():
            print(f"  UNPARSEABLE @{tag} {text} in the comment at line {line}")
        if seen:
            print(
                "  ^ jsdoc rejected these, so the rows render empty and no"
                " build output says so"
            )
        if found is None:
            print("  jsdoc produced no output; a plugin or the file may be broken")
            continue

        top = set()
        lines_by_name = {}
        for d in found:
            if d.get("undocumented"):
                continue
            longname = d.get("longname") or ""
            memberof = d.get("memberof")
            if not longname or longname == f"{memberof}.{memberof}":
                where = d.get("meta", {}).get("lineno")
                print(
                    f"  UNNAMEABLE {d.get('kind')} {longname or '(empty longname)'}"
                    f" at line {where} -- aborts ./mach doc"
                )
            else:
                if d.get("comment"):
                    lines_by_name.setdefault(longname, []).append(
                        d.get("meta", {}).get("lineno")
                    )
                # A directive names the root of a longname. jsdoc gives a
                # documented class a `memberof` of itself, so the root is not
                # simply the doclets that have no `memberof`. Every file has
                # an `<anonymous>` root, so a directive naming it says nothing
                # about this file.
                root_name = re.split(r"[.#~]", longname)[0]
                if root_name != "<anonymous>":
                    top.add(root_name)

        for longname, lines in lines_by_name.items():
            if len(lines) > 1:
                print(
                    f"  DUPLICATE {longname} at lines"
                    f" {', '.join(map(str, lines))} -- aborts ./mach doc"
                )

        for page, count in sorted(directives(root, rel, top).items()):
            print(f"  {count} directive{'s' if count > 1 else ''} in {page}")
    sys.exit(status)


main()
