/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.service.location

import android.annotation.SuppressLint
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.assertNotNull
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.test.runTest
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mozilla.components.concept.fetch.Client
import mozilla.components.concept.fetch.MutableHeaders
import mozilla.components.concept.fetch.Request
import mozilla.components.concept.fetch.Response
import mozilla.components.lib.fetch.httpurlconnection.HttpURLConnectionClient
import mozilla.components.support.test.any
import mozilla.components.support.test.argumentCaptor
import mozilla.components.support.test.fakes.FakeClock
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.doReturn
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.never
import org.mockito.Mockito.times
import org.mockito.Mockito.verify

@RunWith(AndroidJUnit4::class)
// Lint reads the stubs and verifications on mocks below as real calls.
@SuppressLint("FetchResponseClose")
class MozillaLocationServiceTest {
    @Before
    @After
    fun cleanUp() {
        testContext.clearRegionCache()
    }

    @Test
    fun `WHEN calling fetchRegion AND the service returns a region THEN a Region object is returned`() = runTest {
        val server = MockWebServer()
        server.enqueue(MockResponse(body = "{\"country_name\": \"Germany\", \"country_code\": \"DE\"}"))

        try {
            server.start()

            val service =
                MozillaLocationService(
                    testContext,
                    HttpURLConnectionClient(),
                    apiKey = "test",
                    serviceUrl = server.url("/").toString(),
                )

            val region = service.fetchRegion()

            assertNotNull(region)

            assertEquals("DE", region.countryCode)
            assertEquals("Germany", region.countryName)

            val request = server.takeRequest()

            assertEquals("/country?key=test", request.target)
        } finally {
            server.close()
        }
    }

    @Test
    fun `WHEN client throws IOException THEN the returned region is null`() = runTest {
        val client: Client = mock()
        doThrow(IOException()).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNull(region)
    }

    @Test
    fun `WHEN fetching region THEN request is sent to the location service`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{\"country_name\": \"France\", \"country_code\": \"FR\"}".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNotNull(region)

        assertEquals("FR", region.countryCode)
        assertEquals("France", region.countryName)

        val captor = argumentCaptor<Request>()
        verify(client).fetch(captor.capture())

        val request = captor.value
        assertEquals("https://location.services.mozilla.com/v1/country?key=test", request.url)
    }

