/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <gtest/gtest.h>

#include <limits>
#include <utility>

#include "AudioConverter.h"

using namespace mozilla;

TEST(AudioConverterTest, ProcessRejectsResampleThatOverflowsOutputFrames)
{
  AudioConfig inputConfig(2, 1, AudioConfig::FORMAT_S16);
  AudioConfig outputConfig(2, AudioInfo::MAX_RATE, AudioConfig::FORMAT_S16);
  AudioConverter converter(inputConfig, outputConfig);

  const size_t frames =
      std::numeric_limits<uint32_t>::max() / AudioInfo::MAX_RATE + 1;
  AlignedShortBuffer input(frames * inputConfig.Channels());

  ASSERT_TRUE(input);

  auto result = converter.Process(
      AudioDataBuffer<AudioConfig::FORMAT_S16>(std::move(input)));
  EXPECT_EQ(result.Length(), 0u);
}

TEST(AudioConverterTest, ResampleConsumesFrameAfterFullOutput)
{
  // Speex copies input in blocks of this many frames (buffer_size in
  // resample.c), and stops once its output buffer is full. At this ratio, after
  // a first call that leaves the resampler at the right phase, the last output
  // frame of a call one frame longer than a block comes from the first block,
  // so the last input frame is alone in the next block.
  const uint32_t speexBlockFrames = 160;
  const uint32_t inRate = 88200;
  const uint32_t outRate = 48000;
  const uint32_t channels = 2;
  const size_t firstFrames = 60;
  const size_t secondFrames = speexBlockFrames + 1;

  AudioConfig inputConfig(channels, inRate, AudioConfig::FORMAT_FLT);
  AudioConfig outputConfig(channels, outRate, AudioConfig::FORMAT_FLT);
  AudioConverter converter(inputConfig, outputConfig);

  for (size_t frames : {firstFrames, secondFrames}) {
    AlignedFloatBuffer input(frames * channels);
    ASSERT_TRUE(input);
    // ResampleAudio asserts that every input frame is consumed.
    auto result = converter.Process(
        AudioDataBuffer<AudioConfig::FORMAT_FLT>(std::move(input)));
    EXPECT_LE(result.Length() / channels,
              (frames * outRate + inRate - 1) / inRate);
  }
}

TEST(AudioConverterTest, ShortInPlaceDownsample)
{
  // Downsampling in place writes into the input buffer, which for these short
  // inputs holds fewer frames than ResampleRecipientFrames asks for.
  const uint32_t channels = 2;
  const size_t maxFrames = 32;
  for (auto [inRate, outRate] : {std::pair<uint32_t, uint32_t>{48000, 44100},
                                 std::pair<uint32_t, uint32_t>{88200, 48000}}) {
    AudioConfig inputConfig(channels, inRate, AudioConfig::FORMAT_FLT);
    AudioConfig outputConfig(channels, outRate, AudioConfig::FORMAT_FLT);
    AudioConverter moved(inputConfig, outputConfig);
    AudioConverter inPlace(inputConfig, outputConfig);
    ASSERT_TRUE(moved.CanWorkInPlace());

    for (size_t frames = 1; frames <= maxFrames; frames++) {
      // ResampleAudio asserts that every input frame is consumed.
      AlignedFloatBuffer input(frames * channels);
      ASSERT_TRUE(input);
      auto result = moved.Process(
          AudioDataBuffer<AudioConfig::FORMAT_FLT>(std::move(input)));
      EXPECT_LE(result.Length(), frames * channels);

      AlignedFloatBuffer buffer(frames * channels);
      ASSERT_TRUE(buffer);
      EXPECT_LE(inPlace.Process(buffer.Data(), frames), frames);
    }
  }
}
