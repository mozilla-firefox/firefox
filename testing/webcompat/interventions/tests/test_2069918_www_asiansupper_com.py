import pytest

URL = "https://www.asiansupper.com/recipe/gyeran-jjim-korean-steamed-eggs/"
RECIPE_TEXT = "Gyeran Jjim"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert "www.asiansupper.com" in client.current_url
    assert client.await_text(RECIPE_TEXT, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    assert "www.asiansupper.com" not in client.current_url
    assert not client.find_text(RECIPE_TEXT, is_displayed=True)
