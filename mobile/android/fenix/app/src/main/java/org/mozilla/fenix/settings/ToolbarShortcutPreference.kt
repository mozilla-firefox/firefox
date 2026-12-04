/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.content.Context
import android.util.AttributeSet
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import androidx.core.view.isVisible
import androidx.core.view.updateLayoutParams
import androidx.preference.Preference
import androidx.preference.PreferenceViewHolder
import mozilla.components.support.ktx.android.content.pixelSizeFor
import org.mozilla.fenix.GleanMetrics.CustomizationSettings
import org.mozilla.fenix.R
import org.mozilla.fenix.ext.isWideWindow
import org.mozilla.fenix.utils.view.addToRadioGroup

private val shortcutPreviewIds =
    listOf(
        R.id.toolbar_simple_shortcut_preview,
        R.id.toolbar_simple_no_shortcut_preview,
        R.id.toolbar_expanded_shortcut_preview,
    )

/**
 * Custom Preference that renders the options list. Selecting an option moves it to the top and persists to
 * SharedPreferences.
 */
internal abstract class ToolbarShortcutPreference
@JvmOverloads
constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : Preference(context, attrs) {

    init {
        layoutResource = R.layout.preference_toolbar_shortcut
        isSelectable = false
    }

    protected abstract val options: List<ShortcutOption>

    /**
     * Returns whether [option] can be selected. A disabled option is still shown but greyed out and non-clickable.
     * Defaults to `true`.
     */
    protected open fun isOptionEnabled(option: ShortcutOption): Boolean = true

    protected abstract fun readSelectedKey(): String

    protected abstract fun writeSelectedKey(key: String)

    protected abstract fun getToolbarType(): String

    /**
     * The toolbar type reported in telemetry. Separate from [getToolbarType] so a preference can reuse another type's
     * preview layout but still be reported on its own.
     */
    protected open fun getTelemetryToolbarType(): String =
        when (getToolbarType()) {
            EXPANDED_TOOLBAR_TYPE -> EXPANDED_TOOLBAR_TYPE
            else -> SIMPLE_TOOLBAR_TYPE
        }

    override fun onBindViewHolder(holder: PreferenceViewHolder) {
        super.onBindViewHolder(holder)

        val (shortcutPreviewId, selectedIconId) =
            when (getToolbarType()) {
                EXPANDED_TOOLBAR_TYPE -> R.id.toolbar_expanded_shortcut_preview to R.id.selected_expanded_shortcut_icon
                NO_SHORTCUT_SIMPLE_TOOLBAR_TYPE -> R.id.toolbar_simple_no_shortcut_preview to null
                else -> R.id.toolbar_simple_shortcut_preview to R.id.selected_simple_shortcut_icon
            }

        for (previewId in shortcutPreviewIds) {
            (holder.findViewById(previewId) as View).isVisible = previewId == shortcutPreviewId
        }
        (holder.findViewById(shortcutPreviewId) as View).updateLayoutParams<LinearLayout.LayoutParams> {
            if (context.isWideWindow()) {
                gravity = Gravity.NO_GRAVITY
                marginStart = context.pixelSizeFor(R.dimen.top_bar_alignment_margin_start)
                marginEnd = 0
            } else {
                gravity = Gravity.CENTER_HORIZONTAL
                val horizontalMargin = context.pixelSizeFor(R.dimen.radiobutton_preference_margin_start)
                marginStart = horizontalMargin
                marginEnd = horizontalMargin
            }
        }

        if (selectedIconId != null) {
            getSelectedOption().icon?.let { iconResource ->
                (holder.findViewById(selectedIconId) as ImageView).setImageResource(iconResource)
            }
        }
    }

    private fun getSelectedOption(): ShortcutOption {
        val selectedKey = readSelectedKey()
        return options.firstOrNull {
            it.key == ShortcutType.fromValue(selectedKey)
        } ?: options.first()
    }

    @Suppress("SpreadOperator")
    fun getShortcutOptions(): List<RadioButtonPreference> {
        val shortcutOptions =
            options
                .distinctBy { it.key }
                .map { newOption ->
                    createShortcutRadioButton(
                        newOption = newOption,
                        selectedOption = getSelectedOption(),
                    )
                }

        addToRadioGroup(*shortcutOptions.toTypedArray())
        return shortcutOptions
    }

    private fun createShortcutRadioButton(
        newOption: ShortcutOption,
        selectedOption: ShortcutOption,
    ): RadioButtonPreference =
        RadioButtonPreference(context).apply {
            key = newOption.key.value
            title = context.getString(newOption.label)
            isEnabled = isOptionEnabled(newOption)
            setCheckedWithoutClickListener(newOption == selectedOption)
            onClickListener {
                CustomizationSettings.toolbarShortcutSelection.record(
                    CustomizationSettings.ToolbarShortcutSelectionExtra(
                        toolbarType = getTelemetryToolbarType(),
                        item = newOption.key.value,
                    )
                )
                writeSelectedKey(newOption.key.value)
                notifyChanged()
            }
        }
}
