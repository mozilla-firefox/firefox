/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.listentopage.playback

import android.app.ActivityManager
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Resources
import android.os.Build
import android.os.Bundle
import androidx.annotation.OptIn
import androidx.annotation.PluralsRes
import androidx.annotation.RequiresApi
import androidx.core.app.ServiceCompat
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.CommandButton
import androidx.media3.session.DefaultMediaNotificationProvider
import androidx.media3.session.MediaNotification
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionResult
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import mozilla.components.feature.listentopage.ListenAction
import mozilla.components.feature.listentopage.R
import mozilla.components.feature.listentopage.facts.ListenToPageFacts
import mozilla.components.feature.listentopage.facts.emitMediaControlFact
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.ui.icons.R as iconsR

/**
 * Public abstract class that apps subclass. Subclass supplies the store and must be declared in the app's manifest.
 *
 * Owns the [ListenPlayer] that reads an article out loud.
 *
 * The service owns the player, and no caller does, because the audio has to keep playing when the app is not on screen.
 * A player held by a view or a fragment cannot outlive it.
 *
 * Media3 promotes this service to the foreground and publishes the playback notification whenever playback is commanded
 * through the session. That is why [ListenPlaybackController] is the only way in: driving the player directly loses
 * both the notification and the background audio, and it fails silently.
 */
class ListenMediaSessionService : MediaSessionService() {

    companion object {
        /**
         * Receives what the user asked for through the notification, such as a new speed, for the app to act on.
         *
         * Set by the app when it builds its store. It is read on every request rather than when the service is created,
         * so a service started before it was set picks it up. Until then, requests are dropped. It outlives the
         * service, and only goes away with the process.
         */
        @Volatile var onAction: ((ListenAction) -> Unit)? = null
    }

    private val logger = Logger("ListenMediaSessionService")

    private var listenPlayer: ListenPlayer? = null
    private var sessionPlayer: SessionPlayer? = null
    private var mediaSession: MediaSession? = null
    private var isPlaybackEnding = false

    @OptIn(UnstableApi::class)
    override fun onCreate() {
        super.onCreate()

        val player = ListenPlayer(this)
        listenPlayer = player
        val session =
            listenMediaSession(
                context = this,
                player = player.exoPlayer,
                onAction = {
                    onAction?.invoke(it) ?: logger.warn("User action $it was triggered when onAction was null")
                },
            )
        sessionPlayer = session.player as SessionPlayer
        mediaSession = session
        player.exoPlayer.addListener(
            object : Player.Listener {
                // The control carries the icon of the speed that is on, so it is republished whatever changed the
                // speed: the notification control, or the player sheet through the controller.
                override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
                    mediaSession?.setMediaButtonPreferences(
                        notificationControls(resources, PlaybackSpeed.nearest(playbackParameters.speed))
                    )
                }
            }
        )

        setMediaNotificationProvider(
            DefaultMediaNotificationProvider.Builder(this).setNotificationId(LISTEN_NOTIFICATION_ID).build().apply {
                setSmallIcon(iconsR.drawable.mozac_ic_logo_firefox_24)
            }
        )

        setShowNotificationForIdlePlayer(SHOW_NOTIFICATION_FOR_IDLE_PLAYER_NEVER)

        setListener(
            object : Listener {
                @RequiresApi(Build.VERSION_CODES.S)
                override fun onForegroundServiceStartNotAllowedException() {
                    logger.warn("Refused the foreground, so playback cannot be started from the background")
                    endPlayback()
                }
            }
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val started = super.onStartCommand(intent, flags, startId)

        if (intent == null || intent.isNotificationDismissal()) {
            endPlayback()
            return START_NOT_STICKY
        }

        return started
    }

    @OptIn(UnstableApi::class)
    override fun onTaskRemoved(rootIntent: Intent?) {
        val isExcludedFromRecents =
            rootIntent != null && (rootIntent.flags and Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS) != 0
        // Keep reading if a browser task remains open, i.e. the removed task was not the browser task
        val shouldKeepReading = isPlaybackOngoing && (isExcludedFromRecents || isBrowserTaskOpen())
        if (!shouldKeepReading) {
            endPlayback()
        }
    }

    private fun isBrowserTaskOpen(): Boolean {
        val browserActivities = browserActivities()
        return browserActivities.isNotEmpty() &&
            getSystemService(ActivityManager::class.java).appTasks.any {
                val baseActivity =
                    try {
                        it.taskInfo?.baseActivity
                    } catch (_: IllegalArgumentException) {
                        // The task was removed after the list was read
                        null
                    }
                baseActivity in browserActivities
            }
    }

    /** The launcher entry and, when it is an alias, the activity it targets. A task can report either one. */
    private fun browserActivities(): Set<ComponentName> {
        val launcher = packageManager.getLaunchIntentForPackage(packageName)?.component ?: return emptySet()
        val targetActivity =
            try {
                packageManager.getActivityInfo(launcher, 0).targetActivity
            } catch (_: PackageManager.NameNotFoundException) {
                null
            }
        return setOfNotNull(launcher, targetActivity?.let { ComponentName(launcher.packageName, it) })
    }

