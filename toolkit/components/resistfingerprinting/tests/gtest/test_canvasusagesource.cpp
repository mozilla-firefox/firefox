/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#include "gtest/gtest.h"
#include "mozilla/dom/CanvasRenderingContextHelper.h"
#include "nsRFPService.h"

using namespace mozilla;
using dom::CanvasContextType;

static CanvasUsageSource SourceOf(bool aIsOffscreen, CanvasContextType aType,
                                  CanvasExtractionAPI aApi) {
  return CanvasUsage::CreateUsage(aIsOffscreen, aType, aApi, CSSIntSize(1, 1),
                                  nullptr)
      .mUsageSource;
}

static void ExpectByContextType(CanvasExtractionAPI aApi, CanvasUsageSource a2D,
                                CanvasUsageSource aWebGL,
                                CanvasUsageSource aWebGPU,
                                CanvasUsageSource aImageBitmap) {
  for (bool offscreen : {false, true}) {
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::Canvas2D, aApi), a2D);
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::OffscreenCanvas2D, aApi),
              a2D);
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::WebGL1, aApi), aWebGL);
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::WebGL2, aApi), aWebGL);
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::WebGPU, aApi), aWebGPU);
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::ImageBitmap, aApi),
              aImageBitmap);
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::NoContext, aApi),
              CanvasUsageSource::Impossible);
  }
}

TEST(ResistFingerprinting, CanvasUsageSourceVideoFrame)
{
  ExpectByContextType(CanvasExtractionAPI::VideoFrameFromCanvas,
                      AnyThread_AnyCanvas_2D_VideoFrame,
                      AnyThread_AnyCanvas_WebGL_VideoFrame,
                      AnyThread_AnyCanvas_WebGPU_VideoFrame,
                      AnyThread_AnyCanvas_ImageBitmap_VideoFrame);
}

TEST(ResistFingerprinting, CanvasUsageSourceWebGPUCopyExternalImage)
{
  ExpectByContextType(CanvasExtractionAPI::WebGPUCopyExternalImage,
                      AnyThread_AnyCanvas_2D_WebGPUCopyExternalImage,
                      AnyThread_AnyCanvas_WebGL_WebGPUCopyExternalImage,
                      AnyThread_AnyCanvas_WebGPU_WebGPUCopyExternalImage,
                      AnyThread_AnyCanvas_ImageBitmap_WebGPUCopyExternalImage);
}

TEST(ResistFingerprinting, CanvasUsageSourceGetBufferSubData)
{
  for (bool offscreen : {false, true}) {
    EXPECT_EQ(SourceOf(offscreen, CanvasContextType::WebGL2,
                       CanvasExtractionAPI::GetBufferSubData),
              AnyThread_AnyCanvas_WebGL2_getBufferSubData);
    for (auto type : {CanvasContextType::Canvas2D, CanvasContextType::WebGL1,
                      CanvasContextType::WebGPU}) {
      EXPECT_EQ(
          SourceOf(offscreen, type, CanvasExtractionAPI::GetBufferSubData),
          CanvasUsageSource::Impossible);
    }
  }
}
