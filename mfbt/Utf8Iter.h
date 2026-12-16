// Copyright Mozilla Foundation
//
// Licensed under the Apache License (Version 2.0), or the MIT license,
// (the "Licenses") at your option. You may not use this file except in
// compliance with one of the Licenses. You may obtain copies of the
// Licenses at:
//
//    https://www.apache.org/licenses/LICENSE-2.0
//    https://opensource.org/licenses/MIT
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the Licenses is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the Licenses for the specific language governing permissions and
// limitations under the Licenses.

// C++20 port of the UTF-8 decoding from the `utf8_iter` crate
// (`Utf8Chars::next()`) and of the sequence checks from the `utf_types`
// crate it depends on, including the const-initialized UTF-8 prefix-check
// table from `utf_types/src/utf8.rs`. Usable from constexpr code.
// Exceptions are not required (works with -fno-exceptions).

#ifndef mozilla_Utf8Iter_h
#define mozilla_Utf8Iter_h

#include "mozilla/Assertions.h"
#include "mozilla/Attributes.h"
#include "mozilla/Maybe.h"
#include "mozilla/TextUtils.h"
#include "mozilla/Utf8.h"

#include <cstddef>
#include <cstdint>

namespace mozilla {

namespace detail {

class alignas(64) Utf8Data {  // Align to cache lines
 public:
  /// The first 256 entries are for looking up `second`.
  /// The rest are for looking up `first` on the assumption
  /// that `first` is not ASCII.
  ///
  /// Lanes 0 and 1 are left unused to allow the tag
  /// bits of the third byte in a three-byte sequence
  /// to be shifted there for a single-branch comparison.
  constexpr Utf8Data() : mTable{} {
    // Trails
    for (unsigned i = 0; i < 0x100; ++i) {
      // If a `second` is valid given a lane, we leave a lane as zero.
      // We put 1 on the lane if the `second` is invalid given a lane.
      uint8_t second = uint8_t(i);
      uint8_t combined = 1 << 2;  // invalid lead
      if (second < 0x80 || second > 0xBF) {
        combined |= 1 << 3;  // normal trail
      }
      if (second < 0xA0 || second > 0xBF) {
        combined |= 1 << 4;  // three-byte special lower bound
      }
      if (second < 0x80 || second > 0x9F) {
        combined |= 1 << 5;  // three-byte special upper bound
      }
      if (second < 0x90 || second > 0xBF) {
        combined |= 1 << 6;  // four-byte special lower bound
      }
      if (second < 0x80 || second > 0x8F) {
        combined |= 1 << 7;  // four-byte special upper bound
      }
      mTable[second] = combined;
    }

    // Non-ASCII leads
    for (unsigned i = 0x80; i < 0x100; ++i) {
      uint8_t first = uint8_t(i);
      uint8_t lane = 0;
      if ((first >= 0xC2 && first <= 0xDF) ||
          (first >= 0xE1 && first <= 0xEC) ||
          (first >= 0xEE && first <= 0xEF) ||
          (first >= 0xF1 && first <= 0xF3)) {
        lane = 1 << 3;  // normal trail
      } else if (first == 0xE0) {
        lane = 1 << 4;  // three-byte special lower bound
      } else if (first == 0xED) {
        lane = 1 << 5;  // three-byte special upper bound
      } else if (first == 0xF0) {
        lane = 1 << 6;  // four-byte special lower bound
      } else if (first == 0xF4) {
        lane = 1 << 7;  // four-byte special upper bound
      } else {
        lane = 1 << 2;  // invalid lead
      }
      mTable[0x80 + first] = lane;
    }
  }

  /// The return value is 0 iff `first` and `second` form a prefix of a
  /// well-formed multi-byte UTF-8 sequence (including a complete two-byte
  /// sequence). The lowest two bits are always 0.
  constexpr uint8_t lookup(uint8_t first, uint8_t second) const {
    return mTable[second] & mTable[size_t(first) + 0x80];
  }

  // We didn't explicitly generate table entries that are looked up when
  // `first` is ASCII. However, from the construction of the entries for
  // trails, the overlapping part ends up with suitable values. (The Rust
  // version panics in the const block; here it's a static_assert below.)
  constexpr bool AsciiLeadsMarkedInvalid() const {
    for (unsigned i = 0; i < 0x80; ++i) {
      if ((mTable[0x80 + i] & (1 << 2)) == 0) {
        return false;
      }
    }
    return true;
  }

