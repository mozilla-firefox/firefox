/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <type_traits>
#include <vector>

#include "gtest/gtest.h"
#include "mozilla/Chunks.h"
#include "nsTArray.h"

using mozilla::Chunks;
using mozilla::Span;

template <typename T>
static std::vector<std::vector<std::remove_const_t<T>>> Collect(
    Chunks<T> aChunks) {
  std::vector<std::vector<std::remove_const_t<T>>> result;
  for (Span<T> chunk : aChunks) {
    result.emplace_back(chunk.begin(), chunk.end());
  }
  return result;
}

TEST(ChunksTest, Empty)
{
  nsTArray<int> array;
  EXPECT_TRUE(Collect(Chunks(array, 3)).empty());
}

TEST(ChunksTest, ExactMultiple)
{
  nsTArray<int> array{1, 2, 3, 4, 5, 6};
  std::vector<std::vector<int>> expected{{1, 2, 3}, {4, 5, 6}};
  EXPECT_EQ(Collect(Chunks(array, 3)), expected);
}

TEST(ChunksTest, Remainder)
{
  nsTArray<int> array{1, 2, 3, 4, 5};
  std::vector<std::vector<int>> expected{{1, 2}, {3, 4}, {5}};
  EXPECT_EQ(Collect(Chunks(array, 2)), expected);
}

TEST(ChunksTest, ChunkBiggerThanSpan)
{
  nsTArray<int> array{1, 2, 3};
  std::vector<std::vector<int>> expected{{1, 2, 3}};
  EXPECT_EQ(Collect(Chunks(array, 10)), expected);
}

TEST(ChunksTest, ChunkSizeOne)
{
  nsTArray<int> array{1, 2, 3};
  std::vector<std::vector<int>> expected{{1}, {2}, {3}};
  EXPECT_EQ(Collect(Chunks(array, 1)), expected);
}

TEST(ChunksTest, Deduction)
{
  nsTArray<int> array{1, 2, 3};
  const nsTArray<int>& constArray = array;
  int cArray[] = {1, 2, 3};

  static_assert(std::is_same_v<decltype(Chunks(array, 1)), Chunks<int>>);
  static_assert(
      std::is_same_v<decltype(Chunks(constArray, 1)), Chunks<const int>>);
  static_assert(std::is_same_v<decltype(Chunks(cArray, 1)), Chunks<int>>);
  static_assert(std::is_same_v<decltype(Chunks(Span(array), 1)), Chunks<int>>);
  static_assert(std::is_same_v<decltype(Chunks(Span<const int>(array), 1)),
                               Chunks<const int>>);
}

TEST(ChunksTest, Mutable)
{
  nsTArray<int> array{1, 2, 3, 4, 5};
  for (Span<int> chunk : Chunks(array, 2)) {
    chunk[0] = 0;
  }
  nsTArray<int> expected{0, 2, 0, 4, 0};
  EXPECT_EQ(array, expected);
}

TEST(ChunksTest, Nested)
{
  nsTArray<int> array{1, 2, 3, 4, 5};
  auto chunks = Chunks(array, 3);
  for (auto _ : chunks) {
    bool first = true;
    for (auto chunk : chunks) {
      auto expected = first ? nsTArray<int>{1, 2, 3} : nsTArray<int>{4, 5};
      EXPECT_EQ(chunk, Span(expected));
      first = false;
    }
  }
}
