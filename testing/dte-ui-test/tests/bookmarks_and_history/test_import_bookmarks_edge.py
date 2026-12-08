# Any copyright is dedicated to the Public Domain.
# https://creativecommons.org/publicdomain/zero/1.0/

import json
import platform
from pathlib import Path
from shutil import copyfile

import pytest
from auto_fxui.browser_object import Navigation
from auto_fxui.page_object import AboutPrefs
from selenium.webdriver import Firefox

NEWS_ARTICLE_TITLE = "Level 1, 2 evacuations issued for fire burning in Chelan"
DATA_DIR = Path(__file__).resolve().parents[2] / "data"

# Directory service key and subfolders Firefox reads Edge data from on Windows,
# as in ChromeMigrationUtils.getDataPath().
EDGE_KEY = "LocalAppData"
EDGE_SUBFOLDERS = ("Microsoft", "Edge", "User Data")

# Firefox only reads the profile if Local State lists it.
LOCAL_STATE = {"profile": {"info_cache": {"Default": {"name": "Person 1"}}}}

# Same override as registerFakePath() in Firefox's migration tests. Returns the
# folder the Edge migrator will import from.
REDIRECT_EDGE_DATA = """
const [key, path] = arguments;
const dirsvc = Services.dirsvc.QueryInterface(Ci.nsIProperties);
try {
  dirsvc.undefine(key);
} catch (e) {}
const dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
dir.initWithPath(path);
dirsvc.set(key, dir);
const { MigrationUtils } = ChromeUtils.importESModule(
  "moz-src:///browser/components/migration/MigrationUtils.sys.mjs"
);
return MigrationUtils.getMigrator("chromium-edge").then(migrator =>
  migrator?._getChromeUserDataPathIfExists()
);
"""


@pytest.fixture()
def test_case():
    return "2084641"


@pytest.fixture()
def edge_bookmarks(driver: Firefox, tmp_path):
    """Create fake Edge data in tmp_path and point Firefox's Edge import at it."""
    edge_root = tmp_path.joinpath(*EDGE_SUBFOLDERS)
    profile = edge_root / "Default"
    profile.mkdir(parents=True)
    (edge_root / "Local State").write_text(json.dumps(LOCAL_STATE))
    copyfile(DATA_DIR / "Edge_Bookmarks", profile / "Bookmarks")

    # Redirect only this Firefox session, so the real Edge profile is never touched.
    with driver.context(driver.CONTEXT_CHROME):
        import_path = driver.execute_script(REDIRECT_EDGE_DATA, EDGE_KEY, str(tmp_path))
    assert import_path and Path(import_path) == edge_root, (
        f"Edge import would read {import_path}, not {edge_root}"
    )


@pytest.mark.skipif(
    platform.system() != "Windows", reason="Edge bookmarks import test is Windows-only"
)
@pytest.mark.usefixtures("edge_bookmarks")
def test_edge_bookmarks_imported(driver: Firefox, sys_platform):
    about_prefs = AboutPrefs(driver, category="General")
    about_prefs.open()
    about_prefs.import_bookmarks("Edge", sys_platform)
    nav = Navigation(driver)
    nav.confirm_bookmark_exists(NEWS_ARTICLE_TITLE)
