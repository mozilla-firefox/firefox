import pytest

URL = "https://de.gobicashmere.com/products/lassige-hose-beige/?variant=39891862716462"
GRID_CSS = ".main-product__media--grid"


async def get_grid_height(client):
    await client.navigate(URL)
    grid = client.await_css(GRID_CSS, is_displayed=True)
    await client.stall(2)
    return client.execute_script(
        "return arguments[0].getBoundingClientRect().height",
        grid,
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await get_grid_height(client) > 200


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await get_grid_height(client) < 200