    /**
     * Takes the notification away once [endPlayback] has begun so that the notification doesn't stay behind with no
     * session behind it.
     */
    @OptIn(UnstableApi::class)
    override fun onUpdateNotificationAsync(
        session: MediaSession,
        startInForegroundRequired: Boolean,
    ): ListenableFuture<Void?> {
        if (!isPlaybackEnding) {
            return super.onUpdateNotificationAsync(session, startInForegroundRequired)
        }

        // Stopping the foreground alone does not take the notification away on every API level.
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        getSystemService(NotificationManager::class.java).cancel(LISTEN_NOTIFICATION_ID)
        return Futures.immediateVoidFuture()
    }

    /**
     * Refuses a media button that reaches the service with nothing to read, such as one from a notification that
     * outlived its process. Media3 then takes the foreground and ends the service, as Android requires.
     */
    @OptIn(UnstableApi::class)
    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? {
        val isMediaButton =
            controllerInfo.connectionHints.getString(CONNECTION_HINT_KEY_CONTROLLER_INFO_TYPE) ==
                Intent.ACTION_MEDIA_BUTTON
        val hasNothingToRead = listenPlayer?.exoPlayer?.currentMediaItem == null

        // We condition on this call coming from a notification button because onGetSession can be called during normal
        // service instantiation, when there may not yet be anything to play.
        return if (isMediaButton && hasNothingToRead) null else mediaSession
    }

    override fun onDestroy() {
        releasePlayback()
        super.onDestroy()
    }

    /** Pauses the reading, takes the notification away (see [onUpdateNotificationAsync]) and ends the service */
    @OptIn(UnstableApi::class)
    private fun endPlayback() {
        isPlaybackEnding = true
        pauseAllPlayersAndStopSelf()
        releasePlayback()
    }

    private fun releasePlayback() {
        mediaSession?.release()
        mediaSession = null

        listenPlayer?.release()
        listenPlayer = null

        // Dropped rather than released: it wraps the player [ListenPlayer] owns, so releasing it here would release
        // that same player a second time.
        sessionPlayer = null
    }
}

/** The session the notification, the lock screen and [ListenPlaybackController] reach [player] through */
@OptIn(UnstableApi::class)
internal fun listenMediaSession(context: Context, player: Player, onAction: (ListenAction) -> Unit): MediaSession {
    var session: MediaSession? = null
    val sessionPlayer =
        SessionPlayer(player) { positionMs ->
            session?.broadcastCustomCommand(
                SessionCommand(COMMAND_SEEK_ARTICLE, Bundle.EMPTY),
                Bundle().apply { putLong(KEY_POSITION_MS, positionMs) },
            )
        }

    return MediaSession.Builder(context, sessionPlayer)
        .setMediaButtonPreferences(notificationControls(context.resources, PlaybackSpeed.Default))
        .setCallback(ListenSessionCallback(sessionPlayer, context.packageName, onAction))
        .build()
        .also { session = it }
}

/**
 * Grants the session its commands and does what a controller asks of them.
 *
 * @param sessionPlayer The session's player, which is given the article's timeline.
 * @param ownPackage The package this service runs in, which commands are granted to.
 */
