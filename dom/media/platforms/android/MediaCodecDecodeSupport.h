/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_MEDIA_PLATFORMS_ANDROID_MEDIACODECDECODESUPPORT_H_
#define DOM_MEDIA_PLATFORMS_ANDROID_MEDIACODECDECODESUPPORT_H_

#include "MediaCodecsSupport.h"
#include "mozilla/Maybe.h"
#include "nsString.h"
#include "nsTArray.h"

namespace mozilla {

class VideoInfo;

namespace media {

struct MediaCodecDecoderInfo {
  nsCString mName;
  bool mHardware = false;
  bool mSupportsFormat = false;
};

// Lists the MediaCodec decoders for aInfo's MIME type, in the order MediaCodec
// prefers them, and whether each supports aInfo, without creating a decoder.
// Returns Nothing if the platform cannot be queried in this process. May block
// on the media server, so must not be called on the main thread.
Maybe<nsTArray<MediaCodecDecoderInfo>> EnumerateMediaCodecDecoders(
    const VideoInfo& aInfo, float aFramerate);

// Returns the first of aDecoders that supports the format and is hardware
// accelerated if aPreferHardware, or software otherwise. If there is none,
// returns the first that supports the format if aAllowFallback, or nullptr.
const MediaCodecDecoderInfo* SelectMediaCodecDecoder(
    const nsTArray<MediaCodecDecoderInfo>& aDecoders, bool aPreferHardware,
    bool aAllowFallback);

enum class MediaCodecDecoderChoice {
  // MediaCodec creates the first decoder listed for the MIME type.
  Default,
  // The decoder is created by name with SelectMediaCodecDecoder().
  Selected,
};

// Queries the platform for whether a decoder MediaCodec would create for aInfo
// supports it, and whether it is hardware accelerated, without creating a
// decoder. Returns Nothing if the platform cannot be queried in this process.
// May block on the media server, so must not be called on the main thread.
Maybe<DecodeSupportSet> QueryMediaCodecDecodeSupport(
    const VideoInfo& aInfo, float aFramerate, MediaCodecDecoderChoice aChoice);

}  // namespace media
}  // namespace mozilla

#endif  // DOM_MEDIA_PLATFORMS_ANDROID_MEDIACODECDECODESUPPORT_H_
