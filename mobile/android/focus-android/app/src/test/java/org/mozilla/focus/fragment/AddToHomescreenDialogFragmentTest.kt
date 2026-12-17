/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.os.Bundle
import android.os.Looper
import android.os.Parcel
import android.widget.EditText
import androidx.appcompat.app.AppCompatActivity
import kotlin.test.assertNotNull
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.state.TabSessionState
import mozilla.components.browser.state.state.createTab
import mozilla.components.support.base.log.Log
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.R
import org.mozilla.focus.TestFocusApplication
import org.mozilla.focus.ext.components
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = TestFocusApplication::class)
class AddToHomescreenDialogFragmentTest {
    private val originalLogLevel = Log.logLevel

    @Before
    fun setUp() {
        // BrowserIcons logs the icon URL at debug level, which would print the very long test URL.
        Log.logLevel = Log.Priority.INFO
    }

    @After
    fun tearDown() {
        Log.logLevel = originalLogLevel
    }

    @Test
    fun `GIVEN a tab with a very long URL and title WHEN the dialog is shown and the activity state is saved THEN the saved state stays small`() {
        val longText = "a".repeat(LONG_TEXT_LENGTH)
        val tab = addTab(url = "https://example.com/?q=$longText", title = longText)
        val controller = createActivity()
        showDialog(controller, tab.id)

        val outState = Bundle()
        controller.saveInstanceState(outState)

        val parcel = Parcel.obtain()
        try {
            outState.writeToParcel(parcel, 0)
            assertTrue(
                "Saved state is ${parcel.dataSize()} bytes",
                parcel.dataSize() < MAX_SAVED_STATE_SIZE,
            )
        } finally {
            parcel.recycle()
        }
    }

    @Test
    fun `GIVEN the user edited the title WHEN the activity is recreated THEN the edited title is restored`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        titleField(showDialog(controller, tab.id)).setText("My shortcut")

        controller.recreate()

        assertEquals("My shortcut", titleField(findDialog(controller)).text.toString())
    }

    @Test
    fun `GIVEN the user did not edit a long title WHEN the activity is recreated THEN the title is not capped to the saved title length`() {
        val tab = addTab(title = "a".repeat(LONG_TEXT_LENGTH))
        val controller = createActivity()
        val shownTitle = titleField(showDialog(controller, tab.id)).text.toString()

        controller.recreate()

        val restoredTitle = titleField(findDialog(controller)).text.toString()
        assertTrue(restoredTitle.length > AddToHomescreenDialogFragment.MAX_SAVED_TITLE_LENGTH)
        assertEquals(shownTitle, restoredTitle)
    }

    @Test
    fun `GIVEN the user edited the title to a very long text WHEN the activity is recreated THEN a capped edited title is restored`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        titleField(showDialog(controller, tab.id)).setText("b".repeat(LONG_TEXT_LENGTH))

        controller.recreate()

        assertEquals(
            "b".repeat(AddToHomescreenDialogFragment.MAX_SAVED_TITLE_LENGTH),
            titleField(findDialog(controller)).text.toString(),
        )
    }

    @Test
    fun `GIVEN the tab does not exist WHEN the dialog fragment is shown THEN no dialog is created and the fragment is removed`() {
        val controller = createActivity()
        val fragmentManager = controller.get().supportFragmentManager
        val fragment =
            AddToHomescreenDialogFragment.newInstance(
                tabId = "missing-tab",
                blockingEnabled = true,
                requestDesktop = false,
            )

        fragment.show(fragmentManager, AddToHomescreenDialogFragment.FRAGMENT_TAG)
        fragmentManager.executePendingTransactions()
        shadowOf(Looper.getMainLooper()).idle()

        assertNull(fragment.dialog)
        assertNull(fragmentManager.findFragmentByTag(AddToHomescreenDialogFragment.FRAGMENT_TAG))
    }

    private fun addTab(url: String = "https://example.com", title: String): TabSessionState {
        val tab = createTab(url = url, title = title, private = true)
        testContext.components.store.dispatch(TabListAction.AddTabAction(tab, select = true))
        return tab
    }

    private fun createActivity(): ActivityController<ThemedActivity> =
        Robolectric.buildActivity(ThemedActivity::class.java).setup()

    private fun showDialog(
        controller: ActivityController<ThemedActivity>,
        tabId: String,
    ): AddToHomescreenDialogFragment {
        val fragmentManager = controller.get().supportFragmentManager
        AddToHomescreenDialogFragment.newInstance(
                tabId = tabId,
                blockingEnabled = true,
                requestDesktop = false,
            )
            .show(fragmentManager, AddToHomescreenDialogFragment.FRAGMENT_TAG)
        fragmentManager.executePendingTransactions()
        return findDialog(controller)
    }

    private fun findDialog(controller: ActivityController<ThemedActivity>): AddToHomescreenDialogFragment {
        shadowOf(Looper.getMainLooper()).idle()
        val fragment =
            controller.get().supportFragmentManager.findFragmentByTag(AddToHomescreenDialogFragment.FRAGMENT_TAG)
                as AddToHomescreenDialogFragment
        assertNotNull(fragment.dialog)
        return fragment
    }

    private fun titleField(fragment: AddToHomescreenDialogFragment): EditText =
        fragment.requireDialog().findViewById(R.id.edit_title)

    /** Activity that applies the app theme itself, so that it is also applied after a recreation. */
    class ThemedActivity : AppCompatActivity() {
        override fun onCreate(savedInstanceState: Bundle?) {
            setTheme(R.style.AppTheme)
            super.onCreate(savedInstanceState)
        }
    }

    private companion object {
        const val LONG_TEXT_LENGTH = 600_000
        const val MAX_SAVED_STATE_SIZE = 100_000
    }
}
