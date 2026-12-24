/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.focus.fragment

import android.content.pm.ShortcutManager
import android.os.Bundle
import android.os.Looper
import android.os.Parcel
import android.view.WindowManager
import androidx.appcompat.app.AppCompatActivity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.text.TextRange
import kotlin.test.assertNotNull
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.state.TabSessionState
import mozilla.components.browser.state.state.createTab
import mozilla.components.support.base.log.Log
import mozilla.components.support.test.robolectric.testContext
import mozilla.telemetry.glean.testing.GleanTestRule
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.focus.GleanMetrics.AddToHomeScreen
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
    @get:Rule val composeTestRule = createEmptyComposeRule()

    @get:Rule val gleanTestRule = GleanTestRule(testContext)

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
        showDialog(controller, tab.id)
        editTitle("My shortcut")

        recreate(controller)

        assertEquals("My shortcut", shownTitle())
    }

    @Test
    fun `GIVEN the user did not edit a long title WHEN the activity is recreated THEN the title is not capped to the saved title length`() {
        val tab = addTab(title = "a".repeat(LONG_TEXT_LENGTH))
        val controller = createActivity()
        showDialog(controller, tab.id)
        val shownTitle = shownTitle()

        recreate(controller)

        val restoredTitle = shownTitle()
        assertTrue(restoredTitle.length > AddToHomescreenDialogFragment.MAX_SAVED_TITLE_LENGTH)
        assertEquals(shownTitle, restoredTitle)
    }

    @Test
    fun `GIVEN a very long title WHEN the dialog is shown THEN the shown title is capped to the maximum title length`() {
        val tab = addTab(title = "a".repeat(LONG_TEXT_LENGTH))
        val controller = createActivity()
        showDialog(controller, tab.id)

        assertEquals("a".repeat(AddToHomescreenDialogFragment.MAX_TITLE_LENGTH), shownTitle())
    }

    @Test
    fun `GIVEN the user edited the title to a very long text WHEN the activity is recreated THEN a capped edited title is restored`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id)
        editTitle("b".repeat(AddToHomescreenDialogFragment.MAX_TITLE_LENGTH))

        recreate(controller)

        assertEquals("b".repeat(AddToHomescreenDialogFragment.MAX_SAVED_TITLE_LENGTH), shownTitle())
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

    @Test
    fun `WHEN the dialog is shown THEN it is recorded and the cursor is at the start of the title`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id)

        assertEquals(1, AddToHomeScreen.dialogDisplayed.testGetValue()?.size)
        val selection =
            composeTestRule
                .onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD)
                .fetchSemanticsNode()
                .config
                .getOrNull(SemanticsProperties.TextSelectionRange)
        assertEquals(TextRange(0).toString(), selection?.toString())
    }

    @Test
    fun `WHEN the dialog is shown THEN its window lets the keyboard open`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        val fragment = showDialog(controller, tab.id)

        val flags = checkNotNull(fragment.requireDialog().window).attributes.flags
        assertEquals(0, flags and WindowManager.LayoutParams.FLAG_ALT_FOCUSABLE_IM)
    }

    @Test
    fun `GIVEN blocking is disabled WHEN the dialog is shown THEN the tracking protection warning is displayed`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id, blockingEnabled = false)

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.WARNING).assertIsDisplayed()
    }

    @Test
    fun `GIVEN blocking is enabled WHEN the dialog is shown THEN the tracking protection warning is not displayed`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id, blockingEnabled = true)

        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.WARNING).assertDoesNotExist()
    }

    @Test
    fun `GIVEN the title is not edited WHEN add is clicked THEN the shortcut is pinned with the title, recorded as not edited and the dialog is dismissed`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id)

        clickAndIdle(AddToHomescreenDialogTestTags.ADD)

        assertEquals(listOf("Example"), pinnedShortcutLabels())
        assertAddRecorded(hasEditedTitle = false)
        assertNull(AddToHomeScreen.cancelButtonTapped.testGetValue())
        assertDialogDismissed(controller)
    }

    @Test
    fun `GIVEN the title is edited WHEN add is clicked THEN the shortcut is pinned with the trimmed title and recorded as edited`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id)
        editTitle("  My shortcut  ")

        clickAndIdle(AddToHomescreenDialogTestTags.ADD)

        assertEquals(listOf("My shortcut"), pinnedShortcutLabels())
        assertAddRecorded(hasEditedTitle = true)
        assertDialogDismissed(controller)
    }

    @Test
    fun `GIVEN only spaces are added around the title WHEN add is clicked THEN the title is recorded as not edited`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id)
        editTitle(" Example ")

        clickAndIdle(AddToHomescreenDialogTestTags.ADD)

        assertEquals(listOf("Example"), pinnedShortcutLabels())
        assertAddRecorded(hasEditedTitle = false)
    }

    @Test
    fun `WHEN cancel is clicked THEN it is recorded, no shortcut is pinned and the dialog is dismissed`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        showDialog(controller, tab.id)

        clickAndIdle(AddToHomescreenDialogTestTags.CANCEL)

        assertEquals(1, AddToHomeScreen.cancelButtonTapped.testGetValue()?.size)
        assertNull(AddToHomeScreen.addButtonTapped.testGetValue())
        assertTrue(pinnedShortcutLabels().isEmpty())
        assertDialogDismissed(controller)
    }

    @Test
    fun `WHEN the dialog is cancelled by a back press or an outside tap THEN no button tap is recorded`() {
        val tab = addTab(title = "Example")
        val controller = createActivity()
        val fragment = showDialog(controller, tab.id)

        fragment.requireDialog().cancel()
        shadowOf(Looper.getMainLooper()).idle()

        assertNull(AddToHomeScreen.cancelButtonTapped.testGetValue())
        assertNull(AddToHomeScreen.addButtonTapped.testGetValue())
        assertTrue(pinnedShortcutLabels().isEmpty())
        assertDialogDismissed(controller)
    }

    private fun clickAndIdle(tag: String) {
        composeTestRule.onNodeWithTag(tag).performClick()
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun assertAddRecorded(hasEditedTitle: Boolean) {
        val events = AddToHomeScreen.addButtonTapped.testGetValue()
        assertEquals(1, events?.size)
        assertEquals(hasEditedTitle.toString(), events?.single()?.extra?.get("has_edited_title"))
    }

    private fun assertDialogDismissed(controller: ActivityController<ThemedActivity>) {
        assertNull(
            controller.get().supportFragmentManager.findFragmentByTag(AddToHomescreenDialogFragment.FRAGMENT_TAG)
        )
    }

    private fun pinnedShortcutLabels(): List<String> =
        testContext.getSystemService(ShortcutManager::class.java).pinnedShortcuts.map { it.shortLabel.toString() }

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
        blockingEnabled: Boolean = true,
    ): AddToHomescreenDialogFragment {
        val fragmentManager = controller.get().supportFragmentManager
        AddToHomescreenDialogFragment.newInstance(
                tabId = tabId,
                blockingEnabled = blockingEnabled,
                requestDesktop = false,
            )
            .show(fragmentManager, AddToHomescreenDialogFragment.FRAGMENT_TAG)
        fragmentManager.executePendingTransactions()
        return assertDialogShown(controller)
    }

    private fun recreate(controller: ActivityController<ThemedActivity>) {
        controller.recreate()
        assertDialogShown(controller)
    }

    private fun assertDialogShown(controller: ActivityController<ThemedActivity>): AddToHomescreenDialogFragment {
        shadowOf(Looper.getMainLooper()).idle()
        val fragment =
            controller.get().supportFragmentManager.findFragmentByTag(AddToHomescreenDialogFragment.FRAGMENT_TAG)
                as AddToHomescreenDialogFragment
        assertNotNull(fragment.dialog)
        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD).assertIsDisplayed()
        return fragment
    }

    private fun editTitle(title: String) {
        composeTestRule.onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD).performTextReplacement(title)
    }

    private fun shownTitle(): String =
        composeTestRule
            .onNodeWithTag(AddToHomescreenDialogTestTags.TITLE_FIELD)
            .fetchSemanticsNode()
            .config
            .getOrNull(SemanticsProperties.EditableText)
            ?.text
            .orEmpty()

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
