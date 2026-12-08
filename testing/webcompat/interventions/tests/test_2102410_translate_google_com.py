import pytest

URL = "https://translate.google.com/?sl=zh-CN&tl=en&op=translate"


async def get_mapped_lang(client):
    await client.navigate(URL)
    return client.execute_script(
        """
        const recognition = new SpeechRecognition();
        recognition.lang = "cmn-Hans-CN";
        return recognition.lang;
      """
    )


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await get_mapped_lang(client) == "zh-CN"


@pytest.mark.skip_platforms("android")
@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert await get_mapped_lang(client) == "cmn-Hans-CN"
