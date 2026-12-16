/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#define MOZ_PRETEND_NO_JSRUST 1

#include "mozilla/Assertions.h"
#include "mozilla/HashFunctions.h"
#include "mozilla/IntegerRange.h"
#include "mozilla/Span.h"
#include "mozilla/Utf8.h"
#include "mozilla/Utf8Iter.h"

using mozilla::AsChars;
using mozilla::DecodeOneUtf8Scalar;
using mozilla::IntegerRange;
using mozilla::IsAscii;
using mozilla::IsUtf8;
using mozilla::Span;
using mozilla::Utf8Unit;

static void TestUtf8Unit() {
  Utf8Unit c('A');
  MOZ_RELEASE_ASSERT(c.toChar() == 'A');
  MOZ_RELEASE_ASSERT(c == Utf8Unit('A'));
  MOZ_RELEASE_ASSERT(c != Utf8Unit('B'));
  MOZ_RELEASE_ASSERT(c.toUint8() == 0x41);

  unsigned char asUnsigned = 'A';
  MOZ_RELEASE_ASSERT(c.toUnsignedChar() == asUnsigned);
  MOZ_RELEASE_ASSERT(Utf8Unit('B').toUnsignedChar() != asUnsigned);

  Utf8Unit first('@');
  Utf8Unit second('#');

  MOZ_RELEASE_ASSERT(first != second);

  first = second;
  MOZ_RELEASE_ASSERT(first == second);
}

template <typename Char>
struct ToUtf8Units {
 public:
  explicit ToUtf8Units(const Char* aStart, const Char* aEnd)
      : lead(Utf8Unit(aStart[0])), iter(aStart + 1), end(aEnd) {
    MOZ_RELEASE_ASSERT(!IsAscii(aStart[0]));
  }

  const Utf8Unit lead;
  const Char* iter;
  const Char* const end;
};

// NOTE: For simplicity in treating |aCharN| identically regardless whether it's
//       a string literal or a more-generalized array, we require |aCharN| be
//       null-terminated.

template <typename Char, size_t N>
static void ExpectValidCodePoint(const Char (&aCharN)[N],
                                 char32_t aExpectedCodePoint) {
  MOZ_RELEASE_ASSERT(aCharN[N - 1] == 0,
                     "array must be null-terminated for |aCharN + N - 1| to "
                     "compute the value of |aIter| as altered by "
                     "DecodeOneUtf8Scalar");

  ToUtf8Units<Char> unit(aCharN, aCharN + N - 1);
  auto decoded = DecodeOneUtf8Scalar(unit.lead, &unit.iter, unit.end);
  MOZ_RELEASE_ASSERT(decoded.isSome());
  MOZ_RELEASE_ASSERT(*decoded == aExpectedCodePoint);
  MOZ_RELEASE_ASSERT(unit.iter == unit.end);
}

template <typename Char, size_t N>
static void ExpectInvalidCodePoint(const Char (&aCharN)[N]) {
  MOZ_RELEASE_ASSERT(aCharN[N - 1] == 0,
                     "array must be null-terminated for |aCharN + N - 1| to "
                     "compute the value of |aIter| as altered by "
                     "DecodeOneUtf8Scalar");

  ToUtf8Units<Char> unit(aCharN, aCharN + N - 1);
  auto decoded = DecodeOneUtf8Scalar(unit.lead, &unit.iter, unit.end);
  MOZ_RELEASE_ASSERT(decoded.isNothing());

  static_assert(sizeof(Char) == 1);
  const char* lossyIter = reinterpret_cast<const char*>(aCharN) + 1;
  MOZ_RELEASE_ASSERT(mozilla::LossyDecodeOneUtf8Scalar(
                         unit.lead, &lossyIter,
                         reinterpret_cast<const char*>(aCharN + N - 1)) ==
                     0xFFFD);
  MOZ_RELEASE_ASSERT(static_cast<const void*>(unit.iter) ==
                     static_cast<const void*>(lossyIter));
}

