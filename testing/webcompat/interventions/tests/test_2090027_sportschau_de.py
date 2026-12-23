import pytest

URL = "https://www.sportschau.de/regional/br/br-erster-akt-der-prophezeiung-urbig-laesst-jetzt-schon-alles-kalt-102.html"
PLAY_BUTTON_CSS = ".ardplayer-button-posterframe"
MSE_VIDEO_CSS = "video[src^=blob]"
ERROR_TEXT = "Wiedergabefehler"


async def click_play_and_get_result(client):
    await client.navigate(URL)
    client.click(client.await_css(PLAY_BUTTON_CSS, is_displayed=True), force=True)
    return client.await_first_element_of(
        [client.css(MSE_VIDEO_CSS), client.text(ERROR_TEXT)],
        is_displayed=True,
        timeout=20,
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    video, error = await click_play_and_get_result(client)
    assert video and not error


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    video, error = await click_play_and_get_result(client)
    assert error and not video
