/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.compose.menu.ui.utils

import android.content.Context
import android.view.View
import android.view.accessibility.AccessibilityManager
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.ui.node.RootForTest
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.SemanticsPropertyReceiver
import androidx.compose.ui.semantics.getAllSemanticsNodes

/** Marks the node that [moveAccessibilityFocusToTarget] gives the accessibility focus to. */
internal val AccessibilityFocusTarget = SemanticsPropertyKey<Unit>("AccessibilityFocusTarget")

/** Marks this node as the one that [moveAccessibilityFocusToTarget] gives the accessibility focus to. */
internal fun SemanticsPropertyReceiver.accessibilityFocusTarget() {
    this[AccessibilityFocusTarget] = Unit
}

/**
 * Gives the accessibility focus to the first node marked with [accessibilityFocusTarget].
 *
 * Returns false without doing anything when no node is marked or the marked node is not visible to the user yet,
 * otherwise whether the focus was moved.
 *
 * Compose has no public API for this, so the semantics tree is reached through [RootForTest], the interface Compose's
 * own test APIs use on the view. If a Compose upgrade stops the view implementing it, this returns false and the focus
 * is not moved, which is the behaviour from before this change; the tests in `ExpandableHeaderItemTest` then fail.
 */
internal fun View.moveAccessibilityFocusToTarget(): Boolean {
    val id =
        (this as? RootForTest)
            ?.semanticsOwner
            ?.getAllSemanticsNodes(mergingEnabled = true)
            ?.firstOrNull { AccessibilityFocusTarget in it.config }
            ?.id ?: return false
    val provider = accessibilityNodeProvider ?: return false
    if (provider.createAccessibilityNodeInfo(id)?.isVisibleToUser != true) return false
    return provider.performAction(id, AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS, null)
}

/**
 * Whether a service like TalkBack lets the user explore by touch. Compose accepts the accessibility focus only then.
 */
internal fun Context.isTouchExplorationEnabled() =
    getSystemService(AccessibilityManager::class.java)?.isTouchExplorationEnabled == true
