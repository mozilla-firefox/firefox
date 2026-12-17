/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.settings.account

import android.content.Context
import android.util.AttributeSet
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.PreviewLightDark
import androidx.preference.PreferenceViewHolder
import mozilla.components.compose.base.LinkTextState
import mozilla.components.compose.base.PromoCard
import org.mozilla.fenix.R
import org.mozilla.fenix.settings.ComposePreference
import org.mozilla.fenix.theme.FirefoxTheme

/** A [ComposePreference] showing the dismissible notice explaining that Sync choices apply per device. */
class PerDeviceSyncNoticePreference
@JvmOverloads
constructor(
    context: Context,
    attrs: AttributeSet? = null,
) : ComposePreference(context, attrs) {

    var onShown: (() -> Unit)? = null
    var onLearnMoreClick: (() -> Unit)? = null
    var onDismiss: (() -> Unit)? = null

    private var hasReportedShown = false

    override fun onBindViewHolder(holder: PreferenceViewHolder) {
        super.onBindViewHolder(holder)
        if (!hasReportedShown) {
            hasReportedShown = true
            onShown?.invoke()
        }
    }

    @Composable
    override fun Content() {
        PerDeviceSyncNotice(
            onLearnMoreClick = { onLearnMoreClick?.invoke() },
            onDismiss = { onDismiss?.invoke() },
        )
    }
}

@Composable
internal fun PerDeviceSyncNotice(
    onLearnMoreClick: () -> Unit,
    onDismiss: () -> Unit,
) {
    val learnMore = stringResource(R.string.per_device_sync_notice_learn_more)
    PromoCard(
        modifier =
            Modifier.padding(
                    horizontal = FirefoxTheme.layout.space.static200,
                    vertical = FirefoxTheme.layout.space.static100,
                )
                .fillMaxWidth()
                .wrapContentWidth()
                .widthIn(max = FirefoxTheme.layout.size.containerMaxWidth)
                .clip(MaterialTheme.shapes.large)
                .testTag(AccountSettingsTestTag.PER_DEVICE_SYNC_NOTICE),
        description = stringResource(R.string.per_device_sync_notice_message),
        footer = learnMore to LinkTextState(text = learnMore, url = "", onClick = { onLearnMoreClick() }),
        verticalAlignment = Alignment.Top,
        closeButtonContentDescription = stringResource(R.string.content_description_close_button),
        onDismiss = onDismiss,
    )
}

@PreviewLightDark
@Composable
private fun PerDeviceSyncNoticePreview() {
    FirefoxTheme {
        Surface {
            PerDeviceSyncNotice(
                onLearnMoreClick = {},
                onDismiss = {},
            )
        }
    }
}
