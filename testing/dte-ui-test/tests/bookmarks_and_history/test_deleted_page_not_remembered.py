import pytest
from auto_fxui.browser_object import Navigation, PanelUi
from auto_fxui.page_object import GenericPage
from pytest_httpserver import HTTPServer
from selenium.common.exceptions import TimeoutException
from selenium.webdriver import Firefox
from selenium.webdriver.common.by import By

PAGE_PATH = "/privacy-notice.html"
PAGE_TITLE = "Firefox Privacy Notice"
# Seconds to watch the URL bar results for the deleted page
RESULT_WAIT = 2
RESULT_ROW = "#urlbar-results div.urlbarView-row"
HISTORY_RESULT = f"{RESULT_ROW}[type='history']"


@pytest.fixture()
def test_case():
    return "216273"


@pytest.fixture()
def page_url(httpserver: HTTPServer) -> str:
    """Serve a local page with the title the test deletes from history."""
    httpserver.expect_request(PAGE_PATH).respond_with_data(
        f"<title>{PAGE_TITLE}</title><p>{PAGE_TITLE}</p>", content_type="text/html"
    )
    return httpserver.url_for(PAGE_PATH)


def test_deleted_page_not_remembered(driver: Firefox, page_url: str):
    """
    C216273: Verify that the deleted page from the Hamburger History
    submenu is not remembered or autofilled in the URL bar
    """
    # Instantiate objects
    panel = PanelUi(driver)
    nav = Navigation(driver)

    # Visit the page, then leave it so the URL bar doesn't offer to switch to its tab
    GenericPage(driver, url=page_url).open()
    driver.get("about:blank")

    # Open history menu and right-click on a specific history entry and delete it
    panel.open_history_menu()
    nav.delete_panel_menu_item_by_title(PAGE_TITLE)

    # Type the deleted page name in the URL bar and verify the deleted page is not suggested
    nav.type_in_awesome_bar(PAGE_TITLE)
    # Without the implicit wait, each poll returns at once when nothing matches.
    implicit_wait = driver.timeouts.implicit_wait
    driver.implicitly_wait(0)
    try:
        with driver.context(driver.CONTEXT_CHROME):
            # Wait for the results to show, so a missing history row means something
            nav.wait.until(lambda _: driver.find_elements(By.CSS_SELECTOR, RESULT_ROW))
            with pytest.raises(TimeoutException):
                nav.custom_wait(timeout=RESULT_WAIT).until(
                    lambda _: driver.find_elements(By.CSS_SELECTOR, HISTORY_RESULT)
                )
    finally:
        driver.implicitly_wait(implicit_wait)
