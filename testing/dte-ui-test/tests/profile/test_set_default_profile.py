from __future__ import annotations

import os
from configparser import ConfigParser
from pathlib import Path

import pytest
from auto_fxui.page_object import AboutProfiles
from selenium.common.exceptions import StaleElementReferenceException
from selenium.webdriver import Firefox
from selenium.webdriver.firefox.service import Service

PROFILE_NAMES = ["test0", "test1"]
TEST_PROFILE = 1


@pytest.fixture()
def test_case():
    return "130792"


@pytest.fixture()
def app_data(tmp_path: Path) -> Path:
    """Write a profiles.ini listing two empty profiles in a temp folder."""
    app_data = tmp_path / "app_data"
    app_data.mkdir()
    ini = ConfigParser()
    ini.optionxform = str
    ini["General"] = {"StartWithLastProfile": "1", "Version": "2"}
    for index, name in enumerate(PROFILE_NAMES):
        profile_dir = tmp_path / name
        profile_dir.mkdir()
        ini[f"Profile{index}"] = {
            "Name": name,
            "IsRelative": "0",
            "Path": str(profile_dir),
        }
    with open(app_data / "profiles.ini", "w") as f:
        ini.write(f, space_around_delimiters=False)
    return app_data


@pytest.fixture()
def service(service_args: list, app_data: Path, tmp_path: Path) -> Service:
    """Make Firefox read and write the temp profiles.ini, never the real one."""
    env = {
        **os.environ,
        "MOZ_APP_DATA": str(app_data),
        "MOZ_LOCAL_APP_DATA": str(tmp_path / "local_app_data"),
    }
    return Service(
        executable_path=os.environ.get("GECKODRIVER_LOC"),
        service_args=service_args,
        env=env,
    )


def is_default(about_profiles: AboutProfiles, index: int) -> bool:
    """Return whether the profile at index shows Default Profile: yes."""
    profiles = about_profiles.get_all_children("profile-container")
    # The page empties the list and refills it one profile at a time
    if len(profiles) < len(PROFILE_NAMES):
        return False
    profile = profiles[index]
    first_row = about_profiles.get_element(
        "profile-container-item-table-row", parent_element=profile
    )
    value = about_profiles.get_element(
        "profile-container-item-table-row-value", parent_element=first_row
    )
    return value.text == "yes"


def test_set_default_profile(driver: Firefox, app_data: Path):
    # Instantiate objects
    about_profiles = AboutProfiles(driver).open()

    about_profiles.wait.until(
        lambda _: (
            len(about_profiles.get_all_children("profile-container"))
            == len(PROFILE_NAMES)
        )
    )
    assert not is_default(about_profiles, TEST_PROFILE)

    test_profile = about_profiles.get_all_children("profile-container")[TEST_PROFILE]
    about_profiles.get_element(
        "profile-container-item-button",
        parent_element=test_profile,
        labels=["profiles-set-as-default"],
    ).click()

    # The list is rebuilt after the click, so read it fresh on each poll
    about_profiles.custom_wait(
        timeout=10, ignored_exceptions=[StaleElementReferenceException]
    ).until(lambda _: is_default(about_profiles, TEST_PROFILE))

    # Firefox saved the new default in the temp profiles.ini
    ini = ConfigParser()
    ini.read(app_data / "profiles.ini")
    install_defaults = [
        ini[section]["Default"]
        for section in ini.sections()
        if section.startswith("Install")
    ]
    assert [Path(path).name for path in install_defaults] == [
        PROFILE_NAMES[TEST_PROFILE]
    ]
