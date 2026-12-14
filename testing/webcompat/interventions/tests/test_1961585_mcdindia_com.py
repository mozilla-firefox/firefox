import pytest

URL = "https://mcdindia.com/#menu"
SLIDER_CSS = ".second-menu-slider .slides-container"


async def slider_collapses(client):
    client.set_screen_size(800, 900)
    await client.navigate(URL, wait="load")
    await client.stall(3)
    return not client.execute_script(
        "return document.querySelector(arguments[0])?.style.minHeight",
        SLIDER_CSS,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await slider_collapses(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.ensure_jquery_ready_happens_after_window_load()
    assert await slider_collapses(client)
