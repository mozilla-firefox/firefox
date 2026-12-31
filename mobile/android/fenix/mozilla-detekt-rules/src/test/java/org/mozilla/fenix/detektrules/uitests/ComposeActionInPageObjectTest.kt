/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.detektrules.uitests

import io.gitlab.arturbosch.detekt.test.lint
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

internal class ComposeActionInPageObjectTest {

    @ParameterizedTest
    @ValueSource(
        strings =
            [
                "composeRule.onNodeWithTag(TAG).performClick()",
                "composeRule.onNodeWithTag(TAG).performScrollTo()",
                "composeRule.onNodeWithTag(TAG).performScrollToNode(hasText(TEXT))",
                "composeRule.onNodeWithTag(TAG).performTouchInput { longClick() }",
                "composeRule.onNodeWithTag(TAG).performTextInput(TEXT)",
                "composeRule.onNodeWithTag(TAG)?.performClick()",
                "with(composeRule.onNodeWithTag(TAG)) { performClick() }",
            ]
    )
    fun `GIVEN a Compose action WHEN linting THEN it is reported`(statement: String) {
        assertEquals(1, lint(statement).size)
    }

    @Test
    fun `GIVEN several Compose actions WHEN linting THEN each one is reported at its own line`() {
        val findings =
            lint(
                """
                composeRule.onNodeWithTag(TAG).performScrollTo()
                composeRule.waitForIdle()
                composeRule.onNodeWithTag(TAG).performClick()
                """
                    .trimIndent()
            )

        assertEquals(listOf(2, 4), findings.map { it.entity.location.source.line })
    }

    @ParameterizedTest
    @ValueSource(
        strings =
            [
                "mozClick(SELECTOR)",
                "mozClickByPerformClick(SELECTOR)",
                "composeRule.waitForIdle()",
                "composeRule.waitUntil(TIMEOUT) { true }",
                "composeRule.onAllNodes(hasText(TEXT)).fetchSemanticsNodes().size",
                "composeRule.onNodeWithTag(TAG).assertExists()",
                "performer.start()",
                "perform(action)",
            ]
    )
    fun `GIVEN no Compose action WHEN linting THEN nothing is reported`(statement: String) {
        assertEquals(0, lint(statement).size)
    }

    @Test
    fun `GIVEN a suppressed Compose action WHEN linting THEN nothing is reported`() {
        val code =
            """
            @Suppress("ComposeActionInPageObject")
            fun openTab() {
                composeRule.onNodeWithTag(TAG).performClick()
            }
            """
                .trimIndent()

        assertEquals(0, ComposeActionInPageObject().lint(code).size)
    }

    private fun lint(statements: String) = ComposeActionInPageObject().lint("fun pageAction() {\n$statements\n}")
}
