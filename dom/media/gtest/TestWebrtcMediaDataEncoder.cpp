/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <memory>

#include "MediaData.h"
#include "MediaDataCodec.h"
#include "PEMFactory.h"
#include "PlatformEncoderModule.h"
#include "WebrtcEnvironmentWrapper.h"
#include "WebrtcGmpVideoCodec.h"
#include "WebrtcMediaDataEncoderCodec.h"
#include "api/video/i420_buffer.h"
#include "api/video/video_bitrate_allocation.h"
#include "api/video/video_frame.h"
#include "api/video_codecs/sdp_video_format.h"
#include "api/video_codecs/video_encoder.h"
#include "api/video_codecs/video_encoder_software_fallback_wrapper.h"
#include "gtest/gtest.h"
#include "modules/video_coding/codecs/vp8/include/vp8.h"
#include "mozilla/Monitor.h"

namespace mozilla {

using media::EncodeSupport;
using media::EncodeSupportSet;

// An encoder that "encodes" every frame into a few bytes, and reports a
// configurable hardware acceleration state.
class MockMediaDataEncoder final : public MediaDataEncoder {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(MockMediaDataEncoder, final);

  explicit MockMediaDataEncoder(bool aHardware) : mHardware(aHardware) {}

  RefPtr<InitPromise> Init() override {
    return InitPromise::CreateAndResolve(true, __func__);
  }

  RefPtr<EncodePromise> Encode(const MediaData* aSample) override {
    // An opaque payload. It is not a valid VP8 frame, so WebrtcMediaDataEncoder
    // fails to parse a QP from it and the images carry none. Nothing in these
    // tests looks at the bitstream.
    static const uint8_t kOpaquePayload[] = {0};
    auto raw = MakeRefPtr<MediaRawData>(kOpaquePayload, sizeof(kOpaquePayload));
    raw->mTime = aSample->mTime;
    raw->mTimecode = aSample->mTimecode;
    raw->mDuration = aSample->mDuration;
    raw->mKeyframe = !mSentFirst;
    mSentFirst = true;
    EncodedData frames;
    frames.AppendElement(std::move(raw));
    return EncodePromise::CreateAndResolve(std::move(frames), __func__);
  }

  RefPtr<ReconfigurationPromise> Reconfigure(
      const RefPtr<const EncoderConfigurationChangeList>& aChanges) override {
    return ReconfigurationPromise::CreateAndReject(
        MediaResult(NS_ERROR_NOT_IMPLEMENTED, __func__), __func__);
  }

  RefPtr<EncodePromise> Drain() override {
    return EncodePromise::CreateAndResolve(EncodedData(), __func__);
  }

  RefPtr<ShutdownPromise> Shutdown() override {
    return ShutdownPromise::CreateAndResolve(true, __func__);
  }

  bool IsHardwareAccelerated(nsACString& aFailureReason) const override {
    return mHardware;
  }

  nsCString GetDescriptionName() const override { return "Mock"_ns; }

 private:
  ~MockMediaDataEncoder() = default;

  const bool mHardware;
  bool mSentFirst = false;
};

// A PEM that supports VP8 with the given support set, honouring the hardware
// preference like the real PEMs do, and creates MockMediaDataEncoders that
// report aEncoderIsHardware.
class MockEncoderModule final : public PlatformEncoderModule {
 public:
  MockEncoderModule(EncodeSupportSet aSupport, bool aEncoderIsHardware)
      : mSupport(aSupport), mEncoderIsHardware(aEncoderIsHardware) {}

  EncodeSupportSet Supports(const EncoderConfig& aConfig) const override {
    if (!CanLikelyEncode(aConfig)) {
      return {};
    }
    if (aConfig.mHardwarePreference == HardwarePreference::RequireHardware &&
        !mSupport.contains(EncodeSupport::HardwareEncode)) {
      return {};
    }
    if (aConfig.mHardwarePreference == HardwarePreference::RequireSoftware &&
        !mSupport.contains(EncodeSupport::SoftwareEncode)) {
      return {};
    }
    return SupportsCodec(aConfig.mCodec);
  }

  EncodeSupportSet SupportsCodec(CodecType aCodec) const override {
    return aCodec == CodecType::VP8 ? mSupport : EncodeSupportSet{};
  }

