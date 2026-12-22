import pytest

URL = "https://www.instagram.com/accounts/login/two_step_verification/"


async def is_related_origin_supported(client):
    await client.navigate(URL, wait="none")
    return client.execute_async_script(
        """
      const done = arguments[0];
      const check = () => {
        if (!window.requireLazy) {
          setTimeout(check, 100);
          return;
        }
        window.requireLazy(["CAAPasskeyUtils"], utils =>
          done(utils.isRelatedOriginSupported())
        );
      };
      check();
    """
    )


@pytest.mark.asyncio
@pytest.mark.with_interventions
async def test_enabled(client):
    assert await is_related_origin_supported(client)


@pytest.mark.asyncio
@pytest.mark.without_interventions
async def test_disabled(client):
    assert not await is_related_origin_supported(client)
