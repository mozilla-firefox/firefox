/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.session.ui

import android.content.res.Configuration
import androidx.annotation.DrawableRes
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.testTagsAsResourceId
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mozilla.components.ui.icons.R as iconsR
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private val CardWidth = 280.dp
private val CardCornerRadius = 4.dp
private val CardElevation = 2.dp
private val RowHeight = 56.dp
private val IconSize = 24.dp
private val CloseButtonSize = 48.dp
private val TitleFontSize = 14.sp

/**
 * A tab listed in the tabs pop-up.
 *
 * @property id ID of the tab.
 * @property title The title shown for the tab: its title, or its URL when it has none.
 */
@Immutable data class TabsPopupItem(val id: String, val title: String)

/**
 * State of the tabs pop-up.
 *
 * @property tabs The private tabs, in the order of the store.
 * @property selectedTabId ID of the selected tab, if any.
 */
@Immutable data class TabsPopupUiState(val tabs: List<TabsPopupItem>, val selectedTabId: String?)

/** Test tags of the tabs pop-up, matching the ids of its former View layout where the UI tests use them. */
object TabsPopupTestTags {
    const val SESSIONS = "sessions"
    const val SESSION_ITEM = "session_item"
    const val SESSION_TITLE = "session_title"
    const val CLOSE_BUTTON = "close_button"
    const val ADD_NEW_TAB = "add_new_tab"
    const val CLOSE_OTHER_TABS = "close_other_tabs"
}

/**
 * Card listing the open tabs between an "Add new tab" row and, when there is more than one tab, a "Close other tabs"
 * row. Each tab can be selected or closed.
 *
 * @param state The [TabsPopupUiState] to display.
 * @param onAddNewTabClick Invoked when the "Add new tab" row is clicked.
 * @param onTabClick Invoked with the ID of the tab whose row is clicked.
 * @param onCloseTabClick Invoked with the ID of the tab whose close button is clicked.
 * @param onCloseOtherTabsClick Invoked when the "Close other tabs" row is clicked.
 * @param modifier Optional [Modifier] to be applied to the card.
 */
@Composable
fun TabsPopupContent(
    state: TabsPopupUiState,
    onAddNewTabClick: () -> Unit,
    onTabClick: (String) -> Unit,
    onCloseTabClick: (String) -> Unit,
    onCloseOtherTabsClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier.width(CardWidth).semantics { testTagsAsResourceId = true },
        shape = RoundedCornerShape(CardCornerRadius),
        color = colorResource(R.color.colorSession),
        contentColor = colorResource(R.color.primaryText),
        shadowElevation = CardElevation,
    ) {
        LazyColumn(modifier = Modifier.fillMaxWidth().testTag(TabsPopupTestTags.SESSIONS)) {
            item(key = TabsPopupTestTags.ADD_NEW_TAB) {
                ActionRow(
                    text = stringResource(R.string.tabs_tray_action_add_new_tab),
                    iconRes = R.drawable.ic_tab_new,
                    onClick = onAddNewTabClick,
                    labelTestTag = TabsPopupTestTags.ADD_NEW_TAB,
                )
            }
            items(state.tabs, key = { it.id }) { tab ->
                TabRow(
                    tab = tab,
                    isSelected = tab.id == state.selectedTabId,
                    onClick = { onTabClick(tab.id) },
                    onCloseClick = { onCloseTabClick(tab.id) },
                )
            }
            if (state.tabs.size > 1) {
                item(key = TabsPopupTestTags.CLOSE_OTHER_TABS) {
                    ActionRow(
                        text = stringResource(R.string.tabs_tray_action_erase_other),
                        iconRes = null,
                        onClick = onCloseOtherTabsClick,
                        labelTestTag = TabsPopupTestTags.CLOSE_OTHER_TABS,
                    )
                }
            }
        }
    }
}

