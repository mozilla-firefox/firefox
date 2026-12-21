/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.browser.toolbar.display

import android.animation.LayoutTransition
import android.content.Context
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import android.text.Spanned
import android.util.AttributeSet
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import androidx.annotation.VisibleForTesting
import androidx.core.view.isVisible
import mozilla.components.browser.toolbar.BrowserToolbar
import mozilla.components.browser.toolbar.R
import mozilla.components.concept.toolbar.Toolbar
import mozilla.components.support.ktx.android.view.pixelSizeFor

/** View displaying the URL and optionally the title of a website. */
internal class OriginView
@JvmOverloads
constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0,
) : LinearLayout(context, attrs, defStyleAttr) {
    internal lateinit var toolbar: BrowserToolbar

    private val domainPath = Path()
    private val domainBounds = RectF()

    private val textSizeUrlNormal = context.resources.getDimension(R.dimen.mozac_browser_toolbar_url_textsize)
    private val textSizeUrlWithTitle =
        context.resources.getDimension(R.dimen.mozac_browser_toolbar_url_with_title_textsize)
    private val textSizeTitle = context.resources.getDimension(R.dimen.mozac_browser_toolbar_title_textsize)

    @VisibleForTesting(otherwise = VisibleForTesting.PRIVATE)
    internal val urlView =
        TextView(context).apply {
            id = R.id.mozac_browser_toolbar_url_view
            setTextSize(TypedValue.COMPLEX_UNIT_PX, textSizeUrlNormal)
            gravity = Gravity.CENTER_VERTICAL

            setSingleLine()
            isClickable = true
            isFocusable = true

            textDirection = TEXT_DIRECTION_LTR
            layoutDirection = LAYOUT_DIRECTION_LTR

            setOnClickListener {
                if (onUrlClicked()) {
                    toolbar.editMode()
                }
            }

            val fadingEdgeSize = pixelSizeFor(R.dimen.mozac_browser_toolbar_url_fading_edge_size)

            setFadingEdgeLength(fadingEdgeSize)
            isHorizontalFadingEdgeEnabled = fadingEdgeSize > 0
        }

    @VisibleForTesting(otherwise = VisibleForTesting.PRIVATE)
    internal val titleView =
        TextView(context).apply {
            id = R.id.mozac_browser_toolbar_title_view
            visibility = GONE

            setTextSize(
                TypedValue.COMPLEX_UNIT_PX,
                textSizeTitle,
            )
            gravity = Gravity.CENTER_VERTICAL

            setSingleLine()

            val fadingEdgeSize = pixelSizeFor(R.dimen.mozac_browser_toolbar_url_fading_edge_size)

            setFadingEdgeLength(fadingEdgeSize)
            isHorizontalFadingEdgeEnabled = fadingEdgeSize > 0
        }

    init {
        orientation = VERTICAL

        setVerticalGravity(Gravity.CENTER_VERTICAL)

        addView(
            titleView,
            LayoutParams(
                LayoutParams.MATCH_PARENT,
                LayoutParams.WRAP_CONTENT,
            ),
        )

        addView(
            urlView,
            LayoutParams(
                LayoutParams.MATCH_PARENT,
                LayoutParams.WRAP_CONTENT,
            ),
        )

        layoutTransition = LayoutTransition()
    }

    internal var title: String
        get() = titleView.text.toString()
        set(value) {
            titleView.text = value

            titleView.isVisible = value.isNotEmpty()

            urlView.setTextSize(
                TypedValue.COMPLEX_UNIT_PX,
                if (value.isNotEmpty()) {
                    textSizeUrlWithTitle
                } else {
                    textSizeUrlNormal
                },
            )
        }

    internal var onUrlClicked: () -> Boolean = { true }

    fun setOnUrlLongClickListener(handler: ((View) -> Boolean)?) {
        urlView.isLongClickable = true
        titleView.isLongClickable = true

        urlView.setOnLongClickListener(handler)
        titleView.setOnLongClickListener(handler)
    }

    /** Scrolls the URL view to ensure the registrable domain is visible. */
    @VisibleForTesting
    internal fun scrollToShowRegistrableDomain() {
        val text = urlView.text

        val spans =
            (text as? Spanned)?.getSpans(
                0,
                text.length,
                Toolbar.RegistrableDomainColorSpan::class.java,
            )

        if (spans?.size == 1) {
            val registrableDomainSpan =
                (urlView.text as? Spanned)
                    ?.getSpans(
                        0,
                        text.length,
                        Toolbar.RegistrableDomainColorSpan::class.java,
                    )
                    ?.getOrNull(0)

            val urlViewWidth = urlView.width
            val domainEnd =
                registrableDomainEnd(
                    text.getSpanStart(registrableDomainSpan),
                    text.getSpanEnd(registrableDomainSpan),
                )

            val halfFadingEdgeSize = urlView.horizontalFadingEdgeLength / 2

            if (domainEnd > urlViewWidth - halfFadingEdgeSize) {
                urlView.scrollTo((domainEnd - urlViewWidth + halfFadingEdgeSize).toInt(), 0)
                return
            }
        }

        urlView.scrollTo(0, 0)
    }

    /**
     * Returns the x coordinate of the right edge of the characters [start, end) as they are drawn, or 0 when there is
     * no text layout yet.
     */
    @VisibleForTesting
    internal fun registrableDomainEnd(start: Int, end: Int): Float {
        val layout = urlView.layout ?: return 0f
        val textLength = layout.text.length
        val safeStart = start.coerceIn(0, textLength)
        val safeEnd = end.coerceIn(safeStart, textLength)
        if (safeStart == safeEnd) return 0f

        layout.getSelectionPath(safeStart, safeEnd, domainPath)
        domainPath.computeBounds(domainBounds, true)
        return domainBounds.right
    }

    internal var url: CharSequence
        get() = urlView.text
        set(value) {
            urlView.text = value

            scrollToShowRegistrableDomain()
        }

    /** Sets the colour of the text to be displayed when the URL of the toolbar is empty. */
    var hintColor: Int
        get() = urlView.currentHintTextColor
        set(value) {
            urlView.setHintTextColor(value)
        }

    /** Sets the text to be displayed when the URL of the toolbar is empty. */
    var hint: String
        get() = urlView.hint.toString()
        set(value) {
            urlView.hint = value
        }

    /** Sets the colour of the text for title displayed in the toolbar. */
    var titleColor: Int
        get() = urlView.currentTextColor
        set(value) {
            titleView.setTextColor(value)
        }

    /** Sets the colour of the text for the URL/search term displayed in the toolbar. */
    var textColor: Int
        get() = urlView.currentTextColor
        set(value) {
            urlView.setTextColor(value)
        }

    /** Sets the size of the text for the title displayed in the toolbar. */
    var titleTextSize: Float
        get() = titleView.textSize
        set(value) {
            titleView.textSize = value
        }

    /** Sets the size of the text for the URL/search term displayed in the toolbar. */
    var textSize: Float
        get() = urlView.textSize
        set(value) {
            urlView.textSize = value
        }

    /** Sets the typeface of the text for the URL/search term displayed in the toolbar. */
    var typeface: Typeface?
        get() = urlView.typeface
        set(value) {
            urlView.typeface = value
        }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        urlView.post {
            scrollToShowRegistrableDomain()
        }
    }
}
