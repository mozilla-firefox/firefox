from pathlib import Path
from shutil import copyfile

import pytest
from auto_fxui.browser_object import Navigation
from auto_fxui.page_object import GenericPage
from selenium.webdriver import Firefox

DATA_PAGES = Path(__file__).resolve().parents[2] / "data" / "pages"
TEST_PHRASE = "Aloha"
NOTI_TEST_PAGE = "notification_test.html"


@pytest.fixture()
def add_to_prefs_list():
    """Add to list of prefs to set"""
    return [("dom.webnotifications.enabled", True)]


@pytest.fixture()
def test_case():
    return "122443"


@pytest.fixture()
def temp_page(tmp_path):
    loc = tmp_path / NOTI_TEST_PAGE
    copyfile(DATA_PAGES / NOTI_TEST_PAGE, loc)
    return loc


@pytest.fixture()
def temp_selectors():
    return {
        "notification-text-input": {
            "selectorData": "notification-text",
            "strategy": "id",
            "groups": [],
        },
        "send-notification-button": {
            "selectorData": "send-notification-button",
            "strategy": "id",
            "groups": [],
        },
        "notification-log": {"selectorData": "log", "strategy": "id", "groups": []},
    }


def _permission_was_requested(page: GenericPage) -> bool:
    """
    Returns True if the page log indicates that a notification permission request is in progress.
    """
    return "requesting" in page.get_element("notification-log").text


def test_notifications_displayed(driver: Firefox, temp_page, web_page):
    """
    This test does not (and SHOULD not) test that the OS displays web notifications
    correctly. The only thing being examined is that the notification is sent.
    This is done by having our own test page where we know logging only happens
    after the send operation (should fail with an error before logging if failure)."""

    nav = Navigation(driver)
    page = web_page(url=temp_page.as_uri())

    page.fill("notification-text-input", TEST_PHRASE, press_enter=False)
    page.click_on("send-notification-button")

    # All requests are logged with a message that contains the word 'permission'
    page.element_has_text("notification-log", "permission")

    # Grant permission if we need to
    if _permission_was_requested(page):
        nav.js_click_on("popup-notification-primary-button")

    page.element_has_text("notification-log", TEST_PHRASE)