    @Test
    fun `WHEN fetching region AND service returns 404 THEN region is null`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 404,
                headers = MutableHeaders(),
                body = Response.Body.empty(),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNull(region)
    }

    @Test
    fun `WHEN fetching region AND service returns 500 THEN region is null`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 500,
                headers = MutableHeaders(),
                body = Response.Body("Internal Server Error".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNull(region)
    }

    @Test
    fun `WHEN fetching region AND service returns broken JSON THEN region is null`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{\"country_name\": \"France\",".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNull(region)
    }

    @Test
    fun `WHEN fetching region AND service returns empty JSON object THEN region is null`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{}".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNull(region)
    }

    @Test
    fun `WHEN fetching region AND service returns incomplete JSON THEN region is null`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{\"country_code\": \"DE\"}".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        val region = service.fetchRegion()

        assertNull(region)
    }

    @Test
    fun `WHEN fetching region for the second time THEN region is read from cache`() = runTest {
        run {
            val client: Client = mock()
            val response =
                Response(
                    url = "http://example.org",
                    status = 200,
                    headers = MutableHeaders(),
                    body = Response.Body("{\"country_name\": \"Nepal\", \"country_code\": \"NP\"}".byteInputStream()),
                )
            doReturn(response).`when`(client).fetch(any())

            val service = MozillaLocationService(testContext, client, apiKey = "test")
            val region = service.fetchRegion()

            assertNotNull(region)

            assertEquals("NP", region.countryCode)
            assertEquals("Nepal", region.countryName)

            verify(client).fetch(any())
        }

        run {
            val client: Client = mock()

            val service = MozillaLocationService(testContext, client, apiKey = "test")
            val region = service.fetchRegion()

            assertNotNull(region)

            assertEquals("NP", region.countryCode)
            assertEquals("Nepal", region.countryName)

            verify(client, never()).fetch(any())
        }
    }

    @Test
    fun `WHEN fetching region for the second time and setting readFromCache = false THEN request is sent again`() =
        runTest {
            run {
                val client: Client = mock()
                val response =
                    Response(
                        url = "http://example.org",
                        status = 200,
                        headers = MutableHeaders(),
                        body =
                            Response.Body("{\"country_name\": \"Nepal\", \"country_code\": \"NP\"}".byteInputStream()),
                    )
                doReturn(response).`when`(client).fetch(any())

                val service = MozillaLocationService(testContext, client, apiKey = "test")
                val region = service.fetchRegion()

                assertNotNull(region)

                assertEquals("NP", region.countryCode)
                assertEquals("Nepal", region.countryName)

                verify(client).fetch(any())
            }

            run {
                val client: Client = mock()
                val response =
                    Response(
                        url = "http://example.org",
                        status = 200,
                        headers = MutableHeaders(),
                        body =
                            Response.Body(
                                "{\"country_name\": \"Liberia\", \"country_code\": \"LR\"}".byteInputStream()
                            ),
                    )
                doReturn(response).`when`(client).fetch(any())

                val service = MozillaLocationService(testContext, client, apiKey = "test")
                val region = service.fetchRegion(readFromCache = false)

                assertNotNull(region)

                assertEquals("LR", region.countryCode)
                assertEquals("Liberia", region.countryName)

                verify(client).fetch(any())
            }
        }

    @Test
    fun `WHEN fetching region and the cache is valid THEN request is not sent again`() = runTest {
        val clock = FakeClock()

        run {
            val client: Client = mock()
            val response =
                Response(
                    url = "http://example.org",
                    status = 200,
                    headers = MutableHeaders(),
                    body = Response.Body("{\"country_name\": \"Nepal\", \"country_code\": \"NP\"}".byteInputStream()),
                )
            doReturn(response).`when`(client).fetch(any())

            val service =
                MozillaLocationService(
                    testContext,
                    client,
                    apiKey = "test",
                    currentTime = clock::time,
                )
            val region = service.fetchRegion(readFromCache = true)

            assertNotNull(region)

            assertEquals("NP", region.countryCode)
            assertEquals("Nepal", region.countryName)

            verify(client).fetch(any())
        }

        // Let's jump 23 hours in the future
        clock.advanceBy(23 * 60 * 60 * 1000)

        run {
            val client: Client = mock()
            val response =
                Response(
                    url = "http://example.org",
                    status = 200,
                    headers = MutableHeaders(),
                    body = Response.Body("{\"country_name\": \"Liberia\", \"country_code\": \"LR\"}".byteInputStream()),
                )
            doReturn(response).`when`(client).fetch(any())

            val service =
                MozillaLocationService(
                    testContext,
                    client,
                    apiKey = "test",
                    currentTime = clock::time,
                )
            val region = service.fetchRegion(readFromCache = true)

            assertNotNull(region)

            assertEquals("NP", region.countryCode)
            assertEquals("Nepal", region.countryName)

            verify(client, never()).fetch(any())
        }
    }

    @Test
    fun `WHEN fetching region and the cache is invalid THEN request is sent again`() = runTest {
        val clock = FakeClock()

        run {
            val client: Client = mock()
            val response =
                Response(
                    url = "http://example.org",
                    status = 200,
                    headers = MutableHeaders(),
                    body = Response.Body("{\"country_name\": \"Nepal\", \"country_code\": \"NP\"}".byteInputStream()),
                )
            doReturn(response).`when`(client).fetch(any())

            val service =
                MozillaLocationService(
                    testContext,
                    client,
                    apiKey = "test",
                    currentTime = clock::time,
                )
            val region = service.fetchRegion(readFromCache = true)

            assertNotNull(region)

            assertEquals("NP", region.countryCode)
            assertEquals("Nepal", region.countryName)

            verify(client).fetch(any())
        }

        // Let's jump 24 hours in the future
        clock.advanceBy(24 * 60 * 60 * 1000)

        run {
            val client: Client = mock()
            val response =
                Response(
                    url = "http://example.org",
                    status = 200,
                    headers = MutableHeaders(),
                    body = Response.Body("{\"country_name\": \"Liberia\", \"country_code\": \"LR\"}".byteInputStream()),
                )
            doReturn(response).`when`(client).fetch(any())

            val service =
                MozillaLocationService(
                    testContext,
                    client,
                    apiKey = "test",
                    currentTime = clock::time,
                )
            val region = service.fetchRegion(readFromCache = true)

            assertNotNull(region)

            assertEquals("LR", region.countryCode)
            assertEquals("Liberia", region.countryName)

            verify(client).fetch(any())
        }
    }

    @Test
    fun `WHEN multiple concurrent fetchRegion calls are made THEN only one network request is sent`() = runTest {
        val fetchCount = AtomicInteger(0)
        val client: Client = mock()

        doAnswer {
                fetchCount.incrementAndGet()
                CountDownLatch(1).await(100, TimeUnit.MILLISECONDS)
                Response(
                    url = "http://example.org",
                    status = 200,
                    headers = MutableHeaders(),
                    body = Response.Body("{\"country_name\": \"Canada\", \"country_code\": \"CA\"}".byteInputStream()),
                )
            }
            .`when`(client)
            .fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")

        val results =
            (1..3)
                .map {
                    async {
                        service.fetchRegion(readFromCache = true)
                    }
                }
                .awaitAll()

        assertEquals(3, results.size)
        results.forEach { region ->
            assertNotNull(region)
            assertEquals("CA", region.countryCode)
            assertEquals("Canada", region.countryName)
        }

        verify(client, times(1)).fetch(any())
        assertEquals(1, fetchCount.get())
    }

    @Test
    fun `cachedRegionIfValid returns null when readFromCache is false`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{\"country_name\": \"Germany\", \"country_code\": \"DE\"}".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        service.fetchRegion(readFromCache = true)

        assertNull(service.cachedRegionIfValid(readFromCache = false))
    }

    @Test
    fun `cachedRegionIfValid returns null when cache is empty`() {
        val client: Client = mock()
        val service = MozillaLocationService(testContext, client, apiKey = "test")

        assertNull(service.cachedRegionIfValid(readFromCache = true))
    }

    @Test
    fun `cachedRegionIfValid returns null when cache is expired`() = runTest {
        val clock = FakeClock()
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{\"country_name\": \"Canada\", \"country_code\": \"CA\"}".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test", currentTime = clock::time)
        service.fetchRegion(readFromCache = true)

        clock.advanceBy(25 * 60 * 60 * 1000)

        assertNull(service.cachedRegionIfValid(readFromCache = true))
    }

    @Test
    fun `cachedRegionIfValid returns cached region when cache is valid`() = runTest {
        val client: Client = mock()
        val response =
            Response(
                url = "http://example.org",
                status = 200,
                headers = MutableHeaders(),
                body = Response.Body("{\"country_name\": \"Germany\", \"country_code\": \"DE\"}".byteInputStream()),
            )
        doReturn(response).`when`(client).fetch(any())

        val service = MozillaLocationService(testContext, client, apiKey = "test")
        service.fetchRegion(readFromCache = true)

        val cached = service.cachedRegionIfValid(readFromCache = true)
        assertNotNull(cached)
        assertEquals("DE", cached.countryCode)
        assertEquals("Germany", cached.countryName)
    }
}
