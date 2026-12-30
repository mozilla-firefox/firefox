/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "MediaCodecDecodeSupport.h"
#include "gtest/gtest.h"

using namespace mozilla;
using namespace mozilla::media;

static MediaCodecDecoderInfo Hardware(const char* aName, bool aSupportsFormat) {
  return {nsCString(aName), true, aSupportsFormat};
}

static MediaCodecDecoderInfo Software(const char* aName, bool aSupportsFormat) {
  return {nsCString(aName), false, aSupportsFormat};
}

// Returns the name of the selected decoder, or an empty string if there is
// none.
static nsCString Select(const nsTArray<MediaCodecDecoderInfo>& aDecoders,
                        bool aPreferHardware, bool aAllowFallback) {
  const MediaCodecDecoderInfo* decoder =
      SelectMediaCodecDecoder(aDecoders, aPreferHardware, aAllowFallback);
  return decoder ? decoder->mName : nsCString();
}

TEST(MediaCodecDecodeSupport, SelectPrefersRequestedKind)
{
  const nsTArray<MediaCodecDecoderInfo> decoders{
      Software("sw1", true), Hardware("hw1", true), Hardware("hw2", true),
      Software("sw2", true)};
  for (const bool allowFallback : {false, true}) {
    EXPECT_EQ(Select(decoders, true, allowFallback), "hw1"_ns);
    EXPECT_EQ(Select(decoders, false, allowFallback), "sw1"_ns);
  }
}

TEST(MediaCodecDecodeSupport, SelectSkipsDecodersWithoutFormatSupport)
{
  const nsTArray<MediaCodecDecoderInfo> decoders{
      Hardware("hw1", false), Software("sw1", false), Hardware("hw2", true),
      Software("sw2", true)};
  for (const bool allowFallback : {false, true}) {
    EXPECT_EQ(Select(decoders, true, allowFallback), "hw2"_ns);
    EXPECT_EQ(Select(decoders, false, allowFallback), "sw2"_ns);
  }
}

TEST(MediaCodecDecodeSupport, SelectFallsBackOnlyIfAllowed)
{
  const nsTArray<MediaCodecDecoderInfo> hardwareUnsupported{
      Hardware("hw1", false), Software("sw1", false), Software("sw2", true),
      Software("sw3", true)};
  EXPECT_EQ(Select(hardwareUnsupported, true, true), "sw2"_ns);
  EXPECT_EQ(Select(hardwareUnsupported, true, false), ""_ns);

  const nsTArray<MediaCodecDecoderInfo> hardwareOnly{Hardware("hw1", true)};
  EXPECT_EQ(Select(hardwareOnly, false, true), "hw1"_ns);
  EXPECT_EQ(Select(hardwareOnly, false, false), ""_ns);
}

TEST(MediaCodecDecodeSupport, SelectReturnsNothingWithoutFormatSupport)
{
  const nsTArray<MediaCodecDecoderInfo> unsupported{Hardware("hw1", false),
                                                    Software("sw1", false)};
  for (const bool preferHardware : {false, true}) {
    EXPECT_EQ(Select(unsupported, preferHardware, true), ""_ns);
    EXPECT_EQ(Select({}, preferHardware, true), ""_ns);
  }
}
