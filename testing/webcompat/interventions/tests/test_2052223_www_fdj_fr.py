import pytest

URL = "https://www.fdj.fr/compte#/fdj-et-moi"

CAPTCHA_CSS = "iframe[src*='captcha-delivery.com']"
SIGNIN_SCRIPT_CSS = (
    "script[src$='/widget-signin/fdj/default/app.widget-signin-fdj-default.js']"
)
LOGIN_POPUP_CSS = "#widget-signin-modals-portal-container > *"


async def is_signin_script_async(client, in_headless_mode):
    await client.navigate(URL, wait="none")
    captcha, script = client.await_first_element_of(
        [
            client.css(CAPTCHA_CSS),
            client.css(SIGNIN_SCRIPT_CSS),
        ],
        timeout=20,
    )
    if captcha:
        if in_headless_mode:
            pytest.xfail("Captcha cannot be done in headless mode")
        print("Please do Captcha...\a\n")
        script = client.await_css(SIGNIN_SCRIPT_CSS, timeout=120)
    return client.execute_script("return arguments[0].async", script)


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client, in_headless_mode):
    assert not await is_signin_script_async(client, in_headless_mode)
    assert client.await_css(LOGIN_POPUP_CSS, is_displayed=True, timeout=30)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client, in_headless_mode):
    assert await is_signin_script_async(client, in_headless_mode)
