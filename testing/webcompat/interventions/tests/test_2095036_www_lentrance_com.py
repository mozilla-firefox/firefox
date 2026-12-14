import pytest

# Public trial account published on https://www.lentrance.com/trial/
URL = "https://www.lentrance.com/viewer/companies/964Z/demo/login/"
USERNAME = "sample2026"
PASSWORD = "taikenban"

USERNAME_CSS = "#demo_company_user_login_id"
PASSWORD_CSS = "#demo_company_user_password"
SUBMIT_CSS = "input[type=submit]"
HERO_CSS = "#bookshelf_btn:not(.hidden), #collection0"
UNSUPPORTED_URL = "https://www.lentrance.com/reader/not_supported.html"


async def login(client):
    await client.navigate(URL)
    client.await_css(USERNAME_CSS, is_displayed=True).send_keys(USERNAME)
    client.await_css(PASSWORD_CSS, is_displayed=True).send_keys(PASSWORD)
    client.soft_click(client.await_css(SUBMIT_CSS, is_displayed=True))


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await login(client)
    assert client.await_css(HERO_CSS, is_displayed=True, timeout=30)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    redirect = await client.promise_navigation_begins(url=UNSUPPORTED_URL)
    await login(client)
    await redirect
