import pytest

URL = "https://kevinmurphy.com.au/us/en/products/conditioner/"

SUBCATEGORY_CSS = ".subcategory-links-section"
GRID_CSS = ".product-grid .product-tile-image"


async def subcategory_links_are_short(client):
    await client.navigate(URL, wait="none")
    client.await_css(GRID_CSS, timeout=30)
    section = client.await_css(SUBCATEGORY_CSS, is_displayed=True)
    await client.stall(2)
    return client.execute_script(
        "return arguments[0].getBoundingClientRect().height < 200",
        section,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await subcategory_links_are_short(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await subcategory_links_are_short(client)
