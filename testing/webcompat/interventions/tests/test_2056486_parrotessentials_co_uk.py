import pytest

URL = "https://parrotessentials.co.uk/login.php"
SUBMENU_LINK_CSS = ".navPages-list > li > a.has-subMenu"

# The breakage is a race which does not happen on every load, so try a few times.
TRIES = 3


async def dropdowns_are_broken(client):
    for _ in range(TRIES):
        await client.navigate(URL)
        client.await_css(SUBMENU_LINK_CSS, is_displayed=True)
        await client.stall(3)
        if not client.execute_script(
            """
            const link = document.querySelector(arguments[0]);
            return !link.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true })
            );
            """,
            SUBMENU_LINK_CSS,
        ):
            return True
    return False


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await dropdowns_are_broken(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await dropdowns_are_broken(client)