static void TestIsUtf8() {
  // Note we include the U+0000 NULL in this one -- and that's fine.
  static const char asciiBytes[] = "How about a nice game of chess?";
  MOZ_RELEASE_ASSERT(IsUtf8(Span(asciiBytes, std::size(asciiBytes))));

  static const char endNonAsciiBytes[] = "Life is like a 🌯";
  MOZ_RELEASE_ASSERT(
      IsUtf8(Span(endNonAsciiBytes, std::size(endNonAsciiBytes) - 1)));

  static const unsigned char badLeading[] = {0x80};
  MOZ_RELEASE_ASSERT(!IsUtf8(AsChars(Span(badLeading, std::size(badLeading)))));

  // Byte-counts

  // 1
  static const char oneBytes[] = "A";  // U+0041 LATIN CAPITAL LETTER A
  constexpr size_t oneBytesLen = std::size(oneBytes);
  static_assert(oneBytesLen == 2, "U+0041 plus nul");
  MOZ_RELEASE_ASSERT(IsUtf8(Span(oneBytes, oneBytesLen)));

  // 2
  static const char twoBytes[] = "؆";  // U+0606 ARABIC-INDIC CUBE ROOT
  constexpr size_t twoBytesLen = std::size(twoBytes);
  static_assert(twoBytesLen == 3, "U+0606 in two bytes plus nul");
  MOZ_RELEASE_ASSERT(IsUtf8(Span(twoBytes, twoBytesLen)));

  ExpectValidCodePoint(twoBytes, 0x0606);

  // 3
  static const char threeBytes[] = "᨞";  // U+1A1E BUGINESE PALLAWA
  constexpr size_t threeBytesLen = std::size(threeBytes);
  static_assert(threeBytesLen == 4, "U+1A1E in three bytes plus nul");
  MOZ_RELEASE_ASSERT(IsUtf8(Span(threeBytes, threeBytesLen)));

  ExpectValidCodePoint(threeBytes, 0x1A1E);

  // 4
  static const char fourBytes[] = "🁡";  // U+1F061 DOMINO TILE HORIZONTAL-06-06
  constexpr size_t fourBytesLen = std::size(fourBytes);
  static_assert(fourBytesLen == 5, "U+1F061 in four bytes plus nul");
  MOZ_RELEASE_ASSERT(IsUtf8(Span(fourBytes, fourBytesLen)));

  ExpectValidCodePoint(fourBytes, 0x1F061);

  // Max code point
  static const char maxCodePoint[] = "􏿿";  // U+10FFFF
  constexpr size_t maxCodePointLen = std::size(maxCodePoint);
  static_assert(maxCodePointLen == 5, "U+10FFFF in four bytes plus nul");
  MOZ_RELEASE_ASSERT(IsUtf8(Span(maxCodePoint, maxCodePointLen)));

  ExpectValidCodePoint(maxCodePoint, 0x10FFFF);

  // One past max code point
  static const unsigned char onePastMaxCodePoint[] = {0xF4, 0x90, 0x80, 0x80,
                                                      0x0};
  constexpr size_t onePastMaxCodePointLen = std::size(onePastMaxCodePoint);
  MOZ_RELEASE_ASSERT(
      !IsUtf8(AsChars(Span(onePastMaxCodePoint, onePastMaxCodePointLen))));

  ExpectInvalidCodePoint(onePastMaxCodePoint);

  // Surrogate-related testing

  // (Note that the various code unit sequences here are null-terminated to
  // simplify life for ExpectValidCodePoint, which presumes null termination.)

  static const unsigned char justBeforeSurrogates[] = {0xED, 0x9F, 0xBF, 0x0};
  constexpr size_t justBeforeSurrogatesLen =
      std::size(justBeforeSurrogates) - 1;
  MOZ_RELEASE_ASSERT(
      IsUtf8(AsChars(Span(justBeforeSurrogates, justBeforeSurrogatesLen))));

  ExpectValidCodePoint(justBeforeSurrogates, 0xD7FF);

  static const unsigned char leastSurrogate[] = {0xED, 0xA0, 0x80, 0x0};
  constexpr size_t leastSurrogateLen = std::size(leastSurrogate) - 1;
  MOZ_RELEASE_ASSERT(!IsUtf8(AsChars(Span(leastSurrogate, leastSurrogateLen))));

  ExpectInvalidCodePoint(leastSurrogate);

  static const unsigned char arbitraryHighSurrogate[] = {0xED, 0xA2, 0x87, 0x0};
  constexpr size_t arbitraryHighSurrogateLen =
      std::size(arbitraryHighSurrogate) - 1;
  MOZ_RELEASE_ASSERT(!IsUtf8(
      AsChars(Span(arbitraryHighSurrogate, arbitraryHighSurrogateLen))));

  ExpectInvalidCodePoint(arbitraryHighSurrogate);

  static const unsigned char arbitraryLowSurrogate[] = {0xED, 0xB7, 0xAF, 0x0};
  constexpr size_t arbitraryLowSurrogateLen =
      std::size(arbitraryLowSurrogate) - 1;
  MOZ_RELEASE_ASSERT(
      !IsUtf8(AsChars(Span(arbitraryLowSurrogate, arbitraryLowSurrogateLen))));

  ExpectInvalidCodePoint(arbitraryLowSurrogate);

  static const unsigned char greatestSurrogate[] = {0xED, 0xBF, 0xBF, 0x0};
  constexpr size_t greatestSurrogateLen = std::size(greatestSurrogate) - 1;
  MOZ_RELEASE_ASSERT(
      !IsUtf8(AsChars(Span(greatestSurrogate, greatestSurrogateLen))));

  ExpectInvalidCodePoint(greatestSurrogate);

  static const unsigned char justAfterSurrogates[] = {0xEE, 0x80, 0x80, 0x0};
  constexpr size_t justAfterSurrogatesLen = std::size(justAfterSurrogates) - 1;
  MOZ_RELEASE_ASSERT(
      IsUtf8(AsChars(Span(justAfterSurrogates, justAfterSurrogatesLen))));

  ExpectValidCodePoint(justAfterSurrogates, 0xE000);
}

