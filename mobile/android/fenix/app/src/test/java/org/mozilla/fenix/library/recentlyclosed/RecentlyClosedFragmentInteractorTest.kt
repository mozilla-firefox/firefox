/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.library.recentlyclosed

import io.mockk.mockk
import io.mockk.verify
import mozilla.components.browser.state.state.recover.TabState
import org.junit.Before
import org.junit.Test
import org.mozilla.fenix.browser.browsingmode.BrowsingMode

class RecentlyClosedFragmentInteractorTest {

    lateinit var interactor: RecentlyClosedFragmentInteractor
    private val defaultRecentlyClosedController: DefaultRecentlyClosedController = mockk(relaxed = true)

    @Before
    fun setup() {
        interactor = RecentlyClosedFragmentInteractor(recentlyClosedController = defaultRecentlyClosedController)
    }

    @Test
    fun onDelete() {
        val tab = TabState(id = "tab-id", title = "Mozilla", url = "mozilla.org", lastAccess = 1L)
        interactor.onDelete(tab)

        verify {
            defaultRecentlyClosedController.handleDelete(tab)
        }
    }

    @Test
    fun onNavigateToHistory() {
        interactor.onNavigateToHistory()

        verify {
            defaultRecentlyClosedController.handleNavigateToHistory()
        }
    }

    @Test
    fun onNavigateUp() {
        interactor.onNavigateUp()

        verify { defaultRecentlyClosedController.handleNavigateUp() }
    }

    @Test
    fun onClose() {
        interactor.onClose()

        verify { defaultRecentlyClosedController.handleClose() }
    }

    @Test
    fun onShareTabs() {
        val tabs = setOf(TabState(id = "tab-id", title = "Mozilla", url = "mozilla.org", lastAccess = 1L))
        interactor.onShareTabs(tabs)

        verify { defaultRecentlyClosedController.handleShare(tabs) }
    }

    @Test
    fun onOpenTabs() {
        val tabs = setOf(TabState(id = "tab-id", title = "Mozilla", url = "mozilla.org", lastAccess = 1L))
        interactor.onOpenTabs(tabs, BrowsingMode.Private)

        verify { defaultRecentlyClosedController.handleOpen(tabs, BrowsingMode.Private) }
    }

    @Test
    fun onDeleteTabs() {
        val tabs = setOf(TabState(id = "tab-id", title = "Mozilla", url = "mozilla.org", lastAccess = 1L))
        interactor.onDeleteTabs(tabs)

        verify { defaultRecentlyClosedController.handleDelete(tabs) }
    }

    @Test
    fun onOpen() {
        val tab = TabState(id = "tab-id", title = "Mozilla", url = "mozilla.org", lastAccess = 1L)
        interactor.open(tab)

        verify {
            defaultRecentlyClosedController.handleRestore(tab)
        }
    }
}
