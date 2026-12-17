import pytest
from webdriver.bidi.error import UnknownErrorException

URL = "https://www.film.ru/"

SUCCESS_CSS = ".wrapper_mobile"


@pytest.mark.only_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL, wait="none")
    assert client.await_css(SUCCESS_CSS, is_displayed=True)


@pytest.mark.only_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    try:
        await client.navigate(URL, wait="none", no_skip=True)
        assert False
    except UnknownErrorException as e:
        if "NS_ERROR_NET_RESET" not in str(e):
            raise e
        assert True
