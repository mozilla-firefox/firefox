/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.browser.errorpages

import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.IOException
import mozilla.components.concept.engine.request.ErrorType
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class DefaultErrorStringsProviderTest {

    @Test
    fun `every imageName resolves to an svg asset`() {
        val provider = DefaultErrorStringsProvider()
        val imageNames =
            ErrorType.entries.mapNotNull { errorType ->
                provider.errorStringsFor(testContext, errorType, "https://example.com/").imageName?.let {
                    errorType to it
                }
            }

        assertTrue("expected at least one error type with an imageName", imageNames.isNotEmpty())

        imageNames.forEach { [errorType, imageName] ->
            try {
                testContext.assets.open("$imageName.svg").close()
            } catch (_: IOException) {
                fail("$errorType uses imageName '$imageName' but asset '$imageName.svg' does not exist")
            }
        }
    }
}
