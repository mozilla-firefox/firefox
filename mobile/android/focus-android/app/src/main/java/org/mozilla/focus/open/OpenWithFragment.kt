/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.open

import android.app.Dialog
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Bundle
import android.view.ContextThemeWrapper
import android.view.View
import android.view.ViewGroup
import androidx.annotation.LayoutRes
import androidx.appcompat.app.AppCompatDialogFragment
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.unit.Density
import androidx.core.graphics.drawable.toBitmap
import androidx.core.net.toUri
import androidx.fragment.app.commit
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import mozilla.components.browser.state.selector.findTabOrCustomTab
import mozilla.components.support.ktx.android.content.doesDeviceHaveHinge
import mozilla.components.support.ktx.android.content.pixelSizeFor
import mozilla.components.support.utils.ext.getParcelableArrayCompat
import mozilla.components.support.utils.ext.getParcelableCompat
import org.mozilla.focus.GleanMetrics.OpenWith.ListItemTappedExtra
import org.mozilla.focus.GleanMetrics.OpenWith.listItemTapped
import org.mozilla.focus.R
import org.mozilla.focus.activity.FirefoxInstallationHelper
import org.mozilla.focus.ext.components
import org.mozilla.focus.ext.isTablet
import org.mozilla.focus.ui.theme.FocusTheme

/** [AppCompatDialogFragment] used to display open in app options. */
class OpenWithFragment : AppCompatDialogFragment() {
    override fun onPause() {
        requireActivity().supportFragmentManager.commit(allowStateLoss = true) {
            remove(this@OpenWithFragment)
        }
        super.onPause()
    }

    override fun onCreateDialog(savedInstanceState: Bundle?): Dialog {
        val wrapper = ContextThemeWrapper(context, android.R.style.Theme_Material_Light)
        val state = buildUiState(wrapper)
        val view =
            ComposeView(wrapper).apply {
                setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
                setContent {
                    FocusTheme {
                        OpenWithContent(
                            state = state,
                            onAppClick = ::onAppSelected,
                            onInstallFirefoxClick = { FirefoxInstallationHelper.open(context) },
                        )
                    }
                }
            }
        val dialog: Dialog = CustomWidthBottomSheetDialog(wrapper)
        dialog.setContentView(view)
        return dialog
    }

    private fun buildUiState(context: Context): OpenWithUiState {
        val infoArray =
            requireArguments().getParcelableArrayCompat(ARGUMENT_KEY_APPS, ActivityInfo::class.java)
                ?: return OpenWithUiState(apps = emptyList(), store = null)
        val iconSize = with(Density(context)) { OpenWithIconSize.roundToPx() }
        val toApp = { info: ActivityInfo ->
            OpenWithApp(
                packageName = info.packageName,
                activityName = info.name,
                label = info.loadLabel(context.packageManager).toString(),
                icon = info.loadIcon(context.packageManager).toBitmap(iconSize, iconSize).asImageBitmap(),
            )
        }
        return OpenWithUiState(
            apps = infoArray.map(toApp).sortedWith { app1, app2 -> app1.label.compareTo(app2.label) },
            store = requireArguments().getParcelableCompat(ARGUMENT_STORE, ActivityInfo::class.java)?.let(toApp),
        )
    }

    internal class CustomWidthBottomSheetDialog(context: Context) : BottomSheetDialog(context) {
        private var contentView: View? = null

        override fun onCreate(savedInstanceState: Bundle?) {
            super.onCreate(savedInstanceState)

            // The support library makes the bottomsheet full width on all devices (and then uses a 16:9
            // keyline). On tablets, the system bottom sheets use a narrower width - lets do that too:
            if (context.isTablet()) {
                val width = context.pixelSizeFor(R.dimen.tablet_bottom_sheet_width)
                val window = window
                window?.setLayout(width, ViewGroup.LayoutParams.MATCH_PARENT)
            }
        }

        override fun setContentView(view: View) {
            super.setContentView(view)
            contentView = view
        }

        override fun setContentView(@LayoutRes layoutResID: Int) {
            throw IllegalStateException("CustomWidthBottomSheetDialog only supports setContentView(View)")
        }

        override fun setContentView(view: View, params: ViewGroup.LayoutParams?) {
            throw IllegalStateException("CustomWidthBottomSheetDialog only supports setContentView(View)")
        }

        override fun show() {
            if (context.isTablet() && !context.doesDeviceHaveHinge()) {
                val peekHeight = context.pixelSizeFor(R.dimen.tablet_bottom_sheet_peekheight)
                val bsBehaviour = BottomSheetBehavior.from(contentView!!.parent as View)
                bsBehaviour.peekHeight = peekHeight
            }
            super.show()
        }
    }

    private fun onAppSelected(app: OpenWithApp) {
        val url =
            requireArguments().getString(ARGUMENT_TAB_ID)?.let {
                requireContext().components.store.state.findTabOrCustomTab(it)?.content?.url
            }
        if (url == null) {
            dismiss()
            return
        }

        val intent = Intent(Intent.ACTION_VIEW, url.toUri())
        intent.setClassName(app.packageName, app.activityName)
        startActivity(intent)

        listItemTapped.record(ListItemTappedExtra(app.packageName.contains("mozilla")))

        dismiss()
    }

    companion object {
        const val FRAGMENT_TAG = "open_with"
        private const val ARGUMENT_KEY_APPS = "apps"
        private const val ARGUMENT_TAB_ID = "tab_id"
        private const val ARGUMENT_STORE = "store"

        /** Creates a new instance of [AppCompatDialogFragment]. */
        fun newInstance(
            apps: Array<ActivityInfo?>?,
            tabId: String,
            store: ActivityInfo?,
        ): OpenWithFragment {
            val arguments = Bundle()
            arguments.putParcelableArray(ARGUMENT_KEY_APPS, apps)
            arguments.putString(ARGUMENT_TAB_ID, tabId)
            arguments.putParcelable(ARGUMENT_STORE, store)
            val fragment = OpenWithFragment()
            fragment.arguments = arguments
            return fragment
        }
    }
}
