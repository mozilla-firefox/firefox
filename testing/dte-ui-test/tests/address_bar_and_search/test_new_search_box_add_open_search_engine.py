import pytest
from auto_fxui.browser_object import Navigation
from auto_fxui.page_object import AboutPrefs
from auto_fxui.page_object_generics import GenericPage
from selenium.webdriver import Firefox

SEARCH_ENGINE = "Starfox Search"


@pytest.fixture()
def test_case():
    return "3897545"


@pytest.fixture()
def add_to_prefs_list():
    return [
        ("browser.search.widget.new", True),
        ("browser.settings-redesign.enabled", True),
    ]


def test_new_search_box_add_open_search_engine(
    driver: Firefox, open_search_server: str
):
    """C3897545 - Open search engines can be added from the new search box."""
    nav = Navigation(driver)
    prefs = AboutPrefs(driver, category="search")
    page = GenericPage(driver, url=open_search_server)

    # Setup: add the search bar to the toolbar.
    nav.add_search_bar_via_customizable_ui()

    # Step 1: Open a site that offers a search engine.
    page.open()

    # Step 2: Open the engine dropdown in the search box.
    nav.click_on("legacy-searchmode-switcher")

    # Step 3: Click the "Add" option for the engine.
    nav.element_clickable("search-mode-add-option", labels=[SEARCH_ENGINE])
    nav.js_click_on("search-mode-add-option", labels=[SEARCH_ENGINE])

    # Step 4: The engine shows in Search Shortcuts.
    prefs.open()
    prefs.scroll_to_element("search-shortcuts-engine-row", labels=[SEARCH_ENGINE])
    prefs.element_visible("search-shortcuts-engine-row", labels=[SEARCH_ENGINE])
