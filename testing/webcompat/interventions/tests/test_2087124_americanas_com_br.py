import pytest
from webdriver.error import NoSuchElementException

URL = "https://www.americanas.com.br/login"
LOGIN_TEXT = "login do cliente"


@pytest.mark.only_firefox_versions(max=155)
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL, wait="none")
    assert client.await_text(LOGIN_TEXT, is_displayed=True, timeout=25)


@pytest.mark.only_firefox_versions(max=155)
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL, wait="none")
    with pytest.raises(NoSuchElementException):
        client.await_text(LOGIN_TEXT, is_displayed=True, timeout=25)


@pytest.mark.only_firefox_versions(min=156)
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_regression(client):
    await client.navigate(URL, wait="none")
    assert client.await_text(LOGIN_TEXT, is_displayed=True, timeout=25)
