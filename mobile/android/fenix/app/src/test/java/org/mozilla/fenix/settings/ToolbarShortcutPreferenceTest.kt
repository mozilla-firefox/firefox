/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.view.LayoutInflater
import android.view.View
import android.widget.ImageView
import androidx.core.view.isVisible
import androidx.preference.PreferenceViewHolder
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.robolectric.Shadows.shadowOf

@RunWith(AndroidJUnit4::class)
class ToolbarShortcutPreferenceTest {

    private val testOptions = allShortcutOptions.filter { it.icon != null }.distinctBy { it.icon }.take(2)
    private val selectedOption = testOptions[1]
    private val previewIds =
        listOf(
            R.id.toolbar_simple_shortcut_preview,
            R.id.toolbar_simple_no_shortcut_preview,
            R.id.toolbar_expanded_shortcut_preview,
        )

    @Test
    fun `GIVEN the simple toolbar type WHEN binding THEN only the simple preview is shown with the selected icon`() {
        val view = bind(SIMPLE_TOOLBAR_TYPE)

        assertVisiblePreview(view, R.id.toolbar_simple_shortcut_preview)
        assertSelectedIcon(view.findViewById(R.id.selected_simple_shortcut_icon))
        assertNull(view.findViewById<ImageView>(R.id.selected_expanded_shortcut_icon).drawable)
    }

    @Test
    fun `GIVEN the expanded toolbar type WHEN binding THEN only the expanded preview is shown with the selected icon`() {
        val view = bind(EXPANDED_TOOLBAR_TYPE)

        assertVisiblePreview(view, R.id.toolbar_expanded_shortcut_preview)
        assertSelectedIcon(view.findViewById(R.id.selected_expanded_shortcut_icon))
        assertNull(view.findViewById<ImageView>(R.id.selected_simple_shortcut_icon).drawable)
    }

    @Test
    fun `GIVEN the no shortcut toolbar type WHEN binding THEN only the no shortcut preview is shown and no icon is set`() {
        val view = bind(NO_SHORTCUT_SIMPLE_TOOLBAR_TYPE)

        assertVisiblePreview(view, R.id.toolbar_simple_no_shortcut_preview)
        assertNull(view.findViewById<ImageView>(R.id.selected_simple_shortcut_icon).drawable)
        assertNull(view.findViewById<ImageView>(R.id.selected_expanded_shortcut_icon).drawable)
    }

    private fun bind(toolbarType: String): View =
        LayoutInflater.from(testContext).inflate(R.layout.preference_toolbar_shortcut, null).also { view ->
            previewIds.forEach { view.findViewById<View>(it).isVisible = true }
            TestToolbarShortcutPreference(toolbarType)
                .onBindViewHolder(PreferenceViewHolder.createInstanceForTests(view))
        }

    private fun assertVisiblePreview(view: View, expectedPreviewId: Int) {
        val visiblePreviews = previewIds.filter { view.findViewById<View>(it).isVisible }

        assertEquals(listOf(expectedPreviewId), visiblePreviews)
    }

    private fun assertSelectedIcon(imageView: ImageView) {
        assertEquals(selectedOption.icon, shadowOf(imageView.drawable).createdFromResId)
    }

    private inner class TestToolbarShortcutPreference(private val toolbarType: String) :
        ToolbarShortcutPreference(testContext) {
        override val options = testOptions

        override fun readSelectedKey() = selectedOption.key.value

        override fun writeSelectedKey(key: String) = Unit

        override fun getToolbarType() = toolbarType
    }
}
