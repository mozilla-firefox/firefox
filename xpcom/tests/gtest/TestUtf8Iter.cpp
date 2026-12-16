/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <cstring>
#include <string>

#include "gtest/gtest.h"
#include "mozilla/HashFunctions.h"
#include "mozilla/Maybe.h"
#include "mozilla/Span.h"
#include "mozilla/Sprintf.h"
#include "mozilla/Utf8.h"
#include "mozilla/Utf8Iter.h"

using namespace mozilla;

namespace TestUtf8Iter {

// Bytes on both sides of every boundary that matters for UTF-8 validity.
static const uint8_t kBoundaryBytes[] = {
    0x00, 0x41, 0x7F, 0x80, 0x81, 0x8F, 0x90, 0x9F, 0xA0,
    0xBF, 0xC0, 0xC1, 0xC2, 0xDF, 0xE0, 0xE1, 0xEC, 0xED,
    0xEE, 0xEF, 0xF0, 0xF1, 0xF3, 0xF4, 0xF5, 0xFF};

// The empty suffix exercises the end-of-buffer fallback and "xyz" makes at
// least four bytes remain so that the fast path is taken.
static const char* const kSuffixes[] = {"", "x", "xyz"};

static const size_t kMaxInputLength = 7;
static const int kMaxFailures = 20;

static std::string Describe(const char* aInput, size_t aLength) {
  std::string s;
  char buf[4];
  for (size_t i = 0; i < aLength; ++i) {
    SprintfLiteral(buf, "%02X ", uint8_t(aInput[i]));
    s += buf;
  }
  return s;
}

/// Checks `LossyDecodeOneUtf8Scalar`, `DecodeOneUtf8Scalar`,
/// `DecodeOneUtf8ScalarToUtf16`, and
/// `detail::LossyAddOneUtf8ScalarToUTF16Hasher` against encoding_rs for one
/// input. Returns false after reporting a failure.
static bool CheckInput(const char* aInput, size_t aLength) {
  char16_t expected[kMaxInputLength + 1];
  const size_t expectedLength =
      ConvertUtf8toUtf16(Span(aInput, aLength), Span(expected));
  const bool expectedValid = Utf8ValidUpTo(Span(aInput, aLength)) == aLength;

  char16_t actual[2 * kMaxInputLength];
  size_t actualLength = 0;
  bool actualValid = true;
  mozilla::detail::UTF16Hasher hasher;
  const char* iter = aInput;
  const char* const end = aInput + aLength;
  while (iter != end) {
    const char* const start = iter;
    const Utf8Unit lead(*iter++);
    char32_t scalar;
    bool valid = true;
    if (IsAscii(lead)) {
      scalar = lead.toUint8();
      hasher.Add(char16_t(scalar));
    } else {
      const char* hasherIter = iter;
      const char* decodeIter = iter;
      const char* utf16Iter = iter;
      scalar = LossyDecodeOneUtf8Scalar(lead, &iter, end);
      mozilla::detail::LossyAddOneUtf8ScalarToUTF16Hasher(lead, &hasherIter,
                                                          end, hasher);
      const Maybe<char32_t> decoded =
          DecodeOneUtf8Scalar(lead, &decodeIter, end);
      char16_t lowSurrogate = 0xFFFF;
      const Maybe<char16_t> unit16 =
          DecodeOneUtf8ScalarToUtf16(lead, &utf16Iter, end, &lowSurrogate);
      if (hasherIter != iter || decodeIter != iter || utf16Iter != iter) {
        ADD_FAILURE() << "Consumption mismatch at offset " << (start - aInput)
                      << " for " << Describe(aInput, aLength);
        return false;
      }
      if (decoded.isSome() && *decoded != scalar) {
        ADD_FAILURE() << "DecodeOneUtf8Scalar disagrees with lossy decode at "
                      << "offset " << (start - aInput) << " for "
                      << Describe(aInput, aLength);
        return false;
      }
      bool utf16Matches;
      if (decoded.isNothing()) {
        utf16Matches = unit16.isNothing() && lowSurrogate == 0;
      } else if (*decoded < 0x10000) {
        utf16Matches = unit16 == Some(char16_t(*decoded)) && lowSurrogate == 0;
      } else {
        utf16Matches = unit16 == Some(char16_t(0xD7C0 + (*decoded >> 10))) &&
                       lowSurrogate == char16_t(0xDC00 + (*decoded & 0x3FF));
      }
      if (!utf16Matches) {
        ADD_FAILURE() << "DecodeOneUtf8ScalarToUtf16 disagrees with "
                      << "DecodeOneUtf8Scalar at offset " << (start - aInput)
                      << " for " << Describe(aInput, aLength);
        return false;
      }
      valid = decoded.isSome();
    }
    const bool wellFormedReplacement =
        iter - start == 3 && memcmp(start, "\xEF\xBF\xBD", 3) == 0;
    if (valid != (scalar != 0xFFFD || wellFormedReplacement)) {
      ADD_FAILURE() << "Validity disagrees with decode at offset "
                    << (start - aInput) << " for " << Describe(aInput, aLength);
      return false;
    }
    actualValid = actualValid && valid;
    if (scalar < 0x10000) {
      actual[actualLength++] = char16_t(scalar);
    } else {
      actual[actualLength++] = char16_t(0xD7C0 + (scalar >> 10));
      actual[actualLength++] = char16_t(0xDC00 + (scalar & 0x3FF));
    }
  }

  if (actualLength != expectedLength ||
      memcmp(actual, expected, expectedLength * sizeof(char16_t)) != 0) {
    ADD_FAILURE() << "Decode differs from encoding_rs for "
                  << Describe(aInput, aLength);
    return false;
  }
  if (actualValid != expectedValid) {
    ADD_FAILURE() << "Validity differs from encoding_rs for "
                  << Describe(aInput, aLength);
    return false;
  }
  const HashNumber expectedHash = HashString(expected, expectedLength);
  if (hasher.Finish() != expectedHash ||
      HashUTF8AsUTF16(aInput, aLength) != expectedHash) {
    ADD_FAILURE() << "Hash differs for " << Describe(aInput, aLength);
    return false;
  }
  return true;
}

class Utf8IterChecker {
 public:
  bool Check(const uint8_t* aBytes, size_t aLength) {
    for (const char* suffix : kSuffixes) {
      const size_t suffixLength = strlen(suffix);
      char input[kMaxInputLength];
      memcpy(input, aBytes, aLength);
      memcpy(input + aLength, suffix, suffixLength);
      if (!CheckInput(input, aLength + suffixLength) &&
          ++mFailures >= kMaxFailures) {
        return false;
      }
    }
    return true;
  }

