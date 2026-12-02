/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.annotation.StringDef
import java.util.Locale
import java.util.UUID
import java.util.concurrent.TimeUnit
import mozilla.components.concept.base.crash.Breadcrumb
import mozilla.components.lib.crash.db.CrashReporterUnableToRestoreException
import mozilla.components.lib.crash.runtimetagproviders.ExperimentData
import mozilla.components.lib.crash.service.CrashReport.Annotation
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.support.utils.ext.getParcelableArrayListCompat
import mozilla.components.support.utils.ext.packageManagerCompatHelper
import org.json.JSONArray

// Intent extra used to store crash data under when passing crashes in Intent objects
private const val INTENT_CRASH = "mozilla.components.lib.crash.CRASH"

// Uncaught exception crash intent extras
private const val INTENT_EXCEPTION = "exception"

// Breadcrumbs intent extras
private const val INTENT_BREADCRUMBS = "breadcrumbs"

// Crash timestamp intent extras
private const val INTENT_CRASH_TIMESTAMP = "crashTimestamp"

// Crash runtime tag extras
private const val INTENT_RUNTIME_TAGS = "runtimeTags"

// Native code crash intent extras (Mirroring GeckoView values)
private const val INTENT_UUID = "uuid"
private const val INTENT_MINIDUMP_PATH = "minidumpPath"
private const val INTENT_EXTRAS_PATH = "extrasPath"
private const val INTENT_PROCESS_VISIBILITY = "processVisibility"
private const val INTENT_PROCESS_TYPE = "processType"
private const val INTENT_REMOTE_TYPE = "remoteType"

/**
 * Reads the crash timestamp from the bundle, falling back to [now] when the bundle does not carry one. Declared at the
 * top level so the [now] default is an injectable parameter default.
 */
private fun Bundle.getCrashTimestamp(now: Long = System.currentTimeMillis()): Long =
    getLong(INTENT_CRASH_TIMESTAMP, now)

private val logger = Logger("mozac/Crash")

/** Crash types that are handled by this library. */
sealed class Crash {
    /** Unique ID identifying this crash. */
    abstract val uuid: String

    /** Runtime tags that should be attached to any report associated with this crash. */
    abstract val runtimeTags: Map<String, String>

    /** Breadcrumbs associated with the crash to send with the crash report */
    abstract val breadcrumbs: ArrayList<Breadcrumb>

    /** Timestamp time of when the crash happened */
    abstract val timestamp: Long

    /** Convenience accessor to get the value from the RELEASE RuntimeTag. */
    val release: String
        get() = runtimeTags[RuntimeTag.RELEASE] ?: "N/A"

    /** Convenience accessor to get the value from the VERSION_NAME RuntimeTag. */
    val versionName: String
        get() = runtimeTags[RuntimeTag.VERSION_NAME] ?: release

    /** Convenience accessor to get the value from the GECKOVIEW_VERSION RuntimeTag. */
    val geckoViewVersion: String
        get() = runtimeTags[RuntimeTag.GECKOVIEW_VERSION] ?: versionName

    /** Convenience accessor to get the value from the BUILD_ID RuntimeTag. */
    val buildId: String
        get() = runtimeTags[RuntimeTag.BUILD_ID] ?: "N/A"

    /** Convenience accessor to get the value from the GIT RuntimeTag. */
    val gitHash: String
        get() = runtimeTags[RuntimeTag.GIT] ?: "N/A"

    /** Convenience accessor to get the value from the AC_VERSION RuntimeTag. */
    val acVersion: String
        get() = runtimeTags[RuntimeTag.AC_VERSION] ?: "N/A"

    /** Convenience accessor to get the value from the AS_VERSION RuntimeTag. */
    val asVersion: String
        get() = runtimeTags[RuntimeTag.AS_VERSION] ?: "N/A"

    /** Convenience accessor to get the value from the GLEAN_VERSION RuntimeTag. */
    val gleanVersion: String
        get() = runtimeTags[RuntimeTag.GLEAN_VERSION] ?: "N/A"

    /** Convenience accessor to get the value from the LOCALE RuntimeTag. */
    val locale: String
        get() = runtimeTags[RuntimeTag.LOCALE] ?: "N/A"

    /** Convenience accessor to get the value from the START_TIME RuntimeTag. */
    val startTime: String
        get() = runtimeTags[RuntimeTag.START_TIME] ?: "N/A"

    /** Convenience accessor to get the value from the VERSION_CODE RuntimeTag. */
    val versionCode: String
        get() = runtimeTags[RuntimeTag.VERSION_CODE] ?: "N/A"

    /** Convenience accessor to get the experiment data from the EXPERIMENT_DATA RuntimeTag. */
    val experimentData: ExperimentData?
        get() =
            runtimeTags[RuntimeTag.EXPERIMENT_DATA]?.let {
                ExperimentData.fromJsonString(it)
            }

