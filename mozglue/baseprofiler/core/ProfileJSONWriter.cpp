/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/BaseProfileJSONWriter.h"

namespace mozilla::baseprofiler {

UniqueJSONStrings::UniqueJSONStrings(FailureLatch& aFailureLatch)
    : mFailureLatch(WrapNotNullUnchecked(&aFailureLatch)) {}

UniqueJSONStrings::UniqueJSONStrings(FailureLatch& aFailureLatch,
                                     const UniqueJSONStrings& aOther,
                                     ProgressLogger aProgressLogger)
    : mFailureLatch(WrapNotNullUnchecked(&aFailureLatch)) {
  using namespace mozilla::literals::ProportionValue_literals;  // For `10_pc`.

  if (Failed()) {
    return;
  }

  if (const char* failure = aOther.GetFailure(); failure) {
    ClearAndSetFailure(failure);
    return;
  }

  uint32_t count = aOther.mStringToIndexMap.count();
  if (count == 0) {
    return;
  }
  if (!mStringToIndexMap.reserve(count)) {
    ClearAndSetFailure("Cannot reserve UniqueJSONStrings map storage");
    return;
  }
  aProgressLogger.SetLocalProgress(0_pc, "Copying unique strings...");
  uint32_t index = 0;
  for (const StoreChunk& chunk : aOther.mChunks) {
    bool keepGoing = chunk.ForEachString([&](const Span<const char>& aString) {
      Maybe<Span<const char>> copy = StoreString(aString);
      if (!copy) {
        // Failure, abort string iterations
        return false;
      }
      mStringToIndexMap.putNewInfallible(*copy, index++);
      aProgressLogger.SetLocalProgress(
          ProportionValue(static_cast<double>(index) / count), nullptr);
      return true;
    });
    if (!keepGoing) {
      break;
    }
  }
  aProgressLogger.SetLocalProgress(100_pc, "Copied unique strings");
}

UniqueJSONStrings::~UniqueJSONStrings() = default;

void UniqueJSONStrings::SpliceStringTableElements(
    SpliceableJSONWriter& aWriter) {
  if (Failed()) {
    aWriter.SetFailureFrom(*this);
    return;
  }

  // The map is not needed any more after this point, so we
  // can clear it and free the chunks as they are written to
  // aWriter. Freeing the chunks helps keep peak memory usage
  // low as at most one chunk will be double-stored in memory
  // at any time (once in this UniqueJSONStrings and once in
  // the aWriter).
  mStringToIndexMap.clearAndCompact();
  for (StoreChunk& chunk : mChunks) {
    chunk.ForEachString([&](const Span<const char>& aString) {
      aWriter.StringElement(aString);
      return true;
    });
    chunk.mData = nullptr;
  }
  mChunks.clearAndFree();
}

void UniqueJSONStrings::ClearAndSetFailure(std::string aFailure) {
  SetFailure(std::move(aFailure));
  mStringToIndexMap.clear();
  mChunks.clear();
}

Maybe<Span<const char>> UniqueJSONStrings::StoreString(
    const Span<const char>& aStr) {
  if (aStr.size() > UINT32_MAX - sizeof(uint32_t)) {
    ClearAndSetFailure("String too long for UniqueJSONStrings::StoreString");
    return Nothing{};
  }
  const size_t needed = sizeof(uint32_t) + aStr.size();
  if (mChunks.empty() ||
      needed > mChunks.back().mCapacity - mChunks.back().mUsed) {
    const size_t capacity = std::max(needed, kStoreChunkSize);
    UniquePtr<char[]> data = MakeUniqueFallible<char[]>(capacity);
    if (!data || !mChunks.growBy(1)) {
      ClearAndSetFailure("OOM in UniqueJSONStrings::StoreString");
      return Nothing{};
    }
    mChunks.back().mData = std::move(data);
    mChunks.back().mCapacity = capacity;
  }
  StoreChunk& chunk = mChunks.back();
  char* dest = chunk.mData.get() + chunk.mUsed;
  const uint32_t length = uint32_t(aStr.size());
  memcpy(dest, &length, sizeof(length));
  if (!aStr.empty()) {
    memcpy(dest + sizeof(length), aStr.data(), aStr.size());
  }
  chunk.mUsed += needed;
  return Some(Span<const char>(dest + sizeof(length), aStr.size()));
}

template <typename StrCallback>
bool UniqueJSONStrings::StoreChunk::ForEachString(
    StrCallback&& aStrCallback) const {
  for (size_t offset = 0; offset < mUsed;) {
    const char* data = mData.get() + offset;
    uint32_t length;
    memcpy(&length, data, sizeof(length));
    bool keepGoing =
        aStrCallback(Span<const char>(data + sizeof(length), length));
    if (!keepGoing) {
      return false;
    }
    offset += sizeof(length) + length;
  }
  return true;
}

Maybe<uint32_t> UniqueJSONStrings::GetOrAddIndex(const Span<const char>& aStr) {
  if (Failed()) {
    return Nothing{};
  }

  uint32_t count = mStringToIndexMap.count();
  auto entry = mStringToIndexMap.lookupForAdd(aStr);
  if (entry) {
    MOZ_ASSERT(entry->value() < count);
    return Some(entry->value());
  }

  Maybe<Span<const char>> stored = StoreString(aStr);
  if (!stored) {
    return Nothing{};
  }
  if (!mStringToIndexMap.add(entry, *stored, count)) {
    ClearAndSetFailure("OOM in UniqueJSONStrings::GetOrAddIndex adding a map");
    return Nothing{};
  }
  return Some(count);
}

}  // namespace mozilla::baseprofiler
