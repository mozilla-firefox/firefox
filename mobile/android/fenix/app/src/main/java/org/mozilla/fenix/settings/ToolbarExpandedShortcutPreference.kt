/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings

import android.content.Context
import android.util.AttributeSet
import org.mozilla.fenix.ext.components
import org.mozilla.fenix.nimbus.FxNimbus

const val EXPANDED_TOOLBAR_TYPE = "expanded"

internal class ToolbarExpandedShortcutPreference
@JvmOverloads
constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ToolbarShortcutPreference(context, attrs) {
    var isTranslationsFeatureEnabled: Boolean = false

    override val options: List<ShortcutOption>
        get() = expandedShortcutOptions.filterNot {
            it.key == ShortcutType.TRANSLATE && !isTranslationsFeatureAvailable
        }

    override fun readSelectedKey(): String = context.components.settings.toolbarExpandedShortcutKey

    override fun writeSelectedKey(key: String) {
        context.components.settings.toolbarExpandedShortcutKey = key
    }

    override fun getToolbarType(): String = EXPANDED_TOOLBAR_TYPE

    private val isTranslationsFeatureAvailable: Boolean
        get() {
            val browserStore = this.context.components.core.store
            val isTranslationEngineSupported = browserStore.state.translationEngine.isEngineSupported ?: false

            return isTranslationEngineSupported &&
                isTranslationsFeatureEnabled &&
                FxNimbus.features.translations.value().mainFlowToolbarEnabled
        }
}