    /** Convenience accessor to get the timestamp, in seconds as a string. */
    val crashTime: String
        get() = TimeUnit.MILLISECONDS.toSeconds(timestamp).toString()

    /** Convenience accessor to get if this was a fatal crash. */
    val isFatalCrash: Boolean
        get() =
            when (this) {
                is UncaughtExceptionCrash -> true
                is NativeCodeCrash -> this.isFatal
            }

    /** Convenience accessor to get if this is a native code crash. */
    val isNativeCodeCrash: Boolean
        get() = this is NativeCodeCrash

    /** Convenience accessor to get the minidump file path. */
    val miniDumpFilePath: String?
        get() = (this as? NativeCodeCrash)?.minidumpPath

    /** Convenience accessor to get extras file path. */
    val extrasFilePath: String?
        get() = (this as? NativeCodeCrash)?.extrasPath

    /** Convenience accessor to get the Java throwable of the crash. */
    val javaThrowable: Throwable?
        get() = (this as? UncaughtExceptionCrash)?.throwable

    /** Convenience accessor to the breadcrumbs as a JSONArray. */
    val breadcrumbsJson: JSONArray
        get() {
            val breadcrumbsJson = JSONArray()
            for (breadcrumb in breadcrumbs) {
                breadcrumbsJson.put(breadcrumb.toJson())
            }
            return breadcrumbsJson
        }

    /**
     * Helper data class to provide package info for `commonAnnotations`.
     *
     * @property packageName The name of the Android package.
     * @property installTimeSeconds The install time of the Android package.
     */
    internal data class AppPackageInfo(
        val packageName: String,
        val installTimeSeconds: Long?,
    ) {
        companion object {
            /** Create an `AppPackageInfo` from a `Context`. */
            fun from(applicationContext: Context): AppPackageInfo {
                val packageManager = applicationContext.packageManagerCompatHelper

                val packageName = applicationContext.packageName
                val installTimeSeconds =
                    try {
                        val packageInfo = packageManager.getPackageInfoCompat(packageName, 0)
                        TimeUnit.MILLISECONDS.toSeconds(packageInfo.lastUpdateTime)
                    } catch (e: PackageManager.NameNotFoundException) {
                        logger.error("Error getting package info", e)
                        null
                    }

                return AppPackageInfo(
                    packageName = packageName,
                    installTimeSeconds = installTimeSeconds,
                )
            }
        }
    }

    /**
     * Crash annotations common among pings and reports.
     *
     * This doesn't necessarily include all of the common annotations (there is still work to do to reduce duplication),
     * and these should only be used if the annotations aren't already present in a crash's extras file (if present, for
     * native crashes).
     *
     * Set `useRuntimeTags` to `false` to avoid annotations that rely on runtimeTags values. This includes:
     * - `ApplicationBuildID`
     * - `StartupTime`
     */
    internal fun commonAnnotations(
        appPackageInfo: AppPackageInfo,
        useRuntimeTags: Boolean = true,
    ): Iterator<Pair<Annotation, String>> = iterator {
        // Android platform information
        yield(Annotation.Android_Board to Build.BOARD)
        yield(Annotation.Android_Brand to Build.BRAND)
        if (Build.SUPPORTED_ABIS.isNotEmpty()) {
            yield(Annotation.Android_CPU_ABI to Build.SUPPORTED_ABIS[0])
            if (Build.SUPPORTED_ABIS.size >= 2) {
                yield(Annotation.Android_CPU_ABI2 to Build.SUPPORTED_ABIS[1])
            }
        }
        yield(Annotation.Android_Device to Build.DEVICE)
        yield(Annotation.Android_Display to Build.DISPLAY)
        yield(Annotation.Android_Fingerprint to Build.FINGERPRINT)
        yield(Annotation.Android_Hardware to Build.HARDWARE)
        yield(Annotation.Android_Manufacturer to Build.MANUFACTURER)
        yield(Annotation.Android_Model to Build.MODEL)
        yield(Annotation.Android_PackageName to appPackageInfo.packageName)
        yield(Annotation.Android_Version to "${Build.VERSION.SDK_INT} (${Build.VERSION.CODENAME})")

        // System information
        yield(Annotation.OS to "Android")
        yield(Annotation.OSVersion to "${Build.VERSION.SDK_INT}")
        yield(Annotation.CPUArchitecture to Crash.CPU_ARCH)
        yield(Annotation.useragent_locale to Locale.getDefault().toLanguageTag())

        // Time annotations
        appPackageInfo.installTimeSeconds?.let { yield(Annotation.InstallTime to it.toString()) }
        if (useRuntimeTags && startTime != "N/A") {
            yield(Annotation.StartupTime to startTime)
        }
        yield(Annotation.CrashTime to crashTime)

        // Application info
        if (useRuntimeTags) {
            yield(Annotation.ApplicationBuildID to versionCode)
        }

        // Crash info
        yield(Annotation.CrashEventID to uuid)
    }

