/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.media.middleware

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.annotation.VisibleForTesting
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import kotlinx.coroutines.CoroutineScope
import mozilla.components.browser.state.action.BrowserAction
import mozilla.components.browser.state.action.ContentAction
import mozilla.components.browser.state.action.CustomTabListAction
import mozilla.components.browser.state.action.TabListAction
import mozilla.components.browser.state.state.BrowserState
import mozilla.components.browser.state.state.TabSessionState
import mozilla.components.concept.engine.media.RecordingDevice
import mozilla.components.feature.media.R
import mozilla.components.feature.media.notification.MediaNotificationChannel
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.support.base.android.NotificationsDelegate
import mozilla.components.support.base.android.OnPermissionGranted
import mozilla.components.support.base.ids.SharedIdsHelper
import mozilla.components.support.utils.SwitchTabIntent
import mozilla.components.ui.icons.R as iconsR

private const val NOTIFICATION_TAG = "mozac.feature.media.recordingDevices"
private const val NOTIFICATION_ID = 1
private const val PENDING_INTENT_TAG = "mozac.feature.media.pendingintent"

/**
 * Middleware for displaying an ongoing notification while recording devices (camera, microphone) are used by web
 * content.
 *
 * Tapping the notification launches the app with [SwitchTabIntent.ACTION_SWITCH_TAB] and the ID of a recording tab in
 * [SwitchTabIntent.EXTRA_TAB_ID], the selected tab if it is recording. The app has to handle that intent to bring the
 * user to the tab, as it does for the media notification. The tab ID is kept up to date while the notification is
 * showing, except after the user dismissed it: it then comes back with a reminder once the reminder delay has passed.
 *
 * @param context Android [Context] used to build and post the notification.
 * @param notificationsDelegate [NotificationsDelegate] used to post the notification.
 * @param scope [CoroutineScope] in which the reminder delay after a dismissal runs.
 */
