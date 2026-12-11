"""
C3276002 - AI features keyboard accessible
Verify that each Option from the AI Settings page is Keyboard accessible
"""

import logging

import pytest
from auto_fxui.page_object_prefs import AboutPrefs
from selenium.webdriver.common.keys import Keys

MAX_TAB_STOPS = 20


@pytest.fixture()
def test_case():
    return "3276002"


def test_ai_controls_elements_keyboard_accessible(about_prefs: AboutPrefs):
    """
    C3276002 - The killswitch toggle takes focus, and TAB from it reaches the
    chatbot and translations selects.
    """
    about_prefs.navigate_to_ai_controls()

    toggle = about_prefs.get_element("ai-controls-toggle")
    targets = {
        "Translations dropdown": about_prefs.get_element(
            "ai-control-translations-select"
        ),
        "Chatbot provider dropdown": about_prefs.get_element(
            "ai-control-sidebar-chatbot-select"
        ),
    }

    # Seed focus on the toggle, then verify TAB traversal reaches each control.
    about_prefs.driver.execute_script("arguments[0].focus();", toggle)
    about_prefs.expect(lambda d: about_prefs.utils.element_has_focus(toggle))
    logging.info("AI Controls toggle is keyboard-focusable")

    # The rows sitting between the toggle and each select are feature-gated, so
    # assert only that TAB reaches every control, not that they are adjacent.
    for _ in range(MAX_TAB_STOPS):
        if not targets:
            break
        about_prefs.actions.send_keys(Keys.TAB).perform()
        reached = [
            name
            for name, element in targets.items()
            if about_prefs.utils.element_has_focus(element)
        ]
        for name in reached:
            logging.info("%s is keyboard-focusable", name)
            del targets[name]

    assert not targets, (
        f"not reachable by TAB within {MAX_TAB_STOPS} stops: {sorted(targets)}"
    )


def test_ai_controls_toggle_activates_via_keyboard(about_prefs: AboutPrefs):
    """
    C3276002 - Pressing Space on the focused killswitch toggle opens the
    block confirmation dialog; Escape cancels it and leaves AI unblocked.
    """
    about_prefs.navigate_to_ai_controls()
    toggle = about_prefs.get_element("ai-controls-toggle")
    about_prefs.expect_ai_killswitch_state(pressed=False)

    # Focus the toggle directly so that Space is sent to it
    about_prefs.driver.execute_script("arguments[0].focus();", toggle)
    about_prefs.actions.send_keys(Keys.SPACE).perform()

    # The dialog only opens if Space activated the toggle
    about_prefs.element_visible("ai-controls-disable-dialog-button")
    logging.info("AI Controls toggle responds to keyboard activation")

    about_prefs.actions.send_keys(Keys.ESCAPE).perform()
    about_prefs.element_not_visible("ai-controls-disable-dialog-button")
    about_prefs.expect_ai_killswitch_state(pressed=False)
