import pytest

URL = "https://spu.21tb.com/login/login.init.do?returnUrl=https%3A%2F%2Fspu.21tb.com%2Fos%2Fhtml%2Findex.init.do&elnScreen=1440*960elnScreen"
LOGIN_INPUT_CSS = "#loginName"


async def is_login_form_cut_off(client):
    client.set_screen_size(1280, 900)
    await client.navigate(URL, wait="complete")
    login_input = client.await_css(LOGIN_INPUT_CSS, is_displayed=True)
    await client.stall(1)
    return client.execute_script(
        "return arguments[0].getBoundingClientRect().left < 0", login_input
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await is_login_form_cut_off(client)


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await is_login_form_cut_off(client)
