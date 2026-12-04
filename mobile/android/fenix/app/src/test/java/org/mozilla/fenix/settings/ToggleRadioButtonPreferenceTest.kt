/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.content.SharedPreferences
import android.view.LayoutInflater
import android.view.View
import android.widget.RadioButton
import androidx.preference.PreferenceViewHolder
import androidx.test.ext.junit.runners.AndroidJUnit4
import io.mockk.every
import io.mockk.mockk
import io.mockk.spyk
import io.mockk.verify
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.components.Components
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.utils.Settings

@RunWith(AndroidJUnit4::class)
class ToggleRadioButtonPreferenceTest {

    private val context = spyk(testContext)
    private val components: Components = mockk()
    private val settings: Settings = mockk()
    private val preferences: SharedPreferences = mockk()
    private val preferencesEditor: SharedPreferences.Editor = mockk(relaxed = true)

    @Before
    fun setUp() {
        every { context.components } returns components
        every { components.settings } returns settings
        every { settings.preferences } returns preferences
        every { preferences.edit() } returns preferencesEditor
        every { preferences.getBoolean(any(), false) } returns true
    }

    @Test
    fun `GIVEN the stored value is true WHEN binding THEN only the true option is checked`() {
        val view = bind(ToggleRadioButtonPreference(context))

        assertTrue(view.radioButton(R.id.option_true).isChecked)
        assertFalse(view.radioButton(R.id.option_false).isChecked)
    }

    @Test
    fun `GIVEN the true option is checked WHEN the false option is clicked THEN false is stored and reported`() {
        val reported = mutableListOf<Boolean>()
        val preference = ToggleRadioButtonPreference(context).apply { setOnToggleChanged { reported += it } }

        bind(preference).findViewById<View>(R.id.option_false).performClick()

        verify { preferencesEditor.putBoolean(any(), false) }
        assertEquals(listOf(false), reported)
    }

    private fun bind(preference: ToggleRadioButtonPreference): View =
        LayoutInflater.from(testContext).inflate(R.layout.preference_widget_toggle_radio_button, null).also { view ->
            preference.onBindViewHolder(PreferenceViewHolder.createInstanceForTests(view))
        }

    private fun View.radioButton(optionId: Int): RadioButton =
        findViewById<View>(optionId).findViewById(R.id.radio_button)
}
