/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.tooling.lint

import com.android.tools.lint.detector.api.Category
import com.android.tools.lint.detector.api.Detector
import com.android.tools.lint.detector.api.Implementation
import com.android.tools.lint.detector.api.Issue
import com.android.tools.lint.detector.api.JavaContext
import com.android.tools.lint.detector.api.Scope
import com.android.tools.lint.detector.api.Severity
import com.android.tools.lint.detector.api.SourceCodeScanner
import com.intellij.psi.PsiMember
import com.intellij.psi.PsiMethod
import org.jetbrains.uast.UCallExpression
import org.jetbrains.uast.ULambdaExpression
import org.jetbrains.uast.UNamedExpression
import org.jetbrains.uast.USimpleNameReferenceExpression
import org.jetbrains.uast.skipParenthesizedExprDown
import org.jetbrains.uast.visitor.AbstractUastVisitor

/**
 * A detector to catch accessing view and view-related properties and methods inside `runIfFragmentIsAttached {}`.
 *
 * A fragment can stay attached after its view is destroyed, so `runIfFragmentIsAttached` doesn't guarantee accessing
 * the view is safe.
 */
class FragmentViewAccessInRunIfFragmentIsAttachedDetector : Detector(), SourceCodeScanner {
    companion object {
        val ISSUE =
            Issue.create(
                id = "FragmentViewAccessInRunIfFragmentIsAttached",
                briefDescription = "Fragment view access inside runIfFragmentIsAttached",
                explanation = MESSAGE,
                category = Category.CORRECTNESS,
                priority = 6,
                severity = Severity.ERROR,
                implementation =
                    Implementation(
                        FragmentViewAccessInRunIfFragmentIsAttachedDetector::class.java,
                        Scope.JAVA_FILE_SCOPE,
                    ),
            )

        private const val MESSAGE =
            "A fragment can stay attached after its view is destroyed, " +
                "so `runIfFragmentIsAttached` doesn't guarantee accessing the view is safe. " +
                "Use `runIfFragmentViewIsNotDestroyed` instead or guard view access with `?.` operator or null checks."

        private const val FRAGMENT = "androidx.fragment.app.Fragment"
    }

    override fun getApplicableMethodNames() = listOf("runIfFragmentIsAttached")

    override fun visitMethodCall(context: JavaContext, node: UCallExpression, method: PsiMethod) {
        if (method.containingClass?.qualifiedName != "org.mozilla.fenix.ext.FragmentKt") return

        val argument = node.valueArguments.singleOrNull()?.skipParenthesizedExprDown()
        val block = ((argument as? UNamedExpression)?.expression ?: argument)?.skipParenthesizedExprDown()
        (block as? ULambdaExpression)?.body?.accept(ViewAccessVisitor(context))
    }

    private class ViewAccessVisitor(private val context: JavaContext) : AbstractUastVisitor() {
        override fun visitCallExpression(node: UCallExpression): Boolean {
            if (node.methodName == "requireView") {
                val method = node.resolve()
                if (method != null && context.evaluator.isMemberInSubClassOf(method, FRAGMENT)) {
                    context.report(
                        ISSUE,
                        node,
                        context.getCallLocation(node, includeReceiver = false, includeArguments = true),
                        MESSAGE,
                    )
                }
            }
            return super.visitCallExpression(node)
        }

        override fun visitSimpleNameReferenceExpression(node: USimpleNameReferenceExpression): Boolean {
            if (node.isNonNullViewBindingProperty()) {
                context.report(ISSUE, node, context.getNameLocation(node), MESSAGE)
            }
            return super.visitSimpleNameReferenceExpression(node)
        }

        private fun USimpleNameReferenceExpression.isNonNullViewBindingProperty(): Boolean {
            val type = getExpressionType() ?: return false

            // UAST exposes Kotlin nullability as a type-use annotation.
            if (type.findAnnotation("org.jetbrains.annotations.NotNull") == null) return false

            val bindingClass = context.evaluator.getTypeClass(type) ?: return false
            if (!context.evaluator.implementsInterface(bindingClass, "androidx.viewbinding.ViewBinding")) return false

            val property = resolve() as? PsiMember ?: return false
            return context.evaluator.isMemberInSubClassOf(property, FRAGMENT)
        }
    }
}
