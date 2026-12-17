import pytest

URL = "https://musejapan.jp/products/no-touch-foaming-hand-soap/"
TITLE_CSS = ".cds-link--heading-link .cds-link__inner"


async def do_titles_fit(client):
    await client.navigate(URL, wait="none")
    client.await_css(TITLE_CSS, is_displayed=True)
    return client.execute_script(
        """
      const titles = document.querySelectorAll(arguments[0]);
      return titles.length > 0 && [...titles].every(title => {
        const box = title.closest(".cds-heading-block__title") || title.parentElement;
        return title.getBoundingClientRect().width <= box.getBoundingClientRect().width + 1;
      });
    """,
        TITLE_CSS,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await do_titles_fit(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await do_titles_fit(client)