  const char* GetName() const override { return "Mock"; }

  already_AddRefed<MediaDataEncoder> CreateVideoEncoder(
      const EncoderConfig& aConfig,
      const RefPtr<TaskQueue>& aTaskQueue) const override {
    return MakeAndAddRef<MockMediaDataEncoder>(mEncoderIsHardware);
  }

 private:
  ~MockEncoderModule() = default;

  const EncodeSupportSet mSupport;
  const bool mEncoderIsHardware;
};

class CountingCallback final : public webrtc::EncodedImageCallback {
 public:
  Result OnEncodedImage(const webrtc::EncodedImage& aImage,
                        const webrtc::CodecSpecificInfo* aInfo) override {
    MonitorAutoLock lock(mMonitor);
    ++mCount;
    mMonitor.NotifyAll();
    return Result(Result::OK);
  }

  void OnFrameDropped(uint32_t aRtpTimestamp, int aSpatialId,
                      bool aIsEndOfTemporalUnit) override {}

  // Returns whether aCount images were encoded within kTimeoutSeconds.
  bool WaitForImages(uint32_t aCount) {
    const TimeStamp deadline =
        TimeStamp::Now() + TimeDuration::FromSeconds(kTimeoutSeconds);
    MonitorAutoLock lock(mMonitor);
    while (mCount < aCount) {
      const TimeStamp now = TimeStamp::Now();
      if (now >= deadline) {
        return false;
      }
      lock.Wait(deadline - now);
    }
    return true;
  }

 private:
  // Generous, since it is only ever reached when a test fails.
  static constexpr double kTimeoutSeconds = 30;

  Monitor mMonitor{"TestWebrtcMediaDataEncoder::CountingCallback"};
  uint32_t mCount MOZ_GUARDED_BY(mMonitor) = 0;
};

class TestWebrtcMediaDataEncoder : public testing::Test {
 protected:
  // An arbitrary small frame size, so encoding is quick.
  static constexpr int kWidth = 320;
  static constexpr int kHeight = 240;
  static constexpr int kFps = 30;
  static constexpr int kMinBitrateKbps = 50;
  static constexpr int kBitrateKbps = 300;
  static constexpr int kMaxBitrateKbps = 1000;
  static_assert(kMinBitrateKbps <= kBitrateKbps &&
                kBitrateKbps <= kMaxBitrateKbps);
  // libwebrtc's default maximum quantizer for VP8.
  static constexpr unsigned kQpMax = 56;
  // The usual maximum RTP payload size, in bytes, as given to encoders.
  static constexpr size_t kMaxPayloadSize = 1200;
  static constexpr int64_t kUsPerSecond = 1'000'000;
  static constexpr int64_t kFrameIntervalUs = kUsPerSecond / kFps;
  // RTP timestamps for video count at 90 kHz.
  static constexpr uint32_t kRtpClockRate = 90'000;
  static constexpr uint32_t kRtpTicksPerFrame = kRtpClockRate / kFps;
  // Enough frames to get past the first (key) frame of an encoder.
  static constexpr uint32_t kFrameCount = 3;

  TestWebrtcMediaDataEncoder()
      : mEnvironment(WebrtcEnvironmentWrapper::Create(
            dom::RTCStatsTimestampMaker::Create())),
        mFormat(webrtc::CodecTypeToPayloadString(webrtc::kVideoCodecVP8)) {}

  webrtc::VideoCodec Vp8Settings() const {
    webrtc::VideoCodec codec;
    codec.codecType = webrtc::kVideoCodecVP8;
    *codec.VP8() = webrtc::VideoEncoder::GetDefaultVp8Settings();
    codec.width = kWidth;
    codec.height = kHeight;
    codec.maxFramerate = kFps;
    codec.startBitrate = kBitrateKbps;
    codec.minBitrate = kMinBitrateKbps;
    codec.maxBitrate = kMaxBitrateKbps;
    codec.qpMax = kQpMax;
    codec.numberOfSimulcastStreams = 0;
    codec.active = true;
    codec.mode = webrtc::VideoCodecMode::kRealtimeVideo;
    return codec;
  }

