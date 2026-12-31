/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.detektrules.uitests

import io.gitlab.arturbosch.detekt.api.CodeSmell
import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.Debt
import io.gitlab.arturbosch.detekt.api.Entity
import io.gitlab.arturbosch.detekt.api.Issue
import io.gitlab.arturbosch.detekt.api.Rule
import io.gitlab.arturbosch.detekt.api.Severity
import org.jetbrains.kotlin.psi.KtCallExpression

private val PERFORM_CALL = Regex("perform[A-Z].*")

/**
 * Flags Compose test actions, such as `performClick`, that are called on a node directly. Page objects should use
 * the `BasePage` verbs, which add the shared interaction handling, reporting and failure diagnostics.
 *
 * The rule matches on the function name only, so limit it to the page objects with `includes` in `config/detekt.yml`.
 */
class ComposeActionInPageObject(config: Config = Config.empty) : Rule(config) {
    override val issue =
        Issue(
            "ComposeActionInPageObject",
            Severity.Maintainability,
            "Prevents page objects from bypassing the BasePage verbs",
            Debt.TEN_MINS,
        )

    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        val callee = expression.calleeExpression ?: return
        if (!PERFORM_CALL.matches(callee.text)) return

        report(
            CodeSmell(
                issue,
                Entity.from(callee),
                "`${callee.text}` skips the shared interaction handling, reporting and failure diagnostics. Use a " +
                    "`BasePage` verb with a selector instead, such as `mozClick`, `mozSwipeTo` or `mozEnterText`.",
            )
        )
    }
}