 private:
  uint8_t mTable[384];
};

// Inline variable: one definition program-wide, constant-initialized.
inline constexpr Utf8Data kUtf8Data;

static_assert(kUtf8Data.AsciiLeadsMarkedInvalid(),
              "ASCII lead entries must have the invalid-lead lane set");

/// Port of `utf_types::utf8::PreparedTwoBytes`.
class PreparedTwoBytes {
 public:
  constexpr PreparedTwoBytes(uint8_t first, uint8_t second)
      : mFirst(first),
        mSecond(second),
        mCheck(kUtf8Data.lookup(first, second)) {}

  /// `true` iff the two bytes form a prefix of a well-formed multi-byte
  /// UTF-8 sequence.
  constexpr bool SequencePrefix() const { return mCheck == 0; }

  constexpr uint8_t First() const { return mFirst; }
  constexpr uint8_t Second() const { return mSecond; }

 private:
  friend class PreparedThreeBytes;
  uint8_t mFirst;
  uint8_t mSecond;
  // 0 iff `first` and `second` form a prefix of a well-formed multibyte
  // UTF-8 sequence. The lowest 2 bits are always 0.
  uint8_t mCheck;
};

/// Port of `utf_types::utf8::PreparedThreeBytes`.
class PreparedThreeBytes {
 public:
  constexpr PreparedThreeBytes(uint8_t first, uint8_t second, uint8_t third)
      : PreparedThreeBytes(PreparedTwoBytes(first, second), third) {}

  constexpr PreparedThreeBytes(PreparedTwoBytes prepared, uint8_t third)
      : mFirst(prepared.mFirst),
        mSecond(prepared.mSecond),
        mThird(third),
        mCheck(uint8_t(prepared.mCheck | (third >> 6))) {}

