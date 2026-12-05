import pytest

URL = "https://www.oracle.com/java/technologies/downloads/#java8"
JRE8_CSS = "#jre8"

# The breakage is a race which does not happen on every load, so try a few times.
TRIES = 3

# Seconds to wait for the page to load jQuery.
JQUERY_WAIT = 20


async def accordion_is_broken(client):
    for _ in range(TRIES):
        await client.navigate(URL, wait="none")
        client.await_css(JRE8_CSS)
        for _ in range(JQUERY_WAIT):
            # The page defines a placeholder window.jQuery before loading it.
            if client.execute_script("return !!window.jQuery?.fn?.jquery"):
                break
            await client.stall(1)
        await client.stall(3)
        if not client.execute_script(
            "return typeof window.jQuery?.fn?.prepareHeightTransition === 'function'"
        ):
            return True
    return False


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await accordion_is_broken(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await accordion_is_broken(client)
