import pytest

URL = "https://www.narimasu.tokyo/?p=48810"

IMAGE_CSS = "figure.wp-block-image img[srcset]"


async def are_images_visible(client):
    await client.navigate(URL)
    img = client.await_css(IMAGE_CSS)
    await client.stall(1)
    return client.execute_script("return arguments[0].clientHeight > 10", img)


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await are_images_visible(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await are_images_visible(client)
