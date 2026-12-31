/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "AOMDecoder.h"
#include "BitWriter.h"
#include "MediaData.h"
#include "MediaInfo.h"
#include "MockDecoderModule.h"
#include "PDMFactory.h"
#include "VideoUtils.h"
#include "gtest/gtest.h"
#include "mozilla/TaskQueue.h"
#include "mozilla/gtest/WaitFor.h"

using namespace mozilla;

namespace {

// Records the image size that each decoded sample is tagged with.
class RecordingDecoder final : public MockVideoDataDecoder {
 public:
  RecordingDecoder(const CreateDecoderParams& aParams,
                   nsTArray<gfx::IntSize>* aSampleSizes)
      : MockVideoDataDecoder(aParams), mSampleSizes(aSampleSizes) {}

  RefPtr<DecodePromise> Decode(MediaRawData* aSample) override {
    const VideoInfo* info =
        aSample->mTrackInfo ? aSample->mTrackInfo->GetAsVideoInfo() : nullptr;
    mSampleSizes->AppendElement(info ? info->mImage : gfx::IntSize());
    return DecodePromise::CreateAndResolve(DecodedData(), __func__);
  }

 private:
  ~RecordingDecoder() override = default;

  nsTArray<gfx::IntSize>* const mSampleSizes;
};

already_AddRefed<MediaRawData> CreateAV1KeyframeSample(
    const gfx::IntSize& aImageSize) {
  AOMDecoder::AV1SequenceInfo seqInfo;
  seqInfo.mImage = aImageSize;
  seqInfo.mOperatingPoints.AppendElement(AOMDecoder::OperatingPoint());
  nsresult rv;
  // This is a complete sequence header OBU.
  RefPtr<MediaByteBuffer> seqHdr =
      AOMDecoder::CreateSequenceHeader(seqInfo, rv);
  if (NS_FAILED(rv) || !seqHdr) {
    return nullptr;
  }
  RefPtr<MediaRawData> sample =
      new MediaRawData(seqHdr->Elements(), seqHdr->Length());
  sample->mKeyframe = true;
  return sample.forget();
}

}  // namespace

// WebRTC creates its decoders from a VideoInfo with a placeholder size and no
// codec configuration. The samples handed to the platform decoder must carry
// the size from the first sequence header, not the placeholder.
TEST(MediaChangeMonitor, AV1SamplesCarrySizeFromFirstSequenceHeader)
{
  constexpr gfx::IntSize kPlaceholderSize{320, 180};
  constexpr gfx::IntSize kStreamSize{2560, 1600};

  RefPtr<MockDecoderModule> pdm = new MockDecoderModule();
  nsTArray<gfx::IntSize> sampleSizes;
  EXPECT_CALL(*pdm, CreateVideoDecoder)
      .WillRepeatedly([&](const CreateDecoderParams& aParams) {
        RefPtr<MediaDataDecoder> decoder =
            new RecordingDecoder(aParams, &sampleSizes);
        return decoder.forget();
      });
  PDMFactory::AutoForcePDM autoForcePDM(pdm);
  RefPtr<PDMFactory> factory = MakeRefPtr<PDMFactory>();

  VideoInfo info(kPlaceholderSize);
  info.mMimeType = "video/av1"_ns;
  auto created = WaitFor(factory->CreateDecoder(CreateDecoderParams{info}));
  ASSERT_TRUE(created.isOk());
  RefPtr<MediaDataDecoder> decoder = created.unwrap();
  ASSERT_TRUE(WaitFor(decoder->Init()).isOk());

  RefPtr<MediaRawData> sample = CreateAV1KeyframeSample(kStreamSize);
  ASSERT_TRUE(sample);
  auto decoded = WaitFor(decoder->Decode(sample));
  ASSERT_TRUE(decoded.isOk())
  << decoded.unwrapErr().Description().get();

  ASSERT_EQ(sampleSizes.Length(), 1u);
  EXPECT_EQ(sampleSizes[0].width, kStreamSize.width);
  EXPECT_EQ(sampleSizes[0].height, kStreamSize.height);

  WaitForResolve(decoder->Shutdown());
}

namespace {

// A decoder that supports recycling and, like the Android MediaCodec decoders,
// takes the display size of its output from each sample's track info. It
// records that display size for each sample it is given.
class TrackInfoRecordingDecoder final : public MediaDataDecoder {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(TrackInfoRecordingDecoder, final);

