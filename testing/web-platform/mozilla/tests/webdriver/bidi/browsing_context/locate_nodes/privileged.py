import pytest
from tests.bidi import any_string, recursive_compare
from webdriver.bidi.error import UnsupportedOperationException

pytestmark = pytest.mark.asyncio


@pytest.mark.geckodriver(allow_system_access=True)
async def test_locate_in_chrome_window(
    bidi_session, default_chrome_handler, new_chrome_window
):
    # Bug 1762066: Skip this test on Android, as it currently causes the browser to crash
    # when attempting to register a chrome handler for files that cannot be found.
    # Since we cannot disable the test via the manifest, we return early instead.
    if bidi_session.capabilities["platformName"] == "android":
        return

    chrome_url = f"{default_chrome_handler}test.xhtml"
    new_window = new_chrome_window(chrome_url)

    nodes = await bidi_session.browsing_context.locate_nodes(
        context=new_window.id, locator={"type": "css", "value": "iframe"}
    )
    assert len(nodes) == 2

    expected = {
        "type": "node",
        "sharedId": any_string,
        "value": {
            "attributes": {
                "id": "iframe",
                "src": "chrome://marionette-chrome/content/test_iframe.xhtml",
            },
            "childNodeCount": 0,
            "localName": "iframe",
            "namespaceURI": "http://www.w3.org/1999/xhtml",
            "nodeType": 1,
        },
    }
    recursive_compare(expected, nodes[0])


async def test_locate_in_parent_process_context(parent_process_context):
    bidi_session, context_id = parent_process_context

    with pytest.raises(UnsupportedOperationException):
        await bidi_session.browsing_context.locate_nodes(
            context=context_id, locator={"type": "css", "value": "iframe"}
        )


async def test_locate_in_privilegedabout_context(privilegedabout_context):
    bidi_session, context_id = privilegedabout_context

    with pytest.raises(UnsupportedOperationException):
        await bidi_session.browsing_context.locate_nodes(
            context=context_id, locator={"type": "css", "value": "iframe"}
        )