static void TestDecodeOneValidUtf8Scalar() {
  // NOTE: DecodeOneUtf8Scalar decodes only *non*-ASCII code points that
  //       consist of multiple code units, so there are no ASCII tests below.

  // Length two.

  ExpectValidCodePoint("", 0x80);  // <control>
  ExpectValidCodePoint("©", 0xA9);   // COPYRIGHT SIGN
  ExpectValidCodePoint("¶", 0xB6);   // PILCROW SIGN
  ExpectValidCodePoint("¾", 0xBE);   // VULGAR FRACTION THREE QUARTERS
  ExpectValidCodePoint("÷", 0xF7);   // DIVISION SIGN
  ExpectValidCodePoint("ÿ", 0xFF);   // LATIN SMALL LETTER Y WITH DIAERESIS
  ExpectValidCodePoint("Ā", 0x100);  // LATIN CAPITAL LETTER A WITH MACRON
  ExpectValidCodePoint("Ĳ", 0x132);  // LATIN CAPITAL LETTER LIGATURE IJ
  ExpectValidCodePoint("ͼ", 0x37C);  // GREEK SMALL DOTTED LUNATE SIGMA SYMBOL
  ExpectValidCodePoint("Ӝ",
                       0x4DC);  // CYRILLIC CAPITAL LETTER ZHE WITTH DIAERESIS
  ExpectValidCodePoint("۩", 0x6E9);  // ARABIC PLACE OF SAJDAH
  ExpectValidCodePoint("߿", 0x7FF);  // <not assigned>

  // Length three.

  ExpectValidCodePoint("ࠀ", 0x800);  // SAMARITAN LETTER ALAF
  ExpectValidCodePoint("ࡁ", 0x841);  // MANDAIC LETTER AB
  ExpectValidCodePoint("ࣿ", 0x8FF);   // ARABIC MARK SIDEWAYS NOON GHUNNA
  ExpectValidCodePoint("ஆ", 0xB86);  // TAMIL LETTER AA
  ExpectValidCodePoint("༃",
                       0xF03);  // TIBETAN MARK GTER YIG MGO -UM GTER TSHEG MA
  ExpectValidCodePoint(
      "࿉",
      0xFC9);  // TIBETAN SYMBOL NOR BU (but on my system it really looks like
               // SOFT-SERVE ICE CREAM FROM ABOVE THE PLANE if you ask me)
  ExpectValidCodePoint("ဪ", 0x102A);             // MYANMAR LETTER AU
  ExpectValidCodePoint("ᚏ", 0x168F);             // OGHAM LETTER RUIS
  ExpectValidCodePoint("\xE2\x80\xA8", 0x2028);  // (the hated) LINE SEPARATOR
  ExpectValidCodePoint("\xE2\x80\xA9",
                       0x2029);         // (the hated) PARAGRAPH SEPARATOR
  ExpectValidCodePoint("☬", 0x262C);    // ADI SHAKTI
  ExpectValidCodePoint("㊮", 0x32AE);   // CIRCLED IDEOGRAPH RESOURCE
  ExpectValidCodePoint("㏖", 0x33D6);   // SQUARE MOL
  ExpectValidCodePoint("ꔄ", 0xA504);    // VAI SYLLABLE WEEN
  ExpectValidCodePoint("ퟕ", 0xD7D5);    // HANGUL JONGSEONG RIEUL-SSANGKIYEOK
  ExpectValidCodePoint("퟿", 0xD7FF);  // <not assigned>
  ExpectValidCodePoint("", 0xE000);  // <Private Use>
  ExpectValidCodePoint("鱗", 0xF9F2);   // CJK COMPATIBILITY IDEOGRAPH-F9F
  ExpectValidCodePoint(
      "﷽", 0xFDFD);  // ARABIC LIGATURE BISMILLAH AR-RAHMAN AR-RAHHHEEEEM
  ExpectValidCodePoint("￿", 0xFFFF);  // <not assigned>

  // Length four.
  ExpectValidCodePoint("𐀀", 0x10000);      // LINEAR B SYLLABLE B008 A
  ExpectValidCodePoint("𔑀", 0x14440);      // ANATOLIAN HIEROGLYPH A058
  ExpectValidCodePoint("𝛗", 0x1D6D7);      // MATHEMATICAL BOLD SMALL PHI
  ExpectValidCodePoint("💩", 0x1F4A9);     // PILE OF POO
  ExpectValidCodePoint("🔫", 0x1F52B);     // PISTOL
  ExpectValidCodePoint("🥌", 0x1F94C);     // CURLING STONE
  ExpectValidCodePoint("🥏", 0x1F94F);     // FLYING DISC
  ExpectValidCodePoint("𠍆", 0x20346);     // CJK UNIFIED IDEOGRAPH-20346
  ExpectValidCodePoint("𡠺", 0x2183A);     // CJK UNIFIED IDEOGRAPH-2183A
  ExpectValidCodePoint("񁟶", 0x417F6);   // <not assigned>
  ExpectValidCodePoint("񾠶", 0x7E836);   // <not assigned>
  ExpectValidCodePoint("󾽧", 0xFEF67);   // <Plane 15 Private Use>
  ExpectValidCodePoint("􏿿", 0x10FFFF);  //
}

