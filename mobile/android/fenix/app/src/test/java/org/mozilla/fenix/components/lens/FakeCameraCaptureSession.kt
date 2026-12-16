/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.components.lens

import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.params.OutputConfiguration
import android.os.Handler
import android.view.Surface

/**
 * A [CameraCaptureSession] that records calls instead of talking to a camera.
 *
 * @param closeError thrown from [close], e.g. the [java.util.concurrent.RejectedExecutionException] camera2 raises when
 *   it cannot deliver onClosed to a shut-down executor.
 */
internal class FakeCameraCaptureSession(private val closeError: RuntimeException? = null) : CameraCaptureSession() {
    var closeCount = 0
        private set

    val repeatingRequests = mutableListOf<CaptureRequest>()

    override fun close() {
        closeCount++
        closeError?.let { throw it }
    }

    override fun setRepeatingRequest(request: CaptureRequest, listener: CaptureCallback?, handler: Handler?): Int {
        repeatingRequests.add(request)
        return 0
    }

    override fun getDevice(): CameraDevice = throw UnsupportedOperationException()

    override fun prepare(surface: Surface) = Unit

    override fun finalizeOutputConfigurations(outputConfigs: MutableList<OutputConfiguration>) = Unit

    override fun capture(request: CaptureRequest, listener: CaptureCallback?, handler: Handler?): Int = 0

    override fun captureBurst(
        requests: MutableList<CaptureRequest>,
        listener: CaptureCallback?,
        handler: Handler?,
    ): Int = 0

    override fun setRepeatingBurst(
        requests: MutableList<CaptureRequest>,
        listener: CaptureCallback?,
        handler: Handler?,
    ): Int = 0

    override fun stopRepeating() = Unit

    override fun abortCaptures() = Unit

    override fun isReprocessable(): Boolean = false

    override fun getInputSurface(): Surface? = null
}