  int32_t InitEncode(webrtc::VideoEncoder& aEncoder) {
    const webrtc::VideoCodec codec = Vp8Settings();
    webrtc::VideoEncoder::Capabilities capabilities(
        /*loss_notification=*/false);
    webrtc::VideoEncoder::Settings settings(capabilities, /*number_of_cores=*/1,
                                            kMaxPayloadSize);
    return aEncoder.InitEncode(&codec, settings);
  }

  void SetRates(webrtc::VideoEncoder& aEncoder) {
    webrtc::VideoBitrateAllocation allocation;
    allocation.SetBitrate(0, 0, kBitrateKbps * 1000);
    aEncoder.SetRates(
        webrtc::VideoEncoder::RateControlParameters(allocation, kFps));
  }

  // Encodes aCount frames, returning whether libwebrtc got the encoded images.
  bool EncodeFrames(webrtc::VideoEncoder& aEncoder, CountingCallback& aCallback,
                    uint32_t aCount) {
    const std::vector<webrtc::VideoFrameType> frameTypes = {
        webrtc::VideoFrameType::kVideoFrameDelta};
    for (uint32_t i = 0; i < aCount; ++i) {
      auto buffer = webrtc::I420Buffer::Create(kWidth, kHeight);
      webrtc::I420Buffer::SetBlack(buffer.get());
      webrtc::VideoFrame frame =
          webrtc::VideoFrame::Builder()
              .set_video_frame_buffer(buffer)
              .set_timestamp_us((i + 1) * kFrameIntervalUs)
              .set_rtp_timestamp((i + 1) * kRtpTicksPerFrame)
              .build();
      EXPECT_EQ(aEncoder.Encode(frame, &frameTypes), WEBRTC_VIDEO_CODEC_OK);
    }
    return aCallback.WaitForImages(aCount);
  }

  // The platform encoder as the factory would create it before wrapping it in
  // the software fallback wrapper.
  std::unique_ptr<webrtc::VideoEncoder> CreatePlatformEncoder(
      HardwarePreference aPreference) {
    return std::make_unique<WebrtcVideoEncoderProxy>(
        MakeRefPtr<WebrtcMediaDataEncoder>(mFormat, aPreference));
  }

  std::unique_ptr<webrtc::VideoEncoder> CreateWrapped(
      std::unique_ptr<webrtc::VideoEncoder> aPlatformEncoder) {
    return webrtc::CreateVideoEncoderSoftwareFallbackWrapper(
        mEnvironment->Environment(),
        webrtc::CreateVp8Encoder(mEnvironment->Environment()),
        std::move(aPlatformEncoder), /*prefer_temporal_support=*/false);
  }

