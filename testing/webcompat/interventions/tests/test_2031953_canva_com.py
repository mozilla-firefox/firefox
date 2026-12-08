import pytest

URL = "https://www.canva.com/"


async def has_eyedropper(client):
    await client.navigate(URL, wait="load")
    return client.execute_script("return 'EyeDropper' in window")


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await has_eyedropper(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await has_eyedropper(client)
