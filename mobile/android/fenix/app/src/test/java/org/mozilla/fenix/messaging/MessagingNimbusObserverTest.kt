/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.fenix.messaging

import io.mockk.coEvery
import io.mockk.mockk
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.runTest
import mozilla.components.lib.state.Middleware
import mozilla.components.lib.state.Store
import mozilla.components.service.nimbus.messaging.Message
import mozilla.components.service.nimbus.messaging.MessageData
import mozilla.components.service.nimbus.messaging.NimbusMessagingControllerInterface
import mozilla.components.service.nimbus.messaging.StyleData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import org.mozilla.fenix.components.AppStore
import org.mozilla.fenix.components.appstate.AppAction
import org.mozilla.fenix.components.appstate.AppAction.MessagingAction
import org.mozilla.fenix.components.appstate.AppState

class MessagingNimbusObserverTest {
    private val controller: NimbusMessagingControllerInterface = mockk()

    @Test
    fun `WHEN the messaging feature is updated THEN restore the messages`() = runTest {
        val message = createMessage(id = "message")
        coEvery { controller.getMessages() } returns listOf(message)
        val appStore = AppStore()
        val observer = MessagingNimbusObserver(lazy { controller }, lazy { appStore }, this, { true })

        observer.onFeatureUpdated()
        testScheduler.advanceUntilIdle()

        assertEquals(MessagingState(messages = listOf(message)), appStore.state.messaging)
    }

    @Test
    fun `WHEN the messages are restored THEN update the messages with the source of the restore`() = runTest {
        val message = createMessage(id = "message")
        coEvery { controller.getMessages() } returns listOf(message)
        val actions = mutableListOf<AppAction>()
        val recordingMiddleware =
            object : Middleware<AppState, AppAction> {
                override fun invoke(store: Store<AppState, AppAction>, next: (AppAction) -> Unit, action: AppAction) {
                    actions.add(action)
                    next(action)
                }
            }
        val appStore = AppStore(middlewares = listOf(recordingMiddleware))
        val observer = MessagingNimbusObserver(lazy { controller }, lazy { appStore }, this, { true })

        observer.restore(source = MessagingNimbusObserver.SOURCE_STARTUP)
        observer.onFeatureUpdated()
        testScheduler.advanceUntilIdle()

        assertEquals(
            listOf<AppAction>(
                MessagingAction.UpdateMessages(listOf(message), source = "startup"),
                MessagingAction.UpdateMessages(listOf(message), source = "nimbus"),
            ),
            actions,
        )
    }

    @Test
    fun `GIVEN experimentation is disabled WHEN the messaging feature is updated THEN do not restore the messages`() =
        runTest {
            coEvery { controller.getMessages() } returns listOf(createMessage(id = "message"))
            val appStore = AppStore()
            val observer = MessagingNimbusObserver(lazy { controller }, lazy { appStore }, this, { false })

            observer.onFeatureUpdated()
            testScheduler.advanceUntilIdle()

            assertEquals(MessagingState(), appStore.state.messaging)
        }

    @Test
    fun `WHEN the messaging feature has not been updated THEN do not create the controller or the store`() = runTest {
        val lazyController = lazy { controller }
        val lazyAppStore = lazy { AppStore() }

        MessagingNimbusObserver(lazyController, lazyAppStore, this, { true })

        assertFalse(lazyController.isInitialized())
        assertFalse(lazyAppStore.isInitialized())
    }

    @Test
    fun `WHEN the messaging feature is updated THEN restore the messages without changing the messages to show`() =
        runTest {
            val shownMessage = createMessage(id = "shown-message")
            val restoredMessage = createMessage(id = "restored-message")
            val messageToShow = mapOf(FenixMessageSurfaceId.HOMESCREEN to shownMessage)
            coEvery { controller.getMessages() } returns listOf(restoredMessage)
            val appStore =
                AppStore(
                    AppState(messaging = MessagingState(messages = listOf(shownMessage), messageToShow = messageToShow))
                )
            val observer = MessagingNimbusObserver(lazy { controller }, lazy { appStore }, this, { true })

            observer.onFeatureUpdated()
            testScheduler.advanceUntilIdle()

            assertEquals(
                MessagingState(messages = listOf(restoredMessage), messageToShow = messageToShow),
                appStore.state.messaging,
            )
        }

    @Test
    fun `GIVEN a slow restore WHEN the messaging feature is updated THEN the later restore wins`() = runTest {
        val staleMessage = createMessage(id = "stale-message")
        val freshMessage = createMessage(id = "fresh-message")
        val releaseStaleLoad = CompletableDeferred<Unit>()
        var loads = 0
        coEvery { controller.getMessages() } coAnswers
            {
                if (loads++ == 0) {
                    releaseStaleLoad.await()
                    listOf(staleMessage)
                } else {
                    listOf(freshMessage)
                }
            }
        val appStore = AppStore()
        val observer = MessagingNimbusObserver(lazy { controller }, lazy { appStore }, this, { true })

        launch { observer.restore() }
        testScheduler.runCurrent()
        observer.onFeatureUpdated()
        testScheduler.runCurrent()
        releaseStaleLoad.complete(Unit)
        testScheduler.advanceUntilIdle()

        assertEquals(MessagingState(messages = listOf(freshMessage)), appStore.state.messaging)
    }

    private fun createMessage(id: String) =
        Message(
            id = id,
            data = MessageData(surface = FenixMessageSurfaceId.HOMESCREEN),
            style = StyleData(),
            triggerIfAll = listOf(),
            metadata = Message.Metadata(id = id),
        )
}
