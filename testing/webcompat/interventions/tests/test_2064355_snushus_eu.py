import pytest

PRODUCT_URL = "https://snushus.eu/products/save-me"
CART_URL = "https://snushus.eu/cart"

ADD_TO_CART_TEXT = "Zum Warenkorb"
CHECKOUT_CSS = ".cart-recap__checkout"
CHECKBOX_CSS = "#note_agree"


async def checkbox_is_visible(client):
    await client.navigate(PRODUCT_URL)
    client.await_text(ADD_TO_CART_TEXT, is_displayed=True).click()
    await client.stall(4)
    await client.navigate(CART_URL)
    client.await_css(CHECKOUT_CSS, timeout=30)
    checkbox = client.await_css(CHECKBOX_CSS)
    # Broken: the site's `-moz-appearance: none` makes the checkbox 0px wide.
    return client.execute_script(
        "return arguments[0].getBoundingClientRect().width > 0", checkbox
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await checkbox_is_visible(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await checkbox_is_visible(client)
