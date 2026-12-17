/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <cmath>

#include "storage_test_harness.h"
#include "mozilla/gtest/MozAssertions.h"

#include "mozStorageHelper.h"
#include "mozStorageConnection.h"
#include "mozStorageStatement.h"

using namespace mozilla;
using namespace mozilla::storage;

bool has_transaction(mozIStorageConnection* aDB) {
  return !(static_cast<Connection*>(aDB)->getAutocommit());
}

/**
 * This file tests our Transaction helper in mozStorageHelper.h.
 */

TEST(storage_transaction_helper, Commit)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  // Create a table in a transaction, call Commit, and make sure that it does
  // exists after the transaction falls out of scope.
  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_true(has_transaction(db));
    (void)db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns);
    (void)transaction.Commit();
  }
  do_check_false(has_transaction(db));

  bool exists = false;
  (void)db->TableExists("test"_ns, &exists);
  do_check_true(exists);
}

TEST(storage_transaction_helper, Rollback)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  // Create a table in a transaction, call Rollback, and make sure that it does
  // not exists after the transaction falls out of scope.
  {
    mozStorageTransaction transaction(db, true);
    do_check_success(transaction.Start());
    do_check_true(has_transaction(db));
    (void)db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns);
    (void)transaction.Rollback();
  }
  do_check_false(has_transaction(db));

  bool exists = true;
  (void)db->TableExists("test"_ns, &exists);
  do_check_false(exists);
}

TEST(storage_transaction_helper, AutoCommit)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  // Create a table in a transaction, and make sure that it exists after the
  // transaction falls out of scope.  This means the Commit was successful.
  {
    mozStorageTransaction transaction(db, true);
    do_check_success(transaction.Start());
    do_check_true(has_transaction(db));
    (void)db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns);
  }
  do_check_false(has_transaction(db));

  bool exists = false;
  (void)db->TableExists("test"_ns, &exists);
  do_check_true(exists);
}

TEST(storage_transaction_helper, AutoRollback)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  // Create a table in a transaction, and make sure that it does not exists
  // after the transaction falls out of scope.  This means the Rollback was
  // successful.
  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_true(has_transaction(db));
    (void)db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns);
  }
  do_check_false(has_transaction(db));

  bool exists = true;
  (void)db->TableExists("test"_ns, &exists);
  do_check_false(exists);
}

static sqlite3* NativeHandle(mozIStorageConnection* aConnection) {
  nsCOMPtr<mozIStorageStatement> stmt;
  MOZ_RELEASE_ASSERT(NS_SUCCEEDED(
      aConnection->CreateStatement("SELECT 1"_ns, getter_AddRefs(stmt))));

  return sqlite3_db_handle(
      static_cast<Statement*>(stmt.get())->nativeStatement());
}

static uint32_t NestingLevel(mozIStorageConnection* aConnection) {
  SQLiteMutexAutoLock lock(aConnection->GetSharedDBMutex());

  return aConnection->GetTransactionNestingLevel(lock);
}

