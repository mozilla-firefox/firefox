import pytest
from auto_fxui.page_object import GenericPdf
from selenium.webdriver.common.keys import Keys

TEST_VALUE = "12345"
PDF_FILE_NAME = "pdf_form_controls.pdf"


@pytest.fixture()
def test_case():
    return "1017528"


@pytest.fixture()
def file_name():
    return PDF_FILE_NAME


def test_pdf_input_numbers(pdf_viewer: GenericPdf):
    """C1017528: Input data in numeric fields."""
    # Enter the test value and leave the field.
    pdf_viewer.fill_element("zipcode-field", TEST_VALUE + Keys.TAB)

    # Verify the value is still present.
    pdf_viewer.element_attribute_contains("zipcode-field", "value", TEST_VALUE)
