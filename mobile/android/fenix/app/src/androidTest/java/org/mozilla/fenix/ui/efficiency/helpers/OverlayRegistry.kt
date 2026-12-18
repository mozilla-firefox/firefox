/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.ui.efficiency.helpers

import org.mozilla.fenix.shortcut.AddToHomeScreenDialogTestTags

/**
 * OverlayRegistry — known, dismissable overlays that can appear ON TOP of the app in a separate window and silently
 * block interaction (so a `moz*` verb reports "element not found" even though the target is on screen, just covered).
 *
 * These are environment/system surfaces the test never asked for: OEM/system prompts, IME tutorials, etc. The harness
 * owns handling them so individual tests don't each re-implement the dismissal. BasePage consults this registry on a
 * locate miss (see [BasePage.dismissKnownOverlaysIfPresent]) and, if it dismisses one, retries the failed step once.
 *
 * To add an overlay: give a [BlockingOverlay.presence] selector that uniquely detects it, and one or more
 * [BlockingOverlay.dismiss] selectors, which are tried in order until the overlay stops being detected. Keep them
 * UIAutomator-based — these windows are NOT in the app's Compose tree.
 *
 * Scope note: this is deliberately the simplest thing that handles the one overlay we have actually hit. It has never
 * run with several overlays registered, and the following are unresolved — settle them before growing [known] much
 * beyond a single entry:
 * - Ordering/interaction when two overlays are stacked (dismissing one may reveal another; the current single pass over
 *   [known] won't re-check entries it already visited).
 * - Cost: every registered overlay is presence-probed on every locate miss, on the failure path of every moz* verb.
 * - Whether a dismiss that silently fails should escalate (throw / report) rather than let the caller re-probe and
 *   report a generic "element not found".
 */
object OverlayRegistry {

    data class BlockingOverlay(
        val name: String,
        val presence: Selector,
        val dismiss: List<Selector>,
    )

    /**
     * Android stylus-handwriting prompt ("Try out your stylus"): raised in a separate window when a (web or native)
     * text field is focused on devices with stylus handwriting enabled. It covers the page and suppresses e.g. the
     * address-autofill prompt. Its dismiss control is res-id `closeButton` whose text/desc are both "Cancel" (its
     * `button2` is "Next" — NOT the cancel), so we match on the "Cancel" text, which is stable across the obfuscated
     * system res-ids.
     */
    val STYLUS_HANDWRITING_PROMPT =
        BlockingOverlay(
            name = "Android stylus-handwriting prompt",
            presence =
                Selector(
                    strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
                    value = "Try out your stylus",
                    description = "Stylus-handwriting prompt title",
                ),
            dismiss =
                listOf(
                    Selector(
                        strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT,
                        value = "Cancel",
                        description = "Stylus-handwriting prompt Cancel button",
                    )
                ),
        )

    /**
     * "Add to Home screen" prompt: the menu "Add app to home screen" dialog (AddToHomeScreenDialog). It covers the
     * engine view, breaking navigation in tests that never asked to install anything (hit converting LoginsTest) — so
     * it is dismissed here. Dismiss is the cancel button, which is side-effect-free (it does NOT pin a shortcut); never
     * dismiss via the add button.
     *
     * This dialog is also a navigation destination (AddToHomeScreenComponent), so a test that legitimately drives it
     * (e.g. verifyTheAddToHomeScreenSubMenuOptionTest) would be ambushed if this fallback fired during the dialog's own
     * arrival: its readiness poll needs both buttons, and a pass landing mid-entrance — cancel up, add not yet — is
     * unsatisfied and runs overlay dismissal, which would see the lone cancel button and cancel the dialog. The arrival
     * check guards against this by excluding the page's own anchors from dismissal (see [BasePage.dismissOverlays]), so
     * this entry only ever clears the prompt when it is genuinely an unwanted popup over some other screen.
     */
    val ADD_TO_HOME_SCREEN_PROMPT =
        BlockingOverlay(
            name = "Add to Home screen prompt",
            presence =
                Selector(
                    strategy = SelectorStrategy.UIAUTOMATOR_WITH_COMPOSE_TAG,
                    value = AddToHomeScreenDialogTestTags.CANCEL_BUTTON,
                    description = "Add to Home screen prompt cancel button",
                ),
            dismiss =
                listOf(
                    Selector(
                        strategy = SelectorStrategy.UIAUTOMATOR_WITH_COMPOSE_TAG,
                        value = AddToHomeScreenDialogTestTags.CANCEL_BUTTON,
                        description = "Add to Home screen prompt cancel button",
                    )
                ),
        )

