import pytest

URL = "https://proeletronic.com.br/"
TRIGGER_CSS = 'a[aria-controls="proeletronic-mega-menu-panel-produtos"]'
PANEL_CSS = "#proeletronic-mega-menu-panel-produtos"


async def menu_stays_open(client):
    client.set_screen_size(1280, 900)
    await client.navigate(URL, wait="load")
    trigger = client.await_css(TRIGGER_CSS, is_displayed=True)
    sx, sy = client.execute_script(
        """
        const r = arguments[0].getBoundingClientRect();
        return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
    """,
        trigger,
    )
    client.mouse.pointer_move(sx, sy).perform()
    await client.stall(1)
    panel = client.find_css(PANEL_CSS)
    assert client.execute_script(
        "return arguments[0].classList.contains('is-open')", panel
    )
    tx, ty = client.execute_script(
        """
        const r = arguments[0].getBoundingClientRect();
        return [Math.round(r.x + r.width * 0.3), Math.round(r.y + r.height * 0.4)];
    """,
        panel,
    )
    move = client.mouse.pointer_move(sx, sy)
    for i in range(1, 16):
        move = move.pointer_move(sx, sy + (ty - sy) * i // 15, duration=20)
    for i in range(1, 16):
        move = move.pointer_move(sx + (tx - sx) * i // 15, ty, duration=20)
    move.perform()
    await client.stall(1)
    return client.execute_script(
        "return arguments[0].classList.contains('is-open')", panel
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await menu_stays_open(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await menu_stays_open(client)
