/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef ds_OffsetsRange_h
#define ds_OffsetsRange_h

#include "mozilla/Assertions.h"
#include "mozilla/CheckedInt.h"
#include "mozilla/Span.h"

#include <type_traits>

namespace js {

// A half-open range [start, end) of abstract offsets of type T.
template <typename T>
struct OffsetsRange {
  static_assert(std::is_integral_v<T>);

  OffsetsRange() = default;

  // Infallible constructor for when we're sure the start and size are valid.
  OffsetsRange(T start, T size) : start(start), end(start) {
    mozilla::CheckedInt<T> checkedEnd(start);
    checkedEnd += size;
    MOZ_RELEASE_ASSERT(checkedEnd.isValid());
    end = checkedEnd.value();
  }

  // Fallible constructor for when there could be overflow.
  [[nodiscard]] static bool fromStartAndSize(T start, T size,
                                             OffsetsRange* range) {
    mozilla::CheckedInt<T> checkedEnd(start);
    checkedEnd += size;
    if (!checkedEnd.isValid()) {
      return false;
    }
    range->start = start;
    range->end = checkedEnd.value();
    return true;
  }

  T start = 0;
  T end = 0;

  T size() const { return end - start; }

  bool isEmpty() const { return start == end; }

  // Returns whether a range is a non-strict subset of this range.
  bool contains(const OffsetsRange& other) const {
    return other.start >= start && other.end <= end;
  }

  // Returns whether an offset is contained in this range.
  bool containsOffset(T offset) const {
    return offset >= start && offset < end;
  }

  // Compare where an offset falls relative to this range. This returns `0` if
  // it is contained in this range, `-1` if it falls before the range, and `1`
  // if it is after the range.
  int compareOffset(T offset) const {
    if (containsOffset(offset)) {
      return 0;
    }
    if (offset < start) {
      return -1;
    }
    MOZ_ASSERT(offset >= end);
    return 1;
  }

  bool operator==(const OffsetsRange& rhs) const = default;

  // Returns a range that represents `this` relative to `other`. `this` must
  // be wholly contained in `other`, no partial overlap is allowed.
  OffsetsRange relativeTo(const OffsetsRange& other) const {
    MOZ_RELEASE_ASSERT(other.contains(*this));
    return OffsetsRange(start - other.start, size());
  }

  // Gets the subspan that this range represents from a span.
  template <typename U>
  mozilla::Span<U> toSpan(mozilla::Span<U> span) const {
    return span.FromTo(start, end);
  }
};

}  // namespace js

#endif /* ds_OffsetsRange_h */
