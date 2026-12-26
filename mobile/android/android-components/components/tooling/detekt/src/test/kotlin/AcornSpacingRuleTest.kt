/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.tooling.detekt

import io.gitlab.arturbosch.detekt.test.lint
import mozilla.components.tooling.detekt.acorn.AcornSpacingRule
import org.junit.Assert.assertEquals
import org.junit.Test

class AcornSpacingRuleTest {

    @Test
    fun `WHEN a Spacer height uses a raw Dp value THEN usage is flagged`() {
        val spacer = "Spacer(modifier = Modifier.height(16.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '16.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN a Spacer width uses a raw Dp value in a modifier chain THEN usage is flagged`() {
        val spacer = "Spacer(Modifier.fillMaxHeight().width(8.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '8.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN a Spacer size uses raw Dp values THEN each usage is flagged`() {
        val spacer = "Spacer(Modifier.size(width = 4.dp, height = 12.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(2, findings.size)
        assertEquals(
            "Hardcoded spacing '4.dp' detected",
            findings.first().message,
        )
        assertEquals(
            "Hardcoded spacing '12.dp' detected",
            findings[1].message,
        )
    }

    @Test
    fun `WHEN a Spacer size mixes raw and allowed Dp values THEN only the raw value is flagged`() {
        val spacer = "Spacer(Modifier.size(width = 55.dp, height = 0.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '55.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN a Spacer uses required size modifiers with raw Dp values THEN each usage is flagged`() {
        val spacer =
            "Spacer(Modifier.requiredHeight(4.dp)); Spacer(Modifier.requiredWidth(8.dp)); " +
                "Spacer(Modifier.requiredSize(12.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(3, findings.size)
        assertEquals(
            "Hardcoded spacing '4.dp' detected",
            findings.first().message,
        )
        assertEquals(
            "Hardcoded spacing '8.dp' detected",
            findings[1].message,
        )
        assertEquals(
            "Hardcoded spacing '12.dp' detected",
            findings[2].message,
        )
    }

    @Test
    fun `WHEN a Spacer uses size range modifiers with raw Dp values THEN each usage is flagged`() {
        val spacer =
            "Spacer(Modifier.heightIn(min = 4.dp)); Spacer(Modifier.widthIn(max = 8.dp)); " +
                "Spacer(Modifier.sizeIn(minWidth = 12.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(3, findings.size)
        assertEquals(
            "Hardcoded spacing '4.dp' detected",
            findings.first().message,
        )
        assertEquals(
            "Hardcoded spacing '8.dp' detected",
            findings[1].message,
        )
        assertEquals(
            "Hardcoded spacing '12.dp' detected",
            findings[2].message,
        )
    }

    @Test
    fun `WHEN a Spacer uses defaultMinSize with a raw Dp value THEN usage is flagged`() {
        val spacer = "Spacer(Modifier.defaultMinSize(minHeight = 16.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '16.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN a Spacer uses Acorn spacing tokens THEN code is not flagged`() {
        val spacer = "Spacer(Modifier.height(FirefoxTheme.layout.space.static200))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(0, findings.size)
    }

    @Test
    fun `WHEN a Spacer uses an allowed Dp value THEN code is not flagged`() {
        val spacer = "Spacer(Modifier.height(1.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(0, findings.size)
    }

    @Test
    fun `WHEN a Spacer has raw Dp padding and size THEN only the size is flagged`() {
        val spacer = "Spacer(Modifier.padding(8.dp).height(16.dp))"
        val code = fileContent(spacer)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '16.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN a non Spacer composable is sized with raw Dp values THEN code is not flagged`() {
        val box = "Box(modifier = Modifier.height(48.dp).width(24.dp))"
        val code = fileContent(box)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(0, findings.size)
    }

    @Test
    fun `WHEN a Spacer is in the content lambda of a sized composable THEN only the Spacer is flagged`() {
        val box = "Box(Modifier.height(8.dp)) { Spacer(Modifier.width(4.dp)) }"
        val code = fileContent(box)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '4.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN Arrangement spacedBy uses a raw Dp value THEN usage is flagged`() {
        val row = "Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {}"
        val code = fileContent(row)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '8.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN Arrangement spacedBy uses a raw Dp value with an alignment THEN only the Dp value is flagged`() {
        val row = "Row(horizontalArrangement = Arrangement.spacedBy(space = 12.dp, Alignment.End)) {}"
        val code = fileContent(row)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '12.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN Arrangement spacedBy uses a raw Dp value with a positional alignment THEN only the Dp value is flagged`() {
        val row = "Row(horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally)) {}"
        val code = fileContent(row)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(1, findings.size)
        assertEquals(
            "Hardcoded spacing '10.dp' detected",
            findings.first().message,
        )
    }

    @Test
    fun `WHEN Arrangement spacedBy uses Acorn spacing tokens THEN code is not flagged`() {
        val column = "Column(verticalArrangement = Arrangement.spacedBy(FirefoxTheme.layout.space.static100)) {}"
        val code = fileContent(column)

        val findings = AcornSpacingRule().lint(code)

        assertEquals(0, findings.size)
    }
}

private fun fileContent(injectedComposableString: String) =
    """
    |package my.package
    |
    |/** My awesome class */
    |class ComposableClass () {
    |    @Composable
    |    fun FooScreen () {
    |       Column(
    |            modifier = modifier
    |                .wrapContentSize())
    |                {
    |                   $injectedComposableString
    |               }
    |      }
    |}
"""
        .trimMargin()
