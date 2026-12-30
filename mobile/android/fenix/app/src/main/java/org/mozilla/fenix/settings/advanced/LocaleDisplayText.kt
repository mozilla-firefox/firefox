/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import java.util.Locale
import org.mozilla.fenix.utils.LocaleUtils

/**
 * The text shown for a locale in the language settings list.
 *
 * @property title The locale name, in its own language.
 * @property subtitle The locale name, in the device language.
 */
internal data class LocaleDisplayText(val title: String, val subtitle: String)

/** Returns the title and subtitle shown for this locale in the language settings list. */
internal fun Locale.toLocaleDisplayText(): LocaleDisplayText {
    val chineseScript =
        when {
            language != "zh" -> null
            country == "CN" -> "zh-Hans"
            country == "TW" -> "zh-Hant"
            else -> null
        }

    if (chineseScript != null) {
        val scriptLocale = Locale.forLanguageTag(chineseScript)
        return LocaleDisplayText(
            title = scriptLocale.getDisplayName(this).capitalize(this),
            subtitle = scriptLocale.displayName.capitalize(Locale.getDefault()),
        )
    }

    return LocaleDisplayText(
        // Capitalisation is done using the rules of the appropriate locale (endonym and exonym).
        title = LocaleUtils.getDisplayName(this),
        // Show the given locale using the device locale for the subtitle.
        subtitle = getProperDisplayName(),
    )
}

/** Returns the subtitle shown under the "Follow device language" entry for this system locale. */
internal fun Locale.toSystemLocaleSubtitle(): String =
    when (script) {
        "Hant" -> Locale.forLanguageTag("zh-Hant").displayName.capitalize(Locale.getDefault())
        "Hans" -> Locale.forLanguageTag("zh-Hans").displayName.capitalize(Locale.getDefault())
        // Use the device locale for the system locale subtitle.
        else -> getDisplayName(this).capitalize(this)
    }

/**
 * Returns whether the list entry for [locale] should be shown as selected.
 *
 * @param locale The locale of the list entry.
 * @param selectedLocale The locale currently selected in the app.
 * @param isDefault Whether the entry is the "Follow device language" entry.
 * @param isSystemDefaultSelected Whether the app currently follows the device language.
 */
internal fun isLocaleSelected(
    locale: Locale,
    selectedLocale: Locale,
    isDefault: Boolean,
    isSystemDefaultSelected: Boolean,
): Boolean = locale == selectedLocale && isDefault == isSystemDefaultSelected

/** Similar to Kotlin's capitalize with locale parameter, but that method is currently experimental */
private fun String.capitalize(locale: Locale): String {
    return substring(0, 1).uppercase(locale) + substring(1)
}

/** Returns the locale in the selected language, with fallback to English name */
private fun Locale.getProperDisplayName(): String {
    val displayName = this.displayName.capitalize(Locale.getDefault())
    if (displayName.equals(this.toString(), ignoreCase = true)) {
        return LocaleUtils.LOCALE_TO_DISPLAY_ENGLISH_NAME_MAP[this.toString()] ?: displayName
    }
    return displayName
}