class RecordingDevicesMiddleware(
    private val context: Context,
    private val notificationsDelegate: NotificationsDelegate,
    scope: CoroutineScope,
) : Middleware<BrowserState, BrowserAction> {
    private var isShowingNotification: Boolean = false
    private var postedTabId: String? = null
    private var postedIsReminder: Boolean = false

    @Volatile private var isDismissed: Boolean = false

    @Volatile private var isRecording: Boolean = false

    @Volatile private var store: Store<BrowserState, BrowserAction>? = null

    private val dismissReceiver =
        NotificationDismissedReceiver(context, scope, onDismissed = { isDismissed = true }) {
            store?.let {
                synchronized(it) {
                    isShowingNotification = false
                    isDismissed = false
                    process(it, true)
                }
            }
        }

    override fun invoke(
        store: Store<BrowserState, BrowserAction>,
        next: (BrowserAction) -> Unit,
        action: BrowserAction,
    ) {
        next(action)
        if (this.store == null) {
            this.store = store
        }

        // Whenever the recording devices of a tab change or tabs get added/removed then process
        // the current list and show/hide the notification.
        if (action is ContentAction.SetRecordingDevices || action is TabListAction || action is CustomTabListAction) {
            process(store, false)
        }
    }

    private fun process(
        store: Store<BrowserState, BrowserAction>,
        isReminder: Boolean,
    ) {
        val devices =
            (store.state.tabs + store.state.customTabs)
                .map { tab -> tab.content.recordingDevices }
                .flatten()
                .filter { device -> device.status == RecordingDevice.Status.RECORDING }
                .distinctBy { device -> device.type }

        val recordingTabs = store.state.tabs.filter { it.isRecording() }
        val recordingTabId =
            (recordingTabs.find { it.id == store.state.selectedTabId } ?: recordingTabs.firstOrNull())?.id

        val isUsingCamera = devices.find { it.type == RecordingDevice.Type.CAMERA } != null
        val isUsingMicrophone = devices.find { it.type == RecordingDevice.Type.MICROPHONE } != null

        val recordingState =
            when {
                isUsingCamera && isUsingMicrophone -> RecordingState.CameraAndMicrophone
                isUsingCamera -> RecordingState.Camera
                isUsingMicrophone -> RecordingState.Microphone
                else -> RecordingState.None
            }

        updateNotification(
            recordingState,
            isReminder,
            recordingTabId,
        )
    }

    private fun TabSessionState.isRecording() =
        content.recordingDevices.any { it.status == RecordingDevice.Status.RECORDING }

    @VisibleForTesting(otherwise = VisibleForTesting.PRIVATE)
    internal fun updateNotification(
        recordingState: RecordingState,
        isReminder: Boolean = false,
        recordingTabId: String? = null,
    ) {
        isRecording = recordingState.isRecording
        if (recordingState.isRecording && shouldPostNotification(recordingTabId)) {
            val showAsReminder = if (isShowingNotification) postedIsReminder else isReminder
            showNotification(
                context,
                recordingState,
                notificationsDelegate,
                showAsReminder,
                recordingTabId,
            ) {
                if (isRecording) {
                    dismissReceiver.register()
                    isShowingNotification = true
                    postedTabId = recordingTabId
                    postedIsReminder = showAsReminder
                } else {
                    NotificationManagerCompat.from(context).cancel(NOTIFICATION_TAG, NOTIFICATION_ID)
                }
            }
        } else if (!recordingState.isRecording && isShowingNotification) {
            hideNotification()
            isShowingNotification = false
            isDismissed = false
            postedTabId = null
            postedIsReminder = false
        }
    }

    /**
     * Whether to post the notification: when it isn't showing, or when it is showing and still has to point at a
     * different tab. A dismissed notification waits for its reminder instead.
     */
    private fun shouldPostNotification(recordingTabId: String?): Boolean {
        if (!isShowingNotification) return true
        return !isDismissed && recordingTabId != postedTabId
    }

    private fun hideNotification() {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_TAG, NOTIFICATION_ID)
        dismissReceiver.unregister()
    }

    private fun showNotification(
        context: Context,
        recordingState: RecordingState,
        notificationsDelegate: NotificationsDelegate,
        isReminder: Boolean = false,
        recordingTabId: String? = null,
        onPermissionGranted: OnPermissionGranted,
    ) {
        val channelId = MediaNotificationChannel.ensureChannelExists(context)

        val intent =
            context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                if (recordingTabId != null) {
                    action = SwitchTabIntent.ACTION_SWITCH_TAB
                    putExtra(SwitchTabIntent.EXTRA_TAB_ID, recordingTabId)
                }
            } ?: throw IllegalStateException("Package has no launcher intent")

        val pendingIntent =
            PendingIntent.getActivity(
                context,
                SharedIdsHelper.getIdForTag(context, PENDING_INTENT_TAG),
                intent,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )

        val dismissPendingIntent =
            PendingIntent.getBroadcast(
                context,
                0,
                Intent(ACTION_RECORDING_DEVICES_NOTIFICATION_DISMISSED),
                PendingIntent.FLAG_IMMUTABLE,
            )

        val textResource =
            if (isReminder) {
                context.getString(
                    recordingState.reminderTextResource,
                    context.packageManager.getApplicationLabel(context.applicationInfo).toString(),
                )
            } else {
                context.getString(recordingState.textResource)
            }

        val notification =
            NotificationCompat.Builder(context, channelId)
                .setSmallIcon(recordingState.iconResource)
                .setContentTitle(context.getString(recordingState.titleResource))
                .setContentText(textResource)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setContentIntent(pendingIntent)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setDeleteIntent(dismissPendingIntent)
                .build()

        notificationsDelegate.notify(
            NOTIFICATION_TAG,
            NOTIFICATION_ID,
            notification,
            onPermissionGranted = onPermissionGranted,
        )
    }
}

internal sealed class RecordingState {
    abstract val iconResource: Int
    abstract val titleResource: Int
    abstract val textResource: Int
    abstract val reminderTextResource: Int

    val isRecording
        get() = this !is None

    object CameraAndMicrophone : RecordingState() {
        override val iconResource = iconsR.drawable.mozac_ic_camera_24
        override val titleResource = R.string.mozac_feature_media_sharing_camera_and_microphone
        override val textResource = R.string.mozac_feature_media_sharing_camera_and_microphone_text
        override val reminderTextResource = R.string.mozac_feature_media_sharing_camera_and_microphone_reminder_text_2
    }

    object Camera : RecordingState() {
        override val iconResource = iconsR.drawable.mozac_ic_camera_24
        override val titleResource = R.string.mozac_feature_media_sharing_camera
        override val textResource = R.string.mozac_feature_media_sharing_camera_text
        override val reminderTextResource = R.string.mozac_feature_media_sharing_camera_reminder_text
    }

    object Microphone : RecordingState() {
        override val iconResource = iconsR.drawable.mozac_ic_microphone_24
        override val titleResource = R.string.mozac_feature_media_sharing_microphone
        override val textResource = R.string.mozac_feature_media_sharing_microphone_text
        override val reminderTextResource = R.string.mozac_feature_media_sharing_microphone_reminder_text_2
    }

    object None : RecordingState() {
        override val iconResource: Int
            get() = throw UnsupportedOperationException()

        override val titleResource: Int
            get() = throw UnsupportedOperationException()

        override val textResource: Int
            get() = throw UnsupportedOperationException()

        override val reminderTextResource: Int
            get() = throw UnsupportedOperationException()
    }
}
