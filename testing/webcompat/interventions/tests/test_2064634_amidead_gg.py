from base64 import b64decode
from io import BytesIO

import pytest
from PIL import Image

URL = "https://www.amidead.gg/play"
ALIVE_BUTTON_TEXT = "ALIVE"
NEXT_BUTTON_CSS = ".card-flip.card-flipped .card-face-back button"
BLUE = (37, 81, 224)


def is_blue(pixel, fuzz=40):
    return all(abs(c - b) <= fuzz for c, b in zip(pixel, BLUE))


async def is_flipped_card_painted_correctly(client):
    await client.navigate(URL, wait="none")
    client.soft_click(client.await_text(ALIVE_BUTTON_TEXT, is_displayed=True))
    next_button = client.await_css(NEXT_BUTTON_CSS, is_displayed=True)
    # let the flip animation settle
    await client.stall(3)

    # When mis-painted, the back face is mirrored, shifted left and shrunk,
    # so the right end of the blue "Next" button's layout box is not blue.
    # Element screenshots don't show the bug, so crop a full screenshot.
    left, top, right, bottom, dpr = client.execute_script(
        """
          const r = arguments[0].getBoundingClientRect();
          return [r.left, r.top, r.right, r.bottom, devicePixelRatio];
        """,
        next_button,
    )
    width = right - left
    height = bottom - top
    shot = Image.open(BytesIO(b64decode(client.session.screenshot()))).convert("RGB")
    strip = shot.crop((
        int((left + width * 0.8) * dpr),
        int((top + height * 0.3) * dpr),
        int((left + width * 0.95) * dpr),
        int((top + height * 0.7) * dpr),
    ))
    pixels = list(strip.getdata())
    blue = sum(1 for p in pixels if is_blue(p))
    return blue / len(pixels) > 0.8


# the test doesn't work on android
@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_flipped_card_painted_correctly(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_flipped_card_painted_correctly(client)
