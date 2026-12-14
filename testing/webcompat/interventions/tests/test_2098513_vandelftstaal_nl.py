import pytest

URL = "https://www.vandelftstaal.nl/"

HEADER_CSS = "header"


async def is_theme_font_applied(client):
    await client.navigate(URL, wait="load")
    client.await_css(HEADER_CSS)
    await client.stall(2)
    return client.execute_script(
        "return getComputedStyle(document.body).fontFamily.includes('PlusJakartaSans')"
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_theme_font_applied(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_theme_font_applied(client)
