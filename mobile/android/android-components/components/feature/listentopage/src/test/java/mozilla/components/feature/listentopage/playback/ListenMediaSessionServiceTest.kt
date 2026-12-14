/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

@file:OptIn(UnstableApi::class)

package mozilla.components.feature.listentopage.playback

import android.annotation.SuppressLint
import android.app.Activity
import android.app.ActivityManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ActivityInfo
import android.os.Bundle
import android.os.Looper
import android.os.Process
import android.view.KeyEvent
import androidx.annotation.OptIn
import androidx.core.app.NotificationCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaLibraryInfo
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaController
import androidx.media3.session.MediaNotification
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommand
import androidx.test.ext.junit.runners.AndroidJUnit4
import mozilla.components.feature.listentopage.ListenAction
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import mozilla.components.support.test.whenever
import mozilla.components.ui.icons.R as iconsR
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController
import org.robolectric.shadows.ShadowAppTask

@RunWith(AndroidJUnit4::class)
class ListenMediaSessionServiceTest {

    // Every service a test started, each holding a session. A session left open keeps its id, which no session built
    // later in the same process can then take.
    private val services = mutableListOf<ServiceController<ListenMediaSessionService>>()
    private val browserActivity = ComponentName(testContext, "BrowserActivity")
    private val launcherAlias = ComponentName(testContext, "App")
    private val customTabActivity = ComponentName(testContext, "CustomTabActivity")

