/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.feature.enterprise.sso.debug

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import java.text.DateFormat
import java.util.Date
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import mozilla.components.compose.base.annotation.FlexibleWindowLightDarkPreview
import mozilla.components.compose.base.button.FilledButton
import mozilla.components.compose.base.textfield.TextField
import mozilla.components.compose.base.theme.AcornTheme
import mozilla.components.feature.enterprise.sso.mask
import mozilla.components.feature.enterprise.store.SsoState

/**
 * The content of [EnterpriseSsoDebugActivity]. The text is not localized because this screen is for developers only.
 *
 * @param state the text to show.
 * @param onConsoleUrlChange called when the user changes the console address.
 * @param onEmailChange called when the user changes the email.
 * @param actions the buttons, in rows of [BUTTONS_PER_ROW].
 * @param modifier the [Modifier] for the root container.
 */
@Composable
internal fun EnterpriseSsoDebugScreen(
    state: EnterpriseSsoDebugState,
    onConsoleUrlChange: (String) -> Unit,
    onEmailChange: (String) -> Unit,
    actions: List<DebugAction>,
    modifier: Modifier = Modifier,
) {
    Surface(modifier = modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier =
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(AcornTheme.layout.space.static200),
            verticalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static100),
        ) {
            TextField(
                value = state.consoleUrl,
                onValueChange = onConsoleUrlChange,
                placeholder = "Console address",
                errorText = "",
                label = "Console address",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
            )
            TextField(
                value = state.email,
                onValueChange = onEmailChange,
                placeholder = "Email",
                errorText = "",
                label = "Email",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            )

            actions.chunked(BUTTONS_PER_ROW).forEach { row ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(AcornTheme.layout.space.static100),
                ) {
                    row.forEach { action ->
                        FilledButton(text = action.label, modifier = Modifier.weight(1f), onClick = action.onClick)
                    }
                }
            }

            DebugSection(title = "Session", text = state.session)
            DebugSection(title = "Last console response", text = state.response)
            DebugSection(title = "Last posture sent", text = state.posture)
            DebugSection(title = "Dispatched actions (newest first)", text = state.actionLog)
        }
    }
}

@Composable
private fun DebugSection(title: String, text: String) {
    Column(modifier = Modifier.fillMaxWidth().padding(top = AcornTheme.layout.space.static100)) {
        Text(
            text = title,
            style = AcornTheme.typography.subtitle1,
            color = MaterialTheme.colorScheme.onBackground,
        )
        SelectionContainer {
            Text(
                text = text,
                style = AcornTheme.typography.body2,
                color = MaterialTheme.colorScheme.onBackground,
                fontFamily = FontFamily.Monospace,
            )
        }
    }
}

/** Returns the text of the "Session" section for [state]. [nowMillis] is used for the time until the tokens expire. */
internal fun sessionText(
    state: SsoState,
    deviceId: String,
    nowMillis: Long = System.currentTimeMillis(),
    dateFormat: DateFormat = DateFormat.getDateTimeInstance(),
): String {
    val lines =
        when (state) {
            SsoState.SignedOut -> listOf("state: SIGNED_OUT")
            is SsoState.AwaitingCallback ->
                listOf(
                    "state: AWAITING_CALLBACK",
                    "console: ${state.console.origin}",
                    "login url: ${state.loginUrl}",
                )
            is SsoState.Redeeming -> listOf("state: REDEEMING", "user id: ${state.callback.userId}")
            is SsoState.SignedIn -> {
                val remaining = (state.tokens.expiresAtMillis - nowMillis) / MILLIS_PER_SECOND
                listOf(
                    "state: SIGNED_IN",
                    "console: ${state.console.origin}",
                    "user id: ${state.userId}",
                    "email: ${state.email}",
                    "access token: ${mask(state.tokens.accessToken)}",
                    "refresh token: ${mask(state.tokens.refreshToken)}",
                    "expires: ${dateFormat.format(Date(state.tokens.expiresAtMillis))} (in ${remaining}s)",
                    "refresh count: ${state.refreshCount}",
                    "posture config: ${state.tokens.postureConfig ?: "none"}",
                )
            }
            SsoState.Refreshing -> listOf("state: REFRESHING")
            is SsoState.Failed -> listOf("state: FAILED", "type: ${state.type}", "reason: ${state.reason}")
        }
    return (lines.take(1) + "device id: $deviceId" + lines.drop(1)).joinToString("\n")
}

/** Returns the text of the "Last posture sent" section for [state]. */
internal fun postureText(state: SsoState): String =
    (state as? SsoState.SignedIn)?.lastPosture?.let { prettyPrinter.encodeToString(JsonObject.serializer(), it) }
        ?: "(not sent yet)"

/** Returns the text of the "Dispatched actions" section, with the newest action first. */
internal fun actionLogText(
    lines: List<ActionLogLine>,
    timeFormat: DateFormat = DateFormat.getTimeInstance(DateFormat.MEDIUM),
): String = lines.asReversed().joinToString("\n") { "${timeFormat.format(Date(it.timeMillis))}  ${it.message}" }

/** Formats the JSON body after the first line of [text]. Returns [text] unchanged if the body is not JSON. */
internal fun prettyJson(text: String): String {
    val body = text.substringAfter('\n', "")
    return try {
        val element = Json.parseToJsonElement(body)
        text.substringBefore('\n') + "\n" + prettyPrinter.encodeToString(JsonElement.serializer(), element)
    } catch (_: SerializationException) {
        text
    }
}

private val prettyPrinter = Json { prettyPrint = true }
internal const val BUTTONS_PER_ROW = 3
private const val MILLIS_PER_SECOND = 1000L

@FlexibleWindowLightDarkPreview
@Composable
private fun EnterpriseSsoDebugScreenPreview() {
    AcornTheme {
        EnterpriseSsoDebugScreen(
            state =
                EnterpriseSsoDebugState(
                    consoleUrl = "http://localhost:8765",
                    email = "nobody@example.com",
                    session = "state: SIGNED_OUT\ndevice id: 8f14e45f-ceea-467d-9a3e-000000000042",
                    response = "GET /api/browser/whoami\nHTTP 200\n{}",
                    posture = "(not sent yet)",
                    actionLog = "12:00:00  SignInStarted(console=http://localhost:8765)",
                ),
            onConsoleUrlChange = {},
            onEmailChange = {},
            actions = listOf("Sign in", "Refresh tokens", "GET whoami", "Sign out").map { DebugAction(it) {} },
        )
    }
}
