/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <cstdint>
#include <limits>

#include "AOMDecoder.h"
#include "MediaData.h"
#include "MediaInfo.h"
#include "MockDecoderModule.h"
#include "PDMFactory.h"
#include "WebrtcMediaDataDecoderCodec.h"
#include "api/video/encoded_image.h"
#include "api/video/video_frame.h"
#include "api/video_codecs/video_decoder.h"
#include "gtest/gtest.h"
#include "modules/video_coding/include/video_error_codes.h"

using namespace mozilla;

// The clock rate of RTP video timestamps.
constexpr int64_t kRtpClockRate = 90000;
constexpr gfx::IntSize kPlaceholderSize{320, 180};
constexpr gfx::IntSize kStreamSize{640, 360};

struct DecoderOptions {
  // How many inputs the mock decoder holds back before it returns a frame.
  uint32_t mLatencyFrames = 3;
};

struct DecodeOptions {
  // The RTP timestamp distance between two frames at 30 fps.
  uint32_t mRtpFrameStep = kRtpClockRate / 30;
  size_t mFrameCount = 8;
};

// Delays its output by aLatencyFrames, like a hardware decoder with an output
// delay, and records the time of each sample it is given.
class DelayingDecoder final : public MockVideoDataDecoder {
 public:
  DelayingDecoder(const CreateDecoderParams& aParams, uint32_t aLatencyFrames,
                  nsTArray<media::TimeUnit>* aSampleTimes)
      : MockVideoDataDecoder(aParams), mSampleTimes(aSampleTimes) {
    SetLatencyFrameCount(aLatencyFrames);
  }

  RefPtr<DecodePromise> Decode(MediaRawData* aSample) override {
    mSampleTimes->AppendElement(aSample->mTime);
    return MockVideoDataDecoder::Decode(aSample);
  }

 private:
  ~DelayingDecoder() override = default;

  nsTArray<media::TimeUnit>* const mSampleTimes;
};

class RecordingCallback final : public webrtc::DecodedImageCallback {
 public:
  int32_t Decoded(webrtc::VideoFrame& aFrame) override {
    mRtpTimestamps.AppendElement(aFrame.rtp_timestamp());
    return WEBRTC_VIDEO_CODEC_OK;
  }
  void Decoded(webrtc::VideoFrame& aFrame, std::optional<int32_t>,
               std::optional<uint8_t>) override {
    Decoded(aFrame);
  }

  nsTArray<uint32_t> mRtpTimestamps;
};

static RefPtr<MediaByteBuffer> CreateAV1SequenceHeader(
    const gfx::IntSize& aSize) {
  AOMDecoder::AV1SequenceInfo seqInfo;
  seqInfo.mImage = aSize;
  seqInfo.mOperatingPoints.AppendElement(AOMDecoder::OperatingPoint());
  nsresult rv;
  // This is a complete sequence header OBU.
  RefPtr<MediaByteBuffer> seqHdr =
      AOMDecoder::CreateSequenceHeader(seqInfo, rv);
  if (NS_FAILED(rv)) {
    return nullptr;
  }
  return seqHdr;
}

// Sets up a WebrtcMediaDataDecoder that decodes with a DelayingDecoder.
class MOZ_STACK_CLASS DecoderHarness {
 public:
  explicit DecoderHarness(const DecoderOptions& aOptions = {})
      : mPdm(new MockDecoderModule()),
        mAutoForcePdm(mPdm),
        mDecoderLatencyFrames(aOptions.mLatencyFrames),
        mMimeType("video/av1"_ns),
        mDecoder(mMimeType, TrackingId()) {
    EXPECT_CALL(*mPdm, CreateVideoDecoder)
        .WillRepeatedly([this](const CreateDecoderParams& aParams) {
          RefPtr<MediaDataDecoder> decoder = new DelayingDecoder(
              aParams, mDecoderLatencyFrames, &mSampleTimes);
          return decoder.forget();
        });
  }

  ~DecoderHarness() { mDecoder.Release(); }

  bool Configure() {
    webrtc::VideoDecoder::Settings settings;
    settings.set_codec_type(webrtc::kVideoCodecAV1);
    settings.set_max_render_resolution(
        {kPlaceholderSize.width, kPlaceholderSize.height});
    if (!mDecoder.Configure(settings)) {
      return false;
    }
    mDecoder.RegisterDecodeCompleteCallback(&mCallback);
    return true;
  }

