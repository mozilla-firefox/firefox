# [android-components](../../../README.md) > Feature > Enterprise

Enterprise features for browsers. At this time, the component has only a prototype of the enterprise SSO flow of the
desktop Felt launcher (`mozilla/enterprise-firefox`: `toolkit/components/felt/` and
`toolkit/components/enterprise/modules/ConsoleClient.sys.mjs`).

## Usage

```kotlin
val clientFactory: (ConsoleConfig) -> ConsoleClient = { config -> ConsoleClient(client, config) }

val store = EnterpriseStore(
    middleware = listOf(
        EnterpriseSsoMiddleware(clientFactory, AndroidDevicePostureProvider(context), scope),
        ActionLogMiddleware(),
    ),
)
val useCases = EnterpriseSsoUseCases(store, clientFactory, DeviceIdStorage(context)::getDeviceId)

val callbackFeature = EnterpriseSsoCallbackFeature(engine, useCases)

// Open the login URL in an engine session that only shows the SSO flow. Install the callback reader first: the
// callback page can load at once, for example when the identity provider session is still valid.
// EnterpriseSsoLoginActivity does these steps.
val loginUrl = useCases.beginSignIn(ConsoleConfig("https://console.example.com"), email)
callbackFeature.install(
    onSuccess = {
        callbackFeature.attach(engineSession)
        engineSession.loadUrl(loginUrl)
    },
    onError = { error -> store.dispatch(SsoAction.SignInFailed("${error.message}")) },
)

// After the sign-in:
val token = useCases.accessToken()
val response = useCases.callConsole(ConsolePaths.WHOAMI)
useCases.signOut()
```

### Setting up the dependency

Use Gradle to download the library from maven.mozilla.org:

```Groovy
implementation "org.mozilla.components:feature-enterprise:{latest-version}"
```

### Debug screens

The `mozilla.components.feature.enterprise.debug` package has two abstract activities for developers:

- `EnterpriseSsoDebugActivity` shows the SSO state, the masked tokens, the posture that was sent, the console
  responses and the dispatched actions.
- `EnterpriseSsoLoginActivity` shows the console login page and the identity provider pages in an engine
  session. This should be the real SSO login screen that will be used in the app.

For automated tests, `EnterpriseSsoDebugActivity` accepts the intent extras `console_url`, `email`, `auto_sign_in`,
`auto_verify` and `auto_sign_out`. The application must export the activity in its debug builds.

## SSO

### Flow

1. The application calls `EnterpriseSsoUseCases.beginSignIn()`. It gets the URL
   `<console>/sso/login?target=browser&email=…&deviceId=…&version=v2`.
2. The application opens the URL in an engine session, and attaches `EnterpriseSsoCallbackFeature` to that session.
3. The console sends the user to the identity provider (IdP). The IdP sends the user back to `<console>/sso/callback`.
4. A built-in web extension reads `<script id="token_data">` on the callback page and sends the text to the
   application.
5. The use cases accept the data only if the sender URL is the callback page of the console.
   Then `EnterpriseSsoMiddleware` sends the one-time token and the device posture to `POST /api/browser/sso/token`.
6. The store keeps the access token and the refresh token in memory only.
   `accessToken()` and `callConsole()` refresh the tokens before they expire.
   If a console call gets 401 or 403, the use cases refresh the tokens one time and send the call again.
7. If a refresh fails, the state changes to `Failed` with the type `Refresh`. The user must sign in again.

### State

- `EnterpriseState` holds an `SsoState`:
  `SignedOut` → `AwaitingCallback` → `Redeeming` → `SignedIn` ⇄ `Refreshing`, or `Failed(reason, type)`.
- `EnterpriseSsoMiddleware` sends the network requests when the state changes to `Redeeming` or `Refreshing`,
  and dispatches the results.
- `ActionLogMiddleware` writes each dispatched action to `Log` with the tag `EnterpriseSsoAction`. It keeps no
  state. To show the actions, add a `LogSink`.

A caller that asks for tokens during a refresh waits for that refresh (`_feltRefreshPromise` on desktop).
`Refreshing` has no session data: code that needs the session waits until the refresh is complete.

### Differences from desktop Felt

| Item | Desktop Felt | This prototype |
|------|--------------|----------------|
| Sign-in window | Private window. All of its cookies are copied to the browser over IPC. | Normal engine session. The IdP cookies go directly into the normal cookie jar. |
| Callback reader | JSWindowActor `FeltWindowChild` | Built-in web extension with a content script |
| Refresh error that is not 401/403 | Ends the session (the code has a TODO) | The same: ends the session (`Failed`, type `Refresh`) |
| Device posture | Desktop data (Telemetry environment, EDR, disk encryption) | The same top-level keys with Android values, and an `android` key |
| Session lock (OSKeyStore) | Supported | Not in the prototype |

## License

This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at http://mozilla.org/MPL/2.0/