static void TestDecodeBadLeadUnit() {
  // These tests are actually exhaustive.

  unsigned char badLead[] = {'\0', '\0'};

  for (uint8_t lead : IntegerRange(0b1000'0000, 0b1100'0000)) {
    badLead[0] = lead;
    ExpectInvalidCodePoint(badLead);
  }

  {
    uint8_t lead = 0b1111'1000;
    do {
      badLead[0] = lead;
      ExpectInvalidCodePoint(badLead);
      if (lead == 0b1111'1111) {
        break;
      }

      lead++;
    } while (true);
  }
}

static void TestTooFewOrBadTrailingUnits() {
  // Lead unit indicates a two-byte code point.

  char truncatedTwo[] = {'\0', '\0'};
  char badTrailTwo[] = {'\0', '\0', '\0'};

  for (uint8_t lead : IntegerRange(0b1100'0000, 0b1110'0000)) {
    truncatedTwo[0] = lead;
    ExpectInvalidCodePoint(truncatedTwo);

    badTrailTwo[0] = lead;
    for (uint8_t trail : IntegerRange(0b0000'0000, 0b1000'0000)) {
      badTrailTwo[1] = trail;
      ExpectInvalidCodePoint(badTrailTwo);
    }

    for (uint8_t trail : IntegerRange(0b1100'0000, 0b1111'1111)) {
      badTrailTwo[1] = trail;
      ExpectInvalidCodePoint(badTrailTwo);
    }
  }

  // Lead unit indicates a three-byte code point.

  char truncatedThreeOne[] = {'\0', '\0'};
  char truncatedThreeTwo[] = {'\0', '\0', '\0'};
  unsigned char badTrailThree[] = {'\0', '\0', '\0', '\0'};

  for (uint8_t lead : IntegerRange(0b1110'0000, 0b1111'0000)) {
    truncatedThreeOne[0] = lead;
    ExpectInvalidCodePoint(truncatedThreeOne);

    truncatedThreeTwo[0] = lead;
    ExpectInvalidCodePoint(truncatedThreeTwo);

    badTrailThree[0] = lead;
    badTrailThree[2] = 0b1011'1111;  // make valid to test overreads
    for (uint8_t mid : IntegerRange(0b0000'0000, 0b1000'0000)) {
      badTrailThree[1] = mid;
      ExpectInvalidCodePoint(badTrailThree);
    }
    {
      uint8_t mid = 0b1100'0000;
      do {
        badTrailThree[1] = mid;
        ExpectInvalidCodePoint(badTrailThree);
        if (mid == 0b1111'1111) {
          break;
        }

        mid++;
      } while (true);
    }

    badTrailThree[1] = 0b1011'1111;
    for (uint8_t last : IntegerRange(0b0000'0000, 0b1000'0000)) {
      badTrailThree[2] = last;
      ExpectInvalidCodePoint(badTrailThree);
    }
    {
      uint8_t last = 0b1100'0000;
      do {
        badTrailThree[2] = last;
        ExpectInvalidCodePoint(badTrailThree);
        if (last == 0b1111'1111) {
          break;
        }

        last++;
      } while (true);
    }
  }

  // Lead unit indicates a four-byte code point.

  char truncatedFourOne[] = {'\0', '\0'};
  char truncatedFourTwo[] = {'\0', '\0', '\0'};
  char truncatedFourThree[] = {'\0', '\0', '\0', '\0'};

  unsigned char badTrailFour[] = {'\0', '\0', '\0', '\0', '\0'};

  for (uint8_t lead : IntegerRange(0b1111'0000, 0b1111'1000)) {
    truncatedFourOne[0] = lead;
    ExpectInvalidCodePoint(truncatedFourOne);

    truncatedFourTwo[0] = lead;
    ExpectInvalidCodePoint(truncatedFourTwo);

    truncatedFourThree[0] = lead;
    ExpectInvalidCodePoint(truncatedFourThree);

    badTrailFour[0] = lead;
    badTrailFour[2] = badTrailFour[3] = 0b1011'1111;  // test for overreads
    for (uint8_t second : IntegerRange(0b0000'0000, 0b1000'0000)) {
      badTrailFour[1] = second;
      ExpectInvalidCodePoint(badTrailFour);
    }
    {
      uint8_t second = 0b1100'0000;
      do {
        badTrailFour[1] = second;
        ExpectInvalidCodePoint(badTrailFour);
        if (second == 0b1111'1111) {
          break;
        }

        second++;
      } while (true);
    }

    badTrailFour[1] = badTrailFour[3] = 0b1011'1111;  // test for overreads
    for (uint8_t third : IntegerRange(0b0000'0000, 0b1000'0000)) {
      badTrailFour[2] = third;
      ExpectInvalidCodePoint(badTrailFour);
    }
    {
      uint8_t third = 0b1100'0000;
      do {
        badTrailFour[2] = third;
        ExpectInvalidCodePoint(badTrailFour);
        if (third == 0b1111'1111) {
          break;
        }

        third++;
      } while (true);
    }

    badTrailFour[2] = 0b1011'1111;
    for (uint8_t fourth : IntegerRange(0b0000'0000, 0b1000'0000)) {
      badTrailFour[3] = fourth;
      ExpectInvalidCodePoint(badTrailFour);
    }
    {
      uint8_t fourth = 0b1100'0000;
      do {
        badTrailFour[3] = fourth;
        ExpectInvalidCodePoint(badTrailFour);
        if (fourth == 0b1111'1111) {
          break;
        }

        fourth++;
      } while (true);
    }
  }
}

