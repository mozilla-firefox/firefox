# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

import bz2
import gzip
import stat
import tarfile
from collections import deque
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO

from .files import BaseFile, File

# 2016-01-01T00:00:00+0000
DEFAULT_MTIME = 1451606400

TAR_CHUNK_SIZE = 1000
TAR_LARGE_FILE_SIZE = 1024 * 1024
TAR_CHUNK_MAX_BYTES = 16 * 1024 * 1024


# Python 3.9 contains this change:
#  https://github.com/python/cpython/commit/674935b8caf33e47c78f1b8e197b1b77a04992d2
# which changes the output of tar creation compared to earlier versions.
# As this code is used to generate tar files that are meant to be deterministic
# across versions of python (specifically, it's used as part of computing the hash
# of docker images, which needs to be identical between CI (which uses python 3.10),
# and developer environments (using arbitrary versions of python, at this point,
# most probably more recent than 3.9)).
# What we do is subblass TarInfo so that if used on python >= 3.9, it reproduces the
# behavior from python < 3.9.
# Here's how it goes:
# - the behavior in python >= 3.9 is the same as python < 3.9 when the type encoded
# in the tarinfo is CHRTYPE or BLKTYPE.
# - the value of the type is only compared in the context of choosing which behavior
# to take
# - we replace the type with the same value (so that using the value has no changes)
# but that pretends to be the same as CHRTYPE so that the condition that enables the
# old behavior is taken.
class HackedType(bytes):
    def __eq__(self, other):
        if other == tarfile.CHRTYPE:
            return True
        return self == other


class TarInfo(tarfile.TarInfo):
    @staticmethod
    def _create_header(info, format, encoding, errors):
        info["type"] = HackedType(info["type"])
        return tarfile.TarInfo._create_header(info, format, encoding, errors)


def _tar_header(archive_path, f):
    ti = TarInfo(archive_path)
    ti.mode = f.mode or 0o0644
    ti.type = tarfile.REGTYPE

    if not ti.isreg():
        raise ValueError(f"not a regular file: {f}")

    # Disallow setuid and setgid bits. This is an arbitrary restriction.
    # However, since we set uid/gid to root:root, setuid and setgid
    # would be a glaring security hole if the archive were
    # uncompressed as root.
    if ti.mode & (stat.S_ISUID | stat.S_ISGID):
        raise ValueError(f"cannot add file with setuid or setgid set: {f}")

    # Set uid, gid, username, and group as deterministic values.
    ti.uid = 0
    ti.gid = 0
    ti.uname = ""
    ti.gname = ""

    # Set mtime to a constant value.
    ti.mtime = DEFAULT_MTIME

    ti.size = f.size()
    # The format is explicitly set to tarfile.GNU_FORMAT, because this default format
    # has been changed in Python 3.8.
    return ti.tobuf(tarfile.GNU_FORMAT, tarfile.ENCODING, "surrogateescape"), ti.size


def _write_tar_member_data(fp, f, size):
    tarfile.copyfileobj(f.open(), fp, size)
    padding = -size % tarfile.BLOCKSIZE
    fp.write(tarfile.NUL * padding)
    return size + padding


def _tar_members(entries):
    """Return the tar members of the given (archive path, file) pairs, as a
    list of bytes, and of (file, size) for the contents the process writing
    the archive reads itself: those of large files, and those past
    TAR_CHUNK_MAX_BYTES, which bounds the memory a chunk takes."""
    members = []
    buf = BytesIO()
    buffered = 0
    for archive_path, f in entries:
        header, size = _tar_header(archive_path, f)
        buf.write(header)
        if size > TAR_LARGE_FILE_SIZE or buffered + size > TAR_CHUNK_MAX_BYTES:
            members.append(buf.getvalue())
            members.append((f, size))
            buf = BytesIO()
        else:
            buffered += _write_tar_member_data(buf, f, size)
    members.append(buf.getvalue())
    return members


