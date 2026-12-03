from pathlib import Path

import pytest
from auto_fxui.browser_object import PrintPreview
from selenium.webdriver import Firefox


@pytest.fixture()
def test_case():
    return "965146"


DATA_PAGES = Path(__file__).resolve().parents[2] / "data" / "pages"
FIXTURE = DATA_PAGES / "print_non_contiguous_ranges.html"


def test_custom_page_range(driver: Firefox, print_preview: PrintPreview):
    """C965146 - Verify that custom pages can be selected."""
    driver.get(FIXTURE.as_uri())
    print_preview.open_with_key_combo()
    print_preview.wait_for_preview_ready()

    print_preview.select_page_range("custom")
    assert print_preview.custom_page_range_is_visible()

    print_preview.select_page_range("all")
    assert not print_preview.custom_page_range_is_visible()
