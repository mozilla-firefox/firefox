/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "MediaCodecDecodeSupport.h"

#include <android/api-level.h>
#include <dlfcn.h>
#include <media/NdkMediaCodecStore.h>

#include <cmath>

#include "AOMDecoder.h"
#include "AndroidDecoderModule.h"
#include "H264.h"
#include "H265.h"
#include "MediaInfo.h"
#include "PlatformDecoderModule.h"
#include "VPXDecoder.h"
#include "mozilla/Casting.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/StaticMutex.h"
#include "mozilla/java/HardwareCodecCapabilityUtilsWrappers.h"
#include "mozilla/jni/Utils.h"

namespace mozilla::media {

#ifdef LOG
#  undef LOG
#endif
#define LOG(arg, ...)                                                    \
  MOZ_LOG_FMT(sPDMLog, LogLevel::Debug, "MediaCodecDecodeSupport: " arg, \
              ##__VA_ARGS__)

// MediaCodecInfo.CodecProfileLevel constants.
static constexpr int32_t kAVCProfileBaseline = 0x01;
static constexpr int32_t kAVCProfileMain = 0x02;
static constexpr int32_t kAVCProfileExtended = 0x04;
static constexpr int32_t kAVCProfileHigh = 0x08;
static constexpr int32_t kAVCProfileHigh10 = 0x10;
static constexpr int32_t kAVCProfileHigh422 = 0x20;
static constexpr int32_t kAVCProfileHigh444 = 0x40;
static constexpr int32_t kAVCProfileConstrainedBaseline = 0x10000;
static constexpr int32_t kHEVCProfileMain = 0x01;
static constexpr int32_t kHEVCProfileMain10 = 0x02;
static constexpr int32_t kHEVCProfileMainStill = 0x04;
static constexpr int32_t kVP9Profile0 = 0x01;
static constexpr int32_t kVP9Profile1 = 0x02;
static constexpr int32_t kVP9Profile2 = 0x04;
static constexpr int32_t kVP9Profile3 = 0x08;
static constexpr int32_t kAV1ProfileMain8 = 0x01;
static constexpr int32_t kAV1ProfileMain10 = 0x02;
// Returned when MediaCodec has no profile for the content, so cannot decode it.
static constexpr int32_t kUnsupportedProfile = -1;

// Returns the MediaCodec profile matching aInfo, if it can be determined, or
// kUnsupportedProfile if MediaCodec has none for it.
static Maybe<int32_t> GetMediaCodecProfile(const VideoInfo& aInfo) {
  switch (MCSInfo::GetMediaCodecFromMimeType(aInfo.mMimeType)) {
    case MediaCodec::H264: {
      if (!aInfo.mExtraData) {
        return Nothing();
      }
      auto avcc = AVCCConfig::Parse(aInfo.mExtraData);
      if (avcc.isErr()) {
        return Nothing();
      }
      const AVCCConfig config = avcc.unwrap();
      switch (config.mAVCProfileIndication) {
        case 66:
          // constraint_set1_flag
          return Some(config.mProfileCompatibility & 0x40
                          ? kAVCProfileConstrainedBaseline
                          : kAVCProfileBaseline);
        case 77:
          return Some(kAVCProfileMain);
        case 88:
          return Some(kAVCProfileExtended);
        case 100:
          return Some(kAVCProfileHigh);
        case 110:
          return Some(kAVCProfileHigh10);
        case 122:
          return Some(kAVCProfileHigh422);
        case 244:
          return Some(kAVCProfileHigh444);
        case 44:
          // CAVLC 4:4:4 Intra, which MediaCodec has no profile for.
          return Some(kUnsupportedProfile);
        default:
          // Includes the SVC and MVC profiles, whose base layer an AVC decoder
          // can decode.
          return Nothing();
      }
    }
    case MediaCodec::HEVC: {
      if (!aInfo.mExtraData) {
        return Nothing();
      }
      auto hvcc = HVCCConfig::Parse(aInfo.mExtraData);
      if (hvcc.isErr()) {
        return Nothing();
      }
      switch (hvcc.unwrap().general_profile_idc) {
        case 0:
          return Nothing();
        case 1:
          return Some(kHEVCProfileMain);
        case 2:
          return Some(kHEVCProfileMain10);
        case 3:
          return Some(kHEVCProfileMainStill);
        case 4:
          // Format range extensions, of which MediaCodec only has profiles for
          // some chroma formats and bit depths. A configuration synthesized
          // from a codec string always claims 4:2:0, so we cannot tell which.
          return Nothing();
        default:
          return Some(kUnsupportedProfile);
      }
    }
    case MediaCodec::VP9: {
      if (!aInfo.mExtraData || aInfo.mExtraData->IsEmpty()) {
        return Nothing();
      }
      VPXDecoder::VPXStreamInfo info;
      VPXDecoder::ReadVPCCBox(info, aInfo.mExtraData);
      static constexpr int32_t kProfiles[] = {kVP9Profile0, kVP9Profile1,
                                              kVP9Profile2, kVP9Profile3};
      if (info.mProfile >= std::size(kProfiles)) {
        return Nothing();
      }
      return Some(kProfiles[info.mProfile]);
    }
    case MediaCodec::AV1: {
      uint8_t profile = 0;
      uint8_t bitDepth = 0;
      // The av1C box starts with 4 bytes of fixed fields.
      if (aInfo.mExtraData && aInfo.mExtraData->Length() >= 4) {
        AOMDecoder::AV1SequenceInfo info;
        MediaResult seqHdrResult;
        AOMDecoder::TryReadAV1CBox(aInfo.mExtraData, info, seqHdrResult);
        profile = info.mProfile;
        bitDepth = info.mBitDepth;
      } else if (aInfo.mColorDepth == gfx::ColorDepth::COLOR_8) {
        bitDepth = 8;
      } else if (aInfo.mColorDepth == gfx::ColorDepth::COLOR_10) {
        bitDepth = 10;
      } else {
        return Nothing();
      }
      // MediaCodec only has profiles for AV1 Main.
      if (profile != 0) {
        return Some(kUnsupportedProfile);
      }
      switch (bitDepth) {
        case 8:
          return Some(kAV1ProfileMain8);
        case 10:
          return Some(kAV1ProfileMain10);
        default:
          return Some(kUnsupportedProfile);
      }
    }
    default:
      return Nothing();
  }
}

namespace {

// The AMediaCodecStore and AMediaCodecInfo functions are only available from
// Android 16 (API level 36), so they are loaded at runtime.
struct NdkCodecStore {
  using FindNextDecoderForFormat = media_status_t (*)(const AMediaFormat*,
                                                      const AMediaCodecInfo**);
  using GetCanonicalName = const char* (*)(const AMediaCodecInfo*);
  using GetMediaCodecInfoType = AMediaCodecType (*)(const AMediaCodecInfo*);
  using IsFeatureRequired = int32_t (*)(const AMediaCodecInfo*, const char*);
  using IsFormatSupported = int32_t (*)(const AMediaCodecInfo*,
                                        const AMediaFormat*);

  FindNextDecoderForFormat mFindNextDecoderForFormat = nullptr;
  GetCanonicalName mGetCanonicalName = nullptr;
  GetMediaCodecInfoType mGetMediaCodecInfoType = nullptr;
  IsFeatureRequired mIsFeatureRequired = nullptr;
  IsFormatSupported mIsFormatSupported = nullptr;

  bool IsValid() const {
    return mFindNextDecoderForFormat && mGetCanonicalName &&
           mGetMediaCodecInfoType && mIsFeatureRequired && mIsFormatSupported;
  }
};

}  // namespace

static const NdkCodecStore* GetNdkCodecStore() {
  static const NdkCodecStore sStore = [] {
    NdkCodecStore store;
    if (android_get_device_api_level() < 36) {
      return store;
    }
    void* lib = dlopen("libmediandk.so", RTLD_NOW | RTLD_LOCAL);
    if (!lib) {
      return store;
    }
    store.mFindNextDecoderForFormat =
        reinterpret_cast<NdkCodecStore::FindNextDecoderForFormat>(
            dlsym(lib, "AMediaCodecStore_findNextDecoderForFormat"));
    store.mGetCanonicalName = reinterpret_cast<NdkCodecStore::GetCanonicalName>(
        dlsym(lib, "AMediaCodecInfo_getCanonicalName"));
    store.mGetMediaCodecInfoType =
        reinterpret_cast<NdkCodecStore::GetMediaCodecInfoType>(
            dlsym(lib, "AMediaCodecInfo_getMediaCodecInfoType"));
    store.mIsFeatureRequired =
        reinterpret_cast<NdkCodecStore::IsFeatureRequired>(
            dlsym(lib, "AMediaCodecInfo_isFeatureRequired"));
    store.mIsFormatSupported =
        reinterpret_cast<NdkCodecStore::IsFormatSupported>(
            dlsym(lib, "AMediaCodecInfo_isFormatSupported"));
    return store;
  }();
  return sStore.IsValid() ? &sStore : nullptr;
}

// Returns whether aInfo is in MediaCodecList.REGULAR_CODECS, which
// AMediaCodecStore does not limit itself to, or Nothing if it cannot be
// determined.
static Maybe<bool> IsRegularDecoder(const NdkCodecStore& aStore,
                                    const AMediaCodecInfo* aInfo) {
  // The decoder features that MediaCodecInfo.CodecCapabilities.isRegular()
  // checks, other than those AMediaCodecStore already excludes.
  static constexpr const char* kNonDefaultFeatures[] = {
      "secure-playback", "tunneled-playback", "partial-frame",
      "frame-parsing",   "multiple-frames",   "dynamic-timestamp"};
  for (const char* feature : kNonDefaultFeatures) {
    const int32_t required = aStore.mIsFeatureRequired(aInfo, feature);
    if (required < 0) {
      return Nothing();
    }
    if (required) {
      return Some(false);
    }
  }
  return Some(true);
}

// AMediaCodecStore initializes its codec tables on first use without any
// locking, so concurrent calls can corrupt them.
static StaticMutex sEnumerateMutex MOZ_UNANNOTATED;

static Maybe<nsTArray<MediaCodecDecoderInfo>> EnumerateNdk(
    const NdkCodecStore& aStore, const nsCString& aMimeType,
    const VideoInfo& aInfo, int32_t aFramerate,
    const Maybe<int32_t>& aProfile) {
  // List every decoder for the MIME type, whether or not it supports the rest
  // of the format.
  AMediaFormat* mimeFormat = AMediaFormat_new();
  AMediaFormat_setString(mimeFormat, AMEDIAFORMAT_KEY_MIME, aMimeType.get());
  AMediaFormat* format = AMediaFormat_new();
  AMediaFormat_setString(format, AMEDIAFORMAT_KEY_MIME, aMimeType.get());
  AMediaFormat_setInt32(format, AMEDIAFORMAT_KEY_WIDTH, aInfo.mImage.width);
  AMediaFormat_setInt32(format, AMEDIAFORMAT_KEY_HEIGHT, aInfo.mImage.height);
  if (aFramerate > 0) {
    AMediaFormat_setInt32(format, AMEDIAFORMAT_KEY_FRAME_RATE, aFramerate);
  }
  if (aProfile) {
    // AMEDIAFORMAT_KEY_PROFILE needs API level 28, above our minimum.
    AMediaFormat_setInt32(format, "profile", *aProfile);
  }
  auto deleteFormats = MakeScopeExit([&] {
    AMediaFormat_delete(mimeFormat);
    AMediaFormat_delete(format);
  });

  StaticMutexAutoLock lock(sEnumerateMutex);

  nsTArray<MediaCodecDecoderInfo> decoders;
  const AMediaCodecInfo* codecInfo = nullptr;
  while (true) {
    const media_status_t status =
        aStore.mFindNextDecoderForFormat(mimeFormat, &codecInfo);
    if (status == AMEDIA_ERROR_UNSUPPORTED) {
      return Some(std::move(decoders));
    }
    if (status != AMEDIA_OK || !codecInfo) {
      return Nothing();
    }
    const Maybe<bool> regular = IsRegularDecoder(aStore, codecInfo);
    if (!regular) {
      return Nothing();
    }
    if (!*regular) {
      continue;
    }
    const char* name = aStore.mGetCanonicalName(codecInfo);
    const int32_t supported = aStore.mIsFormatSupported(codecInfo, format);
    if (!name || supported < 0) {
      return Nothing();
    }
    MediaCodecDecoderInfo* decoder = decoders.AppendElement();
    decoder->mName = name;
    decoder->mSupportsFormat = supported;
    switch (aStore.mGetMediaCodecInfoType(codecInfo)) {
      case AMediaCodecType_HARDWARE_ACCELERATED:
        decoder->mHardware = true;
        break;
      case AMediaCodecType_SOFTWARE_ONLY:
      case AMediaCodecType_SOFTWARE_WITH_DEVICE_ACCESS:
        break;
      default:
        return Nothing();
    }
  }
}

static Maybe<nsTArray<MediaCodecDecoderInfo>> EnumerateJava(
    const nsCString& aMimeType, const VideoInfo& aInfo, int32_t aFramerate,
    const Maybe<int32_t>& aProfile) {
  jni::ObjectArray::LocalRef entries =
      java::HardwareCodecCapabilityUtils::GetDecodersForFormat(
          aMimeType, aInfo.mImage.width, aInfo.mImage.height, aFramerate,
          aProfile.valueOr(0));
  if (!entries) {
    return Nothing();
  }
  nsTArray<MediaCodecDecoderInfo> decoders;
  for (size_t i = 0; i < entries->Length(); i++) {
    const nsCString entry =
        jni::String::LocalRef(entries->GetElement(i))->ToCString();
    const int32_t sep = entry.FindChar(' ');
    nsresult rv = NS_ERROR_FAILURE;
    const int32_t flags = sep > 0 ? Substring(entry, 0, sep).ToInteger(&rv) : 0;
    if (NS_FAILED(rv) || static_cast<uint32_t>(sep) + 1 >= entry.Length()) {
      return Nothing();
    }
    MediaCodecDecoderInfo* decoder = decoders.AppendElement();
    decoder->mName = Substring(entry, sep + 1);
    decoder->mHardware =
        flags & java::HardwareCodecCapabilityUtils::DECODER_HARDWARE;
    decoder->mSupportsFormat =
        flags & java::HardwareCodecCapabilityUtils::DECODER_SUPPORTS_FORMAT;
  }
  return Some(std::move(decoders));
}

Maybe<nsTArray<MediaCodecDecoderInfo>> EnumerateMediaCodecDecoders(
    const VideoInfo& aInfo, float aFramerate) {
  MOZ_ASSERT(!NS_IsMainThread());
  const nsCString mimeType = TranslateMimeType(aInfo.mMimeType);
  const Maybe<int32_t> profile = GetMediaCodecProfile(aInfo);
  // The NDK only reads an integer frame rate when it checks the level.
  const int32_t framerate =
      aFramerate > 0 ? SaturatingCast<int32_t>(std::ceil(aFramerate)) : 0;
  if (profile == Some(kUnsupportedProfile)) {
    LOG("{} {}x{}@{} has no MediaCodec profile", mimeType.get(),
        aInfo.mImage.width, aInfo.mImage.height, framerate);
    return Some(nsTArray<MediaCodecDecoderInfo>());
  }

  Maybe<nsTArray<MediaCodecDecoderInfo>> decoders;
  const char* source = "none";
  if (const NdkCodecStore* store = GetNdkCodecStore()) {
    decoders = EnumerateNdk(*store, mimeType, aInfo, framerate, profile);
    source = "NDK";
    if (!decoders && jni::IsAvailable()) {
      LOG("{} {}x{}@{} profile {} from NDK: unknown, trying Java",
          mimeType.get(), aInfo.mImage.width, aInfo.mImage.height, framerate,
          profile.valueOr(-1));
    }
  }
  if (!decoders && jni::IsAvailable()) {
    decoders = EnumerateJava(mimeType, aInfo, framerate, profile);
    source = "Java";
  }

  if (!decoders) {
    LOG("{} {}x{}@{} profile {} from {}: unknown", mimeType.get(),
        aInfo.mImage.width, aInfo.mImage.height, framerate, profile.valueOr(-1),
        source);
    return Nothing();
  }
  for (const auto& decoder : *decoders) {
    LOG("{} {}x{}@{} profile {} from {}: {} hw={} supported={}", mimeType.get(),
        aInfo.mImage.width, aInfo.mImage.height, framerate, profile.valueOr(-1),
        source, decoder.mName.get(), decoder.mHardware,
        decoder.mSupportsFormat);
  }
  return decoders;
}

const MediaCodecDecoderInfo* SelectMediaCodecDecoder(
    const nsTArray<MediaCodecDecoderInfo>& aDecoders, bool aPreferHardware,
    bool aAllowFallback) {
  const MediaCodecDecoderInfo* fallback = nullptr;
  for (const auto& decoder : aDecoders) {
    if (!decoder.mSupportsFormat) {
      continue;
    }
    if (decoder.mHardware == aPreferHardware) {
      return &decoder;
    }
    if (aAllowFallback && !fallback) {
      fallback = &decoder;
    }
  }
  return fallback;
}

Maybe<DecodeSupportSet> QueryMediaCodecDecodeSupport(
    const VideoInfo& aInfo, float aFramerate, MediaCodecDecoderChoice aChoice) {
  Maybe<nsTArray<MediaCodecDecoderInfo>> decoders =
      EnumerateMediaCodecDecoders(aInfo, aFramerate);
  if (!decoders) {
    return Nothing();
  }
  DecodeSupportSet support;
  for (const auto& decoder : *decoders) {
    if (decoder.mSupportsFormat) {
      support += decoder.mHardware ? DecodeSupport::HardwareDecode
                                   : DecodeSupport::SoftwareDecode;
    }
    // MediaCodec creates the first decoder listed for the MIME type, whether
    // or not it supports the rest of the format.
    if (aChoice == MediaCodecDecoderChoice::Default) {
      break;
    }
  }
  return Some(support);
}

#undef LOG

}  // namespace mozilla::media
