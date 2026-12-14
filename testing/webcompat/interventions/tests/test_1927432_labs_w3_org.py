import pytest

URL = "https://labs.w3.org/repo-manager/repos/dontcallmedom/test-repo/contributors"
LOGIN_LINK_XPATH = "//*[contains(@class, 'nav-box')]//a[text()='Login']"
FOOTER_CSS = "footer"


async def does_nav_overlap_footer(client):
    await client.navigate(URL)
    link = client.await_xpath(LOGIN_LINK_XPATH, is_displayed=True)
    footer = client.await_css(FOOTER_CSS, is_displayed=True)
    return client.execute_script(
        """
        const [link, footer] = arguments;
        return link.getBoundingClientRect().bottom >
               footer.getBoundingClientRect().top;
      """,
        link,
        footer,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await does_nav_overlap_footer(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await does_nav_overlap_footer(client)
