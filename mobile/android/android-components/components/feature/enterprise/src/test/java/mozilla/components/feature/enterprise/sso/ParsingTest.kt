/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ParsingTest {
    @Test
    fun `callback data with null or unknown fields is parsed`() {
        val data =
            SsoCallbackData.parse("""{"one_time_token":"t","user_id":"u","email":null,"posture":null,"extra":1}""")
        assertEquals(SsoCallbackData("t", "u", null, null), data)
        assertNull(SsoCallbackData.parse("""{"one_time_token":"t","user_id":null}"""))
        assertNull(SsoCallbackData.parse("""["not", "an", "object"]"""))
    }

    @Test
    fun `callback script message is parsed from its JSON text`() {
        // GeckoView gives an org.json object. Only its JSON text form is used, so a string stands in for it here.
        val message = """{"type":"token_data","data":"{\"one_time_token\":\"t\"}"}"""
        val parsed = EnterpriseSsoCallbackFeature.parseMessage(message)
        assertEquals("token_data", parsed?.type)
        assertEquals("""{"one_time_token":"t"}""", parsed?.data)
        assertNull(EnterpriseSsoCallbackFeature.parseMessage("not json"))
    }
}
