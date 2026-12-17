/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef WebrtcMediaDataDecoderCodec_h_
#define WebrtcMediaDataDecoderCodec_h_

#include <optional>

#include "MediaConduitInterface.h"
#include "MediaInfo.h"
#include "MediaResult.h"
#include "PlatformDecoderModule.h"
#include "VideoConduit.h"
#include "WebrtcImageBuffer.h"
#include "common_video/include/video_frame_buffer.h"
#include "modules/video_coding/include/video_codec_interface.h"
#include "rtc_base/numerics/sequence_number_unwrapper.h"

namespace webrtc {
class DecodedImageCallback;
}
namespace mozilla {
namespace layers {
class Image;
class ImageContainer;
}  // namespace layers

class PDMFactory;
class SharedThreadPool;
class TaskQueue;

class WebrtcMediaDataDecoder : public WebrtcVideoDecoder {
 public:
  // Query whether the codec is supported for decoding in SW and/or HW. Waits
  // for the remote process which would handle the codec to report accurate
  // support before resolving. Used by MediaCapabilities. Must be called off
  // the main thread.
  static RefPtr<PlatformDecoderModule::SupportsDecoderPromise> Supports(
      webrtc::VideoCodecType aCodecType, SupportDecoderParams aParams);

  static bool IsCodecEnabled(webrtc::VideoCodecType aCodecType);

  WebrtcMediaDataDecoder(nsACString& aCodecMimeType, TrackingId aTrackingId);
  ~WebrtcMediaDataDecoder();

  bool Configure(const webrtc::VideoDecoder::Settings& settings) override;

  int32_t Decode(const webrtc::EncodedImage& inputImage, bool missingFrames,
                 int64_t renderTimeMs = -1) override;

  int32_t RegisterDecodeCompleteCallback(
      webrtc::DecodedImageCallback* callback) override;

  int32_t Release() override;

 private:
  void QueueFrame(MediaRawData* aFrame);
  bool OnTaskQueue() const;
  int32_t CreateDecoder();
  // Parse the QP from an encoded frame for the qpSum stat.
  std::optional<uint8_t> ExtractQp(const webrtc::EncodedImage& aImage);
  static CreateDecoderParams::OptionSet WebrtcDecoderOptions();

  const RefPtr<SharedThreadPool> mThreadPool;
  const RefPtr<TaskQueue> mTaskQueue;
  const RefPtr<layers::ImageContainer> mImageContainer;
  const RefPtr<PDMFactory> mFactory;
  RefPtr<MediaDataDecoder> mDecoder;
  webrtc::DecodedImageCallback* mCallback = nullptr;
  VideoInfo mInfo;
  TrackInfo::TrackType mTrackType;
  bool mNeedKeyframe = true;
  // Unwraps the 32-bit RTP timestamps so that the timestamps we give the
  // decoder keep increasing across a wrap.
  webrtc::RtpTimestampUnwrapper mRtpTimestampUnwrapper;
  MozPromiseRequestHolder<MediaDataDecoder::DecodePromise> mDecodeRequest;

  MediaResult mError = NS_OK;
  MediaDataDecoder::DecodedData mResults;
  const nsCString mCodecType;
  bool mDisabledHardwareAcceleration = false;
  const TrackingId mTrackingId;
};

}  // namespace mozilla

#endif  // WebrtcMediaDataDecoderCodec_h_
