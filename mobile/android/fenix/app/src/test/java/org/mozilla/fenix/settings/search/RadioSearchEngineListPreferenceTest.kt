/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.search

import android.graphics.Bitmap
import android.os.Looper
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.RadioButton
import android.widget.RadioGroup
import androidx.activity.ComponentActivity
import androidx.core.view.children
import androidx.preference.PreferenceViewHolder
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlin.test.assertNotNull
import mozilla.components.browser.state.action.SearchAction
import mozilla.components.browser.state.search.SearchEngine
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.SearchState
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.feature.search.SearchUseCases
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.ext.components
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class RadioSearchEngineListPreferenceTest {

    private val context = testContext
    private val components
        get() = context.components

    private val searchUseCases: SearchUseCases = mockk(relaxed = true)

    private val google = engine("google", SearchEngine.Type.BUNDLED)
    private val bing = engine("bing", SearchEngine.Type.BUNDLED)
    private val customOne = engine("custom-one", SearchEngine.Type.CUSTOM)
    private val customTwo = engine("custom-two", SearchEngine.Type.CUSTOM)
    private val customThree = engine("custom-three", SearchEngine.Type.CUSTOM)

    private lateinit var store: BrowserStore

    @Before
    fun setUp() {
        InstrumentationRegistry.getInstrumentation().setInTouchMode(false)
        every { components.useCases.searchUseCases } returns searchUseCases
        every { components.appStore } returns AppStore()
        every { components.settings.shouldUseOledTheme } returns false
    }

    @Test
    fun `GIVEN the default list WHEN an engine is selected THEN its row keeps focus and no row is recreated`() {
        val group = bind(isPrivate = false, SearchState(regionSearchEngines = listOf(google, bing)))
        val rowsBefore = group.children.toList()
        every { searchUseCases.selectSearchEngine(any()) } answers
            {
                store.dispatch(SearchAction.SelectSearchEngineAction(firstArg<SearchEngine>().id, null))
            }
        rowFor(group, bing.id).requestFocus()

        rowFor(group, bing.id).performClick()
        settle()

        assertEquals(rowsBefore, group.children.toList())
        assertSame(rowFor(group, bing.id), group.focusedChild)
        assertTrue(radioFor(group, bing.id).isChecked)
        assertFalse(radioFor(group, google.id).isChecked)
    }

    @Test
    fun `GIVEN the private list WHEN an engine is selected THEN its row keeps focus and no row is recreated`() {
        val group = bind(isPrivate = true, SearchState(regionSearchEngines = listOf(google, bing)))
        val rowsBefore = group.children.toList()
        every { searchUseCases.selectPrivateSearchEngine(any()) } answers
            {
                store.dispatch(SearchAction.SelectPrivateSearchEngineAction(firstArg<SearchEngine>().id, null))
            }
        assertTrue(radioFor(group, USE_DEFAULT_TAG).isChecked)
        rowFor(group, bing.id).requestFocus()

        rowFor(group, bing.id).performClick()
        settle()

        assertEquals(rowsBefore, group.children.toList())
        assertSame(rowFor(group, bing.id), group.focusedChild)
        assertTrue(radioFor(group, bing.id).isChecked)
        assertFalse(radioFor(group, USE_DEFAULT_TAG).isChecked)
    }

    @Test
    fun `GIVEN the private list WHEN use default is chosen THEN the focused row stays and the selection moves to it`() {
        val group =
            bind(
                isPrivate = true,
                SearchState(
                    regionSearchEngines = listOf(google, bing),
                    userSelectedPrivateSearchEngineId = bing.id,
                ),
            )
        val rowsBefore = group.children.toList()
        every { searchUseCases.clearPrivateSearchEngine() } answers
            {
                store.dispatch(SearchAction.ClearPrivateSearchEngineAction)
            }
        rowFor(group, USE_DEFAULT_TAG).requestFocus()

        rowFor(group, USE_DEFAULT_TAG).performClick()
        settle()

        assertEquals(rowsBefore, group.children.toList())
        assertSame(rowFor(group, USE_DEFAULT_TAG), group.focusedChild)
        assertTrue(radioFor(group, USE_DEFAULT_TAG).isChecked)
        assertFalse(radioFor(group, bing.id).isChecked)
    }

    @Test
    fun `GIVEN a focused custom engine WHEN it is deleted THEN focus moves to the row that takes its place`() {
        val group =
            bind(
                isPrivate = false,
                SearchState(
                    regionSearchEngines = listOf(google),
                    customSearchEngines = listOf(customOne, customTwo, customThree),
                ),
            )
        rowFor(group, customTwo.id).requestFocus()

        store.dispatch(SearchAction.RemoveCustomSearchEngineAction(customTwo.id))
        settle()

        assertEquals(listOf(google.id, customOne.id, customThree.id), group.engineIds())
        assertSame(rowFor(group, customThree.id), group.focusedChild)
    }

    @Test
    fun `GIVEN a focused custom engine WHEN an earlier engine is deleted THEN focus stays on the same engine`() {
        val group =
            bind(
                isPrivate = false,
                SearchState(
                    regionSearchEngines = listOf(google),
                    customSearchEngines = listOf(customOne, customTwo, customThree),
                ),
            )
        rowFor(group, customTwo.id).requestFocus()

        store.dispatch(SearchAction.RemoveCustomSearchEngineAction(customOne.id))
        settle()

        assertEquals(listOf(google.id, customTwo.id, customThree.id), group.engineIds())
        assertSame(rowFor(group, customTwo.id), group.focusedChild)
    }

    @Test
    fun `GIVEN the default list WHEN the store selects an engine THEN the checked row moves without a use case call`() {
        val group = bind(isPrivate = false, SearchState(regionSearchEngines = listOf(google, bing)))
        val rowsBefore = group.children.toList()
        assertTrue(radioFor(group, google.id).isChecked)

        store.dispatch(SearchAction.SelectSearchEngineAction(bing.id, null))
        settle()

        assertEquals(rowsBefore, group.children.toList())
        assertTrue(radioFor(group, bing.id).isChecked)
        assertFalse(radioFor(group, google.id).isChecked)
        verify(exactly = 0) { searchUseCases.selectSearchEngine(any()) }
    }

    @Test
    fun `GIVEN the last custom engine is focused WHEN it is deleted THEN focus moves to the new last row`() {
        val group =
            bind(
                isPrivate = false,
                SearchState(regionSearchEngines = listOf(google), customSearchEngines = listOf(customOne, customTwo)),
            )
        rowFor(group, customTwo.id).requestFocus()

        store.dispatch(SearchAction.RemoveCustomSearchEngineAction(customTwo.id))
        settle()

        assertEquals(listOf(google.id, customOne.id), group.engineIds())
        assertSame(rowFor(group, customOne.id), group.focusedChild)
    }

    @Test
    fun `GIVEN the engines change WHEN the state updates THEN the rows are rebuilt`() {
        val group = bind(isPrivate = false, SearchState(regionSearchEngines = listOf(google)))
        val rowBefore = rowFor(group, google.id)

        store.dispatch(
            SearchAction.SetSearchEnginesAction(
                regionSearchEngines = listOf(google, bing),
                customSearchEngines = emptyList(),
                hiddenSearchEngines = emptyList(),
                disabledSearchEngineIds = emptyList(),
                additionalSearchEngines = emptyList(),
                additionalAvailableSearchEngines = emptyList(),
                userSelectedSearchEngineId = null,
                userSelectedSearchEngineName = null,
                userSelectedPrivateSearchEngineId = null,
                userSelectedPrivateSearchEngineName = null,
                regionDefaultSearchEngineId = google.id,
                regionSearchEnginesOrder = listOf(google.id, bing.id),
                searchEnginesConfigurationId = null,
            )
        )
        settle()

        assertEquals(listOf(google.id, bing.id), group.engineIds())
        assertTrue(rowBefore !== rowFor(group, google.id))
    }

    private fun bind(isPrivate: Boolean, searchState: SearchState): RadioGroup {
        store = BrowserStore(BrowserState(search = searchState))
        every { components.core.store } returns store

        val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup().get()
        activity.setTheme(R.style.NormalTheme)
        val view = LayoutInflater.from(activity).inflate(R.layout.preference_search_engine_chooser, null)
        activity.setContentView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 2000))

        val preference =
            RadioSearchEngineListPreference(context).apply {
                key =
                    context.getString(
                        if (isPrivate) {
                            R.string.pref_key_private_search_engine_list
                        } else {
                            R.string.pref_key_search_engine_list
                        }
                    )
            }
        preference.onBindViewHolder(PreferenceViewHolder.createInstanceForTests(view))
        settle()

        return view.findViewById<RadioGroup>(R.id.search_engine_group).also { assertNotNull(it) }
    }

    private fun settle() {
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun radioFor(group: RadioGroup, id: String): RadioButton = group.findViewWithTag(id)

    private fun rowFor(group: RadioGroup, id: String): View = radioFor(group, id).parent as View

    private fun RadioGroup.engineIds(): List<String> =
        children.map { it.findViewById<View>(R.id.radio_button).tag.toString() }.toList()

    private fun engine(id: String, type: SearchEngine.Type) =
        SearchEngine(
            id = id,
            name = id,
            icon = mockk<Bitmap>(relaxed = true),
            type = type,
            resultUrls = listOf("https://example.org/?q={searchTerms}"),
        )

    private companion object {
        const val USE_DEFAULT_TAG = "use_default_search_engine"
    }
}
