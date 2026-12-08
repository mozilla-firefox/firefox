/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "fake_video_capture_factory.h"

#include "fake_video_capture/device_info_empty.h"
#include "fake_video_capture/device_info_fake.h"
#include "fake_video_capture/video_capture_fake.h"
#include "mozilla/StaticPrefs_media.h"
#include "nsThreadUtils.h"

namespace mozilla {

std::shared_ptr<webrtc::VideoCaptureModule::DeviceInfo>
FakeVideoCaptureFactory::CreateDeviceInfo() {
  if (StaticPrefs::media_getusermedia_camera_fake_no_capabilities()) {
    return std::make_shared<webrtc::videocapturemodule::DeviceInfoEmpty>();
  }
  return std::make_shared<webrtc::videocapturemodule::DeviceInfoFake>();
}

VideoCaptureFactory::CreateVideoCaptureResult
FakeVideoCaptureFactory::CreateVideoCapture() {
  nsCOMPtr<nsISerialEventTarget> target;
  NS_CreateBackgroundTaskQueue("VideoCaptureFake::mTarget",
                               getter_AddRefs(target));
  return {.mCapturer =
              webrtc::videocapturemodule::VideoCaptureFake::Create(target)};
}

}  // namespace mozilla
