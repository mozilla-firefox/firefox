import pytest

URL = "https://www.ipot.ai/studio/?login"
CARD_CSS = ".card-qr"
QR_CSS = ".code-qr svg path"
ERROR_MSG = "The connection was refused when attempting to contact wss://ipotapp.ipot.id/socketcluster"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    client.await_css(CARD_CSS, is_displayed=True, timeout=30)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL, await_console_message=ERROR_MSG)
