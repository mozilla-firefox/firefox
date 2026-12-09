# META: timeout=long

import tempfile
from pathlib import Path

import pytest
from support.context import using_context
from tests.classic.execute_async_script import execute_async_script
from tests.support.classic.asserts import assert_error, assert_success

pytestmark = pytest.mark.asyncio


async def test_execute_async_script_parent_process_context(parent_process_session):
    response = execute_async_script(parent_process_session, "arguments[0](1 + 1)")
    assert_error(response, "unsupported operation")


async def test_execute_async_script_privilegedabout_context(privilegedabout_session):
    response = execute_async_script(privilegedabout_session, "arguments[0](1 + 1)")
    assert_error(response, "unsupported operation")


def test_execute_async_script_file_url_context(session):
    # Bug 2040913: Reduce page load timeout to prevent hangs on Android
    session.timeouts.page_load = 3

    with tempfile.NamedTemporaryFile(suffix=".html", delete=False) as f:
        f.write(b"<p>test</p>")
        file_url = Path(f.name).as_uri()

    session.url = file_url

    response = execute_async_script(session, "arguments[0](1 + 1)")
    assert_success(response, 2)


@pytest.mark.geckodriver(allow_system_access=True)
@pytest.mark.parametrize(
    "expression, expected_value",
    [
        ("ChromeUtils.getClassName(document.defaultView)", "Window"),
        ("Ci.nsICookie.SAMESITE_STRICT", 2),
    ],
    ids=["chrome-utils", "interface"],
)
def test_execute_async_script_chrome_context_with_system_access(
    session, expression, expected_value
):
    with using_context(session, "chrome"):
        response = execute_async_script(session, f"arguments[0]({expression})")
        assert_success(response, expected_value)


@pytest.mark.geckodriver(allow_system_access=True)
def test_execute_async_script_parent_process_context_with_system_access(session):
    session.url = "about:about"

    response = execute_async_script(session, "arguments[0](1 + 1)")
    assert_success(response, 2)


@pytest.mark.geckodriver(allow_system_access=True)
def test_execute_async_script_privilegedabout_context_with_system_access(session):
    session.url = "about:certificate"

    response = execute_async_script(session, "arguments[0](1 + 1)")
    assert_success(response, 2)
