/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.pictureinpicture

import mozilla.components.support.base.Component
import mozilla.components.support.base.facts.Action
import mozilla.components.support.base.facts.Fact
import mozilla.components.support.base.facts.collect

/** Facts emitted for telemetry related to picture-in-picture. */
class PictureInPictureFacts {
    /** Items that specify which part of picture-in-picture was interacted with. */
    object Items {
        const val WINDOW = "window"
    }

    /** Keys used in the metadata of picture-in-picture facts. */
    object MetadataKeys {
        const val APP_FOREGROUND = "app_foreground"
    }
}

private fun emitPictureInPictureFact(action: Action, metadata: Map<String, Any>? = null) =
    Fact(Component.FEATURE_PICTUREINPICTURE, action, PictureInPictureFacts.Items.WINDOW, metadata = metadata).collect()

internal fun emitWindowShownFact() = emitPictureInPictureFact(Action.DISPLAY)

internal fun emitWindowExpandedFact(isAppInForeground: Boolean) =
    emitPictureInPictureFact(
        Action.CLICK,
        mapOf(PictureInPictureFacts.MetadataKeys.APP_FOREGROUND to isAppInForeground),
    )

internal fun emitWindowDismissedFact(isAppInForeground: Boolean) =
    emitPictureInPictureFact(
        Action.CANCEL,
        mapOf(PictureInPictureFacts.MetadataKeys.APP_FOREGROUND to isAppInForeground),
    )