    @After
    fun tearDown() {
        ListenMediaSessionService.onAction = null
        services.forEach {
            try {
                it.destroy()
            } catch (_: Throwable) {}
        }
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun `test that swiping the app out of the recents list ends the service`() {
        val service = startService()

        service.onTaskRemoved(null)

        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    //  Test to cover scenario where Listen to page is opened from a shortcut - bug 2086312
    @Test
    fun `test that removing a task excluded from recents leaves the reading playing`() {
        val service = startReading()

        service.onTaskRemoved(taskExcludedFromRecents())

        assertFalse(shadowOf(service).isStoppedBySelf)
        assertTrue(service.isPlaybackOngoing)
    }

    //  Test to cover scenario where Listen to page is opened from a shortcut - bug 2086312
    @Test
    fun `test that removing a task excluded from recents ends the service when nothing is playing`() {
        val service = startService()

        service.onTaskRemoved(null)

        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @OptIn(UnstableApi::class)
    @Test
    fun `test that removing a custom tab task keeps reading while the alias browser task is open`() {
        val service = startReading()
        registerLauncher()
        openTasks(launcherAlias, customTabActivity)

        service.onTaskRemoved(taskOf(customTabActivity))

        assertFalse(shadowOf(service).isStoppedBySelf)
        assertTrue(service.isPlaybackOngoing)
    }

    @OptIn(UnstableApi::class)
    @Test
    fun `test that removing a custom tab task keeps reading while the target browser task is open`() {
        val service = startReading()
        registerLauncher()
        openTasks(browserActivity, customTabActivity)

        service.onTaskRemoved(taskOf(customTabActivity))

        assertFalse(shadowOf(service).isStoppedBySelf)
        assertTrue(service.isPlaybackOngoing)
    }

    @Test
    fun `test that removing the browser task ends the reading even when a custom tab task is open`() {
        val service = startReading()
        registerLauncher()
        openTasks(customTabActivity)

        service.onTaskRemoved(taskOf(launcherAlias))

        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @Test
    fun `test that removing a task with no root intent ends the reading`() {
        val service = startReading()
        registerLauncher()
        openTasks()

        service.onTaskRemoved(null)

        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @Test
    fun `test that the service ends rather than come back from being killed with nothing to play`() {
        val service = startService()

        val restart = service.onStartCommand(null, 0, 1)

        assertEquals(Service.START_NOT_STICKY, restart)
        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    /**
     * A stale notification or a headset play key starts the service as a foreground service. Android crashes the app
     * unless the service then calls `startForeground`, even when it has nothing to play.
     */
    @Test
    fun `test that a play intent reaching a service with nothing to play takes the foreground and ends`() {
        val service = startService()

        service.onStartCommand(mediaButton(KeyEvent.KEYCODE_MEDIA_PLAY), 0, 1)
        shadowOf(Looper.getMainLooper()).idle()

        // Robolectric forgets the foreground notification once it is removed, so this checks for its removal.
        assertTrue(shadowOf(service).isForegroundStopped)
        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    @Test
    fun `test that dismissing the notification ends the service`() {
        val service = startService()
        val dismissal = mediaButton().putExtra(MediaNotification.NOTIFICATION_DISMISSED_EVENT_KEY, true)

        service.onStartCommand(dismissal, 0, 1)

        assertTrue(shadowOf(service).isStoppedBySelf)
    }

    // Bug 2084728
    @Test
    fun `test that the notification is not granted the stop command`() {
        val session = startSession()

        val result =
            ListenSessionCallback(
                    sessionPlayer = session.player as SessionPlayer,
                    ownPackage = testContext.packageName,
                    onAction = {},
                )
                .onConnect(session, notificationController())

        assertFalse(result.availablePlayerCommands.contains(Player.COMMAND_STOP))
        assertTrue(result.availablePlayerCommands.contains(Player.COMMAND_PLAY_PAUSE))
    }

    // Bug 2084728
    @Test
    fun `test that a controller other than the notification is still granted the stop command`() {
        val session = startSession()

        val result =
            ListenSessionCallback(session.player as SessionPlayer, ownPackage = testContext.packageName, onAction = {})
                .onConnect(session, controllerFrom(testContext.packageName))

        assertTrue(result.availablePlayerCommands.contains(Player.COMMAND_STOP))
    }

    @Test
    fun `test that a notification control leaves the service running`() {
        val service = startReading()

        service.onStartCommand(mediaButton(), 0, 1)

        assertFalse(shadowOf(service).isStoppedBySelf)
    }

    @Test
    // Posts a notification directly to stand in for the one the service must take away.
    @SuppressLint("NotifyUsage")
    fun `test that a notification update landing after the playback ended takes the notification away`() {
        val service = startService()
        val session = checkNotNull(service.onGetSession(controllerFrom(testContext.packageName)))
        val notificationManager = testContext.getSystemService(NotificationManager::class.java)
        service.onTaskRemoved(null)

        val notification =
            NotificationCompat.Builder(testContext, DefaultMediaNotificationProvider.DEFAULT_CHANNEL_ID)
                .setSmallIcon(iconsR.drawable.mozac_ic_logo_firefox_24)
                .build()
        notificationManager.notify(LISTEN_NOTIFICATION_ID, notification)
        service.onUpdateNotificationAsync(session, false)

        assertTrue(shadowOf(notificationManager).allNotifications.isEmpty())
    }

    @Test
    fun `test that the notification takes the user to the tab being read`() {
        val session = startSession()
        val openTab = openTabPendingIntent()

        ListenSessionCallback(session.player as SessionPlayer, ownPackage = testContext.packageName, onAction = {})
            .onCustomCommand(
                session,
                controllerFrom(testContext.packageName),
                SessionCommand(COMMAND_SET_SESSION_ACTIVITY, Bundle.EMPTY),
                openTab.toSessionActivityArgs(),
            )

        assertEquals(openTab, session.sessionActivity)
    }

    @Test
    fun `test that the delete intent of the notification is read as a dismissal`() {
        val dismissal = mediaButton().putExtra(MediaNotification.NOTIFICATION_DISMISSED_EVENT_KEY, true)

        assertTrue(dismissal.isNotificationDismissal())
    }

    @Test
    fun `test that the notification skips by time rather than by chunk`() {
        val controls = notificationControls(testContext.resources, PlaybackSpeed.Default)

        assertEquals(
            listOf(Player.COMMAND_SEEK_BACK, Player.COMMAND_SEEK_FORWARD),
            controls.take(2).map { it.playerCommand },
        )
    }

    @Test
    fun `test that the skip controls say and show how far they move`() {
        val controls = notificationControls(testContext.resources, PlaybackSpeed.Default)

        assertEquals("Back 10 seconds", controls.first().displayName.toString())
        assertEquals(CommandButton.ICON_SKIP_BACK_10, controls.first().icon)
        assertEquals("Forward 30 seconds", controls[1].displayName.toString())
        assertEquals(CommandButton.ICON_SKIP_FORWARD_30, controls[1].icon)
    }

    @Test
    fun `test that the speed control sits right of the forward control`() {
        val speed = notificationControls(testContext.resources, PlaybackSpeed.Default).last()

        assertEquals(ACTION_CYCLE_SPEED, speed.sessionCommand?.customAction)
        assertEquals(
            listOf(CommandButton.SLOT_FORWARD_SECONDARY, CommandButton.SLOT_OVERFLOW),
            speed.slots.asList(),
        )
    }

    @Test
    fun `test that the speed control says and shows the speed that is on`() {
        val speed = notificationControls(testContext.resources, PlaybackSpeed.X1_5).last()

        assertEquals("Playback rate 50 percent faster", speed.displayName.toString())
        assertEquals(iconsR.drawable.mozac_ic_playback_speed_1_5x_24, speed.iconResId)
    }

    @Test
    fun `test that a speed too precise for its icon is still said in full`() {
        val speed = notificationControls(testContext.resources, PlaybackSpeed.X1_25).last()

        assertEquals("Playback rate 25 percent faster", speed.displayName.toString())
        assertEquals(iconsR.drawable.mozac_ic_playback_speed_1_2x_24, speed.iconResId)
    }

    @Test
    fun `test that the speed control shows our icons rather than those of media3`() {
        val speed = notificationControls(testContext.resources, PlaybackSpeed.Default).last()

        assertEquals(CommandButton.ICON_UNDEFINED, speed.icon)
    }

    @Test
    fun `test that the speed of the voice itself is said in words rather than as a multiple`() {
        val speed = notificationControls(testContext.resources, PlaybackSpeed.X1).last()

        assertEquals("Playback speed normal", speed.displayName.toString())
    }

    @Test
    fun `test that every speed is said as itself`() {
        val said =
            PlaybackSpeed.entries.map { speed ->
                notificationControls(testContext.resources, speed).last().displayName.toString()
            }

        assertEquals(PlaybackSpeed.entries.size, said.toSet().size)
    }

    @Test
    fun `test that the speed control shows a speed set from outside the notification`() {
        val session = startSession()

        session.player.setPlaybackSpeed(PlaybackSpeed.X0_5.multiplier)
        shadowOf(Looper.getMainLooper()).idle()

        val speed = session.mediaButtonPreferences.last()
        assertEquals("Playback set to half speed", speed.displayName.toString())
        assertEquals(iconsR.drawable.mozac_ic_playback_speed_0_5x_24, speed.iconResId)
    }

    @Test
    fun `test that the speed control steps the player on from whatever speed it is at`() {
        assertEquals(PlaybackSpeed.X1_5, playerAt(1.3f).nextSpeed())
    }

    @Test
    fun `test that the speed control wraps round to the slowest speed`() {
        assertEquals(PlaybackSpeed.X0_25, playerAt(2f).nextSpeed())
    }

    @Test
    fun `test that the speed control of the notification hands the next speed to the app`() {
        val actions = mutableListOf<ListenAction>()
        ListenMediaSessionService.onAction = { actions.add(it) }
        val session = startSession()

        pressSpeedControl(session)

        assertEquals(listOf(speedSelectedFromNotification(PlaybackSpeed.Default.next())), actions)
    }

    @Test
    fun `test that a service started before the app is ready hands over what is asked of it once the app is`() {
        val session = startSession()
        val actions = mutableListOf<ListenAction>()
        ListenMediaSessionService.onAction = { actions.add(it) }

        pressSpeedControl(session)

        assertEquals(listOf(speedSelectedFromNotification(PlaybackSpeed.Default.next())), actions)
    }

    @Test
    fun `test that the speed control does nothing for an app that is not ready`() {
        val session = startSession()

        pressSpeedControl(session)

        assertEquals(1f, session.player.playbackParameters.speed)
    }

    private fun pressSpeedControl(session: MediaSession) {
        val connecting = MediaController.Builder(testContext, session.token).buildAsync()
        idleMainLooper()
        val notification = connecting.get()

        notification.sendCustomCommand(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY), Bundle.EMPTY)
        idleMainLooper()

        notification.release()
        idleMainLooper()
    }

    // Media3 hands each message over on the main looper, and some of them post further ones.
    private fun idleMainLooper() {
        repeat(MAX_IDLES) { shadowOf(Looper.getMainLooper()).idle() }
    }

    private fun speedSelectedFromNotification(speed: PlaybackSpeed) =
        ListenAction.User.Controls.PlaybackSpeedSelected(speed, ListenAction.UiSource.Notification)

    private fun startService(): ListenMediaSessionService =
        Robolectric.buildService(ListenMediaSessionService::class.java).create().also { services.add(it) }.get()

    private fun startSession(): MediaSession =
        checkNotNull(startService().onGetSession(controllerFrom(testContext.packageName)))

    /**
     * A service that media3 has put in the foreground because its session is reading. The session is added the way a
     * controller binding to the service adds it, and the player is held buffering a seek so that it counts as playing
     * without any audio to load.
     */
    private fun startReading(): ListenMediaSessionService {
        val service = startService()
        val session = checkNotNull(service.onGetSession(controllerFrom(testContext.packageName)))
        service.addSession(session)
        val player = session.player as SessionPlayer

        player.setMediaItem(MediaItem.fromUri("file:///chunk"))
        player.playWhenReady = true
        player.bufferAt(0)
        shadowOf(Looper.getMainLooper()).idle()

        check(service.isPlaybackOngoing) { "The reading did not bring the service to the foreground" }
        return service
    }

    /**
     * The task of an activity with `excludeFromRecents`, such as the one a launcher shortcut opens the app through,
     * which Android drops from the recents list once another task is in front of it.
     */
    private fun taskExcludedFromRecents() =
        Intent(Intent.ACTION_VIEW).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)

    /** Registers [launcherAlias] as the launcher entry, an alias of [browserActivity]. */
    private fun registerLauncher() {
        shadowOf(testContext.packageManager).apply {
            addActivityIfNotPresent(browserActivity)
            addOrUpdateActivity(
                ActivityInfo().apply {
                    packageName = launcherAlias.packageName
                    name = launcherAlias.className
                    targetActivity = browserActivity.className
                }
            )
            addIntentFilterForActivity(
                launcherAlias,
                IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) },
            )
        }
    }

    /** The root intent of a task started on [activity]. */
    private fun taskOf(activity: ComponentName) = Intent(Intent.ACTION_MAIN).setComponent(activity)

    /** Leaves the app with one open task for each of [baseActivities]. */
    private fun openTasks(vararg baseActivities: ComponentName) {
        val tasks = baseActivities.map { activity ->
            ShadowAppTask.newInstance().also {
                shadowOf(it).setTaskInfo(ActivityManager.RecentTaskInfo().apply { baseActivity = activity })
            }
        }
        shadowOf(testContext.getSystemService(ActivityManager::class.java)).setAppTasks(tasks)
    }

    private fun playerAt(speed: Float): Player = mock {
        whenever(this.playbackParameters).thenReturn(PlaybackParameters(speed))
    }

    private fun mediaButton(keyCode: Int = KeyEvent.KEYCODE_MEDIA_STOP) =
        Intent(Intent.ACTION_MEDIA_BUTTON).putExtra(Intent.EXTRA_KEY_EVENT, KeyEvent(KeyEvent.ACTION_DOWN, keyCode))

    // Media3 rejects a session activity that does not start one, so this stands in for whatever the app opens a tab
    // with.
    private fun openTabPendingIntent(): PendingIntent =
        PendingIntent.getActivity(
            testContext,
            0,
            Intent(testContext, Activity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )

    private fun controllerFrom(
        packageName: String,
        connectionHints: Bundle = Bundle.EMPTY,
    ): MediaSession.ControllerInfo =
        MediaSession.ControllerInfo.createTestOnlyControllerInfo(
            packageName,
            Process.myPid(),
            Process.myUid(),
            MediaLibraryInfo.VERSION_INT,
            MediaLibraryInfo.VERSION_INT,
            /* trusted = */ true,
            connectionHints,
            /* isPackageNameVerified = */ true,
        )

    // The controller media3 connects to the session to drive the media notification with.
    private fun notificationController(): MediaSession.ControllerInfo =
        controllerFrom(
            testContext.packageName,
            Bundle().apply { putBoolean(MediaController.KEY_MEDIA_NOTIFICATION_CONTROLLER_FLAG, true) },
        )
}

// Enough idling for media3 to deliver a command and everything it posts in turn.
private const val MAX_IDLES = 20
