"""
C3322038 - Summarize the page for the active tab
"""

import pytest
from auto_fxui.browser_object import SmartBar, SmartWindow, SmartWindowChat
from auto_fxui.classes.recording import Recording, chat_reply, tool_call
from auto_fxui.mock_server import MockServer
from selenium.webdriver import Firefox

PAGE = "lasagna.html"
PAGE_HEADING = "The Very Best Lasagna Recipe"
PROMPT = "In one plain sentence with no formatting, summarize this page."
SUMMARY = "The page is a recipe for lasagna."


@pytest.fixture()
def test_case():
    return "3322038"


def test_summarize_active_tab(
    driver: Firefox,
    smart_window_chat: SmartWindowChat,
    built_replies: Recording,
    mock_server: MockServer,
    tab_pages,
):
    """
    C3322038 - Summarize the page for the active tab
    """
    # Summarizing reads the tab through the get_page_content tool, so the reply
    # comes in two rounds: the tool call, then the summary once Firefox has
    # answered it.
    built_replies.add(
        tool_call(
            PROMPT,
            "get_page_content",
            {"url_list": [SmartWindowChat.url_token(PAGE)]},
        )
    )
    built_replies.add(chat_reply(PROMPT, SUMMARY, tool_results=1))

    driver.get(tab_pages([PAGE])[0])
    # The summary is of whatever tab is selected, so confirm the navigation
    # landed on a content tab rather than the Smart Window itself.
    SmartWindow(driver).expect_selected_tab_url_contains(PAGE)
    SmartBar(driver).open_smart_bar()

    chat = smart_window_chat
    chat.send(PROMPT)

    assert chat.get_last_reply() == SUMMARY
    # The reply text is canned, so check Firefox sent the active tab's content
    # back to the model as the tool result.
    tool_results = [
        str(message.get("content"))
        for body in mock_server.request_bodies(purpose="chat")
        for message in body.get("messages", [])
        if message.get("role") == "tool"
    ]
    assert any(PAGE_HEADING in result for result in tool_results), (
        f"No tool result held the page content: {tool_results}"
    )