  RefPtr<InitPromise> Init() override {
    return InitPromise::CreateAndResolve(TrackInfo::kVideoTrack, __func__);
  }
  RefPtr<DecodePromise> Decode(MediaRawData* aSample) override {
    const VideoInfo* info =
        aSample->mTrackInfo ? aSample->mTrackInfo->GetAsVideoInfo() : nullptr;
    mDisplays.AppendElement(info ? Some(info->mDisplay) : Nothing());
    return DecodePromise::CreateAndResolve(DecodedData(), __func__);
  }
  RefPtr<DecodePromise> Drain() override {
    return DecodePromise::CreateAndResolve(DecodedData(), __func__);
  }
  RefPtr<FlushPromise> Flush() override {
    return FlushPromise::CreateAndResolve(true, __func__);
  }
  RefPtr<ShutdownPromise> Shutdown() override {
    return ShutdownPromise::CreateAndResolve(true, __func__);
  }
  nsCString GetDescriptionName() const override {
    return "TrackInfoRecordingDecoder"_ns;
  }
  nsCString GetCodecName() const override { return "unknown"_ns; }
  bool SupportDecoderRecycling() const override { return true; }

  // Only accessed on the decoding task queue, or once decoding has finished.
  nsTArray<Maybe<gfx::IntSize>> mDisplays;

 private:
  ~TrackInfoRecordingDecoder() = default;
};

// Writes the uncompressed header of a VP9 profile 0 keyframe of aSize, which
// is all of the frame that VPXDecoder::GetStreamInfo() reads.
already_AddRefed<MediaByteBuffer> CreateVP9KeyFrame(const gfx::IntSize& aSize) {
  // From the VP9 bitstream specification, section 6.2.
  constexpr uint32_t kFrameMarker = 2;
  constexpr uint32_t kSyncCode = 0x498342;
  constexpr uint32_t kColorSpaceBT601 = 1;
  // GetStreamInfo() rejects frames shorter than this.
  constexpr size_t kMinFrameSize = 10;

  RefPtr<MediaByteBuffer> frame = new MediaByteBuffer();
  BitWriter writer(frame);
  writer.WriteBits(kFrameMarker, 2);
  writer.WriteBits(0, 2);  // profile_low_bit, profile_high_bit
  writer.WriteBit(false);  // show_existing_frame
  writer.WriteBit(false);  // frame_type: KEY_FRAME
  writer.WriteBit(true);   // show_frame
  writer.WriteBit(false);  // error_resilient_mode
  writer.WriteBits(kSyncCode, 24);
  writer.WriteBits(kColorSpaceBT601, 3);
  writer.WriteBit(false);  // color_range
  writer.WriteBits(aSize.width - 1, 16);
  writer.WriteBits(aSize.height - 1, 16);
  writer.WriteBit(false);  // render_and_frame_size_different
  while (frame->Length() < kMinFrameSize) {
    writer.WriteU8(0);
  }
  return frame.forget();
}

enum class Rendition { First, Second };

struct SampleDesc {
  Rendition mRendition;
  bool mEncrypted;
};

// Decodes a sample for each of aSamples, from two renditions of aMimeType at
// different resolutions, as MSE gives them when the decoder is recycled across
// rendition switches. Returns the display size the decoder was given for each
// sample.
nsTArray<Maybe<gfx::IntSize>> DecodeSamples(const nsACString& aMimeType,
                                            const gfx::IntSize& aFirstSize,
                                            const gfx::IntSize& aSecondSize,
                                            Span<const SampleDesc> aSamples) {
  RefPtr<TrackInfoRecordingDecoder> decoder = new TrackInfoRecordingDecoder();
  RefPtr<MockDecoderModule> pdm = new MockDecoderModule();
  ON_CALL(*pdm, CreateVideoDecoder)
      .WillByDefault([decoder](const CreateDecoderParams& aParams) {
        return do_AddRef(decoder);
      });
  PDMFactory::AutoForcePDM autoForcePDM(pdm);

  auto createConfig = [&](const gfx::IntSize& aSize) {
    VideoInfo info(aSize);
    info.mMimeType = aMimeType;
    info.mCrypto.mCryptoScheme = CryptoScheme::Cenc;
    return info;
  };
  const VideoInfo firstConfig = createConfig(aFirstSize);
  const VideoInfo secondConfig = createConfig(aSecondSize);
  // Stream IDs as the demuxer would number the renditions.
  const RefPtr<TrackInfoSharedPtr> firstInfo =
      new TrackInfoSharedPtr(firstConfig, 1);
  const RefPtr<TrackInfoSharedPtr> secondInfo =
      new TrackInfoSharedPtr(secondConfig, 2);
  const VideoInfo& initialConfig =
      aSamples[0].mRendition == Rendition::First ? firstConfig : secondConfig;

  RefPtr<TaskQueue> taskQueue =
      TaskQueue::Create(GetMediaThreadPool(MediaThreadType::SUPERVISOR),
                        "TestMediaChangeMonitor");
  RefPtr<MediaDataDecoder> monitor =
      WaitForResolve(InvokeAsync(taskQueue, __func__, [&] {
        RefPtr<PDMFactory> factory = new PDMFactory();
        return factory->CreateDecoder(CreateDecoderParams(initialConfig));
      }));

  WaitForResolve(
      InvokeAsync(taskQueue, __func__, [&] { return monitor->Init(); }));
  constexpr int64_t kFrameDurationUs = 33333;
  int64_t timeUs = 0;
  for (const SampleDesc& desc : aSamples) {
    const bool first = desc.mRendition == Rendition::First;
    RefPtr<MediaRawData> sample;
    if (desc.mEncrypted) {
      // The contents are never parsed, because the sample is encrypted.
      static const uint8_t kData[] = {0x00, 0x01, 0x02, 0x03};
      sample = new MediaRawData(kData, std::size(kData));
      sample->GetWritableCrypto().mCryptoScheme = CryptoScheme::Cenc;
    } else if (aMimeType.EqualsLiteral("video/av1")) {
      sample = CreateAV1KeyframeSample(first ? aFirstSize : aSecondSize);
    } else {
      RefPtr<MediaByteBuffer> frame =
          CreateVP9KeyFrame(first ? aFirstSize : aSecondSize);
      sample = new MediaRawData(frame->Elements(), frame->Length());
    }
    sample->mTime = media::TimeUnit::FromMicroseconds(timeUs);
    sample->mKeyframe = true;
    sample->mTrackInfo = first ? firstInfo : secondInfo;
    timeUs += kFrameDurationUs;
    WaitForResolve(InvokeAsync(taskQueue, __func__,
                               [&] { return monitor->Decode(sample); }));
  }
  WaitForResolve(
      InvokeAsync(taskQueue, __func__, [&] { return monitor->Shutdown(); }));
  return std::move(decoder->mDisplays);
}

// Checks that the decoder is given the display size of each sample's
// rendition.
void ExpectDisplaySizesFollowRenditions(const nsACString& aMimeType,
                                        Span<const SampleDesc> aSamples) {
  const gfx::IntSize firstSize(640, 360);
  const gfx::IntSize secondSize(1280, 720);
  nsTArray<Maybe<gfx::IntSize>> expected;
  for (const SampleDesc& desc : aSamples) {
    expected.AppendElement(
        Some(desc.mRendition == Rendition::First ? firstSize : secondSize));
  }
  EXPECT_EQ(DecodeSamples(aMimeType, firstSize, secondSize, aSamples),
            expected);
}

constexpr SampleDesc kEncryptedSwitch[] = {{Rendition::First, true},
                                           {Rendition::First, true},
                                           {Rendition::Second, true},
                                           {Rendition::Second, true}};

}  // namespace