 private:
  int mFailures = 0;
};

TEST(Utf8Iter, MatchesEncodingRsOneAndTwoBytes)
{
  Utf8IterChecker checker;
  for (unsigned first = 0; first < 0x100; ++first) {
    const uint8_t one[] = {uint8_t(first)};
    if (!checker.Check(one, 1)) {
      return;
    }
    for (unsigned second = 0; second < 0x100; ++second) {
      const uint8_t two[] = {uint8_t(first), uint8_t(second)};
      if (!checker.Check(two, 2)) {
        return;
      }
    }
  }
}

TEST(Utf8Iter, MatchesEncodingRsThreeBytes)
{
  Utf8IterChecker checker;
  for (unsigned first = 0; first < 0x100; ++first) {
    for (unsigned second = 0; second < 0x100; ++second) {
      for (uint8_t third : kBoundaryBytes) {
        const uint8_t bytes[] = {uint8_t(first), uint8_t(second), third};
        if (!checker.Check(bytes, 3)) {
          return;
        }
      }
    }
  }
}

TEST(Utf8Iter, MatchesEncodingRsFourBytes)
{
  Utf8IterChecker checker;
  for (uint8_t first : kBoundaryBytes) {
    for (uint8_t second : kBoundaryBytes) {
      for (uint8_t third : kBoundaryBytes) {
        for (uint8_t fourth : kBoundaryBytes) {
          const uint8_t bytes[] = {first, second, third, fourth};
          if (!checker.Check(bytes, 4)) {
            return;
          }
        }
      }
    }
  }
}

}  // namespace TestUtf8Iter
