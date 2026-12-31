/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.view.LayoutInflater
import android.view.View
import androidx.fragment.app.FragmentActivity
import androidx.preference.PreferenceViewHolder
import androidx.preference.SwitchPreferenceCompat
import io.mockk.every
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.nimbus.FxNimbus
import org.mozilla.fenix.nimbus.TrackersBlockedAnimation
import org.mozilla.fenix.nimbus.TrackersBlockedAnimationMode
import org.mozilla.fenix.utils.Settings
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SecretSettingsFragmentTest {
    private lateinit var settings: Settings

    @Before
    fun setUp() {
        settings = Settings(testContext)
        every { testContext.components.settings } returns settings
    }

    @After
    fun tearDown() {
        FxNimbus.features.trackersBlockedAnimation.withCachedValue(null)
    }

    @Test
    fun `GIVEN the trackers blocked animations are off WHEN the screen is opened THEN their options are hidden`() {
        setNimbusMode(TrackersBlockedAnimationMode.CONTROL)

        val fragment = openScreen()

        assertFalse(fragment.trackersBlockedSwitch().isChecked)
        assertOptionsVisible(fragment, false)
    }

    @Test
    fun `GIVEN the trackers blocked animations are off WHEN they are turned on THEN their options are shown and full then subtle is used`() {
        setNimbusMode(TrackersBlockedAnimationMode.CONTROL)
        val fragment = openScreen()

        fragment.trackersBlockedSwitch().callChangeListener(true)

        assertOptionsVisible(fragment, true)
        assertEquals(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE, settings.trackersBlockedAnimationMode)
    }

    @Test
    fun `GIVEN the trackers blocked animations were turned on WHEN Nimbus changes them THEN the option in use is kept`() {
        setNimbusMode(TrackersBlockedAnimationMode.CONTROL)
        openScreen().trackersBlockedSwitch().callChangeListener(true)

        setNimbusMode(TrackersBlockedAnimationMode.FULL_THEN_NONE)

        assertEquals(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE, settings.trackersBlockedAnimationMode)
    }

    @Test
    fun `GIVEN the trackers blocked animations are on WHEN they are turned off THEN their options are hidden and no animation is used`() {
        setNimbusMode(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE)
        settings.trackersBlockedAnimationStartTime = 0L
        val fragment = openScreen()
        assertOptionsVisible(fragment, true)

        fragment.trackersBlockedSwitch().callChangeListener(false)

        assertOptionsVisible(fragment, false)
        assertEquals(TrackersBlockedAnimationMode.CONTROL, settings.trackersBlockedAnimationMode)
        assertEquals(0L, settings.trackersBlockedAnimationStartTime)
    }

    @Test
    fun `GIVEN the 48 hours are over WHEN the trackers blocked animations are turned on THEN the 48 hours start again`() {
        setNimbusMode(TrackersBlockedAnimationMode.CONTROL)
        settings.trackersBlockedAnimationStartTime = 0L

        openScreen().trackersBlockedSwitch().callChangeListener(true)

        assertEquals(-1L, settings.trackersBlockedAnimationStartTime)
    }

    @Test
    fun `GIVEN the 48 hours are over WHEN another option is picked THEN it is used and the 48 hours start again`() {
        setNimbusMode(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE)
        settings.trackersBlockedAnimationStartTime = 0L

        tap(openScreen().option(R.string.pref_key_trackers_blocked_full_then_none))

        assertEquals(TrackersBlockedAnimationMode.FULL_THEN_NONE, settings.trackersBlockedAnimationMode)
        assertEquals(-1L, settings.trackersBlockedAnimationStartTime)

        setNimbusMode(TrackersBlockedAnimationMode.CONTROL)
        assertEquals(TrackersBlockedAnimationMode.FULL_THEN_NONE, settings.trackersBlockedAnimationMode)
    }

    @Test
    fun `GIVEN full then none is used WHEN full then subtle is picked THEN it is used instead`() {
        setNimbusMode(TrackersBlockedAnimationMode.FULL_THEN_NONE)

        tap(openScreen().option(R.string.pref_key_trackers_blocked_full_then_subtle))

        assertEquals(TrackersBlockedAnimationMode.FULL_THEN_SUBTLE, settings.trackersBlockedAnimationMode)
    }

    @Test
    fun `WHEN the screen is opened THEN the option in use is picked`() {
        TrackersBlockedAnimationMode.entries.forEach { mode ->
            setNimbusMode(mode)
            val fragment = openScreen()
            val fullThenSubtle = fragment.option(R.string.pref_key_trackers_blocked_full_then_subtle)
            val fullThenNone = fragment.option(R.string.pref_key_trackers_blocked_full_then_none)

            bind(fullThenSubtle)
            bind(fullThenNone)

            assertEquals(mode != TrackersBlockedAnimationMode.FULL_THEN_NONE, fullThenSubtle.isChecked)
            assertEquals(mode == TrackersBlockedAnimationMode.FULL_THEN_NONE, fullThenNone.isChecked)
        }
    }

    private fun setNimbusMode(mode: TrackersBlockedAnimationMode) {
        FxNimbus.features.trackersBlockedAnimation.withCachedValue(TrackersBlockedAnimation(mode = mode))
    }

    private fun openScreen(): SecretSettingsFragment {
        val fragment = SecretSettingsFragment()
        val activity = Robolectric.buildActivity(FragmentActivity::class.java).create().get()
        activity.supportFragmentManager.beginTransaction().add(fragment, "SecretSettingsFragmentTest").commitNow()
        return fragment
    }

    private fun SecretSettingsFragment.trackersBlockedSwitch(): SwitchPreferenceCompat =
        requirePreference(R.string.pref_key_show_trackers_blocked_in_toolbar)

    private fun SecretSettingsFragment.option(key: Int): RadioButtonPreference = requirePreference(key)

    private fun assertOptionsVisible(
        fragment: SecretSettingsFragment,
        isVisible: Boolean,
    ) {
        assertEquals(isVisible, fragment.option(R.string.pref_key_trackers_blocked_full_then_subtle).isVisible)
        assertEquals(isVisible, fragment.option(R.string.pref_key_trackers_blocked_full_then_none).isVisible)
    }

    private fun tap(preference: RadioButtonPreference) {
        bind(preference).performClick()
    }

    private fun bind(preference: RadioButtonPreference): View {
        val view = LayoutInflater.from(testContext).inflate(preference.layoutResource, null)
        preference.onBindViewHolder(PreferenceViewHolder.createInstanceForTests(view))
        return view
    }
}
