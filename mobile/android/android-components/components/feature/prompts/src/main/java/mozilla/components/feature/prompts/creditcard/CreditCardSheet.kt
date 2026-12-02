/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.prompts.creditcard

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import mozilla.components.compose.base.BottomSheetHandle
import mozilla.components.compose.base.R as composeBaseR
import mozilla.components.compose.base.theme.AcornCorners
import mozilla.components.compose.base.theme.AcornTheme

/**
 * The frame of the save credit card bottom sheet: rounded top corners and a [BottomSheetHandle] above [content].
 *
 * @param onRequestDismiss Invoked when the handle is clicked with TalkBack.
 * @param contentDescription The content description of the handle, which must describe what [onRequestDismiss] does.
 * @param content The content of the bottom sheet.
 */
@Composable
internal fun CreditCardSheet(
    onRequestDismiss: () -> Unit,
    contentDescription: String =
        stringResource(composeBaseR.string.mozac_compose_base_close_button_content_description),
    content: @Composable () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(topStart = AcornCorners.extraLarge, topEnd = AcornCorners.extraLarge),
        color = MaterialTheme.colorScheme.surface,
    ) {
        Column {
            BottomSheetHandle(
                onRequestDismiss = onRequestDismiss,
                contentDescription = contentDescription,
                modifier =
                    Modifier.align(Alignment.CenterHorizontally).padding(top = AcornTheme.layout.space.static200),
            )
            content()
        }
    }
}