  /// `true` iff these three bytes represent a three-byte prefix of a
  /// well-formed four-byte UTF-8 sequence.
  constexpr bool PrefixOfFourByte() const {
    return ((uint16_t(mCheck) << 8) | uint16_t(mFirst & 0b1111'1000)) ==
           0b10'1111'0000;
  }

  /// `true` iff these three bytes form a well-formed three-byte UTF-8
  /// sequence.
  ///
  /// Port of `utf_types::utf8::ThreeByteSequence::is_with_prepared`.
  constexpr bool ThreeByteSequence() const {
    // The top four bits of `mFirst` have to be 1110 for `mFirst` to
    // be a valid three-byte lead byte.
    // `mCheck` must be 0b10 for `mSecond` and `mThird` to be
    // contextually valid continuations assuming that `mFirst`
    // is a three-byte lead byte.
    // Shifting masked `mFirst` by 4 instead of 8 results
    // in a number to compare with that fits in an immediate
    // on aarch64. This is one instruction shorter on aarch64
    // than shifting the other part left the way it's shifted
    // in the four-byte case.
    return ((uint16_t(mFirst & 0b1111'0000) << 4) | uint16_t(mCheck)) ==
           0b1110'0000'0010;
  }

  /// `true` iff these three bytes followed by `aFourth` form a well-formed
  /// four-byte UTF-8 sequence.
  ///
  /// Port of `utf_types::utf8::FourByteSequence::is_with_prepared`.
  constexpr bool FourByteSequence(uint8_t aFourth) const {
    // The top five bits of `mFirst` have to be 11110 for `mFirst` to
    // be a valid four-byte lead byte.
    // `mCheck` must be 0b10 for `mSecond` and `mThird` to be
    // contextually valid continuations assuming that `mFirst`
    // is a four-byte lead byte.
    // The top two bits of `aFourth` must be 10 for `aFourth` to
    // be a valid continuation.
    // We shift `mCheck` left, instead of the other way round to
    // make the comparison constant fit in an immediate on aarch64.
    // When the top two bits of `aFourth` are shifted to be the low
    // two bits, they don't overlap with the top five bits from
    // `mFirst`.
    return ((uint16_t(mCheck) << 8) |
            uint16_t((mFirst & 0b1111'1000) | (aFourth >> 6))) ==
           0b10'1111'0010;
  }

  constexpr uint8_t First() const { return mFirst; }
  constexpr uint8_t Second() const { return mSecond; }
  constexpr uint8_t Third() const { return mThird; }

 private:
  uint8_t mFirst;
  uint8_t mSecond;
  uint8_t mThird;
  // If `first` is not a lead byte for a two-byte sequence, `check` is 0b10
  // iff the three bytes form a well-formed three-byte UTF-8 sequence or a
  // three-byte prefix of a four-byte UTF-8 sequence.
  uint8_t mCheck;
};

inline constexpr char16_t kReplacementCharacter = 0xFFFD;

/// Port of `utf_types::utf8::TwoByteSequence::is`.
constexpr bool IsTwoByteSequence(uint8_t aFirst, uint8_t aSecond) {
  return aFirst >= 0xC2 && aFirst <= 0xDF && aSecond >= 0x80 && aSecond <= 0xBF;
}

/// Port of `utf_types::utf8::TwoByteSequence::to_char`.
///
/// The bytes must form a well-formed two-byte UTF-8 sequence.
constexpr char16_t DecodeTwoByteSequence(uint8_t aFirst, uint8_t aSecond) {
  return char16_t((uint32_t(aFirst & 0b1'1111) << 6) |
                  uint32_t(aSecond & 0b11'1111));
}

/// Port of `utf_types::utf8::ThreeByteSequence::to_char`.
///
/// The bytes must form a well-formed three-byte UTF-8 sequence.
constexpr char16_t DecodeThreeByteSequence(uint8_t aFirst, uint8_t aSecond,
                                           uint8_t aThird) {
  return char16_t((uint32_t(aFirst & 0b1111) << 12) |
                  (uint32_t(aSecond & 0b11'1111) << 6) |
                  uint32_t(aThird & 0b11'1111));
}

/// Port of `utf_types::utf8::FourByteSequence::to_char`.
///
/// The bytes must form a well-formed four-byte UTF-8 sequence.
constexpr char32_t DecodeFourByteSequence(uint8_t aFirst, uint8_t aSecond,
                                          uint8_t aThird, uint8_t aFourth) {
  return char32_t(
      (uint32_t(aFirst & 0b111) << 18) | (uint32_t(aSecond & 0b11'1111) << 12) |
      (uint32_t(aThird & 0b11'1111) << 6) | uint32_t(aFourth & 0b11'1111));
}

/// Port of `Utf8CharsWithHandler::next_fallback()` from the `utf8_iter`
/// crate.
///
/// Handles the cases that the fast path in the callers doesn't: fewer than
/// four bytes remaining or ill-formed input. This function never decodes a
/// four-byte sequence (if there were a well-formed four-byte sequence, the
/// fast path would have consumed it), so the result is always in the Basic
/// Multilingual Plane and is returned as a single UTF-16 code unit, which
/// allows both the UTF-32 and the UTF-16 callers to use this function.
///
/// `aFirst` is the already-read non-ASCII lead byte. See
/// `LossyDecodeOneUtf8Scalar` for the contract of the other arguments.
template <typename Iter, typename EndIter>
MOZ_COLD MOZ_NEVER_INLINE constexpr char16_t LossyDecodeOneUtf8BmpFallback(
    const uint8_t aFirst, Iter* aIter, const EndIter aEnd) {
  MOZ_ASSERT(!IsAscii(aFirst));
  const size_t remaining = size_t(aEnd - *aIter);
  if (remaining >= 1) {
    const uint8_t second = Utf8Unit((*aIter)[0]).toUint8();
    if (IsTwoByteSequence(aFirst, second)) {
      *aIter += 1;
      return DecodeTwoByteSequence(aFirst, second);
    }
    const PreparedTwoBytes preparedTwo(aFirst, second);
    if (remaining >= 2) {
      const uint8_t third = Utf8Unit((*aIter)[1]).toUint8();
      const PreparedThreeBytes preparedThree(preparedTwo, third);
      if (preparedThree.ThreeByteSequence()) {
        *aIter += 2;
        return DecodeThreeByteSequence(aFirst, second, third);
      }
      // We have already determined that we don't have a single-byte,
      // two-byte, or three-byte sequence.
      // We cannot have a well-formed four-byte sequence, because if
      // we had one, the fast path would have consumed it. Consume three
      // bytes if we have a three-byte prefix of a four-byte sequence.
      // Otherwise, fall through to consuming one byte.
      if (preparedThree.PrefixOfFourByte()) {
        *aIter += 2;
        return kReplacementCharacter;
      }
    }
    // We have already determined that `aFirst` is not ASCII and that
    // `preparedTwo` is not a two-byte UTF-8 sequence. If it is a prefix of
    // a three-byte sequence or of a four-byte sequence, consume both bytes.
    // Otherwise, fall through to consuming one byte.
    if (preparedTwo.SequencePrefix()) {
      *aIter += 1;
      return kReplacementCharacter;
    }
  }
  return kReplacementCharacter;
}

/// Modified copy of `LossyDecodeOneUtf8BmpFallback` that returns
/// `Nothing()` where that function returns `kReplacementCharacter`.
template <typename Iter, typename EndIter>
MOZ_COLD MOZ_NEVER_INLINE Maybe<char16_t> DecodeOneUtf8BmpFallback(
    const uint8_t aFirst, Iter* aIter, const EndIter aEnd) {
  MOZ_ASSERT(!IsAscii(aFirst));
  const size_t remaining = size_t(aEnd - *aIter);
  if (remaining >= 1) {
    const uint8_t second = Utf8Unit((*aIter)[0]).toUint8();
    if (IsTwoByteSequence(aFirst, second)) {
      *aIter += 1;
      return Some(DecodeTwoByteSequence(aFirst, second));
    }
    const PreparedTwoBytes preparedTwo(aFirst, second);
    if (remaining >= 2) {
      const uint8_t third = Utf8Unit((*aIter)[1]).toUint8();
      const PreparedThreeBytes preparedThree(preparedTwo, third);
      if (preparedThree.ThreeByteSequence()) {
        *aIter += 2;
        return Some(DecodeThreeByteSequence(aFirst, second, third));
      }
      // We have already determined that we don't have a single-byte,
      // two-byte, or three-byte sequence.
      // We cannot have a well-formed four-byte sequence, because if
      // we had one, the fast path would have consumed it. Consume three
      // bytes if we have a three-byte prefix of a four-byte sequence.
      // Otherwise, fall through to consuming one byte.
      if (preparedThree.PrefixOfFourByte()) {
        *aIter += 2;
        return Nothing();
      }
    }
    // We have already determined that `aFirst` is not ASCII and that
    // `preparedTwo` is not a two-byte UTF-8 sequence. If it is a prefix of
    // a three-byte sequence or of a four-byte sequence, consume both bytes.
    // Otherwise, fall through to consuming one byte.
    if (preparedTwo.SequencePrefix()) {
      *aIter += 1;
      return Nothing();
    }
  }
  return Nothing();
}

}  // namespace detail

/// Decode one Unicode Scalar Value from a buffer of potentially-ill-formed
/// UTF-8 whose first code unit has already been read.
///
/// In case of ill-formed UTF-8, errors are mapped to the REPLACEMENT CHARACTER
/// according to the WHATWG Encoding Standard.
///
/// `aNonAsciiLeadUnit` is the non-ASCII code unit that the caller has already
/// read, and `*aIter` points to the code unit after it. The caller is
/// expected to handle ASCII without calling this function. `*aIter` is
/// updated by this function to point to after the code units that the
/// function consumed. `*aIter` may equal `aEnd` upon entry in the case where
/// the input ends in one erroneous non-ASCII code unit.
///
/// `aEnd` denotes the end of the buffer when compared against `*aIter` using
/// `aEnd - *aIter`.
template <typename Iter, typename EndIter>
constexpr MOZ_ALWAYS_INLINE char32_t LossyDecodeOneUtf8Scalar(
    const Utf8Unit aNonAsciiLeadUnit, Iter* aIter, const EndIter& aEnd) {
  // Port of `Utf8CharsWithHandler::next()` from the `utf8_iter` crate.
  const uint8_t first = aNonAsciiLeadUnit.toUint8();
  MOZ_ASSERT(!IsAscii(first));
  MOZ_ASSERT(aEnd - *aIter >= 0);
  if (aEnd - *aIter >= 3) {
    const uint8_t second = Utf8Unit((*aIter)[0]).toUint8();
    if (detail::IsTwoByteSequence(first, second)) {
      *aIter += 1;
      return detail::DecodeTwoByteSequence(first, second);
    }
    const uint8_t third = Utf8Unit((*aIter)[1]).toUint8();
    const detail::PreparedThreeBytes preparedThree(first, second, third);
    if (preparedThree.ThreeByteSequence()) {
      *aIter += 2;
      return detail::DecodeThreeByteSequence(first, second, third);
    }
    const uint8_t fourth = Utf8Unit((*aIter)[2]).toUint8();
    if (preparedThree.FourByteSequence(fourth)) {
      *aIter += 3;
      return detail::DecodeFourByteSequence(first, second, third, fourth);
    }
  }
  // Pass a copy so that the caller's iterator doesn't escape and can stay in a
  // register.
  Iter iter = *aIter;
  const char16_t bmp =
      detail::LossyDecodeOneUtf8BmpFallback(first, &iter, aEnd);
  *aIter = iter;
  return bmp;
}

/// Decode one Unicode Scalar Value from a buffer of potentially-ill-formed
/// UTF-8 whose first code unit has already been read.
///
/// Returns `Nothing()` in the cases where `LossyDecodeOneUtf8Scalar` returns
/// the REPLACEMENT CHARACTER for an error according to the WHATWG Encoding
/// Standard. (A well-formed U+FFFD in the input yields `Some(0xFFFD)`.) The
/// number of code units consumed, including the lead unit, is the same as
/// with `LossyDecodeOneUtf8Scalar`.
///
/// `aNonAsciiLeadUnit` is the non-ASCII code unit that the caller has already
/// read, and `*aIter` points to the code unit after it. `*aIter` is updated
/// by this function to point to after the code units that the function
/// consumed. `*aIter` may equal `aEnd` upon entry in the case where the input
/// ends in one erroneous non-ASCII code unit.
///
/// When the return value is `Nothing()`, `*aIter` has been advanced past the
/// erroneous code units (the maximal subpart per the WHATWG Encoding
/// Standard) and is not restored to point to the lead unit.
///
/// `aEnd` denotes the end of the buffer when compared against `*aIter` using
/// `aEnd - *aIter`.
template <typename Iter, typename EndIter>
MOZ_ALWAYS_INLINE Maybe<char32_t> DecodeOneUtf8Scalar(
    const Utf8Unit aNonAsciiLeadUnit, Iter* aIter, const EndIter& aEnd) {
  const uint8_t first = aNonAsciiLeadUnit.toUint8();
  MOZ_ASSERT(!IsAscii(first));
  MOZ_ASSERT(aEnd - *aIter >= 0);
  if (aEnd - *aIter >= 3) {
    const uint8_t second = Utf8Unit((*aIter)[0]).toUint8();
    if (detail::IsTwoByteSequence(first, second)) {
      *aIter += 1;
      return Some(char32_t(detail::DecodeTwoByteSequence(first, second)));
    }
    const uint8_t third = Utf8Unit((*aIter)[1]).toUint8();
    const detail::PreparedThreeBytes preparedThree(first, second, third);
    if (preparedThree.ThreeByteSequence()) {
      *aIter += 2;
      return Some(
          char32_t(detail::DecodeThreeByteSequence(first, second, third)));
    }
    const uint8_t fourth = Utf8Unit((*aIter)[2]).toUint8();
    if (preparedThree.FourByteSequence(fourth)) {
      *aIter += 3;
      return Some(detail::DecodeFourByteSequence(first, second, third, fourth));
    }
  }
  // Pass a copy so that the caller's iterator doesn't escape and can stay in a
  // register.
  Iter iter = *aIter;
  const Maybe<char16_t> bmp =
      detail::DecodeOneUtf8BmpFallback(first, &iter, aEnd);
  *aIter = iter;
  if (bmp.isNothing()) {
    return Nothing();
  }
  return Some(char32_t(*bmp));
}

/// Modified copy of `DecodeOneUtf8Scalar` that returns the decoded Unicode
/// Scalar Value as UTF-16: the return value is either a Basic Multilingual
/// Plane Unicode Scalar Value or a high surrogate. In the latter case, the
/// corresponding low surrogate is stored in `*aLowSurrogate`. Otherwise,
/// including when the return value is `Nothing()`, `*aLowSurrogate` is set to
/// 0. The other arguments and the number of code units consumed, including
/// when the return value is `Nothing()`, are the same as with
/// `DecodeOneUtf8Scalar`.
template <typename Iter, typename EndIter>
MOZ_ALWAYS_INLINE Maybe<char16_t> DecodeOneUtf8ScalarToUtf16(
    const Utf8Unit aNonAsciiLeadUnit, Iter* aIter, const EndIter& aEnd,
    char16_t* aLowSurrogate) {
  const uint8_t first = aNonAsciiLeadUnit.toUint8();
  MOZ_ASSERT(!IsAscii(first));
  MOZ_ASSERT(aEnd - *aIter >= 0);
  *aLowSurrogate = 0;
  if (aEnd - *aIter >= 3) {
    const uint8_t second = Utf8Unit((*aIter)[0]).toUint8();
    if (detail::IsTwoByteSequence(first, second)) {
      *aIter += 1;
      return Some(detail::DecodeTwoByteSequence(first, second));
    }
    const uint8_t third = Utf8Unit((*aIter)[1]).toUint8();
    const detail::PreparedThreeBytes preparedThree(first, second, third);
    if (preparedThree.ThreeByteSequence()) {
      *aIter += 2;
      return Some(detail::DecodeThreeByteSequence(first, second, third));
    }
    const uint8_t fourth = Utf8Unit((*aIter)[2]).toUint8();
    if (preparedThree.FourByteSequence(fourth)) {
      *aIter += 3;
      const char32_t scalar =
          detail::DecodeFourByteSequence(first, second, third, fourth);
      *aLowSurrogate = char16_t(0xDC00 + (scalar & 0x3FF));
      return Some(char16_t(0xD7C0 + (scalar >> 10)));
    }
  }
  // Pass a copy so that the caller's iterator doesn't escape and can stay in a
  // register.
  Iter iter = *aIter;
  const Maybe<char16_t> bmp =
      detail::DecodeOneUtf8BmpFallback(first, &iter, aEnd);
  *aIter = iter;
  return bmp;
}

namespace detail {

/// Decode one Unicode Scalar Value from a buffer of potentially-ill-formed
/// UTF-8 whose first code unit has already been read and add it as UTF-16 to
/// `aHasher`, which is typically a `UTF16Hasher` but can be anything that has
/// an `Add(char16_t)` method.
///
/// In case of ill-formed UTF-8, errors are mapped to the REPLACEMENT CHARACTER
/// according to the WHATWG Encoding Standard.
///
/// See `LossyDecodeOneUtf8Scalar` for the contract of the other arguments. As
/// with that function, the caller is expected to handle ASCII without calling
/// this function.
template <typename Iter, typename EndIter, typename Hasher>
constexpr MOZ_ALWAYS_INLINE void LossyAddOneUtf8ScalarToUTF16Hasher(
    const Utf8Unit aNonAsciiLeadUnit, Iter* aIter, const EndIter& aEnd,
    Hasher& aHasher) {
  // Port of `Utf8CharsWithHandler::next()` from the `utf8_iter` crate
  // with the output passed to `aHasher` as UTF-16 code units.
  const uint8_t first = aNonAsciiLeadUnit.toUint8();
  MOZ_ASSERT(!IsAscii(first));
  MOZ_ASSERT(aEnd - *aIter >= 0);
  if (aEnd - *aIter >= 3) {
    const uint8_t second = Utf8Unit((*aIter)[0]).toUint8();
    if (IsTwoByteSequence(first, second)) {
      *aIter += 1;
      aHasher.Add(DecodeTwoByteSequence(first, second));
      return;
    }
    const uint8_t third = Utf8Unit((*aIter)[1]).toUint8();
    const PreparedThreeBytes preparedThree(first, second, third);
    if (preparedThree.ThreeByteSequence()) {
      *aIter += 2;
      aHasher.Add(DecodeThreeByteSequence(first, second, third));
      return;
    }
    const uint8_t fourth = Utf8Unit((*aIter)[2]).toUint8();
    if (preparedThree.FourByteSequence(fourth)) {
      *aIter += 3;
      const char32_t scalar =
          DecodeFourByteSequence(first, second, third, fourth);
      aHasher.Add(char16_t(0xD7C0 + (scalar >> 10)));
      aHasher.Add(char16_t(0xDC00 + (scalar & 0x3FF)));
      return;
    }
  }
  // Pass a copy so that the caller's iterator doesn't escape and can stay in a
  // register.
  Iter iter = *aIter;
  aHasher.Add(LossyDecodeOneUtf8BmpFallback(first, &iter, aEnd));
  *aIter = iter;
}

}  // namespace detail

}  // namespace mozilla

#endif  // mozilla_Utf8Iter_h
