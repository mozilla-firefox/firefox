from pathlib import Path
from shutil import copyfile

import pytest
from auto_fxui.browser_object import Navigation, TranslationsPanel
from auto_fxui.page_object import AboutPrefs
from selenium.webdriver import Firefox

# Without this Nightly has no translation models, so the pickers stay disabled.
REMOTE_SETTINGS_SERVER = "https://firefox.settings.services.mozilla.com/v2"

DROPDOWN_LANGUAGE = "es"
PAGE_LANGUAGE = "de"
DATA_PAGES = Path(__file__).resolve().parents[2] / "data" / "pages"
LOCAL_HTML = "german_article.html"


@pytest.fixture()
def about_prefs_category():
    # The Translations card lives in Settings > Languages.
    return "languages"


@pytest.fixture()
def test_case():
    return "3399168"


@pytest.fixture()
def add_to_prefs_list():
    """Add to list of prefs to set"""
    return [
        ("browser.settings-redesign.enabled", True),
        ("browser.translations.enable", True),
        ("services.settings.server", REMOTE_SETTINGS_SERVER),
        # Keep the panel from opening on its own so the test drives it.
        ("browser.translations.automaticallyPopup", False),
    ]


@pytest.fixture()
def german_page(tmp_path: Path) -> str:
    """A page in a language other than the browser's."""
    source = DATA_PAGES / LOCAL_HTML
    destination = tmp_path / LOCAL_HTML
    copyfile(source, destination)
    return destination.as_uri()


def test_never_translate_languages_can_be_deleted(
    driver: Firefox, about_prefs: AboutPrefs, german_page: str
):
    """
    C3399168 - Languages can be deleted from the 'Never translate these languages' section.
    """
    nav = Navigation(driver)
    translations_panel = TranslationsPanel(driver)

    # Open the Translations sub-pane and add a language from the dropdown.
    about_prefs.open()
    about_prefs.open_more_translation_settings()
    about_prefs.add_never_translate_language(DROPDOWN_LANGUAGE)
    about_prefs.element_visible("never-translate-item", labels=[DROPDOWN_LANGUAGE])

    # Add a second language from a page written in it, via the panel gear menu.
    nav.search(german_page)
    translations_panel.open_panel()
    translations_panel.check_never_translate_language()

    # Nothing requested a translation, so the locale badge should stay absent.
    translations_panel.element_not_visible("translations-urlbar-button-locale")

    # The page language is listed back on the Translations sub-pane.
    about_prefs.open()
    about_prefs.open_more_translation_settings()
    about_prefs.element_visible("never-translate-item", labels=[PAGE_LANGUAGE])

    # Deleting it removes only that row.
    about_prefs.remove_never_translate_language(PAGE_LANGUAGE)
    about_prefs.element_does_not_exist("never-translate-item", labels=[PAGE_LANGUAGE])
    about_prefs.element_visible("never-translate-item", labels=[DROPDOWN_LANGUAGE])
