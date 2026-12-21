/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.browser.toolbar.display

import android.app.Activity
import android.graphics.Color
import android.os.Looper
import android.text.SpannableStringBuilder
import android.text.SpannableStringBuilder.SPAN_INCLUSIVE_INCLUSIVE
import android.text.style.ForegroundColorSpan
import android.view.View.MeasureSpec
import android.view.ViewGroup
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlin.math.max
import mozilla.components.concept.toolbar.Toolbar
import mozilla.components.support.test.robolectric.testContext
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.GraphicsMode

@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class OriginViewRtlDomainTest {

    private fun createView() = OriginView(testContext)

    private fun layOut(view: OriginView) {
        view.measure(
            MeasureSpec.makeMeasureSpec(200, MeasureSpec.EXACTLY),
            MeasureSpec.makeMeasureSpec(100, MeasureSpec.EXACTLY),
        )
        view.layout(0, 0, 200, 100)
    }

    private fun spanned(url: String, domain: String): SpannableStringBuilder {
        val start = url.indexOf(domain)
        return SpannableStringBuilder(url).apply {
            setSpan(ForegroundColorSpan(Color.GREEN), 0, length, SPAN_INCLUSIVE_INCLUSIVE)
            setSpan(
                Toolbar.RegistrableDomainColorSpan(Color.RED),
                start,
                start + domain.length,
                SPAN_INCLUSIVE_INCLUSIVE,
            )
        }
    }

    private fun assertScrolledToRightToLeftDomainEnd(view: OriginView, url: String, domain: String) {
        val layout = view.urlView.layout!!
        val start = url.indexOf(domain)
        val edge = max(layout.getPrimaryHorizontal(start), layout.getSecondaryHorizontal(start))

        assertScrolledTo(view, edge)
    }

    private fun assertScrolledToLeftToRightDomainEnd(view: OriginView, url: String, domain: String) {
        val layout = view.urlView.layout!!
        val end = url.indexOf(domain) + domain.length
        val edge = max(layout.getPrimaryHorizontal(end), layout.getSecondaryHorizontal(end))

        assertScrolledTo(view, edge)
    }

    private fun assertScrolledTo(view: OriginView, edge: Float) {
        val halfFade = view.urlView.horizontalFadingEdgeLength / 2
        val width = view.urlView.width

        assertTrue("domain edge $edge must be beyond width $width minus half fade $halfFade", edge > width - halfFade)
        assertEquals((edge - width + halfFade).toInt().toFloat(), view.urlView.scrollX.toFloat(), 1f)
    }

    private fun checkRightToLeftDomain(url: String, domain: String) {
        val view = createView()
        layOut(view)

        view.url = spanned(url, domain)

        assertScrolledToRightToLeftDomainEnd(view, url, domain)
    }

    @Test
    fun `scrolls to the end of a right-to-left domain followed by a fragment of digits`() {
        checkRightToLeftDomain("http://login.accounts.paypal.com.קקק.קום/#000000000000", "קקק.קום")
    }

    @Test
    fun `scrolls to the end of a right-to-left domain followed by a path of digits`() {
        checkRightToLeftDomain("http://login.accounts.paypal.com.مثال.مصر/0000000000", "مثال.مصر")
    }

    @Test
    fun `scrolls to the end of a right-to-left domain followed by a port and a path of digits`() {
        checkRightToLeftDomain("http://login.accounts.paypal.com.קקק.קום:65535/00000", "קקק.קום")
    }

    @Test
    fun `scrolls to the end of a right-to-left domain that is followed by digits and a Latin path`() {
        checkRightToLeftDomain(
            "http://login.accounts.paypal.com.קקק.קום/#000000000000/abcdefghijklmnop",
            "קקק.קום",
        )
    }

    @Test
    fun `scrolls to the end of a right-to-left domain followed by a Latin path`() {
        checkRightToLeftDomain("http://login.accounts.paypal.com.קקק.קום/abcdefghijkl", "קקק.קום")
    }

    @Test
    fun `scrolls to the end of a left-to-right domain followed by digits`() {
        val url = "http://login.accounts.paypal.com.secure-verify.example.com/#000000000000"
        val domain = "example.com"
        val view = createView()
        layOut(view)

        view.url = spanned(url, domain)

        assertScrolledToLeftToRightDomainEnd(view, url, domain)
    }

    @Test
    fun `scrolls to the end of a right-to-left domain when the URL is set before the view is laid out`() {
        val url = "http://login.accounts.paypal.com.קקק.קום/#000000000000"
        val domain = "קקק.קום"
        val controller = Robolectric.buildActivity(Activity::class.java).create()
        val activity = controller.get()
        val view = OriginView(activity)

        view.url = spanned(url, domain)
        activity.setContentView(view, ViewGroup.LayoutParams(200, 100))
        controller.start().resume().visible()
        shadowOf(Looper.getMainLooper()).idle()

        try {
            assertScrolledToRightToLeftDomainEnd(view, url, domain)
        } finally {
            controller.pause().stop().destroy()
        }
    }
}
