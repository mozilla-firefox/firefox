import pytest

URL = "https://otakurepublic.com/"
BLOCKED_TEXT = "404 not found"


async def get_title(client):
    await client.navigate(URL, wait="load")
    return client.execute_script("return document.title")


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    title = await get_title(client)
    assert "Otaku Republic" in title
    assert not client.find_text(BLOCKED_TEXT, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    title = await get_title(client)
    assert BLOCKED_TEXT in title.lower()
