/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.concept.engine.media

/**
 * Details of the video a picture-in-picture window is requested for.
 *
 * @property videoWidth Width of the video.
 * @property videoHeight Height of the video.
 */
data class PictureInPictureVideoDetails(
    val videoWidth: Int,
    val videoHeight: Int,
)
