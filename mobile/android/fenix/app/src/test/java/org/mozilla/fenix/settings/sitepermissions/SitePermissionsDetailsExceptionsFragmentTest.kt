/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.sitepermissions

import android.content.Context
import androidx.appcompat.app.AppCompatActivity
import androidx.preference.Preference
import io.mockk.MockKAnnotations
import io.mockk.Runs
import io.mockk.every
import io.mockk.impl.annotations.RelaxedMockK
import io.mockk.just
import io.mockk.spyk
import io.mockk.verify
import mozilla.components.concept.engine.permission.SitePermissions
import mozilla.components.support.test.robolectric.createAddedTestFragmentWithActivity
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.PhoneFeature
import org.mozilla.fenix.settings.requirePreference
import org.mozilla.fenix.utils.Settings
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class SitePermissionsDetailsExceptionsFragmentTest {
    @RelaxedMockK private lateinit var settings: Settings

    @RelaxedMockK private lateinit var permissions: SitePermissions

    private lateinit var fragment: SitePermissionsDetailsExceptionsFragment
    private lateinit var context: Context

    @Before
    fun setup() {
        MockKAnnotations.init(this)
        context = spyk(testContext)
        val realFragment =
            createAddedTestFragmentWithActivity<SitePermissionsDetailsExceptionsFragment, AppCompatActivity>(
                fragmentFactory = {
                    SitePermissionsDetailsExceptionsFragment().apply {
                        arguments =
                            SitePermissionsDetailsExceptionsFragmentArgs(sitePermissions = permissions).toBundle()
                    }
                }
            )
        fragment = spyk(realFragment)

        fragment.sitePermissions = permissions

        every { permissions.origin } returns "mozilla.org"
        every { settings.isLnaFeatureEnabled } returns false
        every { fragment.provideContext() } returns context
        every { fragment.provideSettings() } returns settings
    }

    @Test
    fun `WHEN bindCategoryPhoneFeatures is called THEN all categories must be initialized`() {
        every { fragment.initPhoneFeature(any()) } just Runs
        every { fragment.initPhoneFeature(any(), any()) } just Runs
        every { fragment.initAutoplayFeature() } just Runs
        every { fragment.bindClearPermissionsButton() } just Runs

        fragment.bindCategoryPhoneFeatures()

        verify {
            fragment.initPhoneFeature(PhoneFeature.CAMERA)
            fragment.initPhoneFeature(PhoneFeature.LOCATION)
            fragment.initPhoneFeature(PhoneFeature.MICROPHONE)
            fragment.initPhoneFeature(PhoneFeature.NOTIFICATION)
            fragment.initPhoneFeature(PhoneFeature.PERSISTENT_STORAGE)
            fragment.initPhoneFeature(PhoneFeature.MEDIA_KEY_SYSTEM_ACCESS)
            fragment.initAutoplayFeature()
            fragment.bindClearPermissionsButton()
        }
    }

    @Test
    fun `WHEN bindCategoryPhoneFeatures is called AND LNA is not enabled THEN LNA preference is hidden`() {
        every { settings.isLnaFeatureEnabled } returns false

        fragment.bindCategoryPhoneFeatures()

        assertFalse(
            "Expected Local Network Access preference to be invisible",
            fragment.requirePreference<Preference>(PhoneFeature.LOCAL_NETWORK_ACCESS.getPreferenceId()).isVisible,
        )
        assertFalse(
            "Expected Local Device Access preference to be invisible",
            fragment.requirePreference<Preference>(PhoneFeature.LOCAL_DEVICE_ACCESS.getPreferenceId()).isVisible,
        )
    }

    @Test
    fun `WHEN bindCategoryPhoneFeatures is called AND LNA is enabled THEN LNA preference is shown`() {
        every { settings.isLnaFeatureEnabled } returns true

        fragment.bindCategoryPhoneFeatures()

        assertTrue(
            "Expected Local Network Access preference to be visible",
            fragment.requirePreference<Preference>(PhoneFeature.LOCAL_NETWORK_ACCESS.getPreferenceId()).isVisible,
        )
        assertTrue(
            "Expected Local Device Access preference to be visible",
            fragment.requirePreference<Preference>(PhoneFeature.LOCAL_DEVICE_ACCESS.getPreferenceId()).isVisible,
        )
    }

    @Test
    fun `WHEN initPhoneFeature is called THEN the feature label must be bind and a click listener must be attached`() {
        val feature = PhoneFeature.CAMERA
        val label = "label"
        val preference = Preference(context)

        every { context.getString(R.string.phone_feature_blocked_by_android) } returns label
        every { fragment.getPreference((any())) } returns preference
        every { fragment.navigateToPhoneFeature((any())) } just Runs

        fragment.initPhoneFeature(feature)

        assertEquals(label, preference.summary)

        preference.onPreferenceClickListener?.onPreferenceClick(preference)

        verify {
            fragment.navigateToPhoneFeature(feature)
        }
    }

    @Test
    fun `WHEN initAutoplayFeature THEN the autoplay label must be bind and a click listener must be attached`() {
        val label = "label"
        val preference = Preference(context)

        every { fragment.getAutoplayLabel() } returns label
        every { fragment.getPreference((any())) } returns preference
        every { fragment.navigateToPhoneFeature((any())) } just Runs

        fragment.initAutoplayFeature()

        assertEquals(label, preference.summary)

        preference.onPreferenceClickListener?.onPreferenceClick(preference)

        verify {
            fragment.navigateToPhoneFeature(PhoneFeature.AUTOPLAY)
        }
    }
}
