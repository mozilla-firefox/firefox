import pytest

URL = "https://vec.vic.gov.au/voting/2026-state-election/how-to-vote-cards"

DISTRICTS_CSS = "a[href*='district-district-panel']"
DISTRICT_TEXT = "Albert Park District"
BY_DATE_TEXT = "District cards by registration date"
TABLE_CSS = "table.htvc-results-table"


async def get_table_width(client):
    await client.navigate(URL)
    client.soft_click(client.await_css(DISTRICTS_CSS, is_displayed=True))
    client.soft_click(client.await_text(DISTRICT_TEXT, is_displayed=True))
    client.soft_click(client.await_text(BY_DATE_TEXT, is_displayed=True))
    table = client.await_css(TABLE_CSS, is_displayed=True)
    await client.stall(1)
    return client.execute_script(
        "return arguments[0].getBoundingClientRect().width", table
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await get_table_width(client) < 3000


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await get_table_width(client) > 100000
