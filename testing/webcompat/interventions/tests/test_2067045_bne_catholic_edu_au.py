import pytest

URL = "http://spire.bne.catholic.edu.au/"
LOGIN_CSS = "input[type=password]"
UNSUPPORTED_TEXT = "not the preferred browser"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert client.await_css(LOGIN_CSS, is_displayed=True, timeout=30)
    assert not client.find_text(UNSUPPORTED_TEXT, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    assert client.await_text(UNSUPPORTED_TEXT, is_displayed=True, timeout=30)
    assert not client.find_css(LOGIN_CSS, is_displayed=True)