static void TestBadSurrogate() {
  // These tests are actually exhaustive.

  ExpectValidCodePoint("\xED\x9F\xBF", 0xD7FF);  // last before surrogates
  ExpectValidCodePoint("\xEE\x80\x80", 0xE000);  // first after surrogates

  // First invalid surrogate encoding is { 0xED, 0xA0, 0x80 }.  Last invalid
  // surrogate encoding is { 0xED, 0xBF, 0xBF }.

  char badSurrogate[] = {'\xED', '\0', '\0', '\0'};

  for (char32_t c = 0xD800; c < 0xE000; c++) {
    badSurrogate[1] = 0b1000'0000 ^ ((c & 0b1111'1100'0000) >> 6);
    badSurrogate[2] = 0b1000'0000 ^ ((c & 0b0000'0011'1111));

    ExpectInvalidCodePoint(badSurrogate);
  }
}

static void TestBadTooBig() {
  // These tests are actually exhaustive.

  ExpectValidCodePoint("\xF4\x8F\xBF\xBF", 0x10'FFFF);  // last code point

  // Four-byte code points are
  //
  //   0b1111'0xxx 0b10xx'xxxx 0b10xx'xxxx 0b10xx'xxxx
  //
  // with 3 + 6 + 6 + 6 == 21 unconstrained bytes, so the structurally
  // representable limit (exclusive) is 2**21 - 1 == 2097152.

  char tooLargeCodePoint[] = {'\0', '\0', '\0', '\0', '\0'};

  for (char32_t c = 0x11'0000; c < (1 << 21); c++) {
    tooLargeCodePoint[0] =
        0b1111'0000 ^ ((c & 0b1'1100'0000'0000'0000'0000) >> 18);
    tooLargeCodePoint[1] =
        0b1000'0000 ^ ((c & 0b0'0011'1111'0000'0000'0000) >> 12);
    tooLargeCodePoint[2] =
        0b1000'0000 ^ ((c & 0b0'0000'0000'1111'1100'0000) >> 6);
    tooLargeCodePoint[3] = 0b1000'0000 ^ ((c & 0b0'0000'0000'0000'0011'1111));

    ExpectInvalidCodePoint(tooLargeCodePoint);
  }
}

