/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

// Original author: ekr@rtfm.com
#include <iostream>

// nrappkit includes
// clang-format off
#include "nr_api.h"
#include "async_timer.h"
#include "r_assoc.h"
// clang-format on

#include "runnable_utils.h"

#define GTEST_HAS_RTTI 0
#include "gtest/gtest.h"
#include "gtest_utils.h"

using namespace mozilla;

namespace {

class TimerTest : public MtransportTest {
 public:
  TimerTest() : handle_(nullptr), fired_(false) {}
  virtual ~TimerTest() = default;

  int ArmTimer(int timeout) {
    int ret;

    test_utils_->SyncDispatchToSTS(
        WrapRunnableRet(&ret, this, &TimerTest::ArmTimer_w, timeout));

    return ret;
  }

  int ArmCancelTimer(int timeout) {
    int ret;

    test_utils_->SyncDispatchToSTS(
        WrapRunnableRet(&ret, this, &TimerTest::ArmCancelTimer_w, timeout));

    return ret;
  }

  int ArmTimer_w(int timeout) {
    return NR_ASYNC_TIMER_SET(timeout, cb, this, &handle_);
  }

  int ArmCancelTimer_w(int timeout) {
    int r;
    r = ArmTimer_w(timeout);
    if (r) return r;

    return CancelTimer_w();
  }

  int CancelTimer() {
    int ret;

    test_utils_->SyncDispatchToSTS(
        WrapRunnableRet(&ret, this, &TimerTest::CancelTimer_w));

    return ret;
  }

  int CancelTimer_w() { return NR_async_timer_cancel(handle_); }

  int Schedule() {
    int ret;

    test_utils_->SyncDispatchToSTS(
        WrapRunnableRet(&ret, this, &TimerTest::Schedule_w));

    return ret;
  }

  int Schedule_w() {
    NR_ASYNC_SCHEDULE(cb, this);

    return 0;
  }

  static void cb(NR_SOCKET r, int how, void* arg) {
    std::cerr << "Timer fired\n";

    TimerTest* t = static_cast<TimerTest*>(arg);

    t->fired_ = true;
  }

 protected:
  void* handle_;
  std::atomic<bool> fired_;
};
}  // namespace

TEST_F(TimerTest, SimpleTimer) {
  ArmTimer(100);
  ASSERT_TRUE_WAIT(fired_, 1000);
}

TEST_F(TimerTest, CancelTimer) {
  ArmTimer(1000);
  CancelTimer();
  PR_Sleep(2000);
  ASSERT_FALSE(fired_);
}

TEST_F(TimerTest, CancelTimer0) {
  ArmCancelTimer(0);
  PR_Sleep(100);
  ASSERT_FALSE(fired_);
}

TEST_F(TimerTest, ScheduleTest) {
  Schedule();
  ASSERT_TRUE_WAIT(fired_, 1000);
}

static int r_free(void* data) {
  free(data);
  return 0;
}

static int TestAddToAssoc(r_assoc* assoc, const char* string) {
  return r_assoc_insert(assoc, string, strlen(string), strdup(string), 0,
                        r_free, R_ASSOC_NEW);
}

TEST(NrappkitTest, AssocInsertRemove)
{
  r_assoc* test_assoc;

  int r = r_assoc_create(&test_assoc, r_assoc_crc32_hash_compute, 12);
  ASSERT_EQ(r, 0);
  r = TestAddToAssoc(test_assoc, "foo");
  ASSERT_EQ(r, 0);
  r = TestAddToAssoc(test_assoc, "foobar");
  ASSERT_EQ(r, 0);
  r = TestAddToAssoc(test_assoc, "barfoo");
  ASSERT_EQ(r, 0);
  r = TestAddToAssoc(test_assoc, "foobarbaz");
  ASSERT_EQ(r, 0);

  void* value = nullptr;
  r = r_assoc_fetch(test_assoc, "foobar", 6, &value);
  ASSERT_EQ(r, 0);
  ASSERT_FALSE(memcmp(value, "foobar", 6));

  r = r_assoc_remove(test_assoc, "foobar", 6);
  ASSERT_EQ(r, 0);

  r = r_assoc_fetch(test_assoc, "foobar", 6, &value);
  ASSERT_EQ(r, R_NOT_FOUND);

  r = r_assoc_remove(test_assoc, "foobar", 6);
  ASSERT_EQ(r, R_NOT_FOUND);

  r = r_assoc_fetch(test_assoc, "foo", 3, &value);
  ASSERT_EQ(r, 0);
  ASSERT_FALSE(memcmp(value, "foo", 3));

  r = r_assoc_fetch(test_assoc, "barfoo", 6, &value);
  ASSERT_EQ(r, 0);
  ASSERT_FALSE(memcmp(value, "barfoo", 6));

  r = r_assoc_fetch(test_assoc, "foobarbaz", 9, &value);
  ASSERT_EQ(r, 0);
  ASSERT_FALSE(memcmp(value, "foobarbaz", 9));

  r_assoc_destroy(&test_assoc);
}
