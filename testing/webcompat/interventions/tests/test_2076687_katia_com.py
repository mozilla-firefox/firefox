import pytest

URL = "https://www.katia.com/FR/mod%C3%A8les-patrons---1.html"
MODAL_CSS = "#modalpais"
OK_BUTTON_CSS = "#modalpais a[onclick*='SelectPais_2'] button"


async def is_modal_dismissed(client):
    await client.navigate(URL)
    client.await_css(MODAL_CSS, is_displayed=True)
    client.soft_click(client.await_css(OK_BUTTON_CSS))
    await client.stall(3)
    client.await_css("body")
    return not client.find_css(MODAL_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_modal_dismissed(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_modal_dismissed(client)
