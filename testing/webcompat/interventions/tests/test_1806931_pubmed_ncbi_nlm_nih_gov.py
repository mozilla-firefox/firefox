import pytest

URL = "https://pubmed.ncbi.nlm.nih.gov/27629850/"
SEARCH_CSS = "#id_term"


async def page_down_scrolls(client):
    await client.navigate(URL, wait="none")
    search = client.await_css(SEARCH_CSS, is_displayed=True)
    client.execute_script("arguments[0].focus()", search)
    assert client.execute_script("return document.activeElement") == search
    client.send_key("KEY_PageDown")
    await client.stall(1)
    return client.execute_script("return window.scrollY") > 0


@pytest.mark.asyncio
@pytest.mark.only_firefox_versions(min=164)
@pytest.mark.without_interventions
async def test_regression(client):
    assert await page_down_scrolls(client)


@pytest.mark.asyncio
@pytest.mark.only_firefox_versions(max=163)
@pytest.mark.with_interventions
async def test_enabled_pre_fix(client):
    assert await page_down_scrolls(client)


@pytest.mark.asyncio
@pytest.mark.only_firefox_versions(max=163)
@pytest.mark.without_interventions
async def test_disabled_pre_fix(client):
    assert not await page_down_scrolls(client)
