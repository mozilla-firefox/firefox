/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef MOCK_DECODER_MODULE_H_
#define MOCK_DECODER_MODULE_H_

#include "BlankDecoderModule.h"
#include "DummyMediaDataDecoder.h"
#include "PlatformDecoderModule.h"
#include "gmock/gmock.h"

namespace mozilla {

enum class HardwareAcceleration { Software, Hardware };

class MockVideoDataDecoder : public DummyMediaDataDecoder {
 public:
  explicit MockVideoDataDecoder(const CreateDecoderParams& aParams)
      : DummyMediaDataDecoder(
            std::make_unique<BlankVideoDataCreator>(
                aParams.VideoConfig().mDisplay.width,
                aParams.VideoConfig().mDisplay.height, aParams.mImageContainer),
            "MockVideoDataDecoder"_ns, aParams) {
    // A non-owning reference is captured to allow deletion of the node.
    // The method is called only when the caller holds a reference.
    ON_CALL(*this, Drain).WillByDefault([self = MOZ_KnownLive(this)]() {
      return self->DummyMediaDataDecoder::Drain();
    });
    ON_CALL(*this, IsHardwareAccelerated).WillByDefault(testing::Return(false));
  }

  MOCK_METHOD(RefPtr<DecodePromise>, Drain, (), (override));
  MOCK_METHOD(bool, IsHardwareAccelerated, (nsACString&), (const, override));

  void SetLatencyFrameCount(uint32_t aLatency) { mMaxRefFrames = aLatency; }

 protected:
  ~MockVideoDataDecoder() override = default;
};

// A MockVideoDataDecoder that reports hardware acceleration based on the
// HardwareAcceleration enum passed to the constructor.
class HardwareCapableMockDecoder : public MockVideoDataDecoder {
 public:
  explicit HardwareCapableMockDecoder(
      const CreateDecoderParams& aParams,
      HardwareAcceleration aHardwareAcceleration)
      : MockVideoDataDecoder(aParams),
        mHardwareAcceleration(aHardwareAcceleration) {}

  bool IsHardwareAccelerated(nsACString& aReason) const override {
    return mHardwareAcceleration == HardwareAcceleration::Hardware;
  }

 private:
  ~HardwareCapableMockDecoder() override = default;
  const HardwareAcceleration mHardwareAcceleration;
};

class MockDecoderModule : public PlatformDecoderModule {
 public:
  MockDecoderModule() {
    ON_CALL(*this, SupportsMimeType)
        .WillByDefault(testing::Return(media::DecodeSupport::SoftwareDecode));
    ON_CALL(*this, QueryDecodeSupport).WillByDefault([](const auto&) {
      return QueryDecodeSupportPromise::CreateAndResolve(Nothing(), __func__);
    });
  }

  RefPtr<CreateDecoderPromise> AsyncCreateDecoder(
      const CreateDecoderParams& aParams) override {
    RefPtr<MediaDataDecoder> decoder;
    if (aParams.IsAudio()) {
      decoder = CreateAudioDecoder(aParams);
    } else if (aParams.IsVideo()) {
      decoder = CreateVideoDecoder(aParams);
    }
    return CreateDecoderPromiseFrom(decoder.forget(), aParams);
  }

  MOCK_METHOD(already_AddRefed<MediaDataDecoder>, CreateVideoDecoder,
              (const CreateDecoderParams& aParams));

  MOCK_METHOD(already_AddRefed<MediaDataDecoder>, CreateAudioDecoder,
              (const CreateDecoderParams& aParams));

  MOCK_METHOD(media::DecodeSupportSet, SupportsMimeType,
              (const nsACString& aMimeType,
               DecoderDoctorDiagnostics* aDiagnostics),
              (const, override));

  MOCK_METHOD(RefPtr<QueryDecodeSupportPromise>, QueryDecodeSupport,
              (const SupportDecoderParams& aParams), (const, override));

  const char* Name() const override { return "Mock"; }

 protected:
  ~MockDecoderModule() override = default;

  bool SupportsColorDepth(
      gfx::ColorDepth aColorDepth,
      DecoderDoctorDiagnostics* aDiagnostics) const override {
    return true;
  }
};

}  // namespace mozilla

#endif /* MOCK_DECODER_MODULE_H_ */
