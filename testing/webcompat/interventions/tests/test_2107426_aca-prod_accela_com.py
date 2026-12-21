import pytest

URL = "https://aca-prod.accela.com/OAKLAND/Default.aspx"
LINK_CSS = "a.dropdown-links-oakland[href*='CapHome.aspx']"


async def iframe_fits_content(client):
    await client.navigate(URL, wait="none")
    # Wait for iframe-resizer to size the frame for the initial page.
    client.await_css("#ACAFrame[style*='height']")
    client.execute_script("arguments[0].click()", client.await_css(LINK_CSS))
    client.execute_async_script(
        """
        const done = arguments[0];
        const check = () => {
          try {
            const f = document.getElementById("ACAFrame");
            if (/CapHome\\.aspx/.test(f.contentWindow.location.href) &&
                f.contentDocument.readyState === "complete") {
              return done();
            }
          } catch (_) {}
          setTimeout(check, 200);
        };
        check();
        """
    )
    await client.stall(5)
    return client.execute_script(
        """
        const f = document.getElementById("ACAFrame");
        return f.offsetHeight >= f.contentDocument.documentElement.scrollHeight - 5;
        """
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await iframe_fits_content(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await iframe_fits_content(client)
