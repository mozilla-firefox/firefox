import pytest

URL = "https://www.canva.com/design/DAGVgcuqgTg/rm7NDisVxw3PsDHTuYTRwQ/view"
VIDEO_CSS = "video[aria-label='IMG_0253.mov']"
OVERLAY_CSS = "div:has(> div > video) + div > canvas:only-child"


async def is_overlay_displayed(client):
    await client.navigate(URL)
    client.await_css(VIDEO_CSS, is_displayed=True)
    return client.is_displayed(client.await_css(OVERLAY_CSS))


@pytest.mark.only_platforms("android")
@pytest.mark.skip_channels("nightly")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await is_overlay_displayed(client)


@pytest.mark.only_platforms("android")
@pytest.mark.skip_channels("nightly")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await is_overlay_displayed(client)