internal class ListenSessionCallback(
    private val sessionPlayer: SessionPlayer,
    private val ownPackage: String,
    private val onAction: (ListenAction) -> Unit,
) : MediaSession.Callback {

    @OptIn(UnstableApi::class)
    override fun onConnect(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
    ): MediaSession.ConnectionResult {
        val granted = MediaSession.ConnectionResult.AcceptedResultBuilder(session, controller).build()
        val sessionCommands = granted.availableSessionCommands.buildUpon()

        // Prevent command STOP to be sent from the notification, which puts player into the Idle state (Bug 2084728)
        val playerCommands =
            if (session.isMediaNotificationController(controller)) {
                granted.availablePlayerCommands.buildUpon().remove(Player.COMMAND_STOP).build()
            } else {
                granted.availablePlayerCommands
            }

        sessionCommands.add(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY))
        if (controller.packageName == ownPackage) {
            sessionCommands.add(SessionCommand(COMMAND_SET_SESSION_ACTIVITY, Bundle.EMPTY))
            sessionCommands.add(SessionCommand(COMMAND_SET_ARTICLE_DURATION, Bundle.EMPTY))
            sessionCommands.add(SessionCommand(COMMAND_STOP_AND_BUFFER_AT, Bundle.EMPTY))
            sessionCommands.add(SessionCommand(COMMAND_FINISH_AT, Bundle.EMPTY))
        }

        return MediaSession.ConnectionResult.AcceptedResultBuilder(session, controller)
            .setAvailableSessionCommands(sessionCommands.build())
            .setAvailablePlayerCommands(playerCommands)
            .build()
    }

    @OptIn(UnstableApi::class)
    override fun onCustomCommand(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
        customCommand: SessionCommand,
        args: Bundle,
    ): ListenableFuture<SessionResult> {
        when (customCommand.customAction) {
            ACTION_CYCLE_SPEED -> {
                val speed = session.player.nextSpeed()
                onAction(ListenAction.User.Controls.PlaybackSpeedSelected(speed, ListenAction.UiSource.Notification))
            }
            COMMAND_SET_SESSION_ACTIVITY -> session.setSessionActivity(args.sessionActivity())
            COMMAND_SET_ARTICLE_DURATION -> sessionPlayer.setArticleDuration(args.getLong(KEY_DURATION_MS))
            COMMAND_STOP_AND_BUFFER_AT -> sessionPlayer.bufferAt(args.getLong(KEY_POSITION_MS))
            COMMAND_FINISH_AT -> sessionPlayer.finishAt(args.getLong(KEY_POSITION_MS))

            else -> return super.onCustomCommand(session, controller, customCommand, args)
        }

        return Futures.immediateFuture(SessionResult(SessionResult.RESULT_SUCCESS))
    }

    @OptIn(UnstableApi::class)
    override fun onPlayerInteractionFinished(
        session: MediaSession,
        controller: MediaSession.ControllerInfo,
        playerCommands: Player.Commands,
    ) {
        // The player sheet's own controller, whose presses are recorded through the store.
        if (controller.packageName == ownPackage && !session.isMediaNotificationController(controller)) return

        val item =
            when {
                playerCommands.contains(Player.COMMAND_PLAY_PAUSE) ->
                    if (session.player.playWhenReady) {
                        ListenToPageFacts.Items.PLAY_PRESSED
                    } else {
                        ListenToPageFacts.Items.PAUSE_PRESSED
                    }
                playerCommands.contains(Player.COMMAND_SEEK_BACK) -> ListenToPageFacts.Items.SKIP_BACK_PRESSED
                playerCommands.contains(Player.COMMAND_SEEK_FORWARD) -> ListenToPageFacts.Items.SKIP_FORWARD_PRESSED
                else -> return
            }
        emitMediaControlFact(item)
    }
}

/** The step the speed control moves this player on to. */
internal fun Player.nextSpeed(): PlaybackSpeed = PlaybackSpeed.nearest(playbackParameters.speed).next()

/**
 * The controls of the playback notification and the lock screen, in the order they are shown.
 *
 * @param resources Used to label the controls.
 * @param speed The speed the playback is at.
 */
internal fun notificationControls(resources: Resources, speed: PlaybackSpeed): List<CommandButton> =
    listOf(
        CommandButton.Builder(CommandButton.ICON_SKIP_BACK_10)
            .setPlayerCommand(Player.COMMAND_SEEK_BACK)
            .setDisplayName(
                secondsLabel(
                    resources,
                    R.plurals.mozac_feature_listentopage_notification_skip_back,
                    SEEK_BACK_INCREMENT_MS,
                )
            )
            .build(),
        CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD_30)
            .setPlayerCommand(Player.COMMAND_SEEK_FORWARD)
            .setDisplayName(
                secondsLabel(
                    resources,
                    R.plurals.mozac_feature_listentopage_notification_skip_forward,
                    SEEK_FORWARD_INCREMENT_MS,
                )
            )
            .build(),
        speedControl(resources, speed),
    )

/**
 * The control that steps the reading speed on.
 *
 * Media3 has no player command to cycle through a list of playback speeds, so it carries a command of ours. The
 * notification only has room for three controls when it is collapsed, so this one is seen once it is expanded.
 */
@OptIn(UnstableApi::class)
private fun speedControl(resources: Resources, speed: PlaybackSpeed): CommandButton =
    CommandButton.Builder(CommandButton.ICON_UNDEFINED)
        .setCustomIconResId(speed.icon)
        .setSessionCommand(SessionCommand(ACTION_CYCLE_SPEED, Bundle.EMPTY))
        .setSlots(CommandButton.SLOT_FORWARD_SECONDARY, CommandButton.SLOT_OVERFLOW)
        .setDisplayName(resources.getString(speed.contentDescription))
        .build()

private fun secondsLabel(resources: Resources, @PluralsRes label: Int, incrementMs: Long): String {
    val seconds = (incrementMs / MS_PER_SECOND).toInt()

    return resources.getQuantityString(label, seconds, seconds)
}

private const val MS_PER_SECOND = 1000L
internal const val LISTEN_NOTIFICATION_ID = 1001

/**
 * Media3 records the dismissal and stops republishing the notification, but it leaves the service running, so the
 * service has to read the same intent to know that it should end.
 */
@OptIn(UnstableApi::class)
internal fun Intent.isNotificationDismissal(): Boolean =
    getBooleanExtra(MediaNotification.NOTIFICATION_DISMISSED_EVENT_KEY, false)
