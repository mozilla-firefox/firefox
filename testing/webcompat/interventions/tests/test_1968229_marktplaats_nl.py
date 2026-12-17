import pytest

URL = "https://www.marktplaats.nl/"
POPUP_CSS = ".SmartBannerFullScreen-module-title"


@pytest.mark.only_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert client.await_css(POPUP_CSS, is_displayed=True)


@pytest.mark.only_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    await client.stall(10)
    assert not client.find_css(POPUP_CSS, is_displayed=True)
