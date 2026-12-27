/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.awesomebar.optimizedsuggestions

import java.util.UUID
import mozilla.components.concept.awesomebar.AwesomeBar
import mozilla.components.concept.awesomebar.AwesomeBar.Suggestion
import mozilla.components.concept.awesomebar.AwesomeBar.Suggestion.Flag
import mozilla.components.concept.awesomebar.AwesomeBar.SuggestionItem
import mozilla.components.concept.awesomebar.AwesomeBar.SuggestionProvider

/**
 * [ShortcutsSuggestion] to be displayed by an [AwesomeBar] implementation as a carousel of shortcuts.
 *
 * @property provider The provider this suggestion came from.
 * @property id A unique ID (provider scope) identifying this [ShortcutsSuggestion].
 * @property score A score used to rank suggestions of this provider against each other.
 * @property shortcuts The shortcuts to display, in order. Each one is a [Suggestion] handling its own click.
 * @property onSuggestionClicked A callback to be executed when the [ShortcutsSuggestion] was clicked by the user.
 * @property flags A set of [Flag] values for this [ShortcutsSuggestion].
 */
data class ShortcutsSuggestion(
    override val provider: SuggestionProvider,
    override val id: String = UUID.randomUUID().toString(),
    override val score: Int = 0,
    val shortcuts: List<Suggestion>,
    override val onSuggestionClicked: (() -> Unit)? = null,
    override val flags: Set<Flag> = emptySet(),
) : SuggestionItem
