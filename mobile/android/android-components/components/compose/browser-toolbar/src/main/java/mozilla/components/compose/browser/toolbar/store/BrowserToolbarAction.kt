/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.browser.toolbar.store

import androidx.annotation.StringRes
import mozilla.components.compose.browser.toolbar.BrowserToolbarCfr
import mozilla.components.compose.browser.toolbar.concept.Action as ToolbarAction
import mozilla.components.compose.browser.toolbar.concept.PageOrigin
import mozilla.components.compose.browser.toolbar.ui.BrowserToolbarQuery
import mozilla.components.concept.toolbar.AutocompleteResult
import mozilla.components.lib.state.Action

/** [Action]s for updating the [BrowserToolbarState] via [BrowserToolbarStore]. */
sealed interface BrowserToolbarAction : Action {
    /**
     * Allow typing a search term or URL.
     *
     * @property isPrivate [Boolean] Indicates that the toolbar is used for private mode / incognito queries.
     */
    data class EnterEditMode(val isPrivate: Boolean) : BrowserToolbarAction

    /** Show the current URL. */
    object ExitEditMode : BrowserToolbarAction

    /**
     * The toolbar was moved to a different position on screen.
     *
     * @property gravity [ToolbarGravity] for where the toolbar is positioned on the screen.
     */
    data class ToolbarGravityUpdated(val gravity: ToolbarGravity) : BrowserToolbarAction

    /**
     * Initialize the toolbar with the provided data.
     *
     * @property mode The initial mode of the toolbar.
     * @property displayState The initial state of the display toolbar.
     * @property editState The initial state of the edit toolbar.
     * @property gravity The initial gravity of the toolbar.
     */
    data class Init(
        val mode: Mode = Mode.DISPLAY,
        val displayState: DisplayState = DisplayState(),
        val editState: EditState = EditState(),
        val gravity: ToolbarGravity = ToolbarGravity.Top,
    ) : BrowserToolbarAction

    /**
     * Commits the currently edited URL/text and typically switches back to display mode. This action is dispatched when
     * the user submits their input (e.g., by pressing enter or tapping a submit button) in the edit toolbar.
     *
     * @property text The text to commit as the final URL or search query.
     */
    data class CommitUrl(val text: String) : BrowserToolbarAction
}

/** [BrowserToolbarAction] implementations related to updating the browser display toolbar. */
sealed class BrowserDisplayToolbarAction : BrowserToolbarAction {
    /**
     * Replaces the currently displayed list of start browser actions with the provided list of actions. These are
     * displayed to the left side of the URL, outside of the URL bounding box.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class BrowserActionsStartUpdated(val actions: List<ToolbarAction>) : BrowserDisplayToolbarAction()

    /**
     * Replaces the currently displayed list of start page actions with the provided list of actions. These are
     * displayed to the left side of the URL, inside of the URL bounding box.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class PageActionsStartUpdated(val actions: List<ToolbarAction>) : BrowserDisplayToolbarAction()

    /**
     * Replace the currently displayed details of the page with the newly provided details.
     *
     * @property pageOrigin The new details of the current webpage.
     */
    data class PageOriginUpdated(val pageOrigin: PageOrigin) : BrowserDisplayToolbarAction()

    /**
     * Replaces the currently displayed list of end page actions with the provided list of actions. These are displayed
     * to the right side of the URL, inside of the URL bounding box.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class PageActionsEndUpdated(val actions: List<ToolbarAction>) : BrowserDisplayToolbarAction()

    /**
     * Replaces the currently displayed list of end browser actions with the provided list of actions. These are
     * displayed to the right side of the URL, outside of the URL bounding box.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class BrowserActionsEndUpdated(val actions: List<ToolbarAction>) : BrowserDisplayToolbarAction()

    /**
     * Updates the [ProgressBarConfig] of the display toolbar.
     *
     * @property config The new configuration for what progress bar to show.
     */
    data class UpdateProgressBarConfig(val config: ProgressBarConfig?) : BrowserDisplayToolbarAction()

    /**
     * Replaces the currently displayed list of navigation actions with the provided list of actions.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class NavigationActionsUpdated(val actions: List<ToolbarAction>) : BrowserDisplayToolbarAction()

    /** Action called when a toolbar CFR [cfr] is shown */
    data class ToolbarCfrShown(val cfr: BrowserToolbarCfr) : BrowserDisplayToolbarAction()

    /** Action called when a toolbar CFR specified by [tag] is dismissed */
    data class ToolbarCfrDismissed(val tag: String) : BrowserDisplayToolbarAction()
}

/** [BrowserToolbarAction] implementations related to updating the browser edit toolbar. */
sealed class BrowserEditToolbarAction : BrowserToolbarAction {
    /**
     * Updates the text of the toolbar that is currently being edited (in "edit" mode).
     *
     * @property query Information about the text in the toolbar that is being edited.
     * @property isQueryPrefilled Whether the new text in [query] is prefilled and not user entered.
     */
    data class SearchQueryUpdated(
        val query: BrowserToolbarQuery,
        val isQueryPrefilled: Boolean = false,
    ) : BrowserEditToolbarAction()

    /**
     * Indicates that a new autocomplete suggestion is available or that the previous one is not valid anymore.
     *
     * @property autocompletedSuggestion The new autocomplete suggestion. `null` if none is available.
     */
    data class AutocompleteSuggestionUpdated(val autocompletedSuggestion: AutocompleteResult?) :
        BrowserEditToolbarAction()

    /**
     * Replaces the currently displayed list of start actions while searching with the provided list of actions. These
     * are displayed to the start of the input query, in the same bounding box.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class SearchActionsStartUpdated(val actions: List<ToolbarAction>) : BrowserEditToolbarAction()

    /**
     * Replaces the currently displayed list of end actions while searching with the provided list of actions. These are
     * displayed to the end of the input query, in the same bounding box.
     *
     * @property actions The new list of [ToolbarAction]s.
     */
    data class SearchActionsEndUpdated(val actions: List<ToolbarAction>) : BrowserEditToolbarAction()

    /** Update the placeholder hint resource ID in edit mode. */
    data class HintUpdated(@param:StringRes val hint: Int) : BrowserEditToolbarAction()
}
