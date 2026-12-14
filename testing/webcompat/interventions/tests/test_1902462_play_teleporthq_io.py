import pytest

URL = "https://play.teleporthq.io/projects/precious-lean-cassowary-yh2217/editor/TQ_YJfBddWRaa"
EDITOR_TEXT = "Explorer"
UNSUPPORTED_CSS = ".thq-warning-overlay"


async def visit_site(client):
    await client.navigate(URL, wait="none")
    client.await_text(EDITOR_TEXT, is_displayed=True, timeout=60)


@pytest.mark.asyncio
@pytest.mark.with_interventions
@pytest.mark.skip_platforms("android")
async def test_enabled(client):
    await visit_site(client)
    await client.stall(10)
    assert not client.find_css(UNSUPPORTED_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
@pytest.mark.skip_platforms("android")
async def test_disabled(client):
    await visit_site(client)
    assert client.await_css(UNSUPPORTED_CSS, is_displayed=True, timeout=30)
