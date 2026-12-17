import pytest

URL = "https://www.kapwing.com/studio/editor"
EDITOR_TEXT = "Start with a blank canvas"
WARNING_CSS = "[data-testid=warning-toast]"


async def visit_site(client):
    await client.navigate(URL, wait="none")
    client.await_text(EDITOR_TEXT, is_displayed=True)
    await client.stall(3)


@pytest.mark.asyncio
@pytest.mark.with_interventions
@pytest.mark.skip_platforms("android")
async def test_enabled(client):
    await visit_site(client)
    assert not client.find_css(WARNING_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
@pytest.mark.skip_platforms("android")
async def test_disabled(client):
    await visit_site(client)
    assert client.find_css(WARNING_CSS, is_displayed=True)
