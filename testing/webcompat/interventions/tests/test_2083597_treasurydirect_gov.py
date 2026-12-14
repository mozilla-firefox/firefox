import pytest

URL = "https://www.treasurydirect.gov/auctions/auction-query/"
DROPDOWN_CSS = ".jqx-grid-cell-filter-row .jqx-dropdownlist"
ROW_LINK_CSS = ".jqx-grid-cell a[href*='cusip=']"


async def is_dropdown_list_usable(client):
    await client.navigate(URL)
    dropdown = client.await_css(DROPDOWN_CSS, is_displayed=True)
    client.await_css(ROW_LINK_CSS, is_displayed=True)
    await client.stall(2)
    client.click(dropdown)
    await client.stall(1.5)
    return client.execute_script(
        """
        const [dropdown] = arguments;
        const list = document.getElementById("listBox" + dropdown.id);
        const rect = list?.getBoundingClientRect();
        if (!rect?.height) {
          return false;
        }
        const hit = document.elementFromPoint(
          rect.x + rect.width / 2,
          rect.y + Math.min(40, rect.height / 2)
        );
        return list.contains(hit);
      """,
        dropdown,
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_dropdown_list_usable(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_dropdown_list_usable(client)
