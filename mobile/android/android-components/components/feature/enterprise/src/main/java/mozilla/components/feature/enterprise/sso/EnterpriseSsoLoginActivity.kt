/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso

import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import mozilla.components.concept.engine.Engine
import mozilla.components.concept.engine.EngineSession
import mozilla.components.concept.engine.EngineView
import mozilla.components.feature.enterprise.store.EnterpriseStore
import mozilla.components.feature.enterprise.store.SsoAction
import mozilla.components.feature.enterprise.store.SsoState
import mozilla.components.support.ktx.android.view.setupPersistentInsets

/**
 * Shows the console SSO login page and the identity provider pages in an engine session that only this activity uses.
 * Desktop Felt uses a separate sign-in window for the same purpose.
 *
 * The session is not private. Thus the cookies of the identity provider go into the normal cookie jar, and web apps
 * that use the same identity provider can use them. Desktop Felt gets the same result when it copies the cookies of its
 * private sign-in window to the browser.
 *
 * The activity installs the callback reader before it loads the login page. Thus a callback page that loads at once,
 * for example when the identity provider session is still valid, is also read. The activity closes when the callback
 * page was read, or when the sign-in failed.
 *
 * The application extends this class, gives the dependencies, and declares the subclass in its manifest.
 */
abstract class EnterpriseSsoLoginActivity : AppCompatActivity() {
    /** The engine that shows the login pages. */
    protected abstract val engine: Engine

    /** The store that has the SSO state. */
    protected abstract val store: EnterpriseStore

    /** The SSO use cases. They cancel the sign-in if the user closes this activity. */
    protected abstract val useCases: EnterpriseSsoUseCases

    /** Reads the callback page. This activity installs its built-in extension if it is not installed. */
    protected abstract val callbackFeature: EnterpriseSsoCallbackFeature

    private val scope = MainScope()
    private lateinit var engineView: EngineView
    private lateinit var session: EngineSession

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val loginUrl = intent.getStringExtra(EXTRA_LOGIN_URL)
        if (loginUrl == null || store.state.sso !is SsoState.AwaitingCallback) {
            finish()
            return
        }

        engineView = engine.createView(this)
        setContentView(engineView.asView())
        window.setupPersistentInsets(consumeInsets = true)

        session = engine.createSession(private = false)
        engineView.render(session)
        callbackFeature.install(
            onSuccess = {
                if (!isFinishing && !isDestroyed) {
                    callbackFeature.attach(session)
                    session.loadUrl(loginUrl)
                }
            },
            onError = { error ->
                val reason = "The SSO callback reader could not be installed: ${error.message}"
                store.dispatch(SsoAction.SignInFailed(reason))
            },
        )

        scope.launch {
            store.stateFlow.first { it.sso !is SsoState.AwaitingCallback }
            finish()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        scope.cancel()
        if (::session.isInitialized) {
            engineView.release()
            session.close()
            if (isFinishing) useCases.cancelSignIn()
        }
    }

    companion object {
        private const val EXTRA_LOGIN_URL = "login_url"

        /** Returns the intent that opens [loginUrl] in [activityClass], the subclass of the application. */
        fun intent(context: Context, activityClass: Class<out EnterpriseSsoLoginActivity>, loginUrl: String): Intent =
            Intent(context, activityClass).putExtra(EXTRA_LOGIN_URL, loginUrl)
    }
}
