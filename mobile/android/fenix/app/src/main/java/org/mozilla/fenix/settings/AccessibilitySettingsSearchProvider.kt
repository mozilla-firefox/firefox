/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.content.Context
import androidx.annotation.StringRes
import mozilla.components.compose.settings.R as composeSettingsR
import mozilla.components.compose.settings.accessibility.AccessibilitySettingsItem
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.settingssearch.PreferenceFileInformation
import org.mozilla.fenix.settings.settingssearch.SettingsSearchItem
import org.mozilla.fenix.settings.settingssearch.SettingsSearchProvider

/** [SettingsSearchProvider] for making the "Accessibility" settings discoverable in settings search. */
object AccessibilitySettingsSearchProvider : SettingsSearchProvider {

    private val preferenceFileInformation = PreferenceFileInformation.AccessibilityPreferences

    private val entries =
        listOf(
            Entry(
                item = AccessibilitySettingsItem.AUTO_SIZE,
                titleRes = composeSettingsR.string.preference_accessibility_auto_size,
                summaryRes = composeSettingsR.string.preference_accessibility_auto_size_summary,
                keyRes = R.string.pref_key_accessibility_auto_size,
            ),
            Entry(
                item = AccessibilitySettingsItem.FONT_SIZE,
                titleRes = composeSettingsR.string.preference_accessibility_font_size_title,
                summaryRes = composeSettingsR.string.preference_accessibility_text_size_summary,
                keyRes = R.string.pref_key_accessibility_font_scale,
            ),
            Entry(
                item = AccessibilitySettingsItem.FORCE_ZOOM,
                titleRes = composeSettingsR.string.preference_accessibility_force_enable_zoom,
                summaryRes = composeSettingsR.string.preference_accessibility_force_enable_zoom_summary,
                keyRes = R.string.pref_key_accessibility_force_enable_zoom,
            ),
        )

    override fun getSearchItems(context: Context): List<SettingsSearchItem> = entries.map { entry ->
        SettingsSearchItem(
            title = context.getString(entry.titleRes),
            summary = context.getString(entry.summaryRes),
            preferenceKey = context.getString(entry.keyRes),
            categoryHeader = context.getString(preferenceFileInformation.categoryHeaderResourceId),
            preferenceFileInformation = preferenceFileInformation,
        )
    }

    /**
     * Returns the [AccessibilitySettingsItem] for a preference key from one of the [getSearchItems] results, or `null`
     * if [preferenceKey] is `null` or unknown.
     */
    fun itemForPreferenceKey(context: Context, preferenceKey: String?): AccessibilitySettingsItem? =
        entries.firstOrNull { context.getString(it.keyRes) == preferenceKey }?.item

    private data class Entry(
        val item: AccessibilitySettingsItem,
        @param:StringRes val titleRes: Int,
        @param:StringRes val summaryRes: Int,
        @param:StringRes val keyRes: Int,
    )
}
