/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.tabhistory

import android.app.Dialog
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.updatePadding
import androidx.fragment.compose.content
import androidx.navigation.fragment.findNavController
import com.google.android.material.R as materialR
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.google.android.material.bottomsheet.BottomSheetDialogFragment
import mozilla.components.browser.state.action.EngineAction
import mozilla.components.browser.state.selector.findCustomTabOrSelectedTab
import mozilla.components.browser.state.state.content.HistoryState
import mozilla.components.lib.state.ext.observeAsComposableState
import org.mozilla.fenix.R
import org.mozilla.fenix.ext.requireComponents
import org.mozilla.fenix.tabhistory.ui.TabHistory
import org.mozilla.fenix.theme.FirefoxTheme

class TabHistoryDialogFragment : BottomSheetDialogFragment() {

    var customTabSessionId: String? = null

    override fun onCreateDialog(savedInstanceState: Bundle?): Dialog {
        return (super.onCreateDialog(savedInstanceState) as BottomSheetDialog).apply {
            behavior.state = BottomSheetBehavior.STATE_EXPANDED
            setOnShowListener {
                val bottomSheet = findViewById<View?>(materialR.id.design_bottom_sheet) ?: return@setOnShowListener
                bottomSheet.setBackgroundResource(R.drawable.bottom_sheet_with_top_rounded_corners)
                ViewCompat.setOnApplyWindowInsetsListener(bottomSheet) { view, insets ->
                    val systemBarInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars())
                    view.updatePadding(bottom = systemBarInsets.bottom)
                    behavior.maxHeight = view.resources.displayMetrics.heightPixels - systemBarInsets.top
                    insets
                }
                ViewCompat.requestApplyInsets(bottomSheet)
            }
        }
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): View {
        customTabSessionId = requireArguments().getString(EXTRA_SESSION_ID)

        val store = requireComponents.core.store
        val controller =
            DefaultTabHistoryController(
                navController = findNavController(),
                goToHistoryIndexUseCase = requireComponents.useCases.sessionUseCases.goToHistoryIndex,
                customTabId = customTabSessionId,
            )
        val interactor = DefaultTabHistoryInteractor(controller)

        // flush the session state for showing the most recent the engine session state of the selected tab.
        store.state.selectedTabId?.let {
            store.dispatch(EngineAction.FlushEngineSessionStateAction(it))
        }

        // flush the session state for showing the most recent the engine session state of the custom tab.
        customTabSessionId?.let {
            store.dispatch(EngineAction.FlushEngineSessionStateAction(it))
        }

        return content {
            FirefoxTheme {
                val historyState =
                    store
                        .observeAsComposableState {
                            it.findCustomTabOrSelectedTab(customTabSessionId)?.content?.history
                        }
                        .value ?: HistoryState()
                TabHistory(
                    items = historyState.toTabHistoryItems(),
                    interactor = interactor,
                    onRequestDismiss = ::dismiss,
                )
            }
        }
    }

    companion object {
        const val EXTRA_SESSION_ID = "activeSessionId"
        val NAME: String =
            TabHistoryDialogFragment::class.java.canonicalName?.substringAfterLast('.')
                ?: TabHistoryDialogFragment::class.java.simpleName
    }
}
