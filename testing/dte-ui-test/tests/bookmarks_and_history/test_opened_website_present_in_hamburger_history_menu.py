from __future__ import annotations

import pytest
from auto_fxui.browser_object_panel_ui import PanelUi
from auto_fxui.page_object import GenericPage
from pytest_httpserver import HTTPServer
from selenium.webdriver import Firefox

OLDER_TITLE = "Older History Page"
RECENT_TITLE = "Recent History Page"


@pytest.fixture()
def test_case():
    return "118800"


@pytest.fixture()
def page_urls(httpserver: HTTPServer) -> list[str]:
    """Serve two local pages, the older one first."""
    urls = []
    for index, title in enumerate((OLDER_TITLE, RECENT_TITLE)):
        path = f"/page{index}.html"
        httpserver.expect_request(path).respond_with_data(
            f"<title>{title}</title><p>{title}</p>", content_type="text/html"
        )
        urls.append(httpserver.url_for(path))
    return urls


def test_the_most_recent_website_is_present_in_history_menu(
    driver: Firefox, page_urls: list[str]
):
    """
    C118800 - Verify that the most recently opened website is displayed in Hamburger Menu, History section, on top of the
    list
    """
    # Instantiate objects
    panel = PanelUi(driver)

    # Visit an older page first, so the history menu has more than one entry
    for url in page_urls:
        GenericPage(driver, url=url).open()

    # Verify the opened webpage from last step is present in the Hamburger Menu, History section and is on top of the
    # list as the most recent website visited
    panel.open_history_menu()
    panel.verify_most_recent_history_item(RECENT_TITLE)
