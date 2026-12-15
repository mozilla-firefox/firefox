/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "AOMDecoder.h"
#include "H265.h"
#include "MediaCapabilities.h"
#include "MediaInfo.h"
#include "MockDecoderModule.h"
#include "PDMFactory.h"
#include "VPXDecoder.h"
#include "VideoUtils.h"
#include "gtest/gtest.h"
#include "mozilla/gtest/WaitFor.h"

using namespace mozilla;
using namespace mozilla::dom;
using namespace testing;

TEST(TestMediaCapabilities, SoftwareDRMHardwareDecode)
{
  RefPtr<MockDecoderModule> pdm = new MockDecoderModule();
  ON_CALL(*pdm, CreateVideoDecoder)
      .WillByDefault([](const CreateDecoderParams& aParams) {
        RefPtr<MediaDataDecoder> decoder = new HardwareCapableMockDecoder(
            aParams, HardwareAcceleration::Hardware);
        return decoder.forget();
      });
  PDMFactory::AutoForcePDM autoForcePDM(pdm);

  RefPtr<TaskQueue> taskQueue =
      TaskQueue::Create(GetMediaThreadPool(MediaThreadType::SUPERVISOR),
                        "TestCheckVideoDecodingInfo");

  auto config = std::make_unique<VideoInfo>(1280, 720);
  config->mMimeType = "video/vp9"_ns;
  VPXDecoder::GetVPCCBox(config->mExtraData, VPXDecoder::VPXStreamInfo());

  auto promise = MediaCapabilities::CheckVideoDecodingInfo(
      taskQueue, nullptr, 30.0f, /* aShouldResistFingerprinting */ false,
      std::move(config));

  auto result = WaitFor(promise);
  ASSERT_TRUE(result.isOk());
  EXPECT_TRUE(result.unwrap().mPowerEfficient);
}

TEST(TestMediaCapabilities, SoftwareDRMSoftwareDecode)
{
  RefPtr<MockDecoderModule> pdm = new MockDecoderModule();
  ON_CALL(*pdm, CreateVideoDecoder)
      .WillByDefault([](const CreateDecoderParams& aParams) {
        RefPtr<MediaDataDecoder> decoder = new HardwareCapableMockDecoder(
            aParams, HardwareAcceleration::Software);
        return decoder.forget();
      });
  PDMFactory::AutoForcePDM autoForcePDM(pdm);

  RefPtr<TaskQueue> taskQueue =
      TaskQueue::Create(GetMediaThreadPool(MediaThreadType::SUPERVISOR),
                        "TestCheckVideoDecodingInfo");

  auto config = std::make_unique<VideoInfo>(1280, 720);
  config->mMimeType = "video/vp9"_ns;
  VPXDecoder::GetVPCCBox(config->mExtraData, VPXDecoder::VPXStreamInfo());

  auto promise = MediaCapabilities::CheckVideoDecodingInfo(
      taskQueue, nullptr, 30.0f, /* aShouldResistFingerprinting */ false,
      std::move(config));

  auto result = WaitFor(promise);
  ASSERT_TRUE(result.isOk());
  EXPECT_FALSE(result.unwrap().mPowerEfficient);
}

TEST(TestMediaCapabilities, RFPSuppressesPowerEfficient)
{
  RefPtr<MockDecoderModule> pdm = new MockDecoderModule();
  ON_CALL(*pdm, CreateVideoDecoder)
      .WillByDefault([](const CreateDecoderParams& aParams) {
        RefPtr<MediaDataDecoder> decoder = new HardwareCapableMockDecoder(
            aParams, HardwareAcceleration::Hardware);
        return decoder.forget();
      });
  PDMFactory::AutoForcePDM autoForcePDM(pdm);

  RefPtr<TaskQueue> taskQueue =
      TaskQueue::Create(GetMediaThreadPool(MediaThreadType::SUPERVISOR),
                        "TestCheckVideoDecodingInfo");

  auto config = std::make_unique<VideoInfo>(1280, 720);
  config->mMimeType = "video/vp9"_ns;
  VPXDecoder::GetVPCCBox(config->mExtraData, VPXDecoder::VPXStreamInfo());

  auto promise = MediaCapabilities::CheckVideoDecodingInfo(
      taskQueue, nullptr, 30.0f, /* aShouldResistFingerprinting */ true,
      std::move(config));

  auto result = WaitFor(promise);
  ASSERT_TRUE(result.isOk());
  EXPECT_FALSE(result.unwrap().mPowerEfficient);
}

// Checks that the strict query asks the decoder modules about the config the
// decoder would be created with, with the colour depth from its extra data.
static void ExpectQueriedColorDepth(UniquePtr<VideoInfo> aConfig,
                                    gfx::ColorDepth aExpected) {
  RefPtr<MockDecoderModule> pdm = new MockDecoderModule();
  Maybe<gfx::ColorDepth> queried;
  EXPECT_CALL(*pdm, QueryDecodeSupport)
      .WillOnce([&queried](const SupportDecoderParams& aParams) {
        queried = Some(aParams.mConfig.GetAsVideoInfo()->mColorDepth);
        return PlatformDecoderModule::QueryDecodeSupportPromise::
            CreateAndResolve(Some(media::DecodeSupportSet{
                                 media::DecodeSupport::HardwareDecode}),
                             __func__);
      });
  EXPECT_CALL(*pdm, CreateVideoDecoder).Times(0);
  PDMFactory::AutoForcePDM autoForcePDM(pdm);

  RefPtr<TaskQueue> taskQueue =
      TaskQueue::Create(GetMediaThreadPool(MediaThreadType::SUPERVISOR),
                        "TestCheckVideoDecodingInfo");

  auto promise = MediaCapabilities::CheckVideoDecodingInfo(
      taskQueue, nullptr, 30.0f, /* aShouldResistFingerprinting */ false,
      std::move(aConfig));

  auto result = WaitFor(promise);
  ASSERT_TRUE(result.isOk());
  EXPECT_TRUE(result.unwrap().mPowerEfficient);
  EXPECT_EQ(queried, Some(aExpected));
  // PDMFactorySupport may keep the forced module alive after this test.
  Mock::VerifyAndClearExpectations(pdm.get());
}

TEST(TestMediaCapabilities, StrictQueryGetsAV1ColorDepth)
{
  auto config = std::make_unique<VideoInfo>(1920, 1080);
  config->mMimeType = "video/av1"_ns;
  // Main profile, level 4.0, main tier, 10 bits.
  ASSERT_TRUE(AOMDecoder::SetVideoInfo(config.get(), u"av01.0.08M.10"_ns));
  ExpectQueriedColorDepth(std::move(config), gfx::ColorDepth::COLOR_10);
}

TEST(TestMediaCapabilities, StrictQueryGetsHEVCColorDepth)
{
  auto config = std::make_unique<VideoInfo>(1920, 1080);
  config->mMimeType = "video/hevc"_ns;
  // Main 10 profile (general_profile_idc 2), level 4.0.
  H265CodecDetails details;
  ASSERT_TRUE(ExtractH265CodecDetails(u"hev1.2.4.L120.B0"_ns, &details));
  config->mExtraData = H265::CreateExtraData(details, config->mImage);
  ExpectQueriedColorDepth(std::move(config), gfx::ColorDepth::COLOR_10);
}