static void TestBadCodePoint() {
  TestBadSurrogate();
  TestBadTooBig();
}

static void TestNotShortestForm() {
  {
    // One-byte in two-byte.

    char oneInTwo[] = {'\0', '\0', '\0'};

    for (char32_t c = '\0'; c < 0x80; c++) {
      oneInTwo[0] = 0b1100'0000 ^ ((c & 0b0111'1100'0000) >> 6);
      oneInTwo[1] = 0b1000'0000 ^ ((c & 0b0000'0011'1111));

      ExpectInvalidCodePoint(oneInTwo);
    }

    // One-byte in three-byte.

    char oneInThree[] = {'\0', '\0', '\0', '\0'};

    for (char32_t c = '\0'; c < 0x80; c++) {
      oneInThree[0] = 0b1110'0000 ^ ((c & 0b1111'0000'0000'0000) >> 12);
      oneInThree[1] = 0b1000'0000 ^ ((c & 0b0000'1111'1100'0000) >> 6);
      oneInThree[2] = 0b1000'0000 ^ ((c & 0b0000'0000'0011'1111));

      ExpectInvalidCodePoint(oneInThree);
    }

    // One-byte in four-byte.

    char oneInFour[] = {'\0', '\0', '\0', '\0', '\0'};

    for (char32_t c = '\0'; c < 0x80; c++) {
      oneInFour[0] = 0b1111'0000 ^ ((c & 0b1'1100'0000'0000'0000'0000) >> 18);
      oneInFour[1] = 0b1000'0000 ^ ((c & 0b0'0011'1111'0000'0000'0000) >> 12);
      oneInFour[2] = 0b1000'0000 ^ ((c & 0b0'0000'0000'1111'1100'0000) >> 6);
      oneInFour[3] = 0b1000'0000 ^ ((c & 0b0'0000'0000'0000'0011'1111));

      ExpectInvalidCodePoint(oneInFour);
    }
  }

  {
    // Two-byte in three-byte.

    char twoInThree[] = {'\0', '\0', '\0', '\0'};

    for (char32_t c = 0x80; c < 0x800; c++) {
      twoInThree[0] = 0b1110'0000 ^ ((c & 0b1111'0000'0000'0000) >> 12);
      twoInThree[1] = 0b1000'0000 ^ ((c & 0b0000'1111'1100'0000) >> 6);
      twoInThree[2] = 0b1000'0000 ^ ((c & 0b0000'0000'0011'1111));

      ExpectInvalidCodePoint(twoInThree);
    }

    // Two-byte in four-byte.

    char twoInFour[] = {'\0', '\0', '\0', '\0', '\0'};

    for (char32_t c = 0x80; c < 0x800; c++) {
      twoInFour[0] = 0b1111'0000 ^ ((c & 0b1'1100'0000'0000'0000'0000) >> 18);
      twoInFour[1] = 0b1000'0000 ^ ((c & 0b0'0011'1111'0000'0000'0000) >> 12);
      twoInFour[2] = 0b1000'0000 ^ ((c & 0b0'0000'0000'1111'1100'0000) >> 6);
      twoInFour[3] = 0b1000'0000 ^ ((c & 0b0'0000'0000'0000'0011'1111));

      ExpectInvalidCodePoint(twoInFour);
    }
  }

  {
    // Three-byte in four-byte.

    char threeInFour[] = {'\0', '\0', '\0', '\0', '\0'};

    for (char32_t c = 0x800; c < 0x1'0000; c++) {
      threeInFour[0] = 0b1111'0000 ^ ((c & 0b1'1100'0000'0000'0000'0000) >> 18);
      threeInFour[1] = 0b1000'0000 ^ ((c & 0b0'0011'1111'0000'0000'0000) >> 12);
      threeInFour[2] = 0b1000'0000 ^ ((c & 0b0'0000'0000'1111'1100'0000) >> 6);
      threeInFour[3] = 0b1000'0000 ^ ((c & 0b0'0000'0000'0000'0011'1111));

      ExpectInvalidCodePoint(threeInFour);
    }
  }
}

