/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.tooling.detekt.acorn

import io.gitlab.arturbosch.detekt.api.CodeSmell
import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.Debt
import io.gitlab.arturbosch.detekt.api.Entity
import io.gitlab.arturbosch.detekt.api.Issue
import io.gitlab.arturbosch.detekt.api.Location
import io.gitlab.arturbosch.detekt.api.Rule
import io.gitlab.arturbosch.detekt.api.Severity
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtConstantExpression
import org.jetbrains.kotlin.psi.KtDotQualifiedExpression
import org.jetbrains.kotlin.psi.psiUtil.getParentOfType

/** Verifies that padding uses Acorn design system spacing tokens. */
class AcornPaddingRule(config: Config = Config.empty) : Rule(config) {
    override val issue: Issue
        get() =
            Issue(
                id = "HardcodedPaddingUsage",
                severity = Severity.Maintainability,
                description = "Hardcoded Dp values are prohibited.  Please use Acorn spacing tokens.",
                debt = Debt.FIVE_MINS,
            )

    private val allowedValues: List<String>
        get() =
            valueOrDefault(
                "allowedValues",
                defaultAllowedDpValues,
            )

    private val paddingFunctions = setOf("padding", "PaddingValues")

    override fun visitDotQualifiedExpression(expression: KtDotQualifiedExpression) {
        super.visitDotQualifiedExpression(expression)

        val receiver = expression.receiverExpression as? KtConstantExpression ?: return
        if (!expression.selectorExpression?.text.equals("dp", ignoreCase = true)) {
            return
        }

        val enclosingCall = expression.getParentOfType<KtCallExpression>(true) ?: return
        if (enclosingCall.calleeExpression?.text !in paddingFunctions) {
            return
        }

        val argumentList = enclosingCall.valueArgumentList ?: return
        val value = receiver.text
        if (value !in allowedValues) {
            report(
                CodeSmell(
                    issue = issue,
                    entity = Entity.Companion.from(argumentList, Location.from(expression)),
                    message = "Hardcoded padding '$value.dp' detected",
                )
            )
        }
    }
}
