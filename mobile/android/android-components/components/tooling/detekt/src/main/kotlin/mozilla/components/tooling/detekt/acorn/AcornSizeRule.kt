/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.tooling.detekt.acorn

import io.gitlab.arturbosch.detekt.api.CodeSmell
import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.Debt
import io.gitlab.arturbosch.detekt.api.Entity
import io.gitlab.arturbosch.detekt.api.Issue
import io.gitlab.arturbosch.detekt.api.Rule
import io.gitlab.arturbosch.detekt.api.Severity
import org.jetbrains.kotlin.psi.KtCallExpression

/**
 * Verifies that size modifiers use Acorn design system size tokens. `Spacer` sizes are checked by [AcornSpacingRule]
 * instead.
 */
class AcornSizeRule(config: Config = Config.empty) : Rule(config) {
    override val issue: Issue
        get() =
            Issue(
                id = "HardcodedSizeUsage",
                severity = Severity.Maintainability,
                description = "Hardcoded Dp size values are prohibited.  Please use Acorn size tokens.",
                debt = Debt.FIVE_MINS,
            )

    private val allowedValues: List<String>
        get() =
            valueOrDefault(
                "allowedValues",
                defaultAllowedDpValues,
            )

    private fun KtCallExpression.isSizeModifier(): Boolean {
        return calleeExpression?.text in sizeModifiers && !isSpacerSizeModifier()
    }

    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        if (!expression.isSizeModifier()) return

        expression.valueArgumentList?.arguments?.forEach {
            val value = it.hardcodedDpValue() ?: return@forEach
            if (value !in allowedValues) {
                report(
                    CodeSmell(
                        issue = issue,
                        entity = Entity.Companion.from(expression),
                        message = "Hardcoded size '$value.dp' detected",
                    )
                )
            }
        }
    }
}