def _tar_members_in_processes(chunks, processes):
    with ProcessPoolExecutor(max_workers=processes) as executor:
        # Bound the number of chunks held in memory, as they can be produced
        # faster than they are compressed.
        pending = deque()
        remaining = iter(chunks)
        while True:
            for chunk in remaining:
                pending.append(executor.submit(_tar_members, chunk))
                if len(pending) >= processes * 2:
                    break
            if not pending:
                return
            yield pending.popleft().result()


def create_tar_from_files(fp, files, processes=1):
    """Create a tar file deterministically.

    Receives a dict mapping names of files in the archive to local filesystem
    paths or ``mozpack.files.BaseFile`` instances.

    The files will be archived and written to the passed file handle opened
    for writing.

    Only regular files can be written.

    With ``processes`` greater than 1, the files are read and their headers
    created in up to that many processes, in chunks written in order. The
    output doesn't depend on the number of processes. The ``BaseFile``
    instances must then be picklable.

    FUTURE accept a filename argument (or create APIs to write files)
    """
    entries = [
        (archive_path, f if isinstance(f, BaseFile) else File(f))
        for archive_path, f in sorted(files.items())
    ]
    chunks = [
        entries[i : i + TAR_CHUNK_SIZE] for i in range(0, len(entries), TAR_CHUNK_SIZE)
    ]
    processes = min(processes, len(chunks))

    if processes <= 1:
        results = map(_tar_members, chunks)
    else:
        results = _tar_members_in_processes(chunks, processes)

    size = 0
    for members in results:
        for member in members:
            if isinstance(member, bytes):
                fp.write(member)
                size += len(member)
            else:
                size += _write_tar_member_data(fp, *member)

    # The end of archive marker, padded as tarfile.TarFile.close does.
    end = tarfile.BLOCKSIZE * 2
    end += -(size + end) % tarfile.RECORDSIZE
    fp.write(tarfile.NUL * end)


def create_tar_gz_from_files(fp, files, filename=None, compresslevel=9):
    """Create a tar.gz file deterministically from files.

    This is a glorified wrapper around ``create_tar_from_files`` that
    adds gzip compression.

    The passed file handle should be opened for writing in binary mode.
    When the function returns, all data has been written to the handle.
    """
    # Offset 3-7 in the gzip header contains an mtime. Pin it to a known
    # value so output is deterministic.
    gf = gzip.GzipFile(
        filename=filename or "",
        mode="wb",
        fileobj=fp,
        compresslevel=compresslevel,
        mtime=DEFAULT_MTIME,
    )
    with gf:
        create_tar_from_files(gf, files)


def create_tar_zst_from_files(
    fp, files, filename=None, compresslevel=9, threads=1, processes=1
):
    """Create a tar.zst file deterministically from files.

    This is a glorified wrapper around ``create_tar_from_files`` that
    adds zstandard compression.

    The passed file handle should be opened for writing in binary mode.
    When the function returns, all data has been written to the handle.
    """
    import zstandard

    cctx = zstandard.ZstdCompressor(level=compresslevel, threads=threads)
    with cctx.stream_writer(writer=fp) as compressor:
        create_tar_from_files(compressor, files, processes=processes)


class _BZ2Proxy:
    """File object that proxies writes to a bz2 compressor."""

    def __init__(self, fp, compresslevel=9):
        self.fp = fp
        self.compressor = bz2.BZ2Compressor(compresslevel)
        self.pos = 0

    def tell(self):
        return self.pos

    def write(self, data):
        data = self.compressor.compress(data)
        self.pos += len(data)
        self.fp.write(data)

    def close(self):
        data = self.compressor.flush()
        self.pos += len(data)
        self.fp.write(data)


def create_tar_bz2_from_files(fp, files, compresslevel=9):
    """Create a tar.bz2 file deterministically from files.

    This is a glorified wrapper around ``create_tar_from_files`` that
    adds bzip2 compression.

    This function is similar to ``create_tar_gzip_from_files()``.
    """
    proxy = _BZ2Proxy(fp, compresslevel=compresslevel)
    create_tar_from_files(proxy, files)
    proxy.close()
