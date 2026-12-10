#!/usr/bin/env python
# coding=UTF-8

import os
import zipfile
from io import BytesIO
from pathlib import Path
from urllib.parse import urlunsplit

import mozcrash
import mozhttpd
import mozunit


def test_symbols_path_not_present(check_for_crashes, minidump_files):
    """Test that no symbols path let mozcrash try to find the symbols."""
    assert 1 == check_for_crashes(symbols_path=None)


def test_symbols_path_unicode(check_for_crashes, minidump_files, tmpdir, capsys):
    """Test that check_for_crashes can handle unicode in dump_directory."""
    symbols_path = tmpdir.mkdir("🍪")

    assert 1 == check_for_crashes(symbols_path=str(symbols_path), quiet=False)

    out, _ = capsys.readouterr()
    assert str(symbols_path) in out


def test_symbols_path_url(check_for_crashes, minidump_files):
    """Test that passing a URL as symbols_path correctly fetches the URL."""
    data = {"retrieved": False}

    def make_zipfile():
        zdata = BytesIO()
        z = zipfile.ZipFile(zdata, "w")
        z.writestr("symbols.txt", "abc/xyz")
        z.close()
        return zdata.getvalue()

    def get_symbols(req):
        data["retrieved"] = True

        headers = {}
        return (200, headers, make_zipfile())

    httpd = mozhttpd.MozHttpd(
        port=0,
        urlhandlers=[{"method": "GET", "path": "/symbols", "function": get_symbols}],
    )
    httpd.start()
    symbol_url = urlunsplit((
        "http",
        "%s:%d" % httpd.httpd.server_address,
        "/symbols",
        "",
        "",
    ))

    assert 1 == check_for_crashes(symbols_path=symbol_url)
    assert data["retrieved"]


def test_symbols_path_url_fetched_once(check_for_crashes, minidump_files, tmpdir):
    """Test that a symbols URL is only fetched once when checking for crashes
    several times."""
    retrieved = 0

    def get_symbols(req):
        nonlocal retrieved
        retrieved += 1
        zdata = BytesIO()
        with zipfile.ZipFile(zdata, "w") as z:
            z.writestr("symbols.txt", "abc/xyz")
        return (200, {}, zdata.getvalue())

    httpd = mozhttpd.MozHttpd(
        port=0,
        urlhandlers=[{"method": "GET", "path": "/symbols", "function": get_symbols}],
    )
    httpd.start()
    host, port = httpd.httpd.server_address
    symbol_url = urlunsplit(("http", f"{host}:{port}", "/symbols", "", ""))

    assert 1 == check_for_crashes(symbols_path=symbol_url, keep=True)
    assert 1 == check_for_crashes(symbols_path=symbol_url)
    assert retrieved == 1


def test_symbols_path_file_url(check_for_crashes, minidump_files, tmpdir, capsys):
    """Test that a file: URL to a symbols zip is extracted."""
    symbols_zip = tmpdir.join("symbols.zip")
    with zipfile.ZipFile(str(symbols_zip), "w") as z:
        z.writestr("symbols.txt", "abc/xyz")

    assert 1 == check_for_crashes(
        symbols_path=Path(str(symbols_zip)).as_uri(), quiet=False
    )
    extracted = list(mozcrash.mozcrash._extracted_symbols.values())
    assert len(extracted) == 1
    assert os.path.isfile(os.path.join(extracted[0], "symbols.txt"))
    out, _ = capsys.readouterr()
    assert extracted[0] in out


def test_symbols_path_list(check_for_crashes, minidump_files, tmpdir, capsys):
    """Test that passing a list of URLs and paths as symbols_path fetches all
    URLs and passes all paths to the stackwalker."""
    retrieved = []

    def make_get_symbols(name):
        def get_symbols(req):
            retrieved.append(name)
            zdata = BytesIO()
            with zipfile.ZipFile(zdata, "w") as z:
                z.writestr(f"{name}.txt", "abc/xyz")
            return (200, {}, zdata.getvalue())

        return get_symbols

    names = ("symbols", "gtest-symbols")
    httpd = mozhttpd.MozHttpd(
        port=0,
        urlhandlers=[
            {"method": "GET", "path": f"/{name}", "function": make_get_symbols(name)}
            for name in names
        ],
    )
    httpd.start()
    host, port = httpd.httpd.server_address
    urls = [
        urlunsplit((
            "http",
            f"{host}:{port}",
            f"/{name}",
            "",
            "",
        ))
        for name in names
    ]
    local_path = str(tmpdir.mkdir("local-symbols"))

    assert 1 == check_for_crashes(symbols_path=urls + [local_path], quiet=False)
    assert sorted(retrieved) == ["gtest-symbols", "symbols"]

    out, _ = capsys.readouterr()
    assert local_path in out


def test_symbols_retry(check_for_crashes, minidump_files):
    """Test that passing a URL as symbols_path succeeds on retry after temporary HTTP failure."""
    data = {"retrieved": False}
    get_symbols_calls = 0

    def make_zipfile():
        zdata = BytesIO()
        z = zipfile.ZipFile(zdata, "w")
        z.writestr("symbols.txt", "abc/xyz")
        z.close()
        return zdata.getvalue()

    def get_symbols(req):
        nonlocal get_symbols_calls
        data["retrieved"] = True
        if get_symbols_calls > 0:
            ret = 200
        else:
            ret = 504
        get_symbols_calls += 1

        headers = {}
        return (ret, headers, make_zipfile())

    httpd = mozhttpd.MozHttpd(
        port=0,
        urlhandlers=[{"method": "GET", "path": "/symbols", "function": get_symbols}],
    )
    httpd.start()
    symbol_url = urlunsplit((
        "http",
        "%s:%d" % httpd.httpd.server_address,
        "/symbols",
        "",
        "",
    ))

    assert 1 == check_for_crashes(symbols_path=symbol_url)
    assert data["retrieved"]
    assert 2 == get_symbols_calls


if __name__ == "__main__":
    mozunit.main()
