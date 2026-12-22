/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.webflow

import mozilla.components.concept.engine.Engine
import mozilla.components.concept.engine.EngineSession
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.support.webextensions.BuiltInWebExtensionController

/**
 * A built-in web extension data that will be facilitating the web flow.
 *
 * @property id The id of the extension.
 * @property url The url of the extension's directory.
 * @property portName The name of the native port the extension connects to.
 * @property targetUrl The starting url of the flow.
 */
data class WebFlowExtension(
    val id: String,
    val url: String,
    val portName: String,
    val targetUrl: String,
)

/**
 * Runs a web flow through the given [extension].
 *
 * @param extension The [WebFlowExtension] that runs the web flow.
 * @param engine The runtime for the extension.
 * @param engineSession The host of the web flow.
 */
class WebFlowFeature(
    private val extension: WebFlowExtension,
    private val engine: Engine,
    private val engineSession: EngineSession,
) {
    private val logger = Logger("WebFlowFeature")
    // The controller implementation should have its own concept for easier testing.
    // tracking it in https://bugzilla.mozilla.org/show_bug.cgi?id=2107143
    private val extensionController by lazy {
        BuiltInWebExtensionController(
            extensionId = extension.id,
            extensionUrl = extension.url,
            defaultPort = extension.portName,
        )
    }

    /** Starts the web flow */
    fun start() {
        extensionController.install(
            runtime = engine,
            onSuccess = {
                engineSession.loadUrl(extension.targetUrl)
            },
            onError = { error ->
                logger.error("Failed to install the web flow extension", error)
            },
        )
    }

    /** Stops the flow and releases used resources */
    fun stop() {
        extensionController.disconnectPort(engineSession)
        // Surprisingly, calling uninstall does fully remove the extensions - which makes the consecutive run of install
        // fail, tracked in https://bugzilla.mozilla.org/show_bug.cgi?id=2105504
        extensionController.uninstall(engine)
    }
}
