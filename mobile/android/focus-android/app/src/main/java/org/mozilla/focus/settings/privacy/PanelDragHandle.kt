/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.res.Configuration
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.colorResource
import androidx.compose.ui.res.dimensionResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.testTag
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import org.mozilla.focus.R
import org.mozilla.focus.ui.theme.FocusTheme
import org.mozilla.focus.ui.theme.focusDimensions

private const val DRAG_HANDLE_WIDTH_FRACTION = 0.1f
private val DragHandleHeight = 4.dp
private val DragHandleCornerRadius = 2.dp

/** Test tags of [PanelDragHandle], matching the ids of the views it replaces. */
object PanelDragHandleTestTags {
    const val DRAG_HANDLE = "drag_handle"
}

/**
 * The drag handle at the top of the tracking protection and certificate details panels. It is decorative, so it is
 * hidden from accessibility services.
 *
 * @param isQwac Whether the website presents a Qualified Website Authentication Certificate (QWAC), which leaves more
 *   space under the handle.
 * @param modifier Optional [Modifier] to be applied to the drag handle.
 */
@Composable
fun PanelDragHandle(isQwac: Boolean, modifier: Modifier = Modifier) {
    val bottomSpacing =
        if (isQwac) {
            dimensionResource(R.dimen.bottom_sheet_drag_handle_bottom_margin_qwac)
        } else {
            dimensionResource(R.dimen.bottom_sheet_drag_handle_bottom_margin)
        }
    Box(
        contentAlignment = Alignment.TopCenter,
        modifier = modifier.fillMaxWidth().clearAndSetSemantics { testTag = PanelDragHandleTestTags.DRAG_HANDLE },
    ) {
        Box(
            modifier =
                Modifier.padding(top = focusDimensions.paddingSmall, bottom = bottomSpacing)
                    .fillMaxWidth(DRAG_HANDLE_WIDTH_FRACTION)
                    .height(DragHandleHeight)
                    .background(
                        color = colorResource(R.color.bottom_sheet_drag_handle),
                        shape = RoundedCornerShape(DragHandleCornerRadius),
                    )
        )
    }
}

@Preview(name = "light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun PanelDragHandlePreview() {
    PanelDragHandleSample(isQwac = false)
}

@Preview(name = "QWAC light theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_NO)
@Preview(name = "QWAC dark theme", widthDp = 360, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Composable
private fun PanelDragHandleQwacPreview() {
    PanelDragHandleSample(isQwac = true)
}

@Composable
private fun PanelDragHandleSample(isQwac: Boolean) {
    FocusTheme {
        PanelDragHandle(isQwac = isQwac, modifier = Modifier.background(colorResource(R.color.modal_background)))
    }
}
