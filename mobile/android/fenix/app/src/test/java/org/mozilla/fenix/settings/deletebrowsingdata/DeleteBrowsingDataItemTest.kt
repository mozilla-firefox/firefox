/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.deletebrowsingdata

import android.os.Parcelable
import android.util.SparseArray
import android.view.View
import android.widget.LinearLayout
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mozilla.fenix.R
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class DeleteBrowsingDataItemTest {

    @Test
    fun `WHEN the view is created THEN its layout is inflated into it rather than into a wrapper`() {
        val view = DeleteBrowsingDataItem(testContext)

        assertSame(view, view.findViewById<View>(R.id.checkbox).parent)
    }

    @Test
    fun `GIVEN two items with different ticks WHEN their saved state is restored THEN each keeps its own tick`() {
        val firstId = View.generateViewId()
        val secondId = View.generateViewId()
        val saved = SparseArray<Parcelable>()
        createItems(firstId, secondId).saveHierarchyState(saved)

        val restored = createItems(firstId, secondId)
        restored.restoreHierarchyState(saved)

        assertTrue(restored.findViewById<DeleteBrowsingDataItem>(firstId).isChecked)
        assertFalse(restored.findViewById<DeleteBrowsingDataItem>(secondId).isChecked)
    }

    private fun createItems(firstId: Int, secondId: Int) =
        LinearLayout(testContext).apply {
            addView(
                DeleteBrowsingDataItem(testContext).apply {
                    id = firstId
                    isChecked = true
                }
            )
            addView(
                DeleteBrowsingDataItem(testContext).apply {
                    id = secondId
                    isChecked = false
                }
            )
        }
}
