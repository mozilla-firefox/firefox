/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import androidx.annotation.VisibleForTesting
import androidx.appcompat.app.AlertDialog
import androidx.constraintlayout.widget.ConstraintLayout
import androidx.core.view.isVisible
import androidx.fragment.app.DialogFragment
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import mozilla.components.browser.icons.IconRequest
import mozilla.components.browser.state.selector.findTabOrCustomTab
import mozilla.components.browser.state.state.SessionState
import mozilla.components.ui.icons.R as iconsR
import mozilla.telemetry.glean.private.NoExtras
import org.mozilla.focus.GleanMetrics.AddToHomeScreen
import org.mozilla.focus.R
import org.mozilla.focus.ext.components
import org.mozilla.focus.ext.titleOrDomain
import org.mozilla.focus.shortcut.HomeScreen
import org.mozilla.focus.shortcut.IconGenerator

/** Fragment displaying a dialog where a user can change the title for a homescreen shortcut */
class AddToHomescreenDialogFragment : DialogFragment() {

    private var tab: SessionState? = null
    private var initialTitle: String? = null
    private var editableTitle: EditText? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tab =
            requireArguments().getString(TAB_ID)?.let {
                requireContext().components.store.state.findTabOrCustomTab(it)
            }
        if (tab == null) {
            // Don't create a dialog window that would briefly show before the removal is executed.
            showsDialog = false
            dismissAllowingStateLoss()
        }
    }

    override fun onCreateDialog(bundle: Bundle?): AlertDialog {
        val tab = checkNotNull(tab) { "onCreateDialog is only called when the tab exists" }
        AddToHomeScreen.dialogDisplayed.record(NoExtras())
        val url = tab.content.url
        val title = tab.content.titleOrDomain
        val blockingEnabled = requireArguments().getBoolean(BLOCKING_ENABLED)
        val requestDesktop = requireArguments().getBoolean(REQUEST_DESKTOP)

        val builder = MaterialAlertDialogBuilder(requireActivity(), R.style.DialogStyle)
        builder.setCancelable(true)
        val inflater = requireActivity().layoutInflater
        val dialogView = inflater.inflate(R.layout.dialog_add_to_homescreen2, null)
        builder.setView(dialogView)

        val iconView = dialogView.findViewById<ImageView>(R.id.homescreen_icon)
        requireContext()
            .components
            .icons
            .loadIntoView(
                iconView,
                IconRequest(url, isPrivate = true),
            )

        val blockIcon = dialogView.findViewById<ImageView>(R.id.homescreen_dialog_block_icon)
        blockIcon.setImageResource(iconsR.drawable.mozac_ic_shield_slash_24)
        val warning = dialogView.findViewById<ConstraintLayout>(R.id.homescreen_dialog_warning_layout)
        warning.isVisible = !blockingEnabled

        val editableTitle = dialogView.findViewById<EditText>(R.id.edit_title)
        // The title can be arbitrarily long, so only a capped edited title is saved, in onSaveInstanceState.
        editableTitle.isSaveEnabled = false
        this.editableTitle = editableTitle

        title
            .takeIf { it.isNotEmpty() }
            ?.let {
                editableTitle.setText(it)
            }
        // Read the title back, since the platform caps the length of single line text fields.
        initialTitle = editableTitle.text.toString()
        bundle?.getString(EDITED_TITLE)?.let { editableTitle.setText(it) }

        setButtons(dialogView, editableTitle, url, blockingEnabled, requestDesktop, initialTitle)

        return builder.create()
    }

    private fun setButtons(
        parentView: View,
        editableTitle: EditText,
        iconUrl: String,
        blockingEnabled: Boolean,
        requestDesktop: Boolean,
        initialTitle: String?,
    ) {
        val addToHomescreenDialogCancelButton = parentView.findViewById<Button>(R.id.addtohomescreen_dialog_cancel)
        val addToHomescreenDialogConfirmButton = parentView.findViewById<Button>(R.id.addtohomescreen_dialog_add)

        addToHomescreenDialogCancelButton.setOnClickListener {
            AddToHomeScreen.cancelButtonTapped.record(NoExtras())

            dismiss()
        }

        addToHomescreenDialogConfirmButton.setOnClickListener {
            HomeScreen.installShortCut(
                requireContext(),
                IconGenerator.generateLauncherIcon(requireContext(), iconUrl),
                iconUrl,
                editableTitle.text.toString().trim(),
                blockingEnabled,
                requestDesktop,
            )

            val hasEditedTitle = initialTitle != editableTitle.text.toString().trim()
            AddToHomeScreen.addButtonTapped.record(
                AddToHomeScreen.AddButtonTappedExtra(hasEditedTitle = hasEditedTitle)
            )

            dismiss()
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        val editedTitle = editableTitle?.text?.toString()
        if (editedTitle != null && editedTitle != initialTitle) {
            outState.putString(EDITED_TITLE, editedTitle.take(MAX_SAVED_TITLE_LENGTH))
        }
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View? {
        dialog?.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        return super.onCreateView(inflater, container, savedInstanceState)
    }

    companion object {
        const val FRAGMENT_TAG = "add-to-homescreen-prompt-dialog"
        private const val TAB_ID = "tab_id"
        private const val EDITED_TITLE = "edited_title"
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
