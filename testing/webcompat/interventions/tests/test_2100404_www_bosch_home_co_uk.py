import pytest

URL = "https://www.bosch-home.co.uk/en/product/laundry/washing-machines/front-load-washing-machine/WGG24400GB"

COOKIES_CSS = ".cmpboxBG"
VIEW_360_CSS = "[data-testid='product-gallery-gallery-button-360']"
VIEWER_IMG_CSS = "[data-testid='product-gallery-360'] img"

VISIBLE_FRAME_JS = """
    return [...document.querySelectorAll(arguments[0])].findIndex(
      i => getComputedStyle(i).display !== "none"
    );
"""


async def does_360_view_rotate(client):
    await client.navigate(URL, wait="load")
    client.hide_elements(COOKIES_CSS)
    client.await_css(VIEW_360_CSS).click()
    client.await_css(VIEWER_IMG_CSS)
    await client.stall(4)
    before = client.execute_script(VISIBLE_FRAME_JS, VIEWER_IMG_CSS)
    x, y = client.execute_script(
        """
        const r = arguments[0].parentElement.getBoundingClientRect();
        return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
    """,
        client.find_css(VIEWER_IMG_CSS),
    )
    drag = client.mouse.pointer_move(x - 150, y).pointer_down()
    for i in range(1, 31):
        drag = drag.pointer_move(x - 150 + i * 10, y, duration=20)
    drag.pointer_up().perform()
    await client.stall(1)
    after = client.execute_script(VISIBLE_FRAME_JS, VIEWER_IMG_CSS)
    return before >= 0 and after >= 0 and before != after


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await does_360_view_rotate(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await does_360_view_rotate(client)
