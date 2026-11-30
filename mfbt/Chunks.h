/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* An iterator over consecutive, non-overlapping sub-spans of a span. */

#ifndef mozilla_Chunks_h
#define mozilla_Chunks_h

#include <algorithm>
#include <utility>

#include "mozilla/Assertions.h"
#include "mozilla/Span.h"

namespace mozilla {

namespace detail {
struct ChunksEndMarker {};
}  // namespace detail

/**
 * Iterates over a span in chunks of at most aChunkSize elements. Every chunk
 * but the last one has exactly aChunkSize elements, and an empty span yields
 * no chunks.
 *
 * Anything convertible to a Span can be passed in, e.g.:
 *
 *   nsTArray<int> array = ...;
 *   for (Span<int> chunk : Chunks(array, 100)) {
 *     ...
 *   }
 */
template <typename T>
class Chunks {
  Span<T> mRemainder;
  const size_t mChunkSize;

  size_t NextChunkStart() const {
    return std::min(mRemainder.Length(), mChunkSize);
  }

 public:
  explicit Chunks(Span<T> aSpan, size_t aChunkSize)
      : mRemainder(aSpan), mChunkSize(aChunkSize) {
    MOZ_ASSERT(aChunkSize, "Chunk size must be non-zero");
  }

  Chunks begin() const { return *this; }
  auto end() const { return detail::ChunksEndMarker{}; }

  Span<T> operator*() const { return mRemainder.To(NextChunkStart()); }
  Chunks& operator++() {
    mRemainder = mRemainder.From(NextChunkStart());
    return *this;
  }

  bool operator==(const detail::ChunksEndMarker&) const {
    return mRemainder.IsEmpty();
  }
};

template <typename Container>
Chunks(Container&&, size_t) -> Chunks<
    typename decltype(Span(std::declval<Container&>()))::element_type>;

}  // namespace mozilla

#endif
