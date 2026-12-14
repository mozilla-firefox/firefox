import pytest

URL = "https://www.tuttoandroid.net/speciale/recensioni/motorola-edge-60-1101139/"
NOTIFICATIONS_CSS = "#notifiche-manager"


# Firefox for Android already exposes navigator.connection, so the breakage
# (and the intervention's effect) can only be observed on desktop.
@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert client.await_css(NOTIFICATIONS_CSS, is_displayed=True, timeout=20)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    await client.stall(10)
    assert not client.find_css(NOTIFICATIONS_CSS, is_displayed=True)
