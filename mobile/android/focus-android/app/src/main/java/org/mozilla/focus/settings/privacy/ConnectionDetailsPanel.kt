/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.settings.privacy

import android.content.Context
import android.view.View
import android.widget.FrameLayout
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.ComposeView
import com.google.android.material.R as materialR
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import mozilla.components.browser.icons.compose.Loader
import mozilla.components.browser.icons.compose.WithIcon
import org.mozilla.focus.ext.components
import org.mozilla.focus.ui.theme.FocusTheme

/** A bottom sheet panel that displays connection security details for the current site. */
class ConnectionDetailsPanel(
    context: Context,
    tabTitle: String,
    tabUrl: String,
    isConnectionSecure: Boolean,
    private val goBack: () -> Unit,
) : BottomSheetDialog(context) {

    init {
        val state = ConnectionDetailsUiState(title = tabTitle, url = tabUrl, isConnectionSecure = isConnectionSecure)
        val icons = context.components.icons
        setContentView(
            ComposeView(context).apply {
                setContent {
                    FocusTheme {
                        ConnectionDetailsContent(
                            state = state,
                            onBackClick = ::navigateBack,
                            favicon = {
                                icons.Loader(url = tabUrl, isPrivate = true) {
                                    WithIcon { icon ->
                                        Image(
                                            painter = icon.painter,
                                            contentDescription = null,
                                            modifier = Modifier.fillMaxSize(),
                                        )
                                    }
                                }
                            },
                        )
                    }
                }
            }
        )
        expandBottomSheet()
    }

    private fun expandBottomSheet() {
        val bottomSheet = findViewById<View>(materialR.id.design_bottom_sheet) as FrameLayout
        BottomSheetBehavior.from(bottomSheet).state = BottomSheetBehavior.STATE_EXPANDED
    }

    private fun navigateBack() {
        goBack()
        dismiss()
    }
}
