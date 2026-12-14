import pytest
from webdriver.error import NoSuchElementException

URL = "https://www.tvbanywhere.com/en/webtv"
PROGRAMME_LINK_CSS = "a[href*='/webtv/programme/']"


async def check_site(client, should_pass):
    await client.navigate(URL)
    try:
        link = client.await_css(PROGRAMME_LINK_CSS)
    except NoSuchElementException:
        pytest.skip("Please try with a VPN set to the USA.")
        return
    client.execute_script("arguments[0].click()", link)
    await client.stall(8)
    url = client.current_url
    if should_pass:
        assert "/webtv/programme/" in url and "unsupported" not in url
    else:
        assert "unsupported" in url


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await check_site(client, should_pass=True)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await check_site(client, should_pass=False)
