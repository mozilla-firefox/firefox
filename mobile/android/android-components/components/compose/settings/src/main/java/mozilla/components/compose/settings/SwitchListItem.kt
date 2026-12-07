/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.Hyphens
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.compose.ui.unit.dp
import mozilla.components.compose.base.Switch
import mozilla.components.compose.base.modifier.thenConditional
import mozilla.components.compose.base.theme.AcornTheme

private val LIST_ITEM_HEIGHT = 56.dp

private val EmptyListItemSlot: @Composable RowScope.() -> Unit = {}

/**
 * List item used to display a label with an optional description text and a [Switch] at the beginning or at the end.
 *
 * N.B: This can be removed when Bug 2033009 is fixed.
 *
 * @param label The label in the list item.
 * @param checked [Boolean] That indicates whether the [Switch] is currently checked.
 * @param modifier [Modifier] to be applied to the layout.
 * @param maxLabelLines An optional maximum number of lines for the label text to span.
 * @param description An optional description text below the label.
 * @param maxDescriptionLines An optional maximum number of lines for the description text to span.
 * @param enabled Controls the enabled state of the list item. When `false`, the list item will not be clickable.
 * @param showSwitchAfter [Boolean] That indicates whether the [Switch] is after the [ListItem].
 * @param belowListItemContent Optional composable rendered below the description text.
 * @param onClick Called when the user clicks the [Switch].
 */
@Composable
fun SwitchListItem(
    label: String,
    checked: Boolean,
    modifier: Modifier = Modifier,
    maxLabelLines: Int = 1,
    description: String? = null,
    maxDescriptionLines: Int = 1,
    enabled: Boolean = true,
    showSwitchAfter: Boolean = false,
    belowListItemContent: @Composable ColumnScope.() -> Unit = {},
    onClick: (Boolean) -> Unit,
) {
    val switch: @Composable RowScope.() -> Unit = {
        Switch(
            checked = checked,
            onCheckedChange = onClick,
            enabled = enabled,
            modifier = Modifier.clearAndSetSemantics {},
        )
    }

    ListItem(
        label = label,
        modifier =
            modifier.semantics(mergeDescendants = true) {
                this.selected = checked
                role = Role.Switch
            },
        maxLabelLines = maxLabelLines,
        description = description,
        maxDescriptionLines = maxDescriptionLines,
        enabled = enabled,
        onClick = { onClick(!checked) },
        belowListItemContent = belowListItemContent,
        beforeListItemAction = if (showSwitchAfter) EmptyListItemSlot else switch,
        afterListItemAction = if (showSwitchAfter) switch else EmptyListItemSlot,
    )
}

/**
 * Base list item used to display a label with an optional description text and custom UI at either end of the item.
 *
 * @param label The label in the list item.
 * @param modifier [Modifier] to be applied to the layout.
 * @param maxLabelLines An optional maximum number of lines for the label text to span.
 * @param description An optional description text below the label.
 * @param maxDescriptionLines An optional maximum number of lines for the description text to span.
 * @param enabled Controls the enabled state of the list item. When `false`, the list item will not be clickable.
 * @param onClick Called when the user clicks on the item.
 * @param belowListItemContent Optional Composable for adding UI below the list item content.
 * @param beforeListItemAction Optional Composable for adding UI before the list item.
 * @param afterListItemAction Optional Composable for adding UI to the end of the list item.
 */
@Composable
private fun ListItem(
    label: String,
    modifier: Modifier = Modifier,
    maxLabelLines: Int = 1,
    description: String? = null,
    maxDescriptionLines: Int = 1,
    enabled: Boolean = true,
    onClick: (() -> Unit)? = null,
    belowListItemContent: @Composable ColumnScope.() -> Unit = {},
    beforeListItemAction: @Composable RowScope.() -> Unit = {},
    afterListItemAction: @Composable RowScope.() -> Unit = {},
) {
    val colors = ListItemDefaults.colors()
    val contentColor = if (enabled) ListItemDefaults.contentColor else colors.disabledLeadingContentColor

    CompositionLocalProvider(LocalContentColor provides contentColor) {
        Row(
            modifier =
                modifier
                    .height(IntrinsicSize.Min)
                    .defaultMinSize(minHeight = LIST_ITEM_HEIGHT)
                    .thenConditional(
                        modifier = Modifier.clickable { onClick?.invoke() },
                        predicate = { onClick != null && enabled },
                    )
                    .padding(
                        PaddingValues(
                            horizontal = AcornTheme.layout.space.dynamic200,
                            vertical = AcornTheme.layout.space.static150,
                        )
                    ),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static200),
        ) {
            beforeListItemAction()

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = label,
                    color = if (enabled) colors.contentColor else colors.disabledContentColor,
                    overflow = TextOverflow.Ellipsis,
                    style = AcornTheme.typography.subtitle1.copy(hyphens = Hyphens.Auto),
                    maxLines = maxLabelLines,
                )

                description?.let {
                    Text(
                        text = description,
                        color = if (enabled) colors.supportingContentColor else colors.disabledContentColor,
                        overflow = TextOverflow.Ellipsis,
                        maxLines = maxDescriptionLines,
                        style = AcornTheme.typography.body2,
                    )
                }

                belowListItemContent()
            }

            afterListItemAction()
        }
    }
}

@Composable
@PreviewLightDark
private fun SwitchListItemPreview() {
    AcornTheme {
        Column(Modifier.background(MaterialTheme.colorScheme.surface)) {
            SwitchListItem(
                label = "Switch item",
                description = "Switch item description",
                checked = true,
                onClick = {},
            )
            SwitchListItem(
                label = "Switch item",
                description = "Switch item description",
                checked = true,
                enabled = false,
                showSwitchAfter = true,
                onClick = {},
            )
        }
    }
}
