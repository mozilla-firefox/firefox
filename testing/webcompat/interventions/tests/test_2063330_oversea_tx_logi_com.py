import pytest

URL = "https://oversea.tx-logi.com/oceanExport"
LOGIN_TEXT = "Sign in"
WARNING_TEXT = "please use the Chrome browser"

# The warning is shown only briefly before the site redirects to /login, so
# record in sessionStorage whether it was ever shown.
RECORD_WARNING = f"""
  const timer = setInterval(() => {{
    if (document.body?.innerText.includes("{WARNING_TEXT}")) {{
      sessionStorage.setItem("chromeWarningSeen", "1");
      clearInterval(timer);
    }}
  }}, 30);
"""


async def was_warning_shown(client):
    await client.make_preload_script(RECORD_WARNING)
    await client.navigate(URL, wait="none")
    client.await_text(LOGIN_TEXT, is_displayed=True, timeout=30)
    await client.stall(1)
    return client.execute_script(
        "return sessionStorage.getItem('chromeWarningSeen') === '1'"
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await was_warning_shown(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await was_warning_shown(client)
