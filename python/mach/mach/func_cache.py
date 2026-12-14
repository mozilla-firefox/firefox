# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import fnmatch
import functools
import hashlib
import inspect
import os
import sys
import time
from collections import defaultdict
from pathlib import Path

from mozfile import json

from mach.util import get_state_dir

_topsrcdir = Path(__file__).resolve().parent.parent.parent.parent
_cache_dir = Path(get_state_dir()) / "mach_func_cache"
_debug = "MACH_FUNC_CACHE_DEBUG" in os.environ
_INPUTS_FILENAME = "_dynamic_inputs.json"
_HASHES_FILENAME = (
    f"_file_hashes.{hashlib.sha256(str(_topsrcdir).encode()).hexdigest()[:16]}.json"
)
_MAX_HASHES_FILES = 8
_COMPILED_SUFFIXES = (".pyc", ".pyd", ".pyo")
# A file modified this close to the last scan is read again, because a second edit
# in the same mtime tick leaves its size, mtime and inode unchanged. See
# https://git-scm.com/docs/racy-git
_RACY_NS = 2_000_000_000


def _log(msg):
    if _debug:
        print(f"mach_func_cache> {msg}", file=sys.stderr)


def _derive_cache_name(fn):
    """Derive a human-readable cache directory name from a function's
    file path (relative to topsrcdir) and qualified name.

    For example, a function ``toolchain_task_definitions`` in
    ``python/mozbuild/mozbuild/toolchains.py`` produces:
    ``python-mozbuild-mozbuild-toolchains.py-toolchain_task_definitions``
    """
    fn_file = Path(inspect.getfile(fn)).resolve()
    try:
        rel = fn_file.relative_to(_topsrcdir)
    except ValueError:
        rel = fn_file
    return "-".join(list(rel.parts) + [fn.__qualname__])


def _is_glob_pattern(path):
    return "*" in path or "?" in path


class _DirectoryListings:
    def __init__(self, saved, written_ns):
        self._saved = saved
        self._written_ns = written_ns
        self.listings = {}
        self.changed = False

    def files(self, full_base, key, match):
        entry = self._saved.get(key)
        if entry is None or not self._current(full_base, entry["dirs"]):
            entry = self._walk(full_base, match)
            self.changed = True
        self.listings[key] = entry
        return [os.path.join(full_base, f) for f in entry["files"]]

    def _current(self, full_base, dirs):
        for rel, mtime_ns, ino in dirs:
            try:
                st = os.stat(os.path.join(full_base, rel))
            except OSError:
                return False
            if (
                st.st_mtime_ns != mtime_ns
                or str(st.st_ino) != ino
                or mtime_ns >= self._written_ns - _RACY_NS
            ):
                return False
        return True

    @staticmethod
    def _walk(full_base, match):
        dirs = []
        files = []
        pending = [""]
        while pending:
            rel = pending.pop()
            try:
                st = os.stat(os.path.join(full_base, rel))
                entries = list(os.scandir(os.path.join(full_base, rel)))
            except OSError:
                dirs.append([rel, -1, "-1"])
                continue
            dirs.append([rel, st.st_mtime_ns, str(st.st_ino)])
            for entry in entries:
                path = os.path.join(rel, entry.name)
                is_symlink = entry.is_symlink()
                if is_symlink:
                    dirs.append([path, -1, "-1"])
                try:
                    is_dir = entry.is_dir()
                except OSError:
                    is_dir = False
                if is_dir:
                    if not is_symlink:
                        pending.append(path)
                elif match(entry.name):
                    files.append(path)
        return {"dirs": dirs, "files": files}


def _not_compiled(name):
    return not name.endswith(_COMPILED_SUFFIXES)


def _resolve_inputs(inputs, listings):
    """Resolve input paths to individual files, expanding globs and
    recursing into directories.
    """
    prefix = os.path.join(_topsrcdir, "")
    result = set()
    names_by_base = defaultdict(list)
    for input_path in sorted(inputs):
        if _is_glob_pattern(input_path):
            base, sep, name = input_path.partition("/**/")
            if sep and name and "/" not in name and not _is_glob_pattern(base):
                names_by_base[base].append(name)
                continue
            for filepath in _topsrcdir.glob(input_path):
                if filepath.is_file() and not filepath.name.endswith(
                    _COMPILED_SUFFIXES
                ):
                    result.add(_relative(str(filepath), prefix))
            continue

        full_path = os.path.normpath(os.path.join(_topsrcdir, input_path))
        if os.path.isdir(full_path):
            for filepath in listings.files(
                full_path, f"dir\0{input_path}", _not_compiled
            ):
                result.add(_relative(filepath, prefix))
        elif os.path.isfile(full_path):
            result.add(_relative(full_path, prefix))
    for base, names in names_by_base.items():
        full_base = os.path.normpath(os.path.join(_topsrcdir, base))
        if not os.path.isdir(full_base):
            continue

        def match(name, names=names):
            return _not_compiled(name) and any(fnmatch.fnmatch(name, p) for p in names)

        key = "\0".join(["names", base, *sorted(names)])
        for filepath in listings.files(full_base, key, match):
            result.add(_relative(filepath, prefix))
    return sorted(result)


