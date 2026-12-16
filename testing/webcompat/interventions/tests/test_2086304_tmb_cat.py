import pytest

URL = "https://www.tmb.cat/en/barcelona/journey-planner"
MAP_CSS = "#gmap"
TILE_URL_PART = "/v1/maps/vts/xyz/"


async def are_map_tiles_loaded(client):
    await client.navigate(URL, wait="none")
    client.await_css(MAP_CSS, is_displayed=True, timeout=30)
    await client.stall(5)
    return client.execute_script(
        """
        return performance
          .getEntriesByType("resource")
          .some(entry => entry.name.includes(arguments[0]));
        """,
        TILE_URL_PART,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await are_map_tiles_loaded(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await are_map_tiles_loaded(client)
