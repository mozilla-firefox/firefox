# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this file,
# You can obtain one at http://mozilla.org/MPL/2.0/.

# This file contains miscellaneous utility functions that don't belong anywhere
# in particular.

import logging
import os
import sys

if sys.platform == "win32":
    import ctypes

    _kernel32 = ctypes.windll.kernel32
    _FILE_ATTRIBUTE_NOT_CONTENT_INDEXED = 0x2000
elif sys.platform == "darwin":
    import ctypes
    import plistlib

    _libc = ctypes.CDLL(None, use_errno=True)
    _libc.setxattr.argtypes = [
        ctypes.c_char_p,
        ctypes.c_char_p,
        ctypes.c_void_p,
        ctypes.c_size_t,
        ctypes.c_uint32,
        ctypes.c_int,
    ]
    _libc.setxattr.restype = ctypes.c_int
    # Time Machine skips items carrying this attribute. Its value is a binary
    # plist containing the string "com.apple.backupd"; this is what
    # `tmutil addexclusion` and NSURLIsExcludedFromBackupKey set.
    _BACKUP_EXCLUDE_XATTR = b"com.apple.metadata:com_apple_backup_excludeItem"
    _BACKUP_EXCLUDE_VALUE = plistlib.dumps("com.apple.backupd", fmt=plistlib.FMT_BINARY)


def ensureParentDir(path):
    """Ensures the directory parent to the given file exists."""
    d = os.path.dirname(path)
    if d and not os.path.exists(path):
        os.makedirs(d, exist_ok=True)


def mkdir(path, not_indexed=False, exclude_from_backup=False):
    """Ensure a directory exists.

    If ``not_indexed`` is True, an attribute is set that disables content
    indexing on the directory.

    If ``exclude_from_backup`` is True, the directory is excluded from Time
    Machine backups on macOS. This is a no-op on other platforms.
    """
    os.makedirs(path, exist_ok=True)

    if not_indexed:
        if sys.platform == "win32":
            if isinstance(path, str):
                fn = _kernel32.SetFileAttributesW
            else:
                fn = _kernel32.SetFileAttributesA

            fn(path, _FILE_ATTRIBUTE_NOT_CONTENT_INDEXED)
        elif sys.platform == "darwin":
            with open(os.path.join(path, ".metadata_never_index"), "a"):
                pass

    if exclude_from_backup and sys.platform == "darwin":
        # Best effort: some file systems don't support extended attributes,
        # and failing to exclude a directory from backups isn't fatal.
        if (
            _libc.setxattr(
                os.fsencode(path),
                _BACKUP_EXCLUDE_XATTR,
                _BACKUP_EXCLUDE_VALUE,
                len(_BACKUP_EXCLUDE_VALUE),
                0,
                0,
            )
            != 0
        ):
            logging.getLogger(__name__).debug(
                "Failed to exclude %s from Time Machine backups: %s",
                path,
                os.strerror(ctypes.get_errno()),
            )
