import pytest

URL = "https://camtasia.ai/"

SUPPORTED_CSS = "#main-app textarea#chat-message"
UNSUPPORTED_TEXT = "browser isn’t supported"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert client.await_css(SUPPORTED_CSS)
    assert not client.find_text(UNSUPPORTED_TEXT)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    assert client.await_text(UNSUPPORTED_TEXT)
    assert not client.find_css(SUPPORTED_CSS)
