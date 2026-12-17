import pytest

URL = "https://www.cricbuzz.com/live-cricket-scorecard/151624/ind-vs-sl-2nd-odi-sri-lanka-tour-of-india-2026"
NEW_VERSION_TEXT = "new version of this page is ready"


async def is_broken_after_reload(client):
    # The breakage only happens once the chunk scripts are in the script cache,
    # so load the page once and then load it again.
    await client.navigate(URL, wait="load")
    await client.stall(4)
    await client.navigate(URL, wait="load")
    await client.stall(6)
    return client.execute_script(
        "return document.body.innerText.toLowerCase().includes(arguments[0])",
        NEW_VERSION_TEXT,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await is_broken_after_reload(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await is_broken_after_reload(client)
