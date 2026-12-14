import pytest

URL = "https://accounts.flatiron.com/Account/Login"

LOGIN_CSS = "form input[type=password]"
UNSUPPORTED_CSS = ".upgrade-banner"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert client.await_css(LOGIN_CSS, is_displayed=True)
    await client.stall(2)
    assert not client.find_css(UNSUPPORTED_CSS, is_displayed=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    assert client.await_css(LOGIN_CSS, is_displayed=True)
    assert client.await_css(UNSUPPORTED_CSS, is_displayed=True)