static void TestDecodeOneInvalidUtf8Scalar() {
  TestDecodeBadLeadUnit();
  TestTooFewOrBadTrailingUnits();
  TestBadCodePoint();
  TestNotShortestForm();
}

static void TestDecodeOneUtf8Scalar() {
  TestDecodeOneValidUtf8Scalar();
  TestDecodeOneInvalidUtf8Scalar();
}

// Compile-time tests for Utf8Iter.h. Array sizes include the terminating NUL.

template <size_t N, size_t M>
constexpr bool LossyDecodesTo(const char (&aInput)[N],
                              const char32_t (&aExpected)[M]) {
  const char* iter = aInput;
  const char* const end = aInput + N - 1;
  size_t i = 0;
  while (iter != end) {
    if (i == M - 1) {
      return false;
    }
    const Utf8Unit lead(*iter++);
    const char32_t scalar =
        IsAscii(lead) ? char32_t(lead.toUint8())
                      : mozilla::LossyDecodeOneUtf8Scalar(lead, &iter, end);
    if (scalar != aExpected[i]) {
      return false;
    }
    ++i;
  }
  return i == M - 1;
}

static_assert(LossyDecodesTo("a", U"a"));
static_assert(LossyDecodesTo("\xC3\xA9", U"é"));
static_assert(LossyDecodesTo("\xE2\x82\xAC", U"€"));
static_assert(LossyDecodesTo("\xF0\x9F\x98\x80", U"\U0001F600"));
static_assert(LossyDecodesTo("\xF4\x8F\xBF\xBF", U"\U0010FFFF"));
static_assert(
    LossyDecodesTo("a\xC3\xA9\xE2\x82\xAC\xF0\x9F\x98\x80"
                   "z",
                   U"aé€\U0001F600z"));