TEST(storage_transaction_helper, BusyCommitRetries)
{
  nsCOMPtr<nsIFile> file;
  ASSERT_NS_SUCCEEDED(
      NS_GetSpecialDirectory(NS_APP_USER_PROFILE_50_DIR, getter_AddRefs(file)));
  ASSERT_NS_SUCCEEDED(file->Append(u"busy-commit.sqlite"_ns));
  ASSERT_NS_SUCCEEDED(file->CreateUnique(nsIFile::NORMAL_FILE_TYPE, 0600));
  nsCOMPtr<mozIStorageService> service = getService();
  nsCOMPtr<mozIStorageConnection> writer, reader;
  ASSERT_NS_SUCCEEDED(
      service->OpenUnsharedDatabase(file, 0, getter_AddRefs(writer)));
  ASSERT_NS_SUCCEEDED(
      service->OpenUnsharedDatabase(file, 0, getter_AddRefs(reader)));
  ASSERT_NS_SUCCEEDED(
      writer->ExecuteSimpleSQL("PRAGMA journal_mode=DELETE"_ns));
  ASSERT_NS_SUCCEEDED(writer->ExecuteSimpleSQL("CREATE TABLE t(id)"_ns));
  auto* native = NativeHandle(writer);
  // A slow busy handler stands in for the connection's own busy timeout. Once
  // it has used up the deadline, COMMIT must not be retried.
  struct BusyCase {
    bool release;
    bool slowHandler;
  };
  for (const BusyCase busyCase :
       {BusyCase{false, false}, BusyCase{true, false}, BusyCase{false, true}}) {
    const bool release = busyCase.release;
    ASSERT_NS_SUCCEEDED(writer->ExecuteSimpleSQL("DELETE FROM t"_ns));
    ASSERT_NS_SUCCEEDED(reader->ExecuteSimpleSQL("BEGIN; SELECT * FROM t"_ns));
    mozStorageTransaction transaction(writer, false);
    ASSERT_NS_SUCCEEDED(transaction.Start());
    ASSERT_NS_SUCCEEDED(writer->ExecuteSimpleSQL("INSERT INTO t VALUES(1)"_ns));
    // The busy handler runs once per failed COMMIT attempt. The reader lets go
    // of its lock only on the third attempt, if at all.
    constexpr int kReleaseOnCall = 3;
    struct BusyState {
      mozIStorageConnection* reader;
      bool slow;
      int calls;
    } state{release ? reader.get() : nullptr, busyCase.slowHandler, 0};
    sqlite3_busy_handler(
        native,
        [](void* data, int) {
          auto& state = *static_cast<BusyState*>(data);
          if (++state.calls == kReleaseOnCall && state.reader) {
            do_check_success(state.reader->ExecuteSimpleSQL("ROLLBACK"_ns));
          }
          if (state.slow) {
            const TimeStamp deadline =
                TimeStamp::Now() +
                TimeDuration::FromMilliseconds(2 * kDefaultAsyncBusyTimeoutMs);
            for (TimeStamp now = TimeStamp::Now(); now < deadline;
                 now = TimeStamp::Now()) {
              PR_Sleep(PR_MillisecondsToInterval(
                  uint32_t(std::ceil((deadline - now).ToMilliseconds()))));
            }
          }

          return 0;
        },
        &state);
    const TimeStamp start = TimeStamp::Now();
    nsresult rv = transaction.Commit();
    const TimeDuration elapsed = TimeStamp::Now() - start;
    sqlite3_busy_handler(native, nullptr, nullptr);
    EXPECT_EQ(release ? NS_OK : NS_ERROR_STORAGE_BUSY, rv);
    if (release) {
      EXPECT_EQ(kReleaseOnCall, state.calls);
    } else if (busyCase.slowHandler) {
      EXPECT_EQ(1, state.calls);
    } else {
      EXPECT_GE(state.calls, 2);
      EXPECT_GE(elapsed.ToMilliseconds(), double(kDefaultAsyncBusyTimeoutMs));
    }
    EXPECT_FALSE(has_transaction(writer));
    if (!release) {
      ASSERT_NS_SUCCEEDED(reader->ExecuteSimpleSQL("ROLLBACK"_ns));
    }

    nsCOMPtr<mozIStorageStatement> count;
    ASSERT_NS_SUCCEEDED(reader->CreateStatement("SELECT count(*) FROM t"_ns,
                                                getter_AddRefs(count)));
    bool row;
    ASSERT_NS_SUCCEEDED(count->ExecuteStep(&row));
    ASSERT_TRUE(row);
    EXPECT_EQ(release ? 1 : 0, count->AsInt32(0));
  }

  ASSERT_NS_SUCCEEDED(reader->Close());
  ASSERT_NS_SUCCEEDED(writer->Close());
  ASSERT_NS_SUCCEEDED(file->Remove(false));
}

TEST(storage_transaction_helper, FailedCommitRollsBack)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  do_check_success(db->ExecuteSimpleSQL("PRAGMA foreign_keys = ON"_ns));
  do_check_success(db->ExecuteSimpleSQL(
      "CREATE TABLE parent (id INTEGER PRIMARY KEY); "
      "CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER "
      "REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED)"_ns));

  // A deferred foreign key violation makes COMMIT fail while SQLite keeps the
  // transaction open.
  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_success(
        db->ExecuteSimpleSQL("INSERT INTO child VALUES (1, 42)"_ns));
    do_check_true(NS_FAILED(transaction.Commit()));
    do_check_false(has_transaction(db));
  }

  // The next transaction must be a top level one again.
  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_success(
        db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns));
    do_check_success(transaction.Commit());
  }

  do_check_false(has_transaction(db));

  nsCOMPtr<mozIStorageStatement> stmt;
  do_check_success(db->CreateStatement("SELECT COUNT(*) FROM child"_ns,
                                       getter_AddRefs(stmt)));
  bool hasResult = false;
  do_check_success(stmt->ExecuteStep(&hasResult));
  do_check_true(hasResult);
  do_check_true(stmt->AsInt32(0) == 0);
}

