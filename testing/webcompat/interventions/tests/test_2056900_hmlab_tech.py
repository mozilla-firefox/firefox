import pytest

URL = "https://hmlab.tech/hub/1.3.7/"
UNSUPPORTED_ALERT = "Only supports Chrome and Edge"


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    client.await_css(
        "button",
        condition="elem.innerText.includes('Connect')",
        is_displayed=True,
    )
    assert not await client.find_alert(delay=3)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL, wait="none")
    assert await client.await_alert([UNSUPPORTED_ALERT])
