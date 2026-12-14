import pytest

URL = "https://ponta.kantangame.com/easygame/game/775"
PLAY_BUTTON_CSS = "#playBtn:not([disabled])"
IFRAME_CSS = "main iframe"


async def does_next_button_throw(client):
    await client.navigate(URL)
    client.await_css(PLAY_BUTTON_CSS, is_displayed=True).click()
    client.switch_to_frame(client.await_css(IFRAME_CSS, is_displayed=True))
    client.execute_script(
        """
        window.__touchEventErrors = 0;
        window.addEventListener("error", e => {
          if (e.message.includes("TouchEvent")) {
            window.__touchEventErrors++;
          }
        });
    """
    )
    canvas = client.await_css("canvas", is_displayed=True)
    # wait for the how-to-play screen to be shown.
    await client.stall(6)
    # the "next" button is centered horizontally near the bottom of the canvas.
    height = canvas.rect["height"]
    client.mouse.pointer_move(
        0, int(height * 0.41), origin=canvas
    ).pointer_down().pointer_up().perform()
    await client.stall(1)
    return client.execute_script("return window.__touchEventErrors") > 0


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await does_next_button_throw(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await does_next_button_throw(client)
