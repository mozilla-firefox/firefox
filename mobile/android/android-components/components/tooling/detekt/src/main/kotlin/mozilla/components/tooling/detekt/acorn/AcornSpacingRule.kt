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
import org.jetbrains.kotlin.psi.psiUtil.getParentOfType

/** Verifies that `Spacer` sizes and `Arrangement.spacedBy` spacing use Acorn design system spacing tokens. */
class AcornSpacingRule(config: Config = Config.empty) : Rule(config) {
    override val issue: Issue
        get() =
            Issue(
                id = "HardcodedSpacingUsage",
                severity = Severity.Maintainability,
                description = "Hardcoded Dp spacing values are prohibited.  Please use Acorn spacing tokens.",
                debt = Debt.FIVE_MINS,
            )

    private val allowedValues: List<String>
        get() =
            valueOrDefault(
                "allowedValues",
                defaultAllowedDpValues,
            )

    private val spacerSizeModifiers =
        setOf(
            "height",
            "width",
            "size",
            "heightIn",
            "widthIn",
            "sizeIn",
            "requiredHeight",
            "requiredWidth",
            "requiredSize",
            "requiredHeightIn",
            "requiredWidthIn",
            "requiredSizeIn",
        )

    /**
     * Returns true if this is a size modifier call (e.g. height() or width()) whose nearest enclosing call is a Spacer,
     * such as `height(16.dp)` in `Spacer(Modifier.height(16.dp))`.
     */
    private fun KtCallExpression.isSpacerSizeModifier(): Boolean {
        return calleeExpression?.text in spacerSizeModifiers &&
            getParentOfType<KtCallExpression>(true)?.calleeExpression?.text == "Spacer"
    }

    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        if (expression.calleeExpression?.text != "spacedBy" && !expression.isSpacerSizeModifier()) return

        expression.valueArgumentList?.arguments?.forEach {
            val value = it.hardcodedDpValue() ?: return@forEach
            if (value !in allowedValues) {
                report(
                    CodeSmell(
                        issue = issue,
                        entity = Entity.Companion.from(expression),
                        message = "Hardcoded spacing '$value.dp' detected",
                    )
                )
            }
        }
    }
}