    /**
     * "Open this link in <app>?" app-links prompt: raised when a link the current setting routes to an external app is
     * tapped (e.g. a stray tap on a `tel:`/`vnd.youtube:` link, or an incidental redirect) while
     * `openLinksInExternalApp = ASK`. It covers the page until dismissed.
     *
     * Dismiss with "Stay in <app>", the neutral choice: it closes the prompt and keeps the browser on the current page
     * (the "Open in App" alternative would leave Firefox). A test that legitimately expects this prompt locates it
     * directly and never triggers the registry — dismissal only runs on a locate MISS, so it cannot ambush a test that
     * is interacting with the prompt on purpose.
     */
    val OPEN_LINK_IN_APP_PROMPT =
        BlockingOverlay(
            name = "Open link in another app prompt",
            presence =
                Selector(
                    strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
                    value = "Open this link in",
                    description = "Applinks prompt title",
                ),
            dismiss =
                listOf(
                    Selector(
                        strategy = SelectorStrategy.UIAUTOMATOR2_BY_TEXT_CONTAINS,
                        value = "Stay in",
                        description = "Applinks prompt 'Stay in Firefox' button",
                    )
                ),
        )

    /**
     * Android system "Set as default" browser prompt: raised when the app or a specific action requests to become the
     * system-level default browser. This is a system-controlled modal dialog that appears in a separate window,
     * blocking interaction with the underlying browser UI.
     */
    val SET_DEFAULT_BROWSER_SYSTEM_DIALOG =
        BlockingOverlay(
            name = "Set default browser system dialog",
            presence =
                Selector(
                    strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
                    value = "as your default browser app?",
                    description = "Set default browser system dialog title",
                ),
            dismiss =
                listOf(
                    Selector(
                        strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT,
                        value = "Cancel",
                        description = "Set default browser system dialog Cancel button",
                    )
                ),
        )

    /**
     * "Secure your saved passwords" dialog: an AppCompat AlertDialog raised in its own (APPLICATION-type, focus-
     * stealing) window when the saved-passwords screen is opened on a device with no secure lock set, prompting the
     * user to "Set up now" or "Later". It is composed asynchronously after the screen loads, so a fixed-position
     * ClickIfPresent in the navigation path races it and usually misses; the dialog then covers the screen and the
     * arrival anchor never resolves (bug 2062748: verifyUpdatedLoginIsSavedTest flaky).
     *
     * Dismiss with "Later" (res-id `button2`), the neutral choice: it closes the prompt without launching device
     * security setup ("Set up now"/`button1` would). Matched on the title text, which is stable across the generic
     * `alertTitle`/`button2` res-ids an AlertDialog shares with every other system dialog.
     */
    val SECURE_YOUR_SAVED_PASSWORDS_DIALOG =
        BlockingOverlay(
            name = "Secure your saved passwords dialog",
            presence =
                Selector(
                    strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT_CONTAINS,
                    value = "Secure your saved passwords",
                    description = "Secure saved passwords dialog title",
                ),
            dismiss =
                listOf(
                    Selector(
                        strategy = SelectorStrategy.UIAUTOMATOR_WITH_TEXT,
                        value = "Later",
                        description = "Secure saved passwords dialog Later button",
                    )
                ),
        )

    val known: List<BlockingOverlay> =
        listOf(
            STYLUS_HANDWRITING_PROMPT,
            ADD_TO_HOME_SCREEN_PROMPT,
            OPEN_LINK_IN_APP_PROMPT,
            SET_DEFAULT_BROWSER_SYSTEM_DIALOG,
            SECURE_YOUR_SAVED_PASSWORDS_DIALOG,
        )
}
