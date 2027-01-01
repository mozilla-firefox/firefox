import pytest

URL = "https://www.southwest.com/customer-enhancements/assigned-seating/"
SLIDE_CSS = "#carouselHero .carousel-item"


async def do_slide_heights_differ(client):
    client.set_screen_size(1000, 800)
    await client.navigate(URL)
    client.await_css(SLIDE_CSS)
    return client.execute_async_script(
        """
        const [selector, done] = arguments;
        (async () => {
          const heights = new Set();
          for (const slide of document.querySelectorAll(selector)) {
            slide.style.display = "block";
            const img = slide.querySelector("img");
            await img.decode();
            heights.add(Math.round(img.getBoundingClientRect().height));
          }
          done(heights.size > 1);
        })();
    """,
        SLIDE_CSS,
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert not await do_slide_heights_differ(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await do_slide_heights_differ(client)
