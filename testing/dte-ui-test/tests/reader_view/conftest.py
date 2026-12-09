from pathlib import Path

import pytest

# Firefox's own reader mode test pages (readerModeArticleShort.html is STARfox's
# article_page.html, byte for byte).
READER_PAGES = (
    Path(__file__).resolve().parents[4] / "toolkit/components/reader/tests/browser"
)


@pytest.fixture()
def html_filename():
    return "readerModeArticleShort.html"


@pytest.fixture()
def suite_id():
    return ("S2126", "Reader View")


@pytest.fixture()
def prefs_list(add_to_prefs_list: dict):
    """List of prefs to send to main conftest.py driver fixture"""
    prefs = []
    prefs.extend(add_to_prefs_list)
    return prefs


@pytest.fixture()
def add_to_prefs_list():
    return []


@pytest.fixture()
def local_doc_path(html_filename):
    return (READER_PAGES / html_filename).as_uri()
