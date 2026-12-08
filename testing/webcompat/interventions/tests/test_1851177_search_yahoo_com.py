import pytest

URL = "https://search.yahoo.com/"
VOICE_BUTTON_CSS = "#voice-btn"
SEARCH_BOX_CSS = "input[name=p]"


# The intervention only applies when media.webspeech.recognition.enable is
# true, which it is not by default on Android.


@pytest.mark.asyncio
@pytest.mark.skip_platforms("android")
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    button = client.await_css(VOICE_BUTTON_CSS, is_displayed=True)
    for _ in range(20):
        if client.execute_script("return !!arguments[0].onclick", button):
            return
        await client.stall(0.5)
    assert False, "voice search button click handler was never set up"


@pytest.mark.asyncio
@pytest.mark.skip_platforms("android")
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    assert client.await_css(SEARCH_BOX_CSS, is_displayed=True)
    assert not client.find_css(VOICE_BUTTON_CSS)