static_assert(LossyDecodesTo("\xEF\xBF\xBD", U"�"));
static_assert(LossyDecodesTo("\x80", U"�"));
static_assert(LossyDecodesTo("\xFF", U"�"));
static_assert(LossyDecodesTo("\xC0\x80", U"��"));
static_assert(LossyDecodesTo("\xE0\x80", U"��"));
static_assert(LossyDecodesTo("\xE0\xA0", U"�"));
static_assert(LossyDecodesTo("\xED\xA0\x80", U"���"));
static_assert(LossyDecodesTo("\xF0\x90\x80", U"�"));
static_assert(LossyDecodesTo("\xF0\x90\x80x", U"�x"));
static_assert(LossyDecodesTo("\xF0\x90\x80xyz", U"�xyz"));
static_assert(LossyDecodesTo("\xE0\xA0xyz", U"�xyz"));
static_assert(LossyDecodesTo("\xF4\x90\x80\x80", U"����"));
static_assert(LossyDecodesTo("\xF5\x80\x80\x80", U"����"));

/// Collects the UTF-16 code units passed to `Add` so that the hasher
/// template can be checked for its exact output.
struct Utf16Collector {
  char16_t mUnits[16] = {};
  size_t mLength = 0;
  constexpr void Add(char16_t aUnit) { mUnits[mLength++] = aUnit; }
};

template <size_t N, size_t M>
constexpr bool AddsUtf16(const char (&aInput)[N],
                         const char16_t (&aExpected)[M]) {
  Utf16Collector collector;
  const char* iter = aInput;
  const char* const end = aInput + N - 1;
  while (iter != end) {
    const Utf8Unit lead(*iter++);
    if (IsAscii(lead)) {
      collector.Add(lead.toUint8());
      continue;
    }
    mozilla::detail::LossyAddOneUtf8ScalarToUTF16Hasher(lead, &iter, end,
                                                        collector);
  }
  if (collector.mLength != M - 1) {
    return false;
  }
  for (size_t i = 0; i < M - 1; ++i) {
    if (collector.mUnits[i] != aExpected[i]) {
      return false;
    }
  }
  return true;
}

static_assert(
    AddsUtf16("a\xC3\xA9\xE2\x82\xAC\xF0\x9F\x98\x80"
              "z",
              u"aé€\U0001F600z"));
static_assert(AddsUtf16("\xF4\x8F\xBF\xBF", u"\U0010FFFF"));
static_assert(AddsUtf16("\xE0\x80\xE0\xA0\xF0\x90\x80x", u"����x"));

template <size_t N>
constexpr mozilla::HashNumber HashUtf8Iter(const char (&aInput)[N]) {
  mozilla::detail::UTF16Hasher hasher;
  const char* iter = aInput;
  const char* const end = aInput + N - 1;
  while (iter != end) {
    const Utf8Unit lead(*iter++);
    if (IsAscii(lead)) {
      hasher.Add(lead.toUint8());
      continue;
    }
    mozilla::detail::LossyAddOneUtf8ScalarToUTF16Hasher(lead, &iter, end,
                                                        hasher);
  }
  return hasher.Finish();
}

static_assert(HashUtf8Iter("a\xC3\xA9\xE2\x82\xAC\xF0\x9F\x98\x80"
                           "z") == mozilla::HashString(u"aé€\U0001F600z"));
static_assert(HashUtf8Iter("\xE0\x80\xF0\x90\x80") ==
              mozilla::HashString(u"���"));

int main() {
  TestUtf8Unit();
  TestIsUtf8();
  TestDecodeOneUtf8Scalar();
  return 0;
}
