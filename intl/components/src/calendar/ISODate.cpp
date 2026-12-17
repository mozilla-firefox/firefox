/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/Assertions.h"
#include "mozilla/intl/calendar/ISODate.h"

#include <stdint.h>

namespace mozilla::intl::calendar {

// Copied from js/src/builtin/Date.cpp

/*
 * Converts a date from year-month-day to days since the Unix epoch,
 * closely following the algorithm and naming conventions shown in
 * Figure 13 of [1]. This implementation incorporates changes by
 * Ben Joffe [2] to extend the accurate range.
 *
 * The algorithm maps dates to a computational calendar where years run from
 * March to February. This allows the number of days in previous months to be
 * determined arithmetically. It also simplifies calculation by allowing the use
 * of more efficient unsigned arithmetic.
 *
 * [1] Neri C, Schneider L., "Euclidean affine functions and their
 * application to calendar algorithms."
 * Softw Pract Exper. 2023;53(4):937-970. doi: 10.1002/spe.3172
 * https://onlinelibrary.wiley.com/doi/full/10.1002/spe.3172
 *
 * [2] https://www.benjoffe.com/fast-date#inverse
 */
static constexpr int32_t FromYearMonthDay(int32_t year, uint32_t month,
                                          uint32_t day) {
  // Calendar cycles repeat every 400 years in the ISO calendar: a
  // leap day is added every 4 years, removed every 100 years and added
  // every 400 years. The number of days in 400 years is cycleInDays.
  constexpr uint32_t cycleInYears = 400;
  constexpr uint32_t cycleInDays = cycleInYears * 365 + (cycleInYears / 4) -
                                   (cycleInYears / 100) + (cycleInYears / 400);
  static_assert(cycleInDays == 146097, "Wrong calculation of cycleInDays.");

  // Days from 0000/Mar/01 to 1970/Jan/01.
  constexpr uint32_t rataDie1970Jan1 = 719468;

  // Shift and correction constants ensure that
  // all arithmetic can be performed on unsigned values.
  constexpr uint32_t s = 14700;
  constexpr uint32_t K = rataDie1970Jan1 + s * cycleInDays;
  constexpr uint32_t L = s * cycleInYears;

  // Years beyond approximately ±5,800,000 can trigger overflow
  // in the return value.
  MOZ_ASSERT(-5'800'000 <= year && year <= 5'800'000);
  MOZ_ASSERT(1 <= month && month <= 12);

  // Map from ISO to Computational calendar.
  uint32_t J = month <= 2;
  uint32_t Y = (uint32_t(year) + L) - J;
  uint32_t M = J ? month + 12 : month;
  uint32_t D = day - 1;
  uint32_t C = Y / 100;

  // Count days elapsed in the Computational calendar.
  uint32_t y_star = 365 * Y + Y / 4 - C + C / 4;
  uint32_t m_star = (979 * M - 2919) / 32;
  uint32_t N = y_star + m_star + D;

  // Shift the rata die to the Unix epoch.
  int32_t N_U = int32_t(N - K);

  return N_U;
}

int32_t MakeDay(const ISODate& date) {
  auto [year, month, day] = date;
  return FromYearMonthDay(year, month, day);
}

}  // namespace mozilla::intl::calendar
