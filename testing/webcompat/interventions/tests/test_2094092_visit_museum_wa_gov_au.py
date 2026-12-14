import pytest

URL = "https://visit.museum.wa.gov.au/batavia-ebook-2022-web/Batavia_ENG_01-58.xhtml"
PAGE_CSS = "#_idContainer1439"


async def is_page_at_top_left(client):
    await client.navigate(URL, wait="load")
    page = client.await_css(PAGE_CSS, is_displayed=True)
    await client.stall(1)
    return client.execute_script(
        """
        const rect = arguments[0].getBoundingClientRect();
        return Math.abs(rect.left) <= 5 && Math.abs(rect.top) <= 5;
    """,
        page,
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_page_at_top_left(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_page_at_top_left(client)
