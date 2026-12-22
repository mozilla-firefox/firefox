# Any copyright is dedicated to the Public Domain.
# https://creativecommons.org/publicdomain/zero/1.0/

import logging
import os
import signal
import threading
from contextlib import suppress
from pathlib import Path

import pytest
from selenium.webdriver import Firefox
from selenium.webdriver.common.by import By
from selenium.webdriver.firefox.service import Service
from selenium.webdriver.support.ui import WebDriverWait

FORM_PDF = (
    Path(__file__).resolve().parents[4]
    / "toolkit/components/pdfjs/test/file_pdfjs_form.pdf"
)
QUIT_TIMEOUT = 30


@pytest.fixture()
def gecko_log(tmp_path) -> Path:
    """Return the path geckodriver logs to."""
    return tmp_path / "geckodriver.log"


@pytest.fixture()
def firefox_options(firefox_options):
    """Add trace logging, which records each shutdown step."""
    firefox_options.log.level = "trace"
    return firefox_options


@pytest.fixture()
def service(service: Service, gecko_log: Path):
    """Make the shared geckodriver service log to gecko_log."""
    with gecko_log.open("a+", encoding="utf-8") as log_file:
        service.log_output = log_file
        yield service


def stop_hung_quit(driver: Firefox, gecko_log: Path):
    """Log what happened since the quit command, then kill Firefox and geckodriver."""
    try:
        log = gecko_log.read_text(encoding="utf-8", errors="replace")
        logging.warning("Log since quit:\n%s", log.rpartition("Marionette:Quit")[2])
    finally:
        try:
            # Windows has no SIGKILL; SIGTERM force-kills there.
            with suppress(OSError):
                os.kill(
                    driver.capabilities["moz:processID"],
                    getattr(signal, "SIGKILL", signal.SIGTERM),
                )
        finally:
            driver.service.process.kill()


def test_driver_quits_after_pdf_edit(driver: Firefox, gecko_log: Path):
    """driver.quit() returns after a PDF edit that would show a beforeunload prompt."""
    driver.get(FORM_PDF.as_uri())
    field = driver.find_element(By.ID, "pdfjs_internal_id_7R")
    field.click()
    field.send_keys("hello world")
    # Leaving the field records the edit, as in PDF.js's own unload-dialog test.
    driver.find_element(By.CSS_SELECTOR, ".textLayer span").click()
    # Same check PDF.js's beforeunload handler uses to decide whether to prompt.
    WebDriverWait(driver, 10).until(
        lambda d: d.execute_script("return PDFViewerApplication._hasChanges();"),
        message="PDF.js did not record the edit as an unsaved change",
    )

    quitter = threading.Thread(target=driver.quit, daemon=True)
    quitter.start()
    quitter.join(QUIT_TIMEOUT)
    try:
        assert not quitter.is_alive(), f"driver.quit() took over {QUIT_TIMEOUT}s"
    finally:
        # Clean up after the assert: killing them ends the quit thread too.
        if quitter.is_alive():
            stop_hung_quit(driver, gecko_log)
