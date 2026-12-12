/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.base.theme.animation

import androidx.compose.animation.core.Easing
import java.lang.reflect.Modifier
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Ensures that any future changes to the motion tokens also update the associated "all" helpers, so
 * previews also stay current.
 */
class AcornMotionTokensTest {

    @Test
    fun `WHEN listing all durations THEN every duration token is listed with its display name`() {
        assertAllTokensListed(
            tokens = AcornDuration,
            tokenType = Int::class.java,
            all = AcornDuration.all,
            allDisplayNames = AcornDuration.allDisplayNames,
        )
    }

    @Test
    fun `WHEN listing all easings THEN every easing token is listed with its display name`() {
        assertAllTokensListed(
            tokens = AcornEasing,
            tokenType = Easing::class.java,
            all = AcornEasing.all,
            allDisplayNames = AcornEasing.allDisplayNames,
        )
    }

    @Test
    fun `WHEN listing all staggers THEN every stagger token is listed with its display name`() {
        assertAllTokensListed(
            tokens = AcornStagger,
            tokenType = Int::class.java,
            all = AcornStagger.all,
            allDisplayNames = AcornStagger.allDisplayNames,
        )
    }

    /**
     * Asserts that [all] and [allDisplayNames] list every token of [tokenType] declared in [tokens],
     * each once, with each display name at the same index as its token's value.
     */
    private fun assertAllTokensListed(
        tokens: Any,
        tokenType: Class<*>,
        all: List<Any>,
        allDisplayNames: List<String>,
    ) {
        val declaredTokens = tokens::class.java.declaredFields
            .filter {
                Modifier.isStatic(it.modifiers) &&
                    !it.isSynthetic &&
                    !it.name.contains('$') &&
                    it.type == tokenType
            }
            .associate { field ->
                field.isAccessible = true
                field.name to field.get(null)
            }

        assertEquals(
            "Each display name must be listed once",
            allDisplayNames.distinct(),
            allDisplayNames,
        )
        assertEquals(
            "Display names must match the declared tokens",
            declaredTokens.keys.sorted(),
            allDisplayNames.sorted(),
        )
        assertEquals(
            "all and allDisplayNames must be the same size",
            allDisplayNames.size,
            all.size,
        )
        allDisplayNames.forEachIndexed { index, name ->
            assertEquals(
                "The value at index $index must be the value of $name",
                declaredTokens[name],
                all[index],
            )
        }
    }
}
