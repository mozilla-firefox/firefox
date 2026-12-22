/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.samples.googledataimport

import android.os.Bundle
import android.view.LayoutInflater
import android.view.ViewGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.fragment.app.Fragment
import androidx.fragment.compose.content
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import mozilla.components.browser.state.helper.Target
import mozilla.components.compose.base.button.IconButton
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.compose.engine.WebContent
import mozilla.components.feature.google.data.import.bookmarks.BookmarkImportFeature
import mozilla.components.feature.google.data.import.bookmarks.store.BookmarkImportMiddleware
import mozilla.components.feature.google.data.import.bookmarks.store.BookmarkImportState
import mozilla.components.feature.google.data.import.bookmarks.store.BookmarkImportStore
import mozilla.components.feature.google.data.import.bookmarks.store.bookmarkImportReducer
import mozilla.components.support.webextensions.WebExtensionSupport
import mozilla.components.ui.icons.R as iconsR

/** Opens the Google Takeout page in a web view. */
class ImportFromGoogleFragment : Fragment() {
    private val components by lazy { (requireActivity().application as SampleApplication).components }
    private lateinit var bookmarkImportStore: BookmarkImportStore
    private lateinit var bookmarkImportFeature: BookmarkImportFeature

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // installing and uninstalling an extensions via a BuiltInWebExtensionController are using different lists of
        // extensions, so that, without this support call, installing works but uninstalling does not. It won't be a
        // problem in Fenix (but that behavior has some smell to it)
        WebExtensionSupport.initialize(components.engine, components.store)

        bookmarkImportStore =
            BookmarkImportStore(
                initialState = BookmarkImportState(),
                reducer = ::bookmarkImportReducer,
                middleware =
                    listOf(
                        BookmarkImportMiddleware(
                            engine = components.engine,
                            browserStore = components.store,
                        )
                    ),
            )

        bookmarkImportFeature =
            BookmarkImportFeature(
                engine = components.engine,
                store = components.store,
                bookmarkImportStore = bookmarkImportStore,
            )

        lifecycle.addObserver(bookmarkImportFeature)
    }

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ) = content {
        val tabId = bookmarkImportStore.stateFlow.collectAsStateWithLifecycle().value.tabId

        AcornTheme {
            Scaffold(
                topBar = {
                    TopAppBar(
                        title = { Text(text = "Import bookmarks") },
                        navigationIcon = {
                            IconButton(
                                onClick = { requireActivity().onBackPressedDispatcher.onBackPressed() },
                                contentDescription = null,
                            ) {
                                Icon(
                                    painter = painterResource(iconsR.drawable.mozac_ic_cross_24),
                                    contentDescription = null,
                                )
                            }
                        },
                    )
                }
            ) { paddingValues ->
                if (tabId == null) return@Scaffold

                Box(modifier = Modifier.padding(paddingValues)) {
                    WebContent(components.engine, components.store, Target.CustomTab(tabId))
                }
            }
        }
    }
}
