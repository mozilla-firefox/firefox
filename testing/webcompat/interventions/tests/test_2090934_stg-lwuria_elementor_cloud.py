import pytest

URL = "https://stg-lwuria.elementor.cloud/"


async def wheel_scroll_distance(client):
    await client.navigate(URL, wait="load")
    await client.stall(2)
    before = client.execute_script("return window.scrollY")
    for _ in range(5):
        client.wheel.scroll(640, 400, 0, 100).perform()
        await client.stall(0.1)
    await client.stall(2.5)
    return client.execute_script("return window.scrollY") - before


# The site only hijacks wheel scrolling at desktop widths with a mouse.
@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    client.set_screen_size(1280, 800)
    assert await wheel_scroll_distance(client) >= 300


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    client.set_screen_size(1280, 800)
    assert await wheel_scroll_distance(client) < 300
