/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <jni.h>

#include "AOMDecoder.h"
#include "MediaCodecDecodeSupport.h"
#include "MediaInfo.h"
#include "RemoteDataDecoder.h"
#include "VPXDecoder.h"
#include "mozilla/Components.h"
#include "mozilla/StaticPrefs_media.h"
#include "mozilla/gfx/gfxVars.h"
#include "mozilla/java/GeckoAppShellWrappers.h"
#include "nsCharSeparatedTokenizer.h"
#include "nsIGfxInfo.h"
#include "nsPromiseFlatString.h"
#include "prlog.h"

#undef LOG
#define LOG(arg, ...)                                                         \
  MOZ_LOG_FMT(sAndroidDecoderModuleLog, mozilla::LogLevel::Debug,             \
              "AndroidDecoderModule({})::{}: " arg, fmt::ptr(this), __func__, \
              ##__VA_ARGS__)
#define SLOG(arg, ...)                                                        \
  MOZ_LOG_FMT(sAndroidDecoderModuleLog, mozilla::LogLevel::Debug, "{}: " arg, \
              __func__, ##__VA_ARGS__)

using namespace mozilla;
using media::DecodeSupport;
using media::DecodeSupportSet;
using media::MCSInfo;
using media::MediaCodec;
using media::MediaCodecsSupport;
using media::MediaCodecsSupported;
using media::TimeUnit;

namespace mozilla {

mozilla::LazyLogModule sAndroidDecoderModuleLog("AndroidDecoderModule");

nsCString TranslateMimeType(const nsACString& aMimeType) {
  if (VPXDecoder::IsVPX(aMimeType, VPXDecoder::VP8)) {
    static constexpr auto vp8 = "video/x-vnd.on2.vp8"_ns;
    return vp8;
  }
  if (VPXDecoder::IsVPX(aMimeType, VPXDecoder::VP9)) {
    static constexpr auto vp9 = "video/x-vnd.on2.vp9"_ns;
    return vp9;
  }
  if (aMimeType.EqualsLiteral("video/av1")) {
    static constexpr auto av1 = "video/av01"_ns;
    return av1;
  }
  return nsCString(aMimeType);
}

AndroidDecoderModule::AndroidDecoderModule(CDMProxy* aProxy) {
  mProxy = static_cast<MediaDrmCDMProxy*>(aProxy);
}

/* static */
media::MediaCodecsSupported AndroidDecoderModule::GetSupportedCodecs() {
  return MCSInfo::GetDecodeSupported(
      gfx::gfxVars::PlatformMediaCodecsSupported());
}

static bool ContainsMimeType(const nsACString& aList,
                             const nsACString& aMimeType) {
  for (const auto& token : nsCCharSeparatedTokenizer(aList, ',').ToRange()) {
    if (token.Equals(aMimeType)) {
      return true;
    }
  }
  return false;
}

DecodeSupportSet AndroidDecoderModule::SupportsMimeType(
    const nsACString& aMimeType) {
  // Handle per-codec logic if the codec type can be determined from
  // the MIME type string. GetMediaCodecFromMimeType should handle every
  // type string that was hardcoded in this function previously.
  MediaCodec codec = MCSInfo::GetMediaCodecFromMimeType(aMimeType);
  switch (codec) {
    case MediaCodec::VP8:
      if (!gfx::gfxVars::UseVP8HwDecode()) {
        return media::DecodeSupportSet{};
      }
      break;

    case MediaCodec::VP9:
      if (!gfx::gfxVars::UseVP9HwDecode()) {
        return media::DecodeSupportSet{};
      }
      break;

    // Prefer the gecko decoder for opus/vorbis; stagefright crashes
    // on content demuxed from mp4.
    // Not all android devices support FLAC even when they say they do.
    // Always use our own software decoder (in ffvpx) for audio except for AAC
    case MediaCodec::MP3:
      [[fallthrough]];
    case MediaCodec::Opus:
      [[fallthrough]];
    case MediaCodec::Vorbis:
      [[fallthrough]];
    case MediaCodec::Wave:
      [[fallthrough]];
    case MediaCodec::FLAC:
      SLOG("Rejecting audio of type {}", PromiseFlatCString(aMimeType).get());
      return media::DecodeSupportSet{};

    case MediaCodec::HEVC:
      if (!StaticPrefs::media_hevc_enabled()) {
        SLOG("Rejecting HEVC as the preference is disabled");
        return media::DecodeSupportSet{};
      }
      [[fallthrough]];
    case MediaCodec::H264: {
      DecodeSupportSet support;
      if (MCSInfo::SupportsSoftwareDecode(
              gfx::gfxVars::PlatformMediaCodecsSupported(), codec)) {
        support += DecodeSupport::SoftwareDecode;
      }
      if (codec == MediaCodec::H264 ? gfx::gfxVars::UseH264HwDecode()
                                    : gfx::gfxVars::UseHEVCHwDecode()) {
        support += DecodeSupport::HardwareDecode;
      }
      return support;
    }

    // AV1 doesn't need any special handling.
    case MediaCodec::AV1:
      break;

    case MediaCodec::SENTINEL:
      [[fallthrough]];
    default:
      SLOG("Support check using default logic for {}",
           PromiseFlatCString(aMimeType).get());
      break;
  }

  // If the codec can't be determined from the MIME type string, check if the
  // MIME type string itself is supported.
  if (codec == MediaCodec::SENTINEL) {
    const nsCString mimeType = TranslateMimeType(aMimeType);
    if (ContainsMimeType(gfx::gfxVars::PlatformUnmappedHwDecodeMimeTypes(),
                         mimeType)) {
      return DecodeSupport::HardwareDecode;
    }
    if (ContainsMimeType(gfx::gfxVars::PlatformUnmappedSwDecodeMimeTypes(),
                         mimeType)) {
      return DecodeSupport::SoftwareDecode;
    }
    return media::DecodeSupportSet{};
  }

  auto supported = gfx::gfxVars::PlatformMediaCodecsSupported();
  if (MCSInfo::SupportsHardwareDecode(supported, codec)) {
    return DecodeSupport::HardwareDecode;
  }
  if (MCSInfo::SupportsSoftwareDecode(supported, codec)) {
    return DecodeSupport::SoftwareDecode;
  }
  return media::DecodeSupportSet{};
}

DecodeSupportSet AndroidDecoderModule::SupportsMimeType(
    const nsACString& aMimeType, DecoderDoctorDiagnostics* aDiagnostics) const {
  return AndroidDecoderModule::SupportsMimeType(aMimeType);
}

bool AndroidDecoderModule::SupportsColorDepth(
    gfx::ColorDepth aColorDepth, DecoderDoctorDiagnostics* aDiagnostics) const {
  // 10-bit support is codec dependent so this is not entirely accurate.
  // Supports() will correct it.
  return aColorDepth == gfx::ColorDepth::COLOR_8 ||
         aColorDepth == gfx::ColorDepth::COLOR_10;
}

// Further check is needed because the base class uses the inaccurate
// SupportsColorDepth().
media::DecodeSupportSet AndroidDecoderModule::Supports(
    const SupportDecoderParams& aParams,
    DecoderDoctorDiagnostics* aDiagnostics) const {
  media::DecodeSupportSet support =
      PlatformDecoderModule::Supports(aParams, aDiagnostics);

  // Short-circuit.
  if (support.isEmpty()) {
    return support;
  }

  // For AV1 and VPX, only allow HW decoder. Software decoding is left to dav1d
  // and ffvpx, which is also where we go when HW decoding is not allowed.
  const bool isAV1 = AOMDecoder::IsAV1(aParams.MimeType());
  if ((isAV1 && !StaticPrefs::media_av1_enabled()) ||
      ((isAV1 || VPXDecoder::IsVPX(aParams.MimeType())) &&
       (!support.contains(media::DecodeSupport::HardwareDecode) ||
        aParams.mOptions.contains(
            CreateDecoderParams::Option::HardwareDecoderNotAllowed)))) {
    return media::DecodeSupportSet{};
  }

  const VideoInfo* videoInfo = aParams.mConfig.GetAsVideoInfo();
  if (!videoInfo) {
    return support;
  }

  const MediaCodec codec =
      MCSInfo::GetMediaCodecFromMimeType(aParams.MimeType());
  return MCSInfo::GetMediaCodecDecodeSupportForSize(
      codec,
      MCSInfo::GetMediaCodecDecodeSupportForColorDepth(codec, support,
                                                       videoInfo->mColorDepth),
      videoInfo->mImage);
}

RefPtr<PlatformDecoderModule::QueryDecodeSupportPromise>
AndroidDecoderModule::QueryDecodeSupport(
    const SupportDecoderParams& aParams) const {
  media::DecodeSupportSet support = Supports(aParams, nullptr);
  const VideoInfo* videoInfo = aParams.mConfig.GetAsVideoInfo();
  if (videoInfo && !support.isEmpty()) {
    if (Maybe<media::DecodeSupportSet> platform =
            media::QueryMediaCodecDecodeSupport(
                *videoInfo, aParams.mRate.mValue,
                media::MediaCodecDecoderChoice::Default)) {
      // All of our decoding is done by MediaCodec.
      for (const auto decodeSupport : {media::DecodeSupport::HardwareDecode,
                                       media::DecodeSupport::SoftwareDecode}) {
        if (!platform->contains(decodeSupport)) {
          support -= decodeSupport;
        }
      }
    }
  }
  // Never create a MediaCodec decoder to find out, as creating one while
  // another is decoding can hang or reboot some devices.
  return QueryDecodeSupportPromise::CreateAndResolve(Some(support), __func__);
}

RefPtr<PlatformDecoderModule::CreateDecoderPromise>
AndroidDecoderModule::AsyncCreateDecoder(const CreateDecoderParams& aParams) {
  RefPtr<CreateDecoderPromise> p;
  if (aParams.IsAudio()) {
    p = CreateAudioDecoder(aParams);
  } else if (aParams.IsVideo()) {
    p = CreateVideoDecoder(aParams);
  }
  if (!p) {
    p = CreateDecoderPromiseFrom(nullptr, aParams);
  }
  return p;
}

RefPtr<PlatformDecoderModule::CreateDecoderPromise>
AndroidDecoderModule::CreateVideoDecoder(const CreateDecoderParams& aParams) {
  // Temporary - forces use of VPXDecoder when alpha is present.
  // Bug 1263836 will handle alpha scenario once implemented. It will shift
  // the check for alpha to PDMFactory but not itself remove the need for a
  // check.
  if (aParams.VideoConfig().HasAlpha()) {
    return CreateDecoderPromiseFrom(nullptr, aParams);
  }

  if (AOMDecoder::IsAV1(aParams.mConfig.mMimeType) &&
      !AOMDecoder::IsMainProfile(aParams.VideoConfig().mExtraData)) {
    return CreateDecoderPromiseFrom(nullptr, aParams);
  }

  // Don't use SW VPX MediaCodecs. Prefering VPXDecoder over MediaCodec SW
  // decoder implementation allow us to have more consistent cross-platform VPX
  // playback experience and be able to get upstream bug fixes/improvements more
  // frequently.
  if (VPXDecoder::IsVPX(aParams.VideoConfig().mMimeType) &&
      !SupportsMimeType(aParams.VideoConfig().mMimeType)
           .contains(DecodeSupport::HardwareDecode)) {
    return CreateDecoderPromiseFrom(nullptr, aParams);
  }

  nsString drmStubId;
  if (mProxy) {
    drmStubId = mProxy->GetMediaDrmStubId();
  }

  return RemoteDataDecoder::CreateVideoDecoder(aParams, drmStubId, mProxy);
}

// static
bool AndroidDecoderModule::IsJavaDecoderModuleAllowed() {
  return StaticPrefs::media_android_media_codec_enabled() &&
         !java::GeckoAppShell::IsIsolatedProcess();
}

RefPtr<PlatformDecoderModule::CreateDecoderPromise>
AndroidDecoderModule::CreateAudioDecoder(const CreateDecoderParams& aParams) {
  const AudioInfo& config = aParams.AudioConfig();
  LOG("CreateAudioFormat with mimeType={}, mRate={}, channels={}",
      config.mMimeType.get(), config.mRate, config.mChannels);

  nsString drmStubId;
  if (mProxy) {
    drmStubId = mProxy->GetMediaDrmStubId();
  }
  return RemoteDataDecoder::CreateAudioDecoder(aParams, drmStubId, mProxy);
}

/* static */
already_AddRefed<PlatformDecoderModule> AndroidDecoderModule::Create(
    CDMProxy* aProxy) {
  return MakeAndAddRef<AndroidDecoderModule>(aProxy);
}

}  // namespace mozilla
