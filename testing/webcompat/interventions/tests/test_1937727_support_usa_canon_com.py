import pytest

URL = "https://support.usa.canon.com/kb/s/"
SEARCH_CSS = "input.searchbox__input"
RESULTS_URL = "/kb/s/coveo-search"
UNSUPPORTED_URL = "/kb/s/unsupported-browser"

FIND_IN_SHADOW_DOM = """
  const find = root => {
    const found = root.querySelector(arguments[0]);
    if (found) {
      return found;
    }
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) {
        const inner = find(el.shadowRoot);
        if (inner) {
          return inner;
        }
      }
    }
    return null;
  };
  return find(document);
"""


async def get_url_after_searching(client):
    await client.navigate(URL)
    for _ in range(60):
        search = client.execute_script(FIND_IN_SHADOW_DOM, SEARCH_CSS)
        if search and client.is_displayed(search):
            break
        await client.stall(0.5)
    await client.stall(3)
    search.send_keys("printer driver")
    search.send_keys("\ue007")  # Enter
    for _ in range(60):
        url = client.current_url
        if RESULTS_URL in url or UNSUPPORTED_URL in url:
            return url
        await client.stall(0.5)
    return client.current_url


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    url = await get_url_after_searching(client)
    assert RESULTS_URL in url
    assert client.await_xpath("//*[contains(text(), 'Results 1-')]", timeout=20)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert UNSUPPORTED_URL in await get_url_after_searching(client)
