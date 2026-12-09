import logging
import os
import platform
import re
from pathlib import Path
from shutil import copyfile, rmtree
from subprocess import run

import pytest
from auto_fxui.browser_object import FindToolbar
from auto_fxui.util import BrowserActions
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver import Firefox
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.options import Options
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

# Markers used by migrated STARfox tests. Registering them does not change how
# the tests run.
MARKERS = [
    "headed: test must run in headed mode (uses desktop input automation)",
    "locale_de: tests run in DE locale versions",
    "locale_fr: tests run in FR locale versions",
    "locale_gb: tests run in GB locale versions",
    "noxvfb: tests that should not run in xvfb sessions",
]

TESTING_BASE = os.path.join("testing", "dte-ui-test")


def pytest_configure(config):
    for marker in MARKERS:
        config.addinivalue_line("markers", marker)


def pytest_addoption(parser):
    parser.addoption(
        "--mock-mode",
        default="replay",
        choices=["replay", "record", "live"],
        help="How the Smart Window mock server answers: replay recordings "
        "(default), record new ones, or pass through live",
    )


@pytest.fixture(scope="session")
def opt_ci():
    """Return True when running in Mozilla CI."""
    return os.environ.get("MOZ_AUTOMATION") == "1"


@pytest.fixture(scope="session")
def opt_mock_mode(request):
    """Return the --mock-mode option: "replay", "record" or "live"."""
    return request.config.getoption("--mock-mode")


@pytest.fixture()
def find_toolbar(driver: Firefox):
    find_toolbar = FindToolbar(driver)
    yield find_toolbar


@pytest.fixture()
def browser_actions(driver: Firefox):
    ba = BrowserActions(driver)
    yield ba


@pytest.fixture()
def timeout():
    return 30


@pytest.fixture()
def prefs_list(add_to_prefs_list: list):
    """List of prefs to send to main conftest.py driver fixture"""
    prefs = []
    prefs.extend(add_to_prefs_list)
    return prefs


@pytest.fixture()
def add_to_prefs_list():
    return []


@pytest.fixture()
def fx_location(tmpdir):
    if local_fx := os.environ.get("LOCAL_FX"):
        return local_fx
    elif build_fx := os.environ.get("BUILD_FX_LOC"):
        return build_fx
    else:
        raise FileNotFoundError("Must set LOCAL_FX or BUILD_FX_LOC in env.")


@pytest.fixture()
def firefox_options():
    """
    Browser options for the driver; override to add capabilities before launch.

    The driver then applies its defaults and add_to_prefs_list on top, so set
    prefs through add_to_prefs_list: one set here can be overwritten.
    """
    return Options()


@pytest.fixture(autouse=True)
def service_args():
    """
    Return a list of service_args for a selenium Service obj. Can be
    overwritten at the suite or test level.
    """
    return ["--allow-system-access"]


@pytest.fixture(autouse=True)
def service(service_args: list) -> Service:
    """
    Return an instantiated Service obj for selenium automation, using the
    fetched geckodriver if it exists.
    """
    gecko = os.environ.get("GECKODRIVER_LOC")
    if gecko:
        return Service(executable_path=str(gecko), service_args=service_args)
    else:
        return Service(service_args=service_args)


@pytest.fixture(autouse=True)
def driver(prefs_list, timeout, fx_location, service, firefox_options):
    """
    Return the webdriver object.

    """

    options = firefox_options
    if not os.environ.get("DTE_DEBUG"):
        options.add_argument("--headless")
    options.binary_location = fx_location
    # A beforeunload prompt (e.g. an edited PDF) stops driver.quit() from returning.
    options.set_preference("dom.disable_beforeunload", True)

    for opt, value in prefs_list:
        options.set_preference(opt, value)
    try:
        driver = Firefox(service=service, options=options)

        driver.implicitly_wait(timeout)
        WebDriverWait(driver, timeout=40).until(
            EC.presence_of_element_located((By.TAG_NAME, "body"))
        )

        yield driver

    except (WebDriverException, TimeoutException) as e:
        logging.warning(f"DRIVER exception: {e}")
        raise

    finally:
        if "driver" in locals() and driver:
            driver.quit()


@pytest.fixture()
def browser_name(driver: Firefox) -> str:
    """Return "Nightly" for a Nightly build, otherwise "Firefox"."""
    return (
        "Nightly" if "a" in driver.capabilities.get("browserVersion", "") else "Firefox"
    )


@pytest.fixture()
def screenshot(driver: Firefox, tmp_path):
    """Return a function that saves a screenshot and returns its path."""
    # MOZ_UPLOAD_DIR is where a CI task's uploadable artifacts go.
    out_dir = Path(os.environ.get("MOZ_UPLOAD_DIR", tmp_path))

    def _screenshot(filename: str) -> str:
        path = out_dir / (filename if filename.endswith(".png") else f"{filename}.png")
        driver.save_screenshot(str(path))
        return str(path)

    return _screenshot


@pytest.fixture(scope="session")
def sys_platform():
    """Return platform.system(): "Darwin", "Linux" or "Windows"."""
    return platform.system()


@pytest.fixture()
def home_folder():
    """Return the current user's home folder."""
    return str(Path.home())


@pytest.fixture()
def downloads_folder(home_folder):
    """Return the Downloads folder Firefox saves to by default."""
    return os.path.join(home_folder, "Downloads")


@pytest.fixture()
def delete_files_regex_string():
    """Override to tell delete_files which file names to remove."""
    # Matches nothing, so delete_files is safe unless a test overrides this.
    return r"zzxqxzqx"


@pytest.fixture()
def delete_files(downloads_folder, delete_files_regex_string):
    """Remove matching files from the Downloads folder before and after the test."""

    def _delete_files():
        if not os.path.isdir(downloads_folder):
            return
        pattern = re.compile(delete_files_regex_string)
        for name in os.listdir(downloads_folder):
            if not pattern.match(name):
                continue
            target = os.path.join(downloads_folder, name)
            if os.path.isdir(target):
                # Refuse to remove a folder that looks like a system location.
                if target == downloads_folder or len(Path(target).parts) < 4:
                    raise PermissionError(f"Refusing to delete {target}")
                rmtree(target)
            else:
                os.remove(target)

    _delete_files()
    yield True
    _delete_files()


@pytest.fixture()
def local_doc_path(tmp_path, local_filenames):
    for local_filename in local_filenames:
        loc = tmp_path / local_filename
        copyfile(os.path.join(TESTING_BASE, "data", "pages", local_filename), loc)
    return f"file://{loc}"


@pytest.fixture()
def close_file_manager(sys_platform):
    """Close file manager windows a test opened, after the test."""
    yield
    if sys_platform == "Windows":
        # Closes Explorer windows without killing explorer.exe, the desktop shell.
        script = "(New-Object -ComObject Shell.Application).Windows() | % { $_.Quit() }"
        run(["powershell", "-NoProfile", "-Command", script], check=True)
    elif sys_platform == "Darwin":
        script = 'tell application "Finder" to close every Finder window'
        run(["osascript", "-e", script], check=True)