TEST(storage_transaction_helper, RollbackWithoutActiveTransactionMatchesSQL)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());
  mozStorageTransaction transaction(db, false);
  ASSERT_NS_SUCCEEDED(transaction.Start());
  ASSERT_NS_SUCCEEDED(db->ExecuteSimpleSQL("ROLLBACK"_ns));

  ASSERT_FALSE(has_transaction(db));
  nsresult sqlResult = db->ExecuteSimpleSQL("ROLLBACK"_ns);
  ASSERT_TRUE(NS_FAILED(sqlResult));

  ASSERT_FALSE(has_transaction(db));
  EXPECT_EQ(sqlResult, transaction.Rollback());
  EXPECT_EQ(0u, NestingLevel(db));
}

TEST(storage_transaction_helper, FailedRollbackFinishes)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  // Rolling back behind the helper's back stands in for SQLite rolling back
  // the transaction on its own, which makes the helper's ROLLBACK fail.
  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_success(db->ExecuteSimpleSQL("ROLLBACK"_ns));
    do_check_true(NS_FAILED(transaction.Rollback()));
  }

  for (bool commit : {false, true}) {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    {
      mozStorageTransaction nestedTransaction(db, false);
      do_check_success(nestedTransaction.Start());
      do_check_success(db->ExecuteSimpleSQL("ROLLBACK"_ns));
      do_check_true(NS_FAILED(commit ? nestedTransaction.Commit()
                                     : nestedTransaction.Rollback()));
    }

    // The enclosing transaction must still be the current one.
    EXPECT_EQ(1u, NestingLevel(db));
    do_check_true(NS_FAILED(transaction.Commit()));
    EXPECT_EQ(0u, NestingLevel(db));
  }

  do_check_false(has_transaction(db));

  // The next transaction must be a top level one again.
  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_success(
        db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns));
    do_check_success(transaction.Commit());
  }

  do_check_false(has_transaction(db));

  bool exists = false;
  do_check_success(db->TableExists("test"_ns, &exists));
  do_check_true(exists);
}

TEST(storage_transaction_helper, FailedReleasePreservesParent)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());
  auto* native = NativeHandle(db);
  mozStorageTransaction parent(db, false);
  ASSERT_NS_SUCCEEDED(parent.Start());
  ASSERT_NS_SUCCEEDED(db->ExecuteSimpleSQL("CREATE TABLE kept(id)"_ns));
  mozStorageTransaction child(db, false);
  ASSERT_NS_SUCCEEDED(child.Start());
  ASSERT_NS_SUCCEEDED(db->ExecuteSimpleSQL("CREATE TABLE discarded(id)"_ns));

  int releases = 0;
  ASSERT_EQ(SQLITE_OK, sqlite3_set_authorizer(
                           native,
                           [](void* data, int action, const char* op,
                              const char* name, const char*, const char*) {
                             if (action == SQLITE_SAVEPOINT &&
                                 !strcmp(op, "RELEASE") &&
                                 !strcmp(name, "sp2")) {
                               if (++*static_cast<int*>(data) == 1) {
                                 return SQLITE_DENY;
                               }
                             }

                             return SQLITE_OK;
                           },
                           &releases));
  nsresult rv = child.Commit();
  sqlite3_set_authorizer(native, nullptr, nullptr);
  EXPECT_EQ(NS_ERROR_FAILURE, rv);
  EXPECT_EQ(2, releases);
  EXPECT_EQ(1u, NestingLevel(db));
  ASSERT_NS_SUCCEEDED(parent.Commit());
  bool exists;
  ASSERT_NS_SUCCEEDED(db->TableExists("kept"_ns, &exists));
  EXPECT_TRUE(exists);
  ASSERT_NS_SUCCEEDED(db->TableExists("discarded"_ns, &exists));
  EXPECT_FALSE(exists);
}

TEST(storage_transaction_helper, CommitVetoSkipsRollback)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());
  auto* native = NativeHandle(db);
  mozStorageTransaction transaction(db, false);
  ASSERT_NS_SUCCEEDED(transaction.Start());
  ASSERT_NS_SUCCEEDED(db->ExecuteSimpleSQL("CREATE TABLE discarded(id)"_ns));
  int rollbacks = 0;
  ASSERT_EQ(SQLITE_OK,
            sqlite3_set_authorizer(
                native,
                [](void* data, int action, const char* op, const char*,
                   const char*, const char*) {
                  if (action == SQLITE_TRANSACTION && !strcmp(op, "ROLLBACK")) {
                    ++*static_cast<int*>(data);
                  }

                  return SQLITE_OK;
                },
                &rollbacks));
  auto* connection = static_cast<Connection*>(db.get());
  connection->setCommitHook([](void*) { return 1; });
  nsresult rv = transaction.Commit();
  connection->setCommitHook(nullptr);
  sqlite3_set_authorizer(native, nullptr, nullptr);
  EXPECT_EQ(NS_ERROR_STORAGE_CONSTRAINT, rv);
  EXPECT_EQ(0, rollbacks);
  EXPECT_FALSE(has_transaction(db));
  EXPECT_EQ(0u, NestingLevel(db));
}