@Composable
private fun TabRow(tab: TabsPopupItem, isSelected: Boolean, onClick: () -> Unit, onCloseClick: () -> Unit) {
    val textColor = colorResource(R.color.primaryText)
    val background = if (isSelected) colorResource(R.color.colorActiveSession) else colorResource(R.color.colorSession)
    Row(
        modifier =
            Modifier.fillMaxWidth().height(RowHeight).background(background).testTag(TabsPopupTestTags.SESSION_ITEM),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        RowLabel(
            text = tab.title,
            iconRes = iconsR.drawable.mozac_ic_link_24,
            textColor = textColor,
            onClick = onClick,
            // On the clickable label, which accessibility services focus, so the selected tab is announced. Without the
            // tab role, Compose reports a selected node as checkable and TalkBack offers to toggle it.
            modifier =
                Modifier.weight(1f)
                    .semantics {
                        selected = isSelected
                        role = Role.Tab
                    }
                    .testTag(TabsPopupTestTags.SESSION_TITLE),
        )
        Box(
            modifier =
                Modifier.size(CloseButtonSize)
                    .clickable(
                        interactionSource = null,
                        indication = ripple(bounded = false, radius = CloseButtonSize / 2, color = textColor),
                        role = Role.Button,
                        onClick = onCloseClick,
                    )
                    .testTag(TabsPopupTestTags.CLOSE_BUTTON),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                painter = painterResource(iconsR.drawable.mozac_ic_cross_24),
                contentDescription = stringResource(R.string.close_tab),
                tint = Color.Unspecified,
            )
        }
    }
}

@Composable
private fun ActionRow(text: String, @DrawableRes iconRes: Int?, onClick: () -> Unit, labelTestTag: String) {
    Box(
        modifier =
            Modifier.fillMaxWidth()
                .height(RowHeight)
                .background(colorResource(R.color.colorSession))
                .testTag(TabsPopupTestTags.SESSION_ITEM)
    ) {
        RowLabel(
            text = text,
            iconRes = iconRes,
            textColor = colorResource(R.color.primaryText),
            onClick = onClick,
            modifier = Modifier.fillMaxWidth().testTag(labelTestTag),
        )
    }
}

/** A clickable icon and one line of text. Without [iconRes], the text stays aligned with the text of other rows. */
@Composable
private fun RowLabel(
    text: String,
    @DrawableRes iconRes: Int?,
    textColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier =
            modifier
                .fillMaxHeight()
                .clickable(interactionSource = null, indication = ripple(color = textColor), onClick = onClick)
                .padding(horizontal = focusDimensions.paddingDefault),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (iconRes != null) {
            Icon(
                painter = painterResource(iconRes),
                contentDescription = null,
                modifier = Modifier.size(IconSize),
                tint = Color.Unspecified,
            )
        } else {
            Spacer(modifier = Modifier.size(IconSize))
        }
        Spacer(modifier = Modifier.width(focusDimensions.paddingDefault))
        Text(text = text, color = textColor, fontSize = TitleFontSize, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private val previewTabs =
    listOf(
        TabsPopupItem(id = "1", title = "Mozilla"),
        TabsPopupItem(id = "2", title = "Wikipedia"),
        TabsPopupItem(id = "3", title = "example.com/path"),
    )

@Composable
private fun TabsPopupContentPreviewContent(state: TabsPopupUiState) {
    FocusTheme {
        TabsPopupContent(
            state = state,
            onAddNewTabClick = {},
            onTabClick = {},
            onCloseTabClick = {},
            onCloseOtherTabsClick = {},
        )
    }
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TabsPopupContentOneTabPreview() {
    TabsPopupContentPreviewContent(TabsPopupUiState(tabs = previewTabs.take(1), selectedTabId = "1"))
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TabsPopupContentSeveralTabsPreview() {
    TabsPopupContentPreviewContent(TabsPopupUiState(tabs = previewTabs, selectedTabId = "2"))
}

@Preview(name = "light theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", showBackground = true, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun TabsPopupContentLongTitlePreview() {
    TabsPopupContentPreviewContent(
        TabsPopupUiState(
            tabs =
                listOf(
                    TabsPopupItem(
                        id = "1",
                        title = "A page with a very long title that does not fit on one line at all",
                    )
                ),
            selectedTabId = "1",
        )
    )
}
