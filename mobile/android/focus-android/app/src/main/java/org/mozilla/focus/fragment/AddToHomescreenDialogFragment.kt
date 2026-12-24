/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import androidx.annotation.VisibleForTesting
import androidx.appcompat.app.AlertDialog
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.fragment.app.DialogFragment
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import mozilla.components.browser.icons.compose.Loader
import mozilla.components.browser.icons.compose.WithIcon
import mozilla.components.browser.state.selector.findTabOrCustomTab
import mozilla.components.browser.state.state.SessionState
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.AddToHomeScreen
import org.mozilla.focus.R
import org.mozilla.focus.ext.components
import org.mozilla.focus.ext.titleOrDomain
import org.mozilla.focus.shortcut.HomeScreen
import org.mozilla.focus.shortcut.IconGenerator
import org.mozilla.focus.ui.theme.FocusTheme

/** Fragment displaying a dialog where a user can change the title for a homescreen shortcut */
class AddToHomescreenDialogFragment : DialogFragment() {

    private var tab: SessionState? = null
    private var initialTitle: String? = null
    private val titleState = TextFieldState()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val tab =
            requireArguments().getString(TAB_ID)?.let {
                requireContext().components.store.state.findTabOrCustomTab(it)
            }
        this.tab = tab
        if (tab == null) {
            // Don't create a dialog window that would briefly show before the removal is executed.
            showsDialog = false
            dismissAllowingStateLoss()
            return
        }
        val initialTitle = tab.content.titleOrDomain.take(MAX_TITLE_LENGTH)
        this.initialTitle = initialTitle
        // Like the legacy EditText, start with the cursor at the start, so a long title shows its beginning.
        titleState.edit {
            replace(0, length, savedInstanceState?.getString(EDITED_TITLE) ?: initialTitle)
            placeCursorBeforeCharAt(0)
        }
    }

    override fun onCreateDialog(bundle: Bundle?): AlertDialog {
        val tab = checkNotNull(tab) { "onCreateDialog is only called when the tab exists" }
        AddToHomeScreen.dialogDisplayed.record(NoExtras())
        val url = tab.content.url
        val blockingEnabled = requireArguments().getBoolean(BLOCKING_ENABLED)
        val requestDesktop = requireArguments().getBoolean(REQUEST_DESKTOP)

        val composeView =
            ComposeView(requireContext()).apply {
                setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
                setContent {
                    FocusTheme {
                        AddToHomescreenDialogContent(
                            titleState = titleState,
                            titleMaxLength = MAX_TITLE_LENGTH,
                            showTrackingProtectionWarning = !blockingEnabled,
                            onAddClick = { addShortcut(url, blockingEnabled, requestDesktop) },
                            onCancelClick = {
                                AddToHomeScreen.cancelButtonTapped.record(NoExtras())
                                dismiss()
                            },
                            modifier = Modifier.minWidthUnlessFixed(),
                        ) {
                            requireContext().components.icons.Loader(url = url, isPrivate = true) {
                                WithIcon { icon ->
                                    Image(
                                        painter = icon.painter,
                                        contentDescription = null,
                                        modifier = Modifier.fillMaxSize(),
                                    )
                                }
                            }
                        }
                    }
                }
            }

        return MaterialAlertDialogBuilder(requireActivity(), R.style.DialogStyle)
            .setCancelable(true)
            .setView(composeView)
            .create()
    }

    private fun addShortcut(
        url: String,
        blockingEnabled: Boolean,
        requestDesktop: Boolean,
    ) {
        val title = titleState.text.toString().trim()
        HomeScreen.installShortCut(
            requireContext(),
            IconGenerator.generateLauncherIcon(requireContext(), url),
            url,
            title,
            blockingEnabled,
            requestDesktop,
        )

        AddToHomeScreen.addButtonTapped.record(
            AddToHomeScreen.AddButtonTappedExtra(hasEditedTitle = initialTitle != title)
        )

        dismiss()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        val initialTitle = initialTitle ?: return
        val editedTitle = titleState.text.toString()
        if (editedTitle != initialTitle) {
            outState.putString(EDITED_TITLE, editedTitle.take(MAX_SAVED_TITLE_LENGTH))
        }
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View? {
        dialog?.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        return super.onCreateView(inflater, container, savedInstanceState)
    }

    override fun onStart() {
        super.onStart()
        // AlertDialog blocks the keyboard when its view has no text editor when created, which a ComposeView only
        // reports while one of its text fields is focused.
        dialog?.window?.clearFlags(WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM)
    }

    companion object {
        const val FRAGMENT_TAG = "add-to-homescreen-prompt-dialog"
        private const val TAB_ID = "tab_id"
        private const val EDITED_TITLE = "edited_title"

        /** The platform's length cap on single line text fields, which the title shown in the dialog keeps. */
        internal const val MAX_TITLE_LENGTH = 5000
        @VisibleForTesting internal const val MAX_SAVED_TITLE_LENGTH = 500
        private const val BLOCKING_ENABLED = "blocking_enabled"
        private const val REQUEST_DESKTOP = "request_desktop"

        /**
         * Creates a new instance of [AddToHomescreenDialogFragment].
         *
         * @param tabId The ID of the tab whose URL and title should be added to the homescreen.
         * @param blockingEnabled Whether content blocking is enabled for this site.
         * @param requestDesktop Whether the desktop version of the site should be requested.
         * @return A new instance of [AddToHomescreenDialogFragment].
         */
        fun newInstance(
            tabId: String,
            blockingEnabled: Boolean,
            requestDesktop: Boolean,
        ): AddToHomescreenDialogFragment {
            val frag = AddToHomescreenDialogFragment()
            val args = Bundle()
            args.putString(TAB_ID, tabId)
            args.putBoolean(BLOCKING_ENABLED, blockingEnabled)
            args.putBoolean(REQUEST_DESKTOP, requestDesktop)
            frag.arguments = args
            return frag
        }
    }
}

/**
 * Reports the minimum width offered unless the width is fixed. The dialog window is first measured against the whole
 * screen width and only falls back to its minimum width (95% of the screen) when its content is narrower, as the legacy
 * layout was, so content filling the width must not claim it on that first pass.
 */
private fun Modifier.minWidthUnlessFixed() = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    val width = if (constraints.hasFixedWidth) placeable.width else constraints.minWidth
    layout(width, placeable.height) { placeable.place(0, 0) }
}
