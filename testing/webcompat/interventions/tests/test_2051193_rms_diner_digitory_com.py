import pytest

URL = "https://rms-diner.digitory.com/?store=82"

REFRESH_CSS = "#confirm_info"
ERROR_TEXT = "detectIncognito cannot determine the browser"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL, wait="none")
    assert client.await_css(REFRESH_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL, await_console_message=ERROR_TEXT)
    assert not client.find_css(REFRESH_CSS, is_displayed=True)
