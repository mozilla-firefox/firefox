/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.tooling.lint

import com.android.tools.lint.checks.infrastructure.LintDetectorTest
import com.android.tools.lint.detector.api.Detector
import com.android.tools.lint.detector.api.Issue
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.JUnit4

@RunWith(JUnit4::class)
class FragmentViewAccessInRunIfFragmentIsAttachedDetectorTest : LintDetectorTest() {
    override fun getDetector(): Detector = FragmentViewAccessInRunIfFragmentIsAttachedDetector()

    override fun getIssues(): List<Issue> = listOf(FragmentViewAccessInRunIfFragmentIsAttachedDetector.ISSUE)

    private val stubs =
        arrayOf(
            kotlin(
                    """
                    package androidx.fragment.app

                    import android.content.Context
                    import android.view.View

                    open class Fragment {
                        val context: Context? = null
                        val view: View? = null
                        fun requireView(): View = view!!
                    }
                    """
                )
                .indented(),
            kotlin(
                    "src/org/mozilla/fenix/ext/Fragment.kt",
                    """
                    package org.mozilla.fenix.ext

                    import androidx.fragment.app.Fragment

                    internal inline fun Fragment.runIfFragmentIsAttached(block: () -> Unit) {
                        this.context?.let {
                            block()
                        }
                    }

                    internal inline fun Fragment.runIfFragmentViewIsNotDestroyed(block: () -> Unit) {
                        this.view?.let { block() }
                    }
                    """,
                )
                .indented(),
            kotlin(
                    """
                    package androidx.viewbinding

                    import android.view.View

                    interface ViewBinding {
                        val root: View
                    }
                    """
                )
                .indented(),
        )

    @Test
    fun `reports requireView inside runIfFragmentIsAttached`() {
        lint()
            .files(
                *stubs,
                kotlin(
                        """
                        package test

                        import androidx.fragment.app.Fragment
                        import org.mozilla.fenix.ext.runIfFragmentIsAttached

                        class MyFragment : Fragment() {
                            fun update() {
                                runIfFragmentIsAttached {
                                    requireView()
                                }
                            }
                        }
                        """
                    )
                    .indented(),
            )
            .run()
            .expect(
                """
                src/test/MyFragment.kt:9: Error: A fragment can stay attached after its view is destroyed, so runIfFragmentIsAttached doesn't guarantee accessing the view is safe. Use runIfFragmentViewIsNotDestroyed instead or guard view access with ?. operator or null checks. [FragmentViewAccessInRunIfFragmentIsAttached]
                            requireView()
                            ~~~~~~~~~~~~~
                1 error
                """
                    .trimIndent()
            )
    }

    @Test
    fun `reports a binding with an inferred non-null type inside runIfFragmentIsAttached`() {
        lint()
            .files(
                *stubs,
                kotlin(
                        """
                        package test

                        import android.view.View
                        import androidx.fragment.app.Fragment
                        import androidx.viewbinding.ViewBinding
                        import org.mozilla.fenix.ext.runIfFragmentIsAttached

                        class MyFragment : Fragment() {
                            private var _binding: ScreenBinding? = null
                            private val binding get() = _binding!!

                            fun update() {
                                runIfFragmentIsAttached {
                                    binding.root
                                }
                            }
                        }

                        class ScreenBinding(override val root: View) : ViewBinding
                        """
                    )
                    .indented(),
            )
            .run()
            .expect(
                """
                src/test/MyFragment.kt:14: Error: A fragment can stay attached after its view is destroyed, so runIfFragmentIsAttached doesn't guarantee accessing the view is safe. Use runIfFragmentViewIsNotDestroyed instead or guard view access with ?. operator or null checks. [FragmentViewAccessInRunIfFragmentIsAttached]
                            binding.root
                            ~~~~~~~
                1 error
                """
                    .trimIndent()
            )
    }

    @Test
    fun `ignores nullable or unrelated accesses and accesses outside runIfFragmentIsAttached`() {
        lint()
            .files(
                *stubs,
                kotlin(
                        """
                        package test

                        import android.view.View
                        import androidx.fragment.app.Fragment
                        import androidx.viewbinding.ViewBinding
                        import org.mozilla.fenix.ext.runIfFragmentIsAttached
                        import org.mozilla.fenix.ext.runIfFragmentViewIsNotDestroyed

                        class MyFragment : Fragment() {
                            private var _binding: ViewBinding? = null
                            private val binding get() = _binding!!

                            fun update() {
                                requireView()
                                binding.root
                                runIfFragmentViewIsNotDestroyed { binding.root }
                                runIfFragmentIsAttached {
                                    navigate()
                                    view?.invalidate()
                                    view!!.invalidate()
                                    _binding?.root
                                    _binding!!.root
                                    _binding?.let { it.root }
                                }
                            }

                            @Suppress("FragmentViewAccessInRunIfFragmentIsAttached")
                            fun suppressed() {
                                runIfFragmentIsAttached { requireView() }
                            }

                            private fun navigate() = Unit
                        }
                        """
                    )
                    .indented(),
                kotlin(
                        """
                        package unrelated

                        import androidx.fragment.app.Fragment

                        inline fun Fragment.runIfFragmentIsAttached(block: () -> Unit) = this.context?.let { block() }

                        fun Fragment.render() = runIfFragmentIsAttached { requireView() }
                        """
                    )
                    .indented(),
            )
            .run()
            .expectClean()
    }
}
