import pytest

URL = "https://questionnaire.waltonmgt.com/mobile/questionnaire.php?customer=840c3eda3ea42ecd90aeb3434f3510b7&applicant=db1e504b2e192cba07eb&language=en_us"
SUPPORTED_CSS = "#demographics_submit"
UNSUPPORTED_TEXT = "Unsupported Browser"


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    await client.navigate(URL)
    assert client.await_css(SUPPORTED_CSS, is_displayed=True)
    assert not client.find_text(UNSUPPORTED_TEXT)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    await client.navigate(URL)
    assert client.await_text(UNSUPPORTED_TEXT, is_displayed=True)
    assert not client.find_css(SUPPORTED_CSS)
