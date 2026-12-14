import pytest

URL = "https://eppgintouch.insynchcs.com/"
LOGIN_CSS = "#txtUserName"
WARNING_CSS = "#modal-downloadChrome"


async def is_warning_shown(client):
    await client.navigate(URL)
    await client.stall(3)
    return client.find_css(WARNING_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await is_warning_shown(client)
    assert client.find_css(LOGIN_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await is_warning_shown(client)
    assert not client.find_css(LOGIN_CSS, is_displayed=True)