  RefPtr<WebrtcEnvironmentWrapper> mEnvironment;
  webrtc::SdpVideoFormat mFormat;
};

TEST_F(TestWebrtcMediaDataEncoder, SoftwareOnlyPlatformRejectedWhenHwRequired) {
  RefPtr pem = MakeRefPtr<MockEncoderModule>(
      EncodeSupportSet{EncodeSupport::SoftwareEncode},
      /*aEncoderIsHardware=*/false);
  PEMFactory::AutoForcePEM autoForcePEM(pem);

  EXPECT_FALSE(MediaDataCodec::CreateEncoder(
      mFormat, HardwarePreference::RequireHardware));
  EXPECT_TRUE(MediaDataCodec::CreateEncoder(mFormat, HardwarePreference::None));

  auto encoder = CreatePlatformEncoder(HardwarePreference::RequireHardware);
  EXPECT_EQ(InitEncode(*encoder), WEBRTC_VIDEO_CODEC_FALLBACK_SOFTWARE);
  EXPECT_FALSE(encoder->GetEncoderInfo().is_hardware_accelerated);
}

TEST_F(TestWebrtcMediaDataEncoder, SoftwareOnlyPlatformFallsBackToLibwebrtc) {
  RefPtr pem = MakeRefPtr<MockEncoderModule>(
      EncodeSupportSet{EncodeSupport::SoftwareEncode},
      /*aEncoderIsHardware=*/false);
  PEMFactory::AutoForcePEM autoForcePEM(pem);

  auto encoder =
      CreateWrapped(CreatePlatformEncoder(HardwarePreference::RequireHardware));
  CountingCallback callback;
  EXPECT_EQ(encoder->RegisterEncodeCompleteCallback(&callback),
            WEBRTC_VIDEO_CODEC_OK);
  ASSERT_EQ(InitEncode(*encoder), WEBRTC_VIDEO_CODEC_OK);
  SetRates(*encoder);

  EXPECT_TRUE(EncodeFrames(*encoder, callback, kFrameCount));
  const auto info = encoder->GetEncoderInfo();
  EXPECT_FALSE(info.is_hardware_accelerated);
  EXPECT_EQ(info.implementation_name, "libvpx");
  EXPECT_EQ(encoder->Release(), WEBRTC_VIDEO_CODEC_OK);
}

TEST_F(TestWebrtcMediaDataEncoder, HardwarePlatformEncoderReportsHardware) {
  RefPtr pem = MakeRefPtr<MockEncoderModule>(
      EncodeSupportSet{EncodeSupport::HardwareEncode},
      /*aEncoderIsHardware=*/true);
  PEMFactory::AutoForcePEM autoForcePEM(pem);

  auto platformEncoder = MediaDataCodec::CreateEncoder(
      mFormat, HardwarePreference::RequireHardware);
  ASSERT_TRUE(platformEncoder);
  auto encoder = CreateWrapped(std::move(platformEncoder));
  CountingCallback callback;
  EXPECT_EQ(encoder->RegisterEncodeCompleteCallback(&callback),
            WEBRTC_VIDEO_CODEC_OK);
  ASSERT_EQ(InitEncode(*encoder), WEBRTC_VIDEO_CODEC_OK);
  SetRates(*encoder);
  EXPECT_TRUE(encoder->GetEncoderInfo().is_hardware_accelerated);

  EXPECT_TRUE(EncodeFrames(*encoder, callback, kFrameCount));
  const auto info = encoder->GetEncoderInfo();
  EXPECT_TRUE(info.is_hardware_accelerated);
  EXPECT_EQ(info.implementation_name, "MediaDataEncoder");
  EXPECT_EQ(encoder->Release(), WEBRTC_VIDEO_CODEC_OK);
}

TEST_F(TestWebrtcMediaDataEncoder, EncoderInfoFollowsPlatformEncoder) {
  // A PEM claiming hardware support, whose encoder turns out to be software,
  // like a MediaCodec encoder resolving to a software codec.
  RefPtr pem = MakeRefPtr<MockEncoderModule>(
      EncodeSupportSet{EncodeSupport::SoftwareEncode,
                       EncodeSupport::HardwareEncode},
      /*aEncoderIsHardware=*/false);
  PEMFactory::AutoForcePEM autoForcePEM(pem);

  auto encoder = CreatePlatformEncoder(HardwarePreference::None);
  EXPECT_FALSE(encoder->GetEncoderInfo().is_hardware_accelerated);
  ASSERT_EQ(InitEncode(*encoder), WEBRTC_VIDEO_CODEC_OK);
  EXPECT_FALSE(encoder->GetEncoderInfo().is_hardware_accelerated);
  EXPECT_EQ(encoder->Release(), WEBRTC_VIDEO_CODEC_OK);
}

TEST_F(TestWebrtcMediaDataEncoder, EncoderInfoResetOnRelease) {
  RefPtr pem = MakeRefPtr<MockEncoderModule>(
      EncodeSupportSet{EncodeSupport::HardwareEncode},
      /*aEncoderIsHardware=*/true);
  PEMFactory::AutoForcePEM autoForcePEM(pem);

  auto encoder = CreatePlatformEncoder(HardwarePreference::RequireHardware);
  EXPECT_FALSE(encoder->GetEncoderInfo().is_hardware_accelerated);
  ASSERT_EQ(InitEncode(*encoder), WEBRTC_VIDEO_CODEC_OK);
  EXPECT_TRUE(encoder->GetEncoderInfo().is_hardware_accelerated);
  EXPECT_EQ(encoder->Release(), WEBRTC_VIDEO_CODEC_OK);
  EXPECT_FALSE(encoder->GetEncoderInfo().is_hardware_accelerated);
}

}  // namespace mozilla
