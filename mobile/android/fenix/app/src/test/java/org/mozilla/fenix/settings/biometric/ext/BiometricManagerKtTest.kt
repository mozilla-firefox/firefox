/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.biometric.ext

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE
import androidx.biometric.BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
import androidx.biometric.BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE
import androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS
import io.mockk.every
import io.mockk.mockk
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

private const val AUTHENTICATORS = BIOMETRIC_WEAK or DEVICE_CREDENTIAL

class BiometricManagerKtTest {

    lateinit var manager: BiometricManager

    @Before
    fun setup() {
        manager = mockk()
    }

    @Test
    fun `isBiometricHardwareAvailable checks status`() {
        every { manager.canAuthenticate(BIOMETRIC_WEAK) }.answers { BIOMETRIC_ERROR_NO_HARDWARE }

        assertFalse(manager.isBiometricHardwareAvailable())

        every { manager.canAuthenticate(BIOMETRIC_WEAK) }.answers { BIOMETRIC_ERROR_HW_UNAVAILABLE }

        assertFalse(manager.isBiometricHardwareAvailable())

        every { manager.canAuthenticate(BIOMETRIC_WEAK) }.answers { BIOMETRIC_SUCCESS }

        assertTrue(manager.isBiometricHardwareAvailable())
    }

    @Test
    fun `isDeviceLockCapable checks status`() {
        every { manager.canAuthenticate(AUTHENTICATORS) }.answers { BIOMETRIC_ERROR_NO_HARDWARE }

        assertFalse(manager.isDeviceLockCapable())

        every { manager.canAuthenticate(AUTHENTICATORS) }.answers { BIOMETRIC_ERROR_HW_UNAVAILABLE }

        assertFalse(manager.isDeviceLockCapable())

        every { manager.canAuthenticate(AUTHENTICATORS) }.answers { BIOMETRIC_ERROR_NONE_ENROLLED }

        assertTrue(manager.isDeviceLockCapable())

        every { manager.canAuthenticate(AUTHENTICATORS) }.answers { BIOMETRIC_SUCCESS }

        assertTrue(manager.isDeviceLockCapable())
    }

    @Test
    fun `isEnrolled checks status`() {
        every { manager.canAuthenticate(BIOMETRIC_WEAK) }.answers { BIOMETRIC_ERROR_NO_HARDWARE }

        assertFalse(manager.isEnrolled())

        every { manager.canAuthenticate(BIOMETRIC_WEAK) }.answers { BIOMETRIC_SUCCESS }

        assertTrue(manager.isEnrolled())
    }
}
