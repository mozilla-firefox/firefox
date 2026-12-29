/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package mozilla.components.lib.crash

import android.database.sqlite.SQLiteBlobTooBigException
import androidx.room.Room
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import mozilla.components.concept.base.crash.Breadcrumb
import mozilla.components.lib.crash.db.CrashDao
import mozilla.components.lib.crash.db.CrashDatabase
import mozilla.components.lib.crash.db.CrashEntity
import mozilla.components.lib.crash.db.CrashType
import mozilla.components.lib.crash.db.ReportEntity
import mozilla.components.lib.crash.service.CrashReporterService
import mozilla.components.lib.crash.ui.CrashListItem
import mozilla.components.support.test.mock
import mozilla.components.support.test.robolectric.testContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`

@RunWith(AndroidJUnit4::class)
class CrashListItemsTest {

    private lateinit var db: CrashDatabase

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(testContext, CrashDatabase::class.java).build()
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `GIVEN stored crashes WHEN observing the crash list items THEN they are emitted newest first`() = runTest {
        val crashReporter = CrashReporter(services = listOf(FakeService), databaseProvider = { db })

        withContext(Dispatchers.IO) {
            db.crashDao().insertCrash(crashEntity(uuid = "old", createdAt = 1_000L))
            db.crashDao().insertCrash(crashEntity(uuid = "newest", createdAt = 3_000L))
            db.crashDao().insertCrash(crashEntity(uuid = "new", createdAt = 2_000L))
        }

        val items = crashReporter.crashListItems().first()

        assertEquals(listOf("newest", "new", "old"), items.map { it.uuid })
        assertEquals(listOf(3_000L, 2_000L, 1_000L), items.map { it.createdAt })
    }

    @Test
    fun `GIVEN reports from configured and unknown services WHEN observing the crash list items THEN service names fall back to the id`() =
        runTest {
            val crashReporter = CrashReporter(services = listOf(FakeService), databaseProvider = { db })

            withContext(Dispatchers.IO) {
                db.crashDao().insertCrash(crashEntity(uuid = "crash", createdAt = 1_000L))
                db.crashDao().insertReport(ReportEntity(crashUuid = "crash", serviceId = "fake", reportId = "r1"))
                db.crashDao().insertReport(ReportEntity(crashUuid = "crash", serviceId = "unknown", reportId = "r2"))
            }

            val items = crashReporter.crashListItems().first()

            assertEquals(
                listOf(
                    CrashListItem.Report(serviceName = "Fake Service", url = "https://fake.example/r1"),
                    CrashListItem.Report(serviceName = "unknown", url = null),
                ),
                items.single().reports,
            )
        }

    @Test
    fun `GIVEN stored exception and native crashes WHEN observing the crash list items THEN the titles are the first stacktrace line`() =
        runTest {
            val crashReporter = CrashReporter(services = listOf(FakeService), databaseProvider = { db })

            withContext(Dispatchers.IO) {
                db.crashDao()
                    .insertCrash(
                        crashEntity(
                            uuid = "exception",
                            createdAt = 2_000L,
                            stacktrace = "java.lang.RuntimeException: Boom\n\tat Foo.bar(Foo.kt:1)",
                            crashType = CrashType.UNCAUGHT,
                        )
                    )
                db.crashDao().insertCrash(crashEntity(uuid = "native", createdAt = 1_000L))
            }

            val items = crashReporter.crashListItems().first()

            assertEquals(listOf("java.lang.RuntimeException: Boom", "<native crash>"), items.map { it.title })
            assertEquals(emptyList<CrashListItem.Report>(), items.last().reports)
        }

    @Test
    fun `GIVEN a crash too big to be read WHEN observing the crash list items THEN all crashes are deleted and an empty list is emitted`() =
        runTest {
            val dao: CrashDao = mock()
            val database: CrashDatabase = mock()
            `when`(database.crashDao()).thenReturn(dao)
            var collections = 0
            `when`(dao.observeCrashesWithReports())
                .thenReturn(
                    flow {
                        if (collections++ == 0) {
                            throw SQLiteBlobTooBigException("Row too big")
                        }
                        emit(emptyList())
                    }
                )
            val crashReporter = CrashReporter(services = listOf(FakeService), databaseProvider = { database })

            val emissions = crashReporter.crashListItems().take(2).toList()

            assertEquals(listOf(emptyList<CrashListItem>(), emptyList()), emissions)
            verify(dao).deleteAll()
        }

    @Test
    fun `GIVEN crashes too big to be read are stored again WHEN observing the crash list items THEN each time all crashes are deleted`() =
        runTest {
            val dao: CrashDao = mock()
            val database: CrashDatabase = mock()
            `when`(database.crashDao()).thenReturn(dao)
            var collections = 0
            `when`(dao.observeCrashesWithReports())
                .thenReturn(
                    flow {
                        if (collections++ < 2) {
                            throw SQLiteBlobTooBigException("Row too big")
                        }
                        emit(emptyList())
                    }
                )
            val crashReporter = CrashReporter(services = listOf(FakeService), databaseProvider = { database })

            val emissions = crashReporter.crashListItems().take(3).toList()

            assertEquals(listOf(emptyList<CrashListItem>(), emptyList(), emptyList()), emissions)
            verify(dao, times(2)).deleteAll()
        }

    private fun crashEntity(
        uuid: String,
        createdAt: Long,
        stacktrace: String = "<native crash>",
        crashType: CrashType = CrashType.NATIVE,
    ) =
        CrashEntity(
            crashType = crashType,
            uuid = uuid,
            runtimeTags = mapOf(),
            breadcrumbs = listOf(),
            createdAt = createdAt,
            stacktrace = stacktrace,
            throwableData = null,
            minidumpPath = null,
            processVisibility = null,
            processType = null,
            extrasPath = null,
            remoteType = null,
        )

    private object FakeService : CrashReporterService {
        override val id = "fake"
        override val name = "Fake Service"

        override fun createCrashReportUrl(identifier: String) = "https://fake.example/$identifier"

        override fun report(crash: Crash.UncaughtExceptionCrash): String? = null

        override fun report(crash: Crash.NativeCodeCrash): String? = null

        override fun report(throwable: Throwable, breadcrumbs: ArrayList<Breadcrumb>): String? = null
    }
}
