/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash

import android.content.Context
import androidx.annotation.Keep
import java.io.FileInputStream
import java.io.IOException
import java.net.URL
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromStream
import kotlinx.serialization.json.jsonObject
import mozilla.components.support.base.log.logger.Logger

private fun needsMinidumpAnalyzer(extrasFile: String): Boolean {
    return runCatching {
        FileInputStream(extrasFile).use {
            @OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
            !Json.decodeFromStream<JsonObject>(it).containsKey("StackTraces")
        }
    }
        .getOrElse { ex ->
            // The possible exceptions are:
            // - `FileNotFoundException`: no file, so minidump analyzer will fail; return false
            // - `IllegalArgumentException` or `kotlinx.serialization.SerializationException`: the file is not a valid
            //   JSON object, so minidump analyzer will fail to augment it; return false
            // - `IOException`: it's possible minidump analyzer won't encounter the same issue; return true
            ex is IOException
        }
}

/** Invoke native crash tools. */
internal class NativeCrashTools {
    class MetricsTested {
        var tested = false
    }

    inner class CrashPingTools {
        constructor(
            context: Context,
            buildId: String?,
            displayVersion: String?,
            serverEndpoint: String?,
            pingUploadEnabled: Boolean,
        ) {
            NativeCrashTools.nativeInitCrashping(
                java.io.File(context.filesDir, "crashtools_glean").path,
                context.packageName,
                buildId,
                displayVersion,
                serverEndpoint,
                pingUploadEnabled,
            )
        }

        /** Send a crash ping. If an error occurs, it is logged by the native code but nothing else is done. */
        fun sendCrashPing(extrasJson: String) {
            nativeSendPing(extrasJson)
        }

        /** Set whether ping upload is enabled or not. */
        fun setPingCollectionEnabled(enabled: Boolean) {
            nativeSetPingCollectionEnabled(enabled)
        }

        /** Test-only: get the metric values as a JSON string before the next crash ping is sent. */
        fun testMetricValuesBeforeNextSend(callback: JsonObject.() -> Unit): MetricsTested {
            val ret = MetricsTested()
            nativeTestMetricValuesBeforeNextSend { metricsJson ->
                callback(Json.parseToJsonElement(metricsJson).jsonObject)
                ret.tested = true
            }
            return ret
        }
    }

    companion object {
        private val logger = Logger("crash/NativeCrashTools")

        @Volatile private var loaded: Boolean = false
        @Volatile private var instance: NativeCrashTools? = null

        @Volatile private var crashpingToolsInitialized: Boolean = false
        @Volatile private var crashpingToolsInstance: CrashPingTools? = null

        // `analyzeMinidump` relies on the callers using it to be within the same process. We could (with some
        // hoop-jumping) verify the process is `crashReportingProcess`, though this would fail in tests without
        // additional logic. Instead, there's a warning in the service definitions in the manifest.
        private var analyzeMinidumpLock = Any()

        /** Load the native crate tools. If the native library is not found, returns null. */
        fun load(): NativeCrashTools? {
            if (loaded) {
                return instance
            }
            synchronized(this) {
                if (!loaded) {
                    try {
                        System.loadLibrary("crashtools")
                        logger.debug("loaded crashtools native library")
                        instance = NativeCrashTools()
                    } catch (e: UnsatisfiedLinkError) {
                        logger.error("failed to load crashtools native library", e)
                    } finally {
                        // Whether loaded successfully or not, we will not try again.
                        loaded = true
                    }
                }
                return instance
            }
        }

        // detekt doesn't know that we call this from the native code.
        @Suppress("UnusedPrivateMember")
        @JvmStatic
        // Make sure this method isn't removed by proguard since it needs to be called via JNI
        @Keep
        private fun postRequest(url: String, body: ByteArray, headers: Map<String, String>): Int {
            val url = URL(url)
            val urlConnection = url.openConnection() as java.net.HttpURLConnection
            return urlConnection.run {
                var response: Int
                try {
                    setDoOutput(true)
                    setRequestMethod("POST")
                    setFixedLengthStreamingMode(body.size)
                    for ((k, v) in headers) {
                        setRequestProperty(k, v)
                    }
                    getOutputStream().write(body)
                    response = getResponseCode()
                } finally {
                    disconnect()
                }
                response
            }
        }

        @JvmStatic
        @Throws(IOException::class)
        private external fun nativeInitCrashping(
            dataPath: String,
            appId: String,
            buildId: String?,
            displayVersion: String?,
            serverEndpoint: String?,
            pingUploadEnabled: Boolean,
        )
    }

    /**
     * Run the minidump analyzer. If an error occurs, it is logged but nothing else is done (because the minidump
     * analyzer is best-effort to augment crash information).
     */
    fun analyzeMinidump(minidumpPath: String, extrasPath: String, allThreads: Boolean) {
        // This may potentially be called concurrently by separate services (GleanCrashReporterService and
        // MozillaSocorroService). Since they might modify the same file (in the same way, for now, as allThreads is
        // always `false`), make sure only one runs. They are in the same process, so we can use a synchronized block.
        // In practice, this should happen very rarely, if ever: telemetry is sent immediately, while reports require
        // user intervention.
        synchronized(analyzeMinidumpLock) {
            if (!needsMinidumpAnalyzer(extrasPath)) {
                return
            }

            nativeAnalyzeMinidump(minidumpPath, extrasPath, allThreads)?.let {
                logger.error("error running minidump analyzer: $it")
            }
        }
    }

    /**
     * Get the [CrashPingTools] for interacting with crash ping functionality.
     *
     * The [buildId] and [displayVersion] don't have default null values because valid crash pings should have this
     * information. However, for example, in tests they can be null without hard errors.
     */
    fun crashPingTools(
        context: Context,
        buildId: String?,
        displayVersion: String?,
        serverEndpoint: String? = null,
        pingUploadEnabled: Boolean = true,
    ): CrashPingTools? {
        if (crashpingToolsInitialized) {
            return crashpingToolsInstance
        }
        synchronized(NativeCrashTools) {
            if (!crashpingToolsInitialized) {
                try {
                    crashpingToolsInstance =
                        CrashPingTools(context, buildId, displayVersion, serverEndpoint, pingUploadEnabled)
                } catch (e: IOException) {
                    logger.error("failed to initialize crashtools native library", e)
                } finally {
                    // Whether successfully initialized or not, we will not try again.
                    crashpingToolsInitialized = true
                }
            }
            return crashpingToolsInstance
        }
    }

    private external fun nativeAnalyzeMinidump(minidumpPath: String, extrasPath: String, allThreads: Boolean): String?

    private external fun nativeSendPing(extrasJson: String)

    private external fun nativeSetPingCollectionEnabled(enabled: Boolean)

    private external fun nativeTestMetricValuesBeforeNextSend(callback: (metricsJson: String) -> Unit)
}