    /**
     * A crash caused by an uncaught exception.
     *
     * @property timestamp Time of when the crash happened.
     * @property throwable The [Throwable] that caused the crash.
     * @property breadcrumbs List of breadcrumbs to send with the crash report.
     * @property runtimeTags Runtime tags that should be attached to any report associated with this crash.
     * @property uuid Unique ID identifying this crash.
     */
    data class UncaughtExceptionCrash(
        override val timestamp: Long,
        val throwable: Throwable,
        override val breadcrumbs: ArrayList<Breadcrumb>,
        override val runtimeTags: Map<String, String> = emptyMap(),
        override val uuid: String = UUID.randomUUID().toString(),
    ) : Crash() {
        override fun toBundle() =
            Bundle().apply {
                putString(INTENT_UUID, uuid)
                putByteArray(INTENT_EXCEPTION, throwable.serialize())
                putLong(INTENT_CRASH_TIMESTAMP, timestamp)
                putParcelableArrayList(INTENT_BREADCRUMBS, breadcrumbs)
                putSerializable(INTENT_RUNTIME_TAGS, HashMap(runtimeTags))
            }

        companion object {
            @Suppress("UNCHECKED_CAST", "DEPRECATION")
            internal fun fromBundle(bundle: Bundle): UncaughtExceptionCrash {
                return UncaughtExceptionCrash(
                    uuid = bundle.getString(INTENT_UUID) as String,
                    throwable =
                        bundle.getByteArray(INTENT_EXCEPTION)?.deserializeThrowable()
                            ?: CrashReporterUnableToRestoreException("Unable to restore throwable from bundle"),
                    breadcrumbs =
                        bundle.getParcelableArrayListCompat(
                            INTENT_BREADCRUMBS,
                            Breadcrumb::class.java,
                        ) ?: arrayListOf(),
                    timestamp = bundle.getCrashTimestamp(),
                    runtimeTags =
                        bundle.getSerializable(INTENT_RUNTIME_TAGS) as? HashMap<String, String> ?: hashMapOf(),
                )
            }
        }
    }

    /**
     * A crash that happened in native code.
     *
     * @property timestamp Time of when the crash happened.
     * @property minidumpPath Path to a Breakpad minidump file containing information about the crash.
     * @property extrasPath Path to a file containing extra metadata about the crash. The file contains key-value pairs
     *   in the form `Key=Value`. Be aware, it may contain sensitive data such as the URI that was loaded at the time of
     *   the crash.
     * @property processVisibility The type of process the crash occurred in. Affects whether or not the crash is fatal
     *   or whether the application can recover from it.
     * @property processType The name of the type of process the crash occurred in. This matches the process types
     *   reported by gecko.
     * @property breadcrumbs List of breadcrumbs to send with the crash report.
     * @property remoteType The type of child process (when available).
     * @property runtimeTags Runtime tags that should be attached to any report associated with this crash.
     * @property uuid Unique ID identifying this crash.
     */
    data class NativeCodeCrash(
        override val timestamp: Long,
        val minidumpPath: String?,
        val extrasPath: String?,
        @param:ProcessVisibility val processVisibility: String?,
        val processType: String?,
        override val breadcrumbs: ArrayList<Breadcrumb>,
        val remoteType: String?,
        override val runtimeTags: Map<String, String> = emptyMap(),
        override val uuid: String = UUID.randomUUID().toString(),
    ) : Crash() {
        override fun toBundle() =
            Bundle().apply {
                putString(INTENT_UUID, uuid)
                putString(INTENT_MINIDUMP_PATH, minidumpPath)
                putString(INTENT_EXTRAS_PATH, extrasPath)
                putString(INTENT_PROCESS_VISIBILITY, processVisibility)
                putString(INTENT_PROCESS_TYPE, processType)
                putLong(INTENT_CRASH_TIMESTAMP, timestamp)
                putParcelableArrayList(INTENT_BREADCRUMBS, breadcrumbs)
                putString(INTENT_REMOTE_TYPE, remoteType)
                putSerializable(INTENT_RUNTIME_TAGS, HashMap(runtimeTags))
            }

        /**
         * Whether the crash was fatal or not: If true, the main application process was affected by the crash. If
         * false, only an internal process used by Gecko has crashed and the application may be able to recover.
         */
        val isFatal: Boolean
            get() = processVisibility == PROCESS_VISIBILITY_MAIN

        companion object {
            /** Indicates a crash occurred in the main process and is therefore fatal. */
            const val PROCESS_VISIBILITY_MAIN = "MAIN"

            /**
             * Indicates a crash occurred in a foreground child process. The application may be able to recover from
             * this crash, but it was likely noticeable to the user.
             */
            const val PROCESS_VISIBILITY_FOREGROUND_CHILD = "FOREGROUND_CHILD"

            /**
             * Indicates a crash occurred in a background child process. This should have been recovered from
             * automatically, and will have had minimal impact to the user, if any.
             */
            const val PROCESS_VISIBILITY_BACKGROUND_CHILD = "BACKGROUND_CHILD"

            /** Process visibility strings. */
            @StringDef(
                PROCESS_VISIBILITY_MAIN,
                PROCESS_VISIBILITY_FOREGROUND_CHILD,
                PROCESS_VISIBILITY_BACKGROUND_CHILD,
            )
            @Retention(AnnotationRetention.SOURCE)
            annotation class ProcessVisibility

            @Suppress("UNCHECKED_CAST", "DEPRECATION")
            internal fun fromBundle(bundle: Bundle) =
                NativeCodeCrash(
                    uuid = bundle.getString(INTENT_UUID) ?: UUID.randomUUID().toString(),
                    minidumpPath = bundle.getString(INTENT_MINIDUMP_PATH, null),
                    extrasPath = bundle.getString(INTENT_EXTRAS_PATH, null),
                    processVisibility = bundle.getString(INTENT_PROCESS_VISIBILITY, PROCESS_VISIBILITY_MAIN),
                    processType = bundle.getString(INTENT_PROCESS_TYPE, "main"),
                    breadcrumbs =
                        bundle.getParcelableArrayListCompat(
                            INTENT_BREADCRUMBS,
                            Breadcrumb::class.java,
                        ) ?: arrayListOf(),
                    remoteType = bundle.getString(INTENT_REMOTE_TYPE, null),
                    timestamp = bundle.getCrashTimestamp(),
                    runtimeTags =
                        bundle.getSerializable(INTENT_RUNTIME_TAGS) as? HashMap<String, String> ?: hashMapOf(),
                )
        }
    }

