/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.advanced

import android.view.View
import androidx.annotation.VisibleForTesting
import androidx.core.view.isVisible
import androidx.recyclerview.widget.RecyclerView
import java.util.Locale
import org.mozilla.fenix.R
import org.mozilla.fenix.databinding.LocaleSettingsItemBinding

class LocaleViewHolder(
    view: View,
    selectedLocale: Locale,
    private val interactor: LocaleSettingsViewInteractor,
    localeSelectionChecker: LocaleSelectionChecker,
) : BaseLocaleViewHolder(view, selectedLocale, localeSelectionChecker) {

    private val binding = LocaleSettingsItemBinding.bind(view)

    override fun bind(locale: Locale) {
        val displayText = locale.toLocaleDisplayText()
        binding.localeTitleText.text = displayText.title
        binding.localeSubtitleText.text = displayText.subtitle
        binding.localeSelectedIcon.isVisible = isCurrentLocaleSelected(locale, isDefault = false)

        itemView.setOnClickListener {
            interactor.onLocaleSelected(locale)
        }
    }
}

class SystemLocaleViewHolder(
    view: View,
    selectedLocale: Locale,
    private val interactor: LocaleSettingsViewInteractor,
    localeSelectionChecker: LocaleSelectionChecker,
) : BaseLocaleViewHolder(view, selectedLocale, localeSelectionChecker) {

    private val binding = LocaleSettingsItemBinding.bind(view)

    override fun bind(locale: Locale) {
        binding.localeTitleText.text = itemView.context.getString(R.string.default_locale_text)
        binding.localeSubtitleText.text = locale.toSystemLocaleSubtitle()
        binding.localeSelectedIcon.isVisible = isCurrentLocaleSelected(locale, isDefault = true)
        itemView.setOnClickListener {
            interactor.onDefaultLocaleSelected()
        }
    }
}

abstract class BaseLocaleViewHolder(
    view: View,
    private val selectedLocale: Locale,
    private val localeSelectionChecker: LocaleSelectionChecker,
) : RecyclerView.ViewHolder(view) {

    @VisibleForTesting(otherwise = VisibleForTesting.PROTECTED)
    internal fun isCurrentLocaleSelected(locale: Locale, isDefault: Boolean): Boolean {
        return isLocaleSelected(
            locale = locale,
            selectedLocale = selectedLocale,
            isDefault = isDefault,
            isSystemDefaultSelected = localeSelectionChecker.isDefaultLocaleSelected(itemView.context),
        )
    }

    abstract fun bind(locale: Locale)
}