TEST(MediaChangeMonitor, EncryptedVP9RenditionSwitchUpdatesDisplay)
{
  ExpectDisplaySizesFollowRenditions("video/vp9"_ns, kEncryptedSwitch);
}

TEST(MediaChangeMonitor, EncryptedAV1RenditionSwitchUpdatesDisplay)
{
  ExpectDisplaySizesFollowRenditions("video/av1"_ns, kEncryptedSwitch);
}

// The switch happens as the clear lead of the first rendition ends.
TEST(MediaChangeMonitor, VP9ClearLeadThenEncryptedSwitchUpdatesDisplay)
{
  constexpr SampleDesc kSamples[] = {{Rendition::First, false},
                                     {Rendition::First, false},
                                     {Rendition::Second, true},
                                     {Rendition::Second, true}};
  ExpectDisplaySizesFollowRenditions("video/vp9"_ns, kSamples);
}

// A clear sample from another rendition comes between encrypted ones.
TEST(MediaChangeMonitor, VP9EncryptedClearEncryptedSwitchUpdatesDisplay)
{
  constexpr SampleDesc kSamples[] = {{Rendition::First, true},
                                     {Rendition::Second, false},
                                     {Rendition::First, true},
                                     {Rendition::First, true}};
  ExpectDisplaySizesFollowRenditions("video/vp9"_ns, kSamples);
}

// Playback seeks back to the clear lead after switching to an encrypted
// rendition.
constexpr SampleDesc kClearEncryptedClear[] = {{Rendition::First, false},
                                               {Rendition::Second, true},
                                               {Rendition::First, false},
                                               {Rendition::Second, true}};

TEST(MediaChangeMonitor, VP9ReturnToClearLeadUpdatesDisplay)
{
  ExpectDisplaySizesFollowRenditions("video/vp9"_ns, kClearEncryptedClear);
}

TEST(MediaChangeMonitor, AV1ReturnToClearLeadUpdatesDisplay)
{
  ExpectDisplaySizesFollowRenditions("video/av1"_ns, kClearEncryptedClear);
}