TEST(storage_transaction_helper, MissingSavepointAbortsParent)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());
  for (bool commit : {false, true}) {
    mozStorageTransaction parent(db, false);
    do_check_success(parent.Start());
    mozStorageTransaction child(db, false);
    do_check_success(child.Start());
    do_check_success(db->ExecuteSimpleSQL("CREATE TABLE discarded(id)"_ns));
    do_check_success(db->ExecuteSimpleSQL("RELEASE sp2"_ns));
    do_check_true(NS_FAILED(commit ? child.Commit() : child.Rollback()));
    do_check_false(has_transaction(db));
    do_check_true(NS_FAILED(parent.Commit()));
    bool exists = true;
    do_check_success(db->TableExists("discarded"_ns, &exists));
    do_check_false(exists);
  }
}

TEST(storage_transaction_helper, NestedStartAfterAbortFails)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());
  mozStorageTransaction parent(db, false);
  ASSERT_NS_SUCCEEDED(parent.Start());
  ASSERT_NS_SUCCEEDED(db->ExecuteSimpleSQL("ROLLBACK"_ns));

  mozStorageTransaction child(db, false);
  EXPECT_EQ(NS_ERROR_NOT_AVAILABLE, child.Start());
  EXPECT_FALSE(has_transaction(db));
  EXPECT_EQ(1u, NestingLevel(db));

  EXPECT_TRUE(NS_FAILED(parent.Commit()));
  EXPECT_EQ(0u, NestingLevel(db));
}

TEST(storage_transaction_helper, null_database_connection)
{
  // We permit the use of the Transaction helper when passing a null database
  // in, so we need to make sure this still works without crashing.
  mozStorageTransaction transaction(nullptr, false);
  do_check_success(transaction.Start());
  do_check_true(NS_SUCCEEDED(transaction.Commit()));
  do_check_true(NS_SUCCEEDED(transaction.Rollback()));
}

TEST(storage_transaction_helper, async_Commit)
{
  HookSqliteMutex hook;

  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  // -- wedge the thread
  nsCOMPtr<nsIThread> target(get_conn_async_thread(db));
  do_check_true(target);
  RefPtr<ThreadWedger> wedger(new ThreadWedger(target));

  {
    mozStorageTransaction transaction(
        db, false, mozIStorageConnection::TRANSACTION_DEFERRED, true);
    do_check_success(transaction.Start());
    do_check_true(has_transaction(db));
    (void)db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns);
    (void)transaction.Commit();
  }
  do_check_true(has_transaction(db));

  // -- unwedge the async thread
  wedger->unwedge();

  // Ensure the transaction has done its job by enqueueing an async execution.
  nsCOMPtr<mozIStorageAsyncStatement> stmt;
  (void)db->CreateAsyncStatement("SELECT NULL"_ns, getter_AddRefs(stmt));
  blocking_async_execute(stmt);
  stmt->Finalize();
  do_check_false(has_transaction(db));
  bool exists = false;
  (void)db->TableExists("test"_ns, &exists);
  do_check_true(exists);

  blocking_async_close(db);
}

TEST(storage_transaction_helper, Nesting)
{
  nsCOMPtr<mozIStorageConnection> db(getMemoryDatabase());

  {
    mozStorageTransaction transaction(db, false);
    do_check_success(transaction.Start());
    do_check_true(has_transaction(db));
    do_check_success(
        db->ExecuteSimpleSQL("CREATE TABLE test (id INTEGER PRIMARY KEY)"_ns));

    {
      mozStorageTransaction nestedTransaction(db, false);
      do_check_success(nestedTransaction.Start());
      do_check_true(has_transaction(db));
      do_check_success(db->ExecuteSimpleSQL(
          "CREATE TABLE nested_test (id INTEGER PRIMARY KEY)"_ns));

#ifndef MOZ_DIAGNOSTIC_ASSERT_ENABLED
      do_check_true(transaction.Commit() == NS_ERROR_NOT_AVAILABLE);
      do_check_true(transaction.Rollback() == NS_ERROR_NOT_AVAILABLE);
#endif
    }

    bool exists = false;
    do_check_success(db->TableExists("nested_test"_ns, &exists));
    do_check_false(exists);

    (void)transaction.Commit();
  }
  do_check_false(has_transaction(db));

  bool exists = false;
  do_check_success(db->TableExists("test"_ns, &exists));
  do_check_true(exists);
}
