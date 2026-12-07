/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.content.Context
import android.util.AttributeSet
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.dp
import mozilla.components.compose.settings.accessibility.FontSizePreference

/**
 * A custom [ComposePreference] hosting a slider for font size control.
 *
 * @param context The context used to initialize the preference.
 * @param attrs Optional attribute set applied from XML.
 */
class ComposeTextSizePreference(
    context: Context,
    attrs: AttributeSet? = null,
) : ComposePreference(context, attrs) {

    private var isSliderEnabled by mutableStateOf(true)

    @Composable
    override fun Content() {
        // Converts the stored factor (1.0) into a UI-friendly percentage (100.0).
        val initialPercentage = getPersistedFloat(1.0f) * 100f

        var sliderValue by remember(initialPercentage) { mutableFloatStateOf(initialPercentage) }

        FontSizePreference(
            // The values used to align with the top bar
            contentPadding = PaddingValues(start = 72.dp, top = 16.dp, end = 16.dp, bottom = 16.dp),
            isEnabled = isSliderEnabled,
            value = sliderValue,
            onValueChange = { newValue ->
                sliderValue = newValue
            },
            onValueChangeFinished = {
                // Converts back to the stored factor (1.0).
                val newFactor = sliderValue / 100f
                if (callChangeListener(newFactor)) {
                    persistFloat(newFactor)
                }
            },
        )
    }

    /**
     * Updates whether or not the slider is enabled.
     *
     * @param isEnabled New enabled state.
     */
    fun setIsSliderEnabled(isEnabled: Boolean) {
        this.isSliderEnabled = isEnabled
    }
}