    internal abstract fun toBundle(): Bundle

    internal fun fillIn(intent: Intent) {
        intent.putExtra(INTENT_CRASH, toBundle())
    }

    /** Returns a new crash with the passed in tags added */
    fun withTags(tags: Map<String, String>): Crash {
        return when (this) {
            is NativeCodeCrash -> this.copy(runtimeTags = runtimeTags.toMutableMap().apply { putAll(tags) })

            is UncaughtExceptionCrash -> this.copy(runtimeTags = runtimeTags.toMutableMap().apply { putAll(tags) })
        }
    }

    companion object {
        /**
         * The CPU architecture to associate with crashes. This returns a string suitable for the CPUArchitecture crash
         * annotation.
         */
        val CPU_ARCH: String by lazy {
            when (Build.SUPPORTED_ABIS.getOrNull(0)) {
                "x86" -> "x86"
                "x86_64" -> "amd64"
                "arm64-v8a" -> "arm64"
                "armeabi-v7a" -> "arm"
                else -> "unknown"
            }
        }

        fun fromIntent(intent: Intent): Crash {
            val bundle = intent.getBundleExtra(INTENT_CRASH)!!

            return if (bundle.containsKey(INTENT_MINIDUMP_PATH)) {
                NativeCodeCrash.fromBundle(bundle)
            } else {
                UncaughtExceptionCrash.fromBundle(bundle)
            }
        }

        fun isCrashIntent(intent: Intent) = intent.extras?.containsKey(INTENT_CRASH) ?: false
    }
}

/** Interface used when implemented to provide tags to attach to crashes at runtime */
interface RuntimeTagProvider {

    /**
     * When invoked, should return relevant runtime tags
     *
     * @return relevant runtime tags
     */
    operator fun invoke(): Map<String, String>
}

/** Namespace for RuntimeTag keys */
object RuntimeTag {
    // We initially used this tag for the version name as it was labeled RELEASE in
    // Sentry. We will address this in Bug 1989492.
    const val RELEASE = "release"

    const val START_TIME = "start_time"
    const val GIT = "git_hash"
    const val AC_VERSION = "ac_version"
    const val AS_VERSION = "as_version"
    const val GLEAN_VERSION = "glean_version"
    const val LOCALE = "locale"
    const val BUILD_ID = "build_id"
    const val VERSION_CODE = "version_code"
    const val VERSION_NAME = "version_name"
    const val GECKOVIEW_VERSION = "geckoview_version"
    const val EXPERIMENT_DATA = "experiment_data"
}
