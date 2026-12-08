/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.pictureinpicture

import android.app.PictureInPictureParams
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.Lifecycle
import mozilla.components.browser.state.selector.findCustomTab
import mozilla.components.browser.state.store.BrowserStore
import mozilla.components.concept.base.crash.CrashReporting
import mozilla.components.concept.engine.Engine
import mozilla.components.support.base.feature.ViewBoundFeatureWrapper
import mozilla.components.support.base.log.logger.Logger
import mozilla.components.support.utils.SwitchTabIntent

/**
 * Shows the video in a native picture-in-picture window of its own, once its session has arrived. Started by
 * [PictureInPictureWindowFeature].
 */
abstract class AbstractPictureInPictureActivity : AppCompatActivity() {
    protected abstract val store: BrowserStore
    protected abstract val engine: Engine
    protected abstract val pictureInPictureUseCases: PictureInPictureUseCases
    protected open val crashReporter: CrashReporting? = null

    /** Whether the app is in the foreground, reported along with the window telemetry. */
    protected abstract fun isAppInForeground(): Boolean

    private val logger = Logger("PictureInPictureActivity")

    private val pictureInPictureSessionFeature = ViewBoundFeatureWrapper<PictureInPictureSessionFeature>()

    /**
     * Invoked when the user expands the window, to bring the browser back on the tab the video came from. Unless the
     * video came from a custom tab, defaults to launching the app with a [SwitchTabIntent], which the app has to
     * handle.
     *
     * @param tabId The ID of the tab the video came from.
     */
    protected open fun onReturnToTab(tabId: String) {
        if (store.state.findCustomTab(tabId) != null) {
            return
        }
        val intent =
            packageManager.getLaunchIntentForPackage(packageName)?.apply {
                action = SwitchTabIntent.ACTION_SWITCH_TAB
                putExtra(SwitchTabIntent.EXTRA_TAB_ID, tabId)
            } ?: return
        startActivity(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (store.state.pictureInPictureWindow.session == null) {
            logger.debug("No session to show, finishing")
            finish()
            return
        }
        val engineView = engine.createView(this)
        setContentView(engineView.asView())
        pictureInPictureSessionFeature.set(
            PictureInPictureSessionFeature(
                store = store,
                engineView = engineView,
                onVideoGone = ::finish,
                onReturnToTab = ::onReturnToTab,
                pictureInPictureUseCases = pictureInPictureUseCases,
                isAppInForeground = ::isAppInForeground,
                onPictureInPictureParamsChanged = ::updatePictureInPictureParams,
            ),
            owner = this,
            view = engineView.asView(),
        )
    }

    override fun onResume() {
        super.onResume()
        if (isInPictureInPictureMode || isFinishing) {
            return
        }
        if (!tryEnterPictureInPictureMode()) {
            logger.debug("Refused picture-in-picture mode, finishing")
            finish()
        }
    }

    private fun tryEnterPictureInPictureMode(): Boolean {
        val params = pictureInPictureSessionFeature.get()?.buildPictureInPictureParams() ?: return false
        return try {
            enterPictureInPictureMode(params)
        } catch (e: IllegalStateException) {
            logger.warn("Entering picture-in-picture mode failed", e)
            crashReporter?.submitCaughtException(e)
            false
        } catch (e: IllegalArgumentException) {
            // https://cs.android.com/android/platform/superproject/main/+/main:frameworks/base/services/core/java/com/android/server/wm/ActivityClientController.java;drc=2567782fb32058a912e3cdf752d612ede280cc38;l=1076
            logger.warn("Aspect ratio refused, not entering picture-in-picture mode", e)
            crashReporter?.submitCaughtException(e)
            false
        }
    }

    private fun updatePictureInPictureParams(params: PictureInPictureParams) {
        try {
            setPictureInPictureParams(params)
        } catch (e: IllegalArgumentException) {
            logger.warn("Aspect ratio refused, keeping the current picture-in-picture parameters", e)
            crashReporter?.submitCaughtException(e)
        }
    }

    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        pictureInPictureSessionFeature.get()?.onPictureInPictureModeChanged(isInPictureInPictureMode)
        if (isInPictureInPictureMode) {
            emitWindowShownFact()
        } else {
            if (!lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) && !isFinishing) {
                emitWindowDismissedFact(isAppInForeground())
            }
            finish()
        }
    }

    internal companion object {
        /** Creates the intent starting [activityClass]. */
        fun createIntent(context: Context, activityClass: Class<out AbstractPictureInPictureActivity>): Intent =
            Intent(context, activityClass).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}
