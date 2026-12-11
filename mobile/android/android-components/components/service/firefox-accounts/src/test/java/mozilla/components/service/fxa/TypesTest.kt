/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.fxa

import mozilla.components.concept.fxa.FxaService
import mozilla.components.concept.sync.AuthType
import org.junit.Assert.assertEquals
import org.junit.Test

class TypesTest {
    @Test
    fun `OAuth actions retain the services in their auth type`() {
        val services = setOf(FxaService.Sync, FxaService.IpProtection)

        assertEquals(AuthType.Signin(services), "signin".toAuthType(services))
        assertEquals(AuthType.Signup(services), "signup".toAuthType(services))
        assertEquals(AuthType.Pairing(services), "pairing".toAuthType(services))
        assertEquals(AuthType.OtherExternal("new-action", services), "new-action".toAuthType(services))
    }

    @Test
    fun `OAuth actions without services remain supported`() {
        assertEquals(AuthType.Signin(), "signin".toAuthType())
        assertEquals(AuthType.Signup(), "signup".toAuthType())
        assertEquals(AuthType.Pairing(), "pairing".toAuthType())
        assertEquals(AuthType.OtherExternal("new-action"), "new-action".toAuthType())
    }
}
