/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.support.utils

import android.graphics.Point
import android.graphics.Rect
import android.os.Bundle
import android.os.Parcelable
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.support.utils.ext.getParcelableArrayCompat
import mozilla.components.support.utils.ext.safeCastToArrayOfT
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
class BundleTest {

    @Test
    fun `safeCastToArrayOfT with expected elements`() {
        val testArray = Array<Parcelable>(4) { Point(it, it) }

        val result = testArray.safeCastToArrayOfT<Point>()

        assertArrayEquals(testArray, result)
    }

    @Test
    fun `safeCastToArrayOfT with unexpected elements returns empty array and does not throw exception`() {
        val testArray = Array<Parcelable>(4) { Rect() }

        val result = testArray.safeCastToArrayOfT<Point>()

        assertArrayEquals(emptyArray(), result)
    }

    @Test
    fun `safeCastToArrayOfT with expected and unexpected elements returns array with only expected`() {
        val testArray = Array<Parcelable>(4) { Point(it, it) } + Rect()

        val result = testArray.safeCastToArrayOfT<Point>()

        assertEquals(4, result.size)
        assertTrue(result.isArrayOf<Point>())
    }

    @Test
    fun `getParcelableArrayCompat with expected type`() {
        val bundle = Bundle()

        val testArray = Array(4) { Point(it, it) }

        bundle.putParcelableArray(KEY, testArray)

        val result = bundle.getParcelableArrayCompat(KEY, Point::class.java)

        assertArrayEquals(testArray, result)
    }

    @Test
    @Config(sdk = [32])
    fun `getParcelableArrayCompat with unexpected type returns empty array and does not throw exception on SDK 32 and below`() {
        val bundle = Bundle()

        val testArray = Array(4) { Rect() }

        bundle.putParcelableArray(KEY, testArray)

        val result = bundle.getParcelableArrayCompat(KEY, Point::class.java)

        assertArrayEquals(emptyArray(), result)
    }

    @Test
    @Config(sdk = [32])
    fun `getParcelableArrayCompat with both expected unexpected type returns array with only expected on SDK 32 and below`() {
        val bundle = Bundle()

        val testArray = Array<Parcelable>(4) { Point(it, it) } + Rect()

        bundle.putParcelableArray(KEY, testArray)

        val result = bundle.getParcelableArrayCompat(KEY, Point::class.java)

        assertEquals(4, result?.size)
        assertTrue(result?.isArrayOf<Point>() == true)
    }

    companion object {
        private const val KEY = "test key"
    }
}