  // Decodes aOptions.mFrameCount key frames, the first one with
  // aFirstRtpTimestamp. Returns the RTP timestamp of each input.
  nsTArray<uint32_t> DecodeFrames(uint32_t aFirstRtpTimestamp,
                                  const DecodeOptions& aOptions = {}) {
    RefPtr<MediaByteBuffer> seqHdr = CreateAV1SequenceHeader(kStreamSize);
    if (!seqHdr) {
      ADD_FAILURE() << "Failed to create the sequence header";
      return {};
    }
    nsTArray<uint32_t> inputs;
    for (size_t i = 0; i < aOptions.mFrameCount; i++) {
      // Wraps around like RTP timestamps do.
      const uint32_t rtpTimestamp =
          aFirstRtpTimestamp +
          static_cast<uint32_t>(i) * aOptions.mRtpFrameStep;
      webrtc::EncodedImage image;
      image.SetEncodedData(webrtc::EncodedImageBuffer::Create(
          seqHdr->Elements(), seqHdr->Length()));
      image.SetRtpTimestamp(rtpTimestamp);
      image._frameType = webrtc::VideoFrameType::kVideoFrameKey;
      EXPECT_EQ(mDecoder.Decode(image, false, static_cast<int64_t>(i)),
                WEBRTC_VIDEO_CODEC_OK);
      inputs.AppendElement(rtpTimestamp);
    }
    return inputs;
  }

  RefPtr<MockDecoderModule> mPdm;
  PDMFactory::AutoForcePDM mAutoForcePdm;
  const uint32_t mDecoderLatencyFrames;
  nsTArray<media::TimeUnit> mSampleTimes;
  RecordingCallback mCallback;
  nsAutoCString mMimeType;
  WebrtcMediaDataDecoder mDecoder;
};

// A decoder with an output delay returns the frames of earlier inputs. Each
// decoded frame must carry the RTP timestamp of the input it was decoded from,
// not the one of the input that was just passed in, as libwebrtc matches the
// decoded frame to the metadata of its input with that timestamp.
TEST(WebrtcMediaDataDecoder, DecodedFramesCarryTheirOwnRtpTimestamp)
{
  const DecoderOptions decoderOptions;
  DecoderHarness h(decoderOptions);
  ASSERT_TRUE(h.Configure());
  constexpr uint32_t kFirstRtpTimestamp = 1000;
  const DecodeOptions options;
  const nsTArray<uint32_t> inputs = h.DecodeFrames(kFirstRtpTimestamp, options);

  ASSERT_EQ(inputs.Length(), options.mFrameCount);
  ASSERT_EQ(h.mCallback.mRtpTimestamps.Length(),
            options.mFrameCount - decoderOptions.mLatencyFrames);
  for (size_t i = 0; i < h.mCallback.mRtpTimestamps.Length(); i++) {
    EXPECT_EQ(h.mCallback.mRtpTimestamps[i], inputs[i])
        << "Decoded frame " << i << " has the wrong RTP timestamp";
  }
}

// The decoder is given the RTP timestamp with the 90 kHz clock it has, not as
// a number of microseconds.
TEST(WebrtcMediaDataDecoder, DecoderInputUsesTheRtpClockRate)
{
  const DecoderOptions decoderOptions;
  DecoderHarness h(decoderOptions);
  ASSERT_TRUE(h.Configure());
  constexpr uint32_t kFirstRtpTimestamp = 2 * kRtpClockRate;
  const DecodeOptions options;
  h.DecodeFrames(kFirstRtpTimestamp, options);

  ASSERT_EQ(h.mSampleTimes.Length(), options.mFrameCount);
  for (size_t i = 0; i < h.mSampleTimes.Length(); i++) {
    const double expectedSeconds =
        static_cast<double>(kFirstRtpTimestamp + i * options.mRtpFrameStep) /
        kRtpClockRate;
    EXPECT_DOUBLE_EQ(h.mSampleTimes[i].ToSeconds(), expectedSeconds);
  }
}

// RTP timestamps wrap around at 32 bits. The decoder must still get timestamps
// that keep increasing, since decoders drop output that goes back in time, and
// the decoded frames must get the wrapped timestamps back.
TEST(WebrtcMediaDataDecoder, TimestampsKeepIncreasingAcrossRtpWrap)
{
  const DecoderOptions decoderOptions;
  DecoderHarness h(decoderOptions);
  ASSERT_TRUE(h.Configure());
  const DecodeOptions options;
  // The wrap happens after the third frame.
  const uint32_t kFirstRtpTimestamp =
      std::numeric_limits<uint32_t>::max() - 2 * options.mRtpFrameStep;
  const nsTArray<uint32_t> inputs = h.DecodeFrames(kFirstRtpTimestamp, options);

  ASSERT_EQ(inputs.Length(), options.mFrameCount);
  ASSERT_LT(inputs[options.mFrameCount - 1], inputs[0])
      << "The inputs must wrap";
  ASSERT_EQ(h.mSampleTimes.Length(), options.mFrameCount);
  for (size_t i = 1; i < h.mSampleTimes.Length(); i++) {
    EXPECT_GT(h.mSampleTimes[i], h.mSampleTimes[i - 1])
        << "Input " << i << " went back in time";
  }

  ASSERT_EQ(h.mCallback.mRtpTimestamps.Length(),
            options.mFrameCount - decoderOptions.mLatencyFrames);
  for (size_t i = 0; i < h.mCallback.mRtpTimestamps.Length(); i++) {
    EXPECT_EQ(h.mCallback.mRtpTimestamps[i], inputs[i])
        << "Decoded frame " << i << " has the wrong RTP timestamp";
  }
}