def _relative(path, prefix):
    if path[: len(prefix)] == prefix:
        path = path[len(prefix) :]
    else:
        path = os.path.relpath(path, _topsrcdir)
    if os.sep != "/":
        path = path.replace(os.sep, "/")
    return path


def _load_file_hashes(hashes_file):
    if hashes_file is None:
        return 0, {}, {}
    try:
        with open(hashes_file) as f:
            saved = json.load(f)
        written_ns, files = saved["written_ns"], saved["files"]
        if not isinstance(written_ns, int) or not isinstance(files, dict):
            return 0, {}, {}
        files = {
            rel: entry
            for rel, entry in files.items()
            if isinstance(entry, list) and len(entry) == 4
        }
        dirs = saved.get("dirs", {})
        if not isinstance(dirs, dict):
            dirs = {}
        dirs = {key: entry for key, entry in dirs.items() if _valid_listing(entry)}
        return written_ns, files, dirs
    except (OSError, ValueError, KeyError, TypeError):
        return 0, {}, {}


def _valid_listing(entry):
    if not isinstance(entry, dict):
        return False
    dirs = entry.get("dirs")
    files = entry.get("files")
    return bool(
        isinstance(dirs, list)
        and isinstance(files, list)
        and all(
            isinstance(d, list)
            and len(d) == 3
            and isinstance(d[0], str)
            and isinstance(d[1], int)
            and isinstance(d[2], str)
            for d in dirs
        )
        and all(isinstance(f, str) for f in files)
        and dirs
        and dirs[0][0] == ""
    )


def _save_file_hashes(hashes_file, files, dirs, written_ns):
    tmp = hashes_file.with_name(f"{hashes_file.name}.{os.getpid()}.tmp")
    created = not hashes_file.exists()
    try:
        hashes_file.parent.mkdir(parents=True, exist_ok=True)
        with open(tmp, "w") as f:
            json.dump({"written_ns": written_ns, "files": files, "dirs": dirs}, f)
        os.replace(tmp, hashes_file)
    except OSError:
        tmp.unlink(missing_ok=True)
        return
    if created:
        _remove_oldest(
            hashes_file.parent.glob("_file_hashes.*.json"), _MAX_HASHES_FILES
        )


def _stat_inputs(inputs, listings):
    result = []
    for rel in _resolve_inputs(inputs, listings):
        filepath = os.path.join(_topsrcdir, rel.replace("/", os.sep))
        result.append((rel, filepath, os.stat(filepath)))
    return result


def _hash_inputs(
    inputs, env_vars=None, python_version=False, arg_key=None, hashes_file=None
):
    """Compute a SHA-256 hash over the contents of input files/directories,
    plus optional environment variables, Python version, and argument key.

    Args:
        inputs: List of file or directory paths relative to topsrcdir.
            Paths may contain glob patterns (``*`` or ``?``), which will
            be expanded against topsrcdir.
        env_vars: Optional list of environment variable names whose values
            should be included in the hash.
        python_version: If True, include sys.version in the hash.
        arg_key: Optional JSON-serialized argument string to include in
            the hash.
        hashes_file: Optional path to store the hash of each input file in,
            keyed by its size, modification time and inode, so that files
            that did not change are not read again.
    """
    h = hashlib.sha256()

    scan_ns = time.time_ns()
    written_ns, saved, saved_dirs = _load_file_hashes(hashes_file)
    listings = _DirectoryListings(saved_dirs, written_ns)
    try:
        stats = _stat_inputs(inputs, listings)
    except FileNotFoundError:
        listings = _DirectoryListings({}, written_ns)
        stats = _stat_inputs(inputs, listings)
    files = {}
    stale = False
    for rel, filepath, st in stats:
        key = [st.st_size, st.st_mtime_ns, str(st.st_ino)]
        entry = saved.get(rel)
        if entry and entry[:3] == key and st.st_mtime_ns < written_ns - _RACY_NS:
            digest = entry[3]
        else:
            with open(filepath, "rb") as fh:
                digest = hashlib.sha256(fh.read()).hexdigest()
            stale = True
        files[rel] = key + [digest]
        h.update(rel.encode())
        h.update(digest.encode())

    if hashes_file is not None:
        if (
            stale
            or files.keys() != saved.keys()
            or listings.changed
            or listings.listings.keys() != saved_dirs.keys()
        ):
            _save_file_hashes(hashes_file, files, listings.listings, scan_ns)
        else:
            try:
                os.utime(hashes_file)
            except OSError:
                pass

    if env_vars:
        for var in sorted(env_vars):
            val = os.environ.get(var, "")
            h.update(f"env\0{var}\0{val}".encode())

    if python_version:
        h.update(f"python\0{sys.version}".encode())

    if arg_key:
        h.update(f"args\0{arg_key}".encode())

    return h.hexdigest()


