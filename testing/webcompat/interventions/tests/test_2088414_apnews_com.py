import pytest

URL = "https://flo.uri.sh/visualisation/30721923/embed?auto=1"
MARKER_CSS = "#Layer_1 > .clickable-element circle"


async def markers_are_hittable(client):
    await client.navigate(URL, wait="none")
    client.scroll_into_view(client.await_css(MARKER_CSS, is_displayed=True))
    await client.stall(2)
    return client.execute_script(
        """
        return [...document.querySelectorAll(arguments[0])].some(c => {
          const r = c.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return hit?.closest(".clickable-element");
        });
        """,
        MARKER_CSS,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await markers_are_hittable(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await markers_are_hittable(client)
