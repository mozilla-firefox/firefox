/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.shortcut

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.DialogFragment
import androidx.fragment.compose.content
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import mozilla.components.browser.state.selector.selectedTab
import mozilla.components.compose.base.favicon.Favicon
import org.mozilla.fenix.R
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.theme.FirefoxTheme

/** A [DialogFragment] for adding a shortcut to the selected tab on the device home screen. */
class CreateShortcutFragment : DialogFragment() {
    private val tab by lazy { requireComponents.core.store.state.selectedTab }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setStyle(STYLE_NO_TITLE, R.style.CreateShortcutDialogStyle)
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ) = content {
        val tab = tab ?: return@content

        FirefoxTheme {
            AddToHomeScreenDialog(
                title = tab.content.title,
                favicon = {
                    Favicon(
                        url = tab.content.url,
                        size = ADD_TO_HOME_SCREEN_FAVICON_SIZE,
                        isPrivate = tab.content.private,
                    )
                },
                onAddClick = { shortcutName ->
                    requireActivity().lifecycleScope.launch {
                        requireComponents.useCases.webAppUseCases.addToHomescreen(shortcutName)
                    }
                    dismiss()
                },
                onDismiss = ::dismiss,
            )
        }
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)

        if (tab == null) {
            dismiss()
        }
    }
}
