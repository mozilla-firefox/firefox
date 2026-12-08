/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef MOZILLA_FAKE_VIDEO_CAPTURE_FACTORY_H_
#define MOZILLA_FAKE_VIDEO_CAPTURE_FACTORY_H_

#include <memory>

#include "video_engine/video_capture_factory.h"

namespace mozilla {
/**
 * The fake camera counterpart of VideoCaptureFactory. Stateless. The camera
 * VideoEngine chooses between the two.
 */
class FakeVideoCaptureFactory {
 public:
  static std::shared_ptr<webrtc::VideoCaptureModule::DeviceInfo>
  CreateDeviceInfo();

  static VideoCaptureFactory::CreateVideoCaptureResult CreateVideoCapture();
};
}  // namespace mozilla

#endif  // MOZILLA_FAKE_VIDEO_CAPTURE_FACTORY_H_
