/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.content.Context
import android.os.Build
import androidx.core.content.edit
import java.util.Locale
import java.util.UUID
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/**
 * Collects the device posture that the client sends to the console with each token request.
 *
 * Use this only for Enterprise users whose client communicates with an Enterprise admin console. Do not use it for
 * Consumer users. See the [DevicePolicyManager] for extensions on how this can be used.
 */
fun interface DevicePostureProvider {
    /**
     * Returns the posture as a JSON object.
     *
     * @param postureConfig the posture configuration from the console. It can tell which data to collect.
     */
    fun collect(postureConfig: JsonObject?): JsonObject
}

/**
 * Collects an Android version of the desktop `DevicePosture` (see `DevicePosture.sys.mjs` in enterprise-firefox).
 *
 * The top-level keys are the same as on desktop, so a console can read the posture of all platforms. Values that do not
 * apply on Android are null or empty. The `android` key has the values that only Android has.
 *
 * @param context the application context.
 * @param clientSessionId identifies this run of the application. Desktop uses the same field (`ClientSession`).
 */
class AndroidDevicePostureProvider(
    private val context: Context,
    private val clientSessionId: String = UUID.randomUUID().toString(),
) : DevicePostureProvider {
    override fun collect(postureConfig: JsonObject?): JsonObject {
        val packageInfo = context.packageManager.getPackageInfo(context.packageName, 0)
        val keyguard = context.getSystemService(KeyguardManager::class.java)
        val policyManager = context.getSystemService(DevicePolicyManager::class.java)

        val posture =
            AndroidDevicePosture(
                os =
                    PostureOs(
                        version = Build.VERSION.RELEASE,
                        sdkVersion = Build.VERSION.SDK_INT,
                        securityPatch = Build.VERSION.SECURITY_PATCH,
                        locale = Locale.getDefault().toLanguageTag(),
                    ),
                build =
                    PostureBuild(
                        id = context.packageName,
                        version = packageInfo.versionName.orEmpty(),
                        architecture = Build.SUPPORTED_ABIS.firstOrNull().orEmpty(),
                    ),
                clientSessionId = clientSessionId,
                diskEncryption =
                    PostureDiskEncryption(status = encryptionStatus(policyManager?.storageEncryptionStatus)),
                android =
                    PostureAndroid(
                        manufacturer = Build.MANUFACTURER,
                        model = Build.MODEL,
                        isDeviceSecure = keyguard?.isDeviceSecure ?: false,
                    ),
            )
        return postureJson.encodeToJsonElement(AndroidDevicePosture.serializer(), posture).jsonObject
    }

    private fun encryptionStatus(status: Int?): String =
        when (status) {
            DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE,
            DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_PER_USER -> "enabled"
            DevicePolicyManager.ENCRYPTION_STATUS_ACTIVE_DEFAULT_KEY -> "partial"
            DevicePolicyManager.ENCRYPTION_STATUS_INACTIVE -> "disabled"
            else -> "unknown"
        }

    private companion object {
        /** Desktop sends null values explicitly (for example `"machineId": null`), so this format keeps them. */
        val postureJson = Json { encodeDefaults = true }
    }
}

/** The Android posture. The field names are the same as in the desktop `DevicePosture` typedef. */
@Serializable
internal data class AndroidDevicePosture(
    val os: PostureOs,
    val security: PostureSecurity = PostureSecurity(),
    val build: PostureBuild,
    val network: PostureNetwork = PostureNetwork(),
    val extensions: List<JsonObject>? = null,
    val machineId: JsonObject? = null,
    val secureBootEnabled: Boolean = false,
    val isDomainJoined: Boolean = false,
    val presentEdrs: List<JsonObject> = emptyList(),
    val clientSessionId: String,
    val diskEncryption: PostureDiskEncryption,
    val android: PostureAndroid,
)

@Serializable
internal data class PostureOs(
    val name: String = "Android",
    val version: String,
    val sdkVersion: Int,
    val securityPatch: String,
    val locale: String,
)

/** Desktop has values only on Windows. Android has no registered security products, so all values are null. */
@Serializable
internal data class PostureSecurity(
    val antivirus: List<String>? = null,
    val antispyware: List<String>? = null,
    val firewall: List<String>? = null,
)

@Serializable internal data class PostureBuild(val id: String, val version: String, val architecture: String)

@Serializable internal data class PostureNetwork(val mobileEquipmentId: String = "", val interfaces: JsonObject? = null)

/** [status] is one of "full", "enabled", "partial", "disabled", "in-progress" or "unknown", as on desktop. */
@Serializable internal data class PostureDiskEncryption(val status: String, val method: String? = null)

@Serializable
internal data class PostureAndroid(val manufacturer: String, val model: String, val isDeviceSecure: Boolean)

/**
 * Gives a random device identifier that stays the same for this installation. Desktop Felt keeps the same value in
 * `felt.json` (`FeltStorage.getDeviceId`).
 */
class DeviceIdStorage(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /** Returns the device identifier. Makes a new identifier the first time. */
    @Synchronized
    fun getDeviceId(): String =
        prefs.getString(KEY_DEVICE_ID, null)
            ?: UUID.randomUUID().toString().also { prefs.edit { putString(KEY_DEVICE_ID, it) } }

    private companion object {
        const val PREFS_NAME = "mozac_feature_enterprise_sso"
        const val KEY_DEVICE_ID = "device_id"
    }
}