def _prune_cache_dir(cache_dir, max_entries):
    """Remove the oldest entries beyond max_entries, based on mtime."""
    (cache_dir / "_file_hashes.json").unlink(missing_ok=True)
    _remove_oldest(
        (p for p in cache_dir.iterdir() if not p.name.startswith("_")), max_entries
    )


def _remove_oldest(paths, keep):
    mtimes = []
    for p in paths:
        try:
            mtimes.append((p.stat().st_mtime, p))
        except FileNotFoundError:
            pass
    mtimes.sort(reverse=True)
    for _, p in mtimes[keep:]:
        p.unlink(missing_ok=True)


def mach_func_cache(
    inputs, dynamic_inputs=None, env_vars=None, python_version=False, max_entries=10
):
    """Decorator that caches a function's return value on disk, keyed by the
    content hash of the specified input files/directories.

    Also caches in-memory for the lifetime of the process, like
    ``functools.cache``.

    The cached result is stored as JSON. Function arguments, if any, must be
    both hashable (for in-memory caching) and JSON-serializable (for disk
    caching), and are included in the cache key. A ``TypeError`` will be
    raised at call time if these requirements are not met.

    Args:
        inputs: List of file or directory paths relative to topsrcdir whose
            contents determine the cache key.
        dynamic_inputs: Optional callable that takes the function's result and
            returns a list of additional file paths (relative to topsrcdir,
            may contain glob patterns) to include in the cache key. These are
            saved to ``_dynamic_inputs.json`` so that subsequent runs can
            include their contents in the hash and skip recomputation when
            none of the inputs have changed.
        env_vars: Optional list of environment variable names to include in
            the cache key.
        python_version: If True, include the Python version in the cache key.
        max_entries: Maximum number of cached results to keep per function.
            Oldest entries are pruned on write. Defaults to 10.
    """

    def decorator(fn):
        if "MACH_NO_FUNC_CACHE" in os.environ:
            return fn

        cache_name = _derive_cache_name(fn)

        @functools.cache
        @functools.wraps(fn)
        def wrapper(*args, **kwargs):
            cache_dir = _cache_dir / cache_name
            inputs_file = cache_dir / _INPUTS_FILENAME
            hashes_file = cache_dir / _HASHES_FILENAME

            arg_key = None
            if args or kwargs:
                try:
                    arg_key = json.dumps((args, kwargs), sort_keys=True)
                except TypeError as e:
                    raise TypeError(
                        "mach_func_cache: arguments must be "
                        f"JSON-serializable, got: {e}"
                    )

            have_dynamic = dynamic_inputs and inputs_file.is_file()
            if not dynamic_inputs or have_dynamic:
                all_inputs = list(inputs)
                if have_dynamic:
                    with open(inputs_file) as f:
                        all_inputs.extend(json.load(f))
                    _log(
                        f"{fn.__qualname__}: loaded "
                        f"{len(all_inputs) - len(inputs)} dynamic inputs"
                    )

                full_hash = _hash_inputs(
                    all_inputs, env_vars, python_version, arg_key, hashes_file
                )

                cache_file = cache_dir / f"{full_hash}.json"
                if cache_file.is_file():
                    _log(f"{fn.__qualname__}: cache hit ({full_hash[:12]})")
                    os.utime(cache_file)
                    with open(cache_file) as f:
                        return json.load(f)

                _log(f"{fn.__qualname__}: cache miss ({full_hash[:12]})")
            else:
                _log(
                    f"{fn.__qualname__}: no saved dynamic inputs, skipping cache lookup"
                )

            result = fn(*args, **kwargs)

            all_inputs = list(inputs)
            if dynamic_inputs:
                new_extra = dynamic_inputs(result)
                all_inputs.extend(new_extra)
                _log(f"{fn.__qualname__}: extracted {len(new_extra)} dynamic inputs")

            full_hash = _hash_inputs(
                all_inputs, env_vars, python_version, arg_key, hashes_file
            )

            cache_dir.mkdir(parents=True, exist_ok=True)
            cache_file = cache_dir / f"{full_hash}.json"
            with open(cache_file, "w") as f:
                json.dump(result, f)
            _prune_cache_dir(cache_dir, max_entries)

            if dynamic_inputs:
                with open(inputs_file, "w") as f:
                    json.dump(new_extra, f)

            _log(f"{fn.__qualname__}: saved result ({full_hash[:12]})")

            return result

        return wrapper

    return decorator
