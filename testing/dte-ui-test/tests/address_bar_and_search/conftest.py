import json
import logging
from pathlib import Path
from time import sleep, time

import pytest
from auto_fxui.util import Utilities
from pytest_httpserver import HTTPServer
from selenium.common.exceptions import WebDriverException

LOGGER = logging.getLogger(__name__)

DATA_PAGES = Path(__file__).resolve().parents[2] / "data" / "pages"
OPEN_SEARCH_HTML = "open_search_page.html"
OPEN_SEARCH_OSDX = "open_search.osdx"


@pytest.fixture()
def suite_id():
    return ("65334", "Address Bar 138+")


@pytest.fixture(scope="session")
def httpserver_listen_address():
    """Set port for local http server"""
    return ("127.0.0.1", 5312)


@pytest.fixture()
def prefs_list(add_to_prefs_list: list):
    """List of prefs to send to main conftest.py driver fixture"""
    prefs = [
        ("browser.aboutConfig.showWarning", False),
        ("privacy.donottrackheader.enabled", False),
        ("telemetry.fog.test.localhost_port", 5312),
        ("datareporting.healthreport.uploadEnabled", True),
        ("browser.newtabpage.enabled", True),
        ("browser.newtabpage.activity-stream.system.showSponsored", True),
        ("browser.newtabpage.activity-stream.showSponsoredTopSites", True),
        ("browser.topsites.useRemoteSetting", True),
        ("browser.topsites.contile.enabled", True),
        ("browser.search.region", "US"),
        ("browser.urlbar.scotchBonnet.enableOverride", True),
    ]
    prefs.extend(add_to_prefs_list)
    return prefs


@pytest.fixture()
def add_to_prefs_list():
    return []


@pytest.fixture()
def search_modes():
    return {
        "site": ["Google", "Bing", "DuckDuckGo", "eBay", "Wikipedia"],
        "browser": [
            ("*", "Bookmarks"),
            ("%", "Tabs"),
            ("^", "History"),
            (">", "Actions"),
        ],
    }


@pytest.fixture()
def google_telemetry_runner():
    def _assert_json_value(
        utils: Utilities, json_data, path: str, expected_value: int
    ) -> bool:
        # Utilities.assert_json_value returns (bool, message)
        return utils.assert_json_value(json_data, path, expected_value)[0]

    def _is_google_captcha_page(driver) -> bool:
        page_source = driver.page_source.lower()
        current_url = driver.current_url.lower()
        return "recaptcha" in page_source or "google.com/sorry" in current_url

    def _telemetry_paths_recorded(
        driver,
        telemetry_cls,
        telemetry_expectations,
        telemetry_timeout: int,
        telemetry_load_wait: int,
        raw_json_wait: int,
        poll_interval: int,
    ) -> bool:
        utils = Utilities()
        end_time = time() + telemetry_timeout

        telemetry = telemetry_cls(driver).open()
        sleep(telemetry_load_wait)
        telemetry.open_raw_json_data()
        sleep(raw_json_wait)

        while time() < end_time:
            try:
                json_data = utils.decode_url(driver)
                if all(
                    _assert_json_value(utils, json_data, path, expected_value)
                    for path, expected_value in telemetry_expectations
                ):
                    return True
            except (json.JSONDecodeError, IndexError, TypeError, ValueError) as exc:
                LOGGER.debug("Telemetry data not ready yet: %s", exc)
            except WebDriverException as exc:
                LOGGER.debug("WebDriver error while polling telemetry: %s", exc)

            sleep(poll_interval)

        return False

    def _run(  # noqa: PLR0913
        driver,
        telemetry_cls,
        search_action,
        telemetry_expectations,
        post_search_action=None,
        max_captcha_attempts: int = 5,
        after_search_wait: int = 5,
        after_action_wait: int = 0,
        after_reset_wait: int = 2,
        telemetry_timeout: int = 15,
        telemetry_load_wait: int = 2,
        raw_json_wait: int = 1,
        poll_interval: int = 1,
    ):
        for attempt in range(1, max_captcha_attempts + 1):
            driver.get("about:newtab")
            search_action()
            sleep(after_search_wait)

            if _is_google_captcha_page(driver):
                if attempt < max_captcha_attempts:
                    driver.delete_all_cookies()
                    driver.get("about:newtab")
                    sleep(after_reset_wait)
                    continue
                pytest.skip(
                    f"Google CAPTCHA triggered repeatedly after "
                    f"{max_captcha_attempts} attempts."
                )

            if post_search_action:
                post_search_action()
                if after_action_wait:
                    sleep(after_action_wait)

            if _telemetry_paths_recorded(
                driver=driver,
                telemetry_cls=telemetry_cls,
                telemetry_expectations=telemetry_expectations,
                telemetry_timeout=telemetry_timeout,
                telemetry_load_wait=telemetry_load_wait,
                raw_json_wait=raw_json_wait,
                poll_interval=poll_interval,
            ):
                return

            formatted_paths = "\n".join(path for path, _ in telemetry_expectations)
            pytest.fail(
                f"Telemetry paths were not recorded within {telemetry_timeout} "
                f"seconds:\n{formatted_paths}\n"
                "Note: No retry is performed here as telemetry delays are handled "
                "via polling, and retries are reserved for CAPTCHA-only scenarios."
            )

    return _run


@pytest.fixture()
def util():
    return Utilities()


@pytest.fixture()
def open_search_server():
    """Serve a page that offers a search engine, over http so Firefox can add it."""
    html = (DATA_PAGES / OPEN_SEARCH_HTML).read_text(encoding="utf-8")
    osdx = (DATA_PAGES / OPEN_SEARCH_OSDX).read_text(encoding="utf-8")
    # Own server on a free port: xdist workers can't share the suite's port 5312.
    server = HTTPServer(host="127.0.0.1", port=0)
    server.start()
    try:
        server.expect_request(f"/{OPEN_SEARCH_HTML}").respond_with_data(
            html.replace("{osdx_url}", f"/{OPEN_SEARCH_OSDX}"),
            content_type="text/html",
        )
        # OpenSearch needs a full search URL, so fill in this server's.
        server.expect_request(f"/{OPEN_SEARCH_OSDX}").respond_with_data(
            osdx.replace("{search_url}", server.url_for("/search")),
            content_type="application/opensearchdescription+xml",
        )
        server.expect_request("/search").respond_with_data(
            "<html><body>Starfox results</body></html>", content_type="text/html"
        )
        yield server.url_for(f"/{OPEN_SEARCH_HTML}")
    finally:
        server.stop()
