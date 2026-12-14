import pytest

URL = "https://npo.nl/campus"
LOGO_CSS = "header img[src*='campus_logo']"


async def is_logo_visible(client):
    await client.navigate(URL, wait="complete")
    logo = client.await_css(LOGO_CSS)
    return client.execute_script(
        """
        const logo = arguments[0];
        const { width, height } = logo.getBoundingClientRect();
        return logo.complete && logo.naturalWidth > 0 && width > 10 && height > 10;
    """,
        logo,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_logo_visible(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_logo_visible(client)
