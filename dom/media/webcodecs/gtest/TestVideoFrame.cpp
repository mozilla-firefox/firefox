/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <iterator>
#include <limits>

#include "2D.h"
#include "GPUVideoImage.h"
#include "ImageContainer.h"
#include "ImagePixelFormat.h"
#include "MockGPUVideoSurfaceManager.h"
#include "Tools.h"
#include "WebCodecsUtils.h"
#include "YUVBufferGenerator.h"
#include "gtest/gtest.h"
#include "js/ArrayBuffer.h"
#include "js/RootingAPI.h"
#include "mozilla/ErrorResult.h"
#include "mozilla/Variant.h"
#include "mozilla/dom/AutoEntryScript.h"
#include "mozilla/dom/BufferSourceBinding.h"
#include "mozilla/dom/Promise.h"
#include "mozilla/dom/RootedDictionary.h"
#include "mozilla/dom/VideoFrame.h"
#include "mozilla/dom/VideoFrameBinding.h"
#include "mozilla/gfx/Point.h"
#include "mozilla/gfx/Rect.h"
#include "xpcpublic.h"

using namespace mozilla;
using namespace mozilla::dom;
using namespace mozilla::gfx;
using namespace mozilla::layers;

constexpr uint8_t kSentinel = 0xDE;
constexpr uint8_t kUVal = 100;
constexpr uint8_t kVVal = 200;
static uint8_t YValue(int32_t aRow, int32_t aCol) {
  return static_cast<uint8_t>((aRow * 16 + aCol) & 0xFF);
}

class DummyTestImage final : public Image {
 public:
  explicit DummyTestImage(Maybe<IntSize> aAddressableSize, IntRect aPictureRect,
                          bool aIsValid = true)
      : Image(ImageFormat::MOZ2D_SURFACE),
        mAddressableSize(aAddressableSize),
        mPictureRect(aPictureRect),
        mIsValid(aIsValid) {}

  IntSize GetSize() const override { return mPictureRect.Size(); }
  IntRect GetPictureRect() const override { return mPictureRect; }
  Maybe<IntSize> GetAddressableSize() const override {
    ++mAddressableSizeQueries;
    return mIsValid ? mAddressableSize : Nothing();
  }
  bool IsValid() const override { return mIsValid; }
  already_AddRefed<SourceSurface> GetAsSourceSurface() override {
    return nullptr;
  }
  uint32_t AddressableSizeQueries() const { return mAddressableSizeQueries; }

 private:
  ~DummyTestImage() override = default;

  const Maybe<IntSize> mAddressableSize;
  const IntRect mPictureRect;
  const bool mIsValid;
  mutable uint32_t mAddressableSizeQueries = 0;
};

static constexpr VideoPixelFormat kSubsampledFormats[] = {
    VideoPixelFormat::I420, VideoPixelFormat::NV12};

static already_AddRefed<Image> GenerateYUVImage(YUVBufferGenerator& aGenerator,
                                                VideoPixelFormat aFormat) {
  if (aFormat == VideoPixelFormat::I420) {
    return aGenerator.GenerateI420Image();
  }
  MOZ_ASSERT(aFormat == VideoPixelFormat::NV12);
  return aGenerator.GenerateNV12Image();
}

static auto CreateTestVideoFrame(Image* aImage, IntRect aVisibleRect,
                                 IntSize aDisplaySize,
                                 Maybe<VideoPixelFormat> aFormat = Nothing()) {
  nsCOMPtr<nsIGlobalObject> global =
      xpc::NativeGlobal(xpc::PrivilegedJunkScope());
  RefPtr<Image> image = aImage;
  return VideoFrame::CreateFromImage(global, image, aFormat, aVisibleRect,
                                     aDisplaySize, Nothing(), 0, {});
}

using AllocationResult = Variant<uint32_t, nsresult>;

static void ExpectAllocationResult(VideoFrame* aFrame,
                                   const AllocationResult& aExpected) {
  AutoJSAPI jsapi;
  ASSERT_TRUE(jsapi.Init(xpc::PrivilegedJunkScope()));
  RootedDictionary<VideoFrameCopyToOptions> options(jsapi.cx());
  ErrorResult rv;
  const uint32_t size = aFrame->AllocationSize(options, rv);
  if (aExpected.is<uint32_t>()) {
    ASSERT_FALSE(rv.Failed());
    EXPECT_EQ(size, aExpected.as<uint32_t>());
  } else {
    EXPECT_EQ(size, 0u);
    ASSERT_TRUE(rv.Failed());
    EXPECT_TRUE(rv.ErrorCodeIs(aExpected.as<nsresult>()));
    rv.SuppressException();
  }
}

// Copies aFrame with the default copyTo() options into aCopy, which is sized to
// the frame's allocation size. It returns void so that it can use gtest's
// fatal assertions.
static void CopyFrame(VideoFrame* aFrame, nsTArray<uint8_t>& aCopy) {
  AutoJSAPI jsapi;
  ASSERT_TRUE(jsapi.Init(xpc::PrivilegedJunkScope()));
  JSContext* cx = jsapi.cx();
  RootedDictionary<VideoFrameCopyToOptions> options(cx);
  ErrorResult rv;
  const uint32_t size = aFrame->AllocationSize(options, rv);
  ASSERT_FALSE(rv.Failed());

  JS::Rooted<JSObject*> arrayBuffer(cx, JS::NewArrayBuffer(cx, size));
  ASSERT_TRUE(arrayBuffer);
  MaybeSharedArrayBufferOrMaybeSharedArrayBufferView destination;
  JS::Rooted<JS::Value> value(cx, JS::ObjectValue(*arrayBuffer));
  ASSERT_TRUE(destination.Init(cx, value));

  RefPtr<Promise> promise = aFrame->CopyTo(destination, options, rv);
  ASSERT_FALSE(rv.Failed());
  ASSERT_TRUE(promise);
  ASSERT_EQ(promise->State(), Promise::PromiseState::Resolved);

  bool isShared = false;
  size_t length = 0;
  uint8_t* data = nullptr;
  JS::GetArrayBufferLengthAndData(arrayBuffer, &length, &isShared, &data);
  ASSERT_TRUE(data);
  aCopy.ReplaceElementsAt(0, aCopy.Length(), data, length);
}

TEST(VideoFrameTest, PreservesCodedSizeWithoutRequery)
{
  constexpr IntSize kCodedSize(5, 6);
  const IntPoint kPictureOrigin(1, 1);
  const IntRect kPictureRect(kPictureOrigin,
                             IntSize(kCodedSize.Width() - kPictureOrigin.X(),
                                     kCodedSize.Height() - kPictureOrigin.Y()));
  auto image = MakeRefPtr<DummyTestImage>(Some(kCodedSize), kPictureRect);
  auto result = CreateTestVideoFrame(image, kPictureRect, kPictureRect.Size());
  ASSERT_TRUE(result.isOk());
  RefPtr<VideoFrame> frame = result.unwrap();
  EXPECT_EQ(frame->NativeCodedSize(), kCodedSize);
  EXPECT_EQ(image->AddressableSizeQueries(), 1u);

  RefPtr clone = MakeRefPtr<VideoFrame>(*frame);
  EXPECT_EQ(clone->NativeCodedSize(), kCodedSize);
  EXPECT_EQ(image->AddressableSizeQueries(), 1u);

  nsCOMPtr<nsIGlobalObject> global =
      xpc::NativeGlobal(xpc::PrivilegedJunkScope());
  UniquePtr<VideoFrame::TransferredData> transferred = clone->Transfer();
  ASSERT_TRUE(transferred);
  RefPtr<VideoFrame> received =
      VideoFrame::FromTransferred(global, transferred.get());
  ASSERT_TRUE(received);
  EXPECT_EQ(received->NativeCodedSize(), kCodedSize);
  EXPECT_EQ(received->NativeVisibleRect(), kPictureRect);
  EXPECT_EQ(image->AddressableSizeQueries(), 1u);
  received->Close();
  frame->Close();
}

TEST(VideoFrameTest, AcceptsPositiveDisplaySizesIndependentOfCodedSize)
{
  constexpr uint32_t kPictureWidth = 4;
  constexpr uint32_t kPictureHeight = 4;
  constexpr uint32_t kChromaWidth = kPictureWidth / 2;
  constexpr uint32_t kChromaHeight = kPictureHeight / 2;
  constexpr uint32_t kExpectedAllocationSize =
      kPictureWidth * kPictureHeight + 2 * kChromaWidth * kChromaHeight;
  const IntRect kPictureRect(0, 0, kPictureWidth, kPictureHeight);
  const IntSize kDisplaySizes[] = {kPictureRect.Size(), IntSize(2, 3),
                                   IntSize(8, 6)};

  for (const VideoPixelFormat format : kSubsampledFormats) {
    YUVBufferGenerator generator;
    ASSERT_TRUE(generator.Init(kPictureRect));
    RefPtr<Image> image = GenerateYUVImage(generator, format);
    ASSERT_TRUE(image);

    for (const IntSize displaySize : kDisplaySizes) {
      auto result =
          CreateTestVideoFrame(image, kPictureRect, displaySize, Some(format));
      ASSERT_TRUE(result.isOk());
      RefPtr<VideoFrame> frame = result.unwrap();
      EXPECT_EQ(frame->NativeDisplaySize(), displaySize);
      ExpectAllocationResult(frame, AsVariant(kExpectedAllocationSize));
      frame->Close();
    }
  }
}

TEST(VideoFrameTest, RejectsUnavailableSize)
{
  constexpr IntSize kDisplaySize(4, 4);
  const IntRect kPictureRect(IntPoint(0, 0), kDisplaySize);
  auto image = MakeRefPtr<DummyTestImage>(Nothing(), kPictureRect);
  EXPECT_TRUE(CreateTestVideoFrame(image, kPictureRect, kDisplaySize).isErr());
}

TEST(VideoFrameTest, RejectsInvalidImage)
{
  constexpr IntSize kSize(4, 4);
  const IntRect kPictureRect(IntPoint(0, 0), kSize);
  auto image = MakeRefPtr<DummyTestImage>(Some(kSize), kPictureRect, false);
  EXPECT_TRUE(CreateTestVideoFrame(image, kPictureRect, kSize).isErr());
}

TEST(VideoFrameTest, RejectsNonPositiveSize)
{
  constexpr IntSize kDisplaySize(4, 4);
  const IntRect kPictureRect(IntPoint(0, 0), kDisplaySize);
  auto empty = MakeRefPtr<DummyTestImage>(Some(IntSize()), kPictureRect);
  EXPECT_TRUE(CreateTestVideoFrame(empty, kPictureRect, kDisplaySize).isErr());

  auto negative =
      MakeRefPtr<DummyTestImage>(Some(IntSize(-1, 4)), kPictureRect);
  EXPECT_TRUE(
      CreateTestVideoFrame(negative, kPictureRect, kDisplaySize).isErr());
}

TEST(VideoFrameTest, RejectsPictureRectOutsideCodedDomain)
{
  constexpr IntSize kSize(4, 4);
  const IntRect kInvalidRect(IntPoint(1, 1), kSize);
  const IntRect kValidRect(IntPoint(0, 0), kSize);
  auto image = MakeRefPtr<DummyTestImage>(Some(kSize), kInvalidRect);
  EXPECT_TRUE(CreateTestVideoFrame(image, kValidRect, kSize).isErr());
}

TEST(VideoFrameTest, RejectsVisibleRectOutsideCodedDomain)
{
  constexpr IntSize kSize(4, 4);
  const IntRect kInvalidRect(IntPoint(1, 1), kSize);
  const IntRect kValidRect(IntPoint(0, 0), kSize);
  auto image = MakeRefPtr<DummyTestImage>(Some(kSize), kValidRect);
  EXPECT_TRUE(CreateTestVideoFrame(image, kInvalidRect, kSize).isErr());
}

TEST(VideoFrameTest, RejectsEmptyDisplaySize)
{
  constexpr IntSize kSize(4, 4);
  const IntRect kPictureRect(IntPoint(0, 0), kSize);
  auto image = MakeRefPtr<DummyTestImage>(Some(kSize), kPictureRect);
  EXPECT_TRUE(CreateTestVideoFrame(image, kPictureRect, IntSize()).isErr());
}

TEST(VideoFrameTest, AcceptsChromaUnalignedNativePictureRect)
{
  const IntRect kPictureRects[] = {IntRect(1, 0, 4, 4), IntRect(0, 1, 4, 4)};

  for (size_t rectIndex = 0; rectIndex < std::size(kPictureRects);
       ++rectIndex) {
    const IntRect pictureRect = kPictureRects[rectIndex];
    const IntSize codedSize(pictureRect.XMost(), pictureRect.YMost());
    for (const VideoPixelFormat format : kSubsampledFormats) {
      SCOPED_TRACE(rectIndex);
      SCOPED_TRACE(static_cast<int>(format));
      YUVBufferGenerator generator;
      ASSERT_TRUE(generator.Init(pictureRect));
      RefPtr<Image> image = GenerateYUVImage(generator, format);
      ASSERT_TRUE(image);

      auto result = CreateTestVideoFrame(image, pictureRect, pictureRect.Size(),
                                         Some(format));
      ASSERT_TRUE(result.isOk());
      RefPtr<VideoFrame> frame = result.unwrap();
      EXPECT_EQ(frame->NativeCodedSize(), codedSize);
      EXPECT_EQ(frame->NativeVisibleRect(), pictureRect);
      ExpectAllocationResult(
          frame, AsVariant(NS_ERROR_INTERNAL_ERRORRESULT_TYPEERROR));
      frame->Close();
    }
  }
}

TEST(VideoFrameTest, AcceptsChromaUnalignedNativeVisibleRect)
{
  const IntRect kVisibleRect(1, 0, 4, 4);
  const IntSize kCodedSize(kVisibleRect.XMost(), kVisibleRect.YMost());
  const IntRect kPictureRect(IntPoint(), kCodedSize);

  for (const VideoPixelFormat format : kSubsampledFormats) {
    YUVBufferGenerator generator;
    ASSERT_TRUE(generator.Init(kPictureRect));
    RefPtr<Image> image = GenerateYUVImage(generator, format);
    ASSERT_TRUE(image);

    auto result = CreateTestVideoFrame(image, kVisibleRect, kVisibleRect.Size(),
                                       Some(format));
    ASSERT_TRUE(result.isOk());
    RefPtr<VideoFrame> frame = result.unwrap();
    EXPECT_EQ(frame->NativeCodedSize(), kCodedSize);
    EXPECT_EQ(frame->NativeVisibleRect(), kVisibleRect);
    ExpectAllocationResult(frame,
                           AsVariant(NS_ERROR_INTERNAL_ERRORRESULT_TYPEERROR));
    frame->Close();
  }
}

TEST(VideoFrameTest, AcceptsChromaAlignedOddPictureExtent)
{
  constexpr int32_t kPictureWidth = 289;
  constexpr int32_t kPictureHeight = 209;
  // Each chroma sample covers 2x2 luma samples, so the last chroma column and
  // row cover only the last luma column and row.
  constexpr uint32_t kChromaWidth = (kPictureWidth + 1) / 2;
  constexpr uint32_t kChromaHeight = (kPictureHeight + 1) / 2;
  constexpr uint32_t kLumaBytes = kPictureWidth * kPictureHeight;
  constexpr uint32_t kChromaBytes = 2 * kChromaWidth * kChromaHeight;
  const IntRect kPictureRect(16, 16, kPictureWidth, kPictureHeight);
  const IntSize kCodedSize(kPictureRect.XMost(), kPictureRect.YMost());
  // Its Cb and Cr differ, so a swapped chroma plane is detectable.
  const auto& kColor = YUVBufferGenerator::kChannelColors[static_cast<size_t>(
      YUVBufferGenerator::ChannelColorIndex::Red)];

  for (const VideoPixelFormat format : kSubsampledFormats) {
    SCOPED_TRACE(static_cast<int>(format));
    YUVBufferGenerator generator;
    ASSERT_TRUE(generator.Init(kPictureRect, kColor));
    RefPtr<Image> image = GenerateYUVImage(generator, format);
    ASSERT_TRUE(image);

    auto result = CreateTestVideoFrame(image, kPictureRect, kPictureRect.Size(),
                                       Some(format));
    ASSERT_TRUE(result.isOk());
    RefPtr<VideoFrame> frame = result.unwrap();
    EXPECT_EQ(frame->NativeCodedSize(), kCodedSize);
    EXPECT_EQ(frame->NativeVisibleRect(), kPictureRect);
    ExpectAllocationResult(frame, AsVariant(kLumaBytes + kChromaBytes));

    nsTArray<uint8_t> copy;
    CopyFrame(frame, copy);
    ASSERT_EQ(copy.Length(), kLumaBytes + kChromaBytes);
    for (uint32_t i = 0; i < kLumaBytes; ++i) {
      ASSERT_EQ(copy[i], kColor.mY) << "luma byte " << i;
    }
    for (uint32_t i = 0; i < kChromaBytes; ++i) {
      // I420 stores the Cb plane then the Cr plane; NV12 interleaves them.
      const bool isCb =
          format == VideoPixelFormat::NV12 ? i % 2 == 0 : i < kChromaBytes / 2;
      ASSERT_EQ(copy[kLumaBytes + i], isCb ? kColor.mCb : kColor.mCr)
          << "chroma byte " << i;
    }
    frame->Close();
  }
}

TEST(VideoFrameTest, AcceptsVisibleRectOutsidePictureRectWithinCodedSize)
{
  const IntSize kCodedSize(8, 8);
  constexpr int32_t kVisibleWidth = 4;
  constexpr int32_t kVisibleHeight = 4;
  constexpr uint32_t kExpectedAllocationSize =
      kVisibleWidth * kVisibleHeight +
      2 * (kVisibleWidth / 2) * (kVisibleHeight / 2);
  const IntSize kVisibleSize(kVisibleWidth, kVisibleHeight);
  const IntRect kCodedRect(IntPoint(), kCodedSize);
  const IntRect kPictureRect(IntPoint(4, 4), kVisibleSize);
  const IntRect kVisibleRect(IntPoint(2, 2), kVisibleSize);

  ASSERT_TRUE(kCodedRect.Contains(kPictureRect));
  ASSERT_TRUE(kCodedRect.Contains(kVisibleRect));
  ASSERT_FALSE(kPictureRect.Contains(kVisibleRect));
  ASSERT_FALSE(kVisibleRect.Contains(kPictureRect));

  for (const VideoPixelFormat format : kSubsampledFormats) {
    SCOPED_TRACE(static_cast<int>(format));
    YUVBufferGenerator generator;
    ASSERT_TRUE(generator.Init(kPictureRect));
    RefPtr<Image> image = GenerateYUVImage(generator, format);
    ASSERT_TRUE(image);
    EXPECT_EQ(image->GetPictureRect(), kPictureRect);

    auto result =
        CreateTestVideoFrame(image, kVisibleRect, kVisibleSize, Some(format));
    ASSERT_TRUE(result.isOk());
    RefPtr<VideoFrame> frame = result.unwrap();
    EXPECT_EQ(frame->NativeCodedSize(), kCodedSize);
    EXPECT_EQ(frame->NativeVisibleRect(), kVisibleRect);
    EXPECT_EQ(frame->NativeDisplaySize(), kVisibleSize);
    ExpectAllocationResult(frame, AsVariant(kExpectedAllocationSize));
    frame->Close();
  }
}

// Create a PlanarYCbCrImage with aligned strides, simulating what a video
// decoder produces. FFmpeg uses avcodec_align_dimensions (typically 32-byte),
// Apple VideoToolbox uses CVPixelBuffer strides (typically 64-byte on Apple
// Silicon). RecyclingPlanarYCbCrImage::CopyData preserves these strides.
static RefPtr<RecyclingPlanarYCbCrImage> CreateAlignedI420Image(
    int32_t aWidth, int32_t aHeight, int32_t aYStride, int32_t aUVStride,
    nsTArray<uint8_t>& aBuf) {
  const int32_t uvWidth = (aWidth + 1) / 2;
  const int32_t uvHeight = (aHeight + 1) / 2;

  const size_t yPlaneSize = aYStride * aHeight;
  const size_t uvPlaneSize = aUVStride * uvHeight;
  aBuf.SetLength(yPlaneSize + 2 * uvPlaneSize);
  memset(aBuf.Elements(), kSentinel, aBuf.Length());

  uint8_t* yData = aBuf.Elements();
  uint8_t* uData = aBuf.Elements() + yPlaneSize;
  uint8_t* vData = aBuf.Elements() + yPlaneSize + uvPlaneSize;

  // Write known Y values via YValue(row, col).
  for (int32_t row = 0; row < aHeight; row++) {
    for (int32_t x = 0; x < aWidth; x++) {
      yData[row * aYStride + x] = YValue(row, x);
    }
  }
  for (int32_t row = 0; row < uvHeight; row++) {
    for (int32_t x = 0; x < uvWidth; x++) {
      uData[row * aUVStride + x] = kUVal;
      vData[row * aUVStride + x] = kVVal;
    }
  }

  PlanarYCbCrData data;
  data.mPictureRect = IntRect(0, 0, aWidth, aHeight);
  data.mYChannel = yData;
  data.mYStride = aYStride;
  data.mYSkip = 0;
  data.mCbChannel = uData;
  data.mCbSkip = 0;
  data.mCrChannel = vData;
  data.mCrSkip = 0;
  data.mCbCrStride = aUVStride;
  data.mChromaSubsampling = ChromaSubsampling::HALF_WIDTH_AND_HEIGHT;
  data.mYUVColorSpace = YUVColorSpace::BT709;

  auto image = MakeRefPtr<RecyclingPlanarYCbCrImage>(new BufferRecycleBin());
  EXPECT_EQ(image->CopyData(data), NS_OK);
  return image;
}

TEST(VideoFrameTest, CopyToI420AlignedStride)
{
  // Simulate a decoder-produced I420 frame with 32-byte-aligned strides
  // (matching FFmpeg's avcodec_align_dimensions). Width 48 with Y
  // bytesPerPixel=1 gives aligned stride 64 (16-byte padding per row).
  const int32_t kWidth = 48;
  const int32_t kHeight = 4;
  const int32_t kUVWidth = (kWidth + 1) / 2;
  const int32_t kYStride = GetAlignedStride<32>(kWidth, 1).value();
  const int32_t kUVStride = GetAlignedStride<32>(kUVWidth, 1).value();

  nsTArray<uint8_t> buf;
  RefPtr<RecyclingPlanarYCbCrImage> image =
      CreateAlignedI420Image(kWidth, kHeight, kYStride, kUVStride, buf);
  ASSERT_NE(image, nullptr);

  AutoJSAPI jsapi;
  MOZ_ALWAYS_TRUE(jsapi.Init(xpc::PrivilegedJunkScope()));
  JSContext* cx = jsapi.cx();
  nsCOMPtr<nsIGlobalObject> global =
      xpc::NativeGlobal(xpc::PrivilegedJunkScope());
  ASSERT_NE(global, nullptr);

  IntSize codedSize(kWidth, kHeight);
  IntRect visibleRect(0, 0, kWidth, kHeight);
  VideoColorSpaceInternal colorSpace(false, VideoMatrixCoefficients::Bt709,
                                     VideoColorPrimaries::Bt709,
                                     VideoTransferCharacteristics::Bt709);

  auto result = VideoFrame::CreateFromImage(
      global.get(), RefPtr<layers::Image>(image), Some(VideoPixelFormat::I420),
      visibleRect, codedSize, Nothing(), int64_t(0), colorSpace);
  ASSERT_TRUE(result.isOk());
  RefPtr<VideoFrame> frame = result.unwrap();

  // Get the required allocation size.
  RootedDictionary<VideoFrameCopyToOptions> options(cx);
  ErrorResult rv;
  uint32_t allocSize = frame->AllocationSize(options, rv);
  ASSERT_FALSE(rv.Failed())
  << "AllocationSize failed";
  ASSERT_GT(allocSize, 0u);

  // Create a JS ArrayBuffer as the copy destination.
  JS::Rooted<JSObject*> arrayBuffer(cx, JS::NewArrayBuffer(cx, allocSize));
  ASSERT_NE(arrayBuffer.get(), nullptr);

  // Wrap in AllowSharedBufferSource via Init from a JS value.
  MaybeSharedArrayBufferOrMaybeSharedArrayBufferView bufferSource;
  JS::Rooted<JS::Value> abVal(cx, JS::ObjectValue(*arrayBuffer));
  ASSERT_TRUE(bufferSource.Init(cx, abVal));

  // Call CopyTo -- the copy is synchronous.
  RefPtr<Promise> promise = frame->CopyTo(bufferSource, options, rv);
  ASSERT_FALSE(rv.Failed())
  << "CopyTo failed";
  ASSERT_NE(promise, nullptr);

  // Read back the destination data.
  bool isShared = false;
  size_t destLen = 0;
  uint8_t* destData = nullptr;
  JS::GetArrayBufferLengthAndData(arrayBuffer, &destLen, &isShared, &destData);
  ASSERT_NE(destData, nullptr);
  ASSERT_GE(destLen, static_cast<size_t>(allocSize));

  // Verify Y plane. CopyTo writes planes with packed (width) stride into the
  // destination. Y plane is at offset 0 with stride = kWidth.
  for (int32_t row = 0; row < kHeight; row++) {
    for (int32_t x = 0; x < kWidth; x++) {
      uint8_t expected = YValue(row, x);
      uint8_t actual = destData[row * kWidth + x];
      EXPECT_EQ(actual, expected)
          << "Y mismatch at row=" << row << " col=" << x;
    }
  }

  // Verify U plane.
  const int32_t uvWidth = (kWidth + 1) / 2;
  const int32_t uvHeight = (kHeight + 1) / 2;
  const uint32_t uOffset = kWidth * kHeight;
  for (int32_t row = 0; row < uvHeight; row++) {
    for (int32_t x = 0; x < uvWidth; x++) {
      uint8_t actual = destData[uOffset + row * uvWidth + x];
      EXPECT_EQ(actual, kUVal) << "U mismatch at row=" << row << " col=" << x;
    }
  }

  // Verify V plane.
  const uint32_t vOffset = uOffset + uvWidth * uvHeight;
  for (int32_t row = 0; row < uvHeight; row++) {
    for (int32_t x = 0; x < uvWidth; x++) {
      uint8_t actual = destData[vOffset + row * uvWidth + x];
      EXPECT_EQ(actual, kVVal) << "V mismatch at row=" << row << " col=" << x;
    }
  }

  frame->Close();
}

TEST(VideoFrameTest, CopyToNV12AlignedStride)
{
  // Simulate a decoder-produced NV12 frame with 32-byte-aligned strides.
  // NV12 UV plane has interleaved U,V pairs (2 bytes per chroma sample),
  // so UV stride = GetAlignedStride<32>(uvWidth, 2).
  const int32_t kWidth = 48;
  const int32_t kHeight = 4;
  const int32_t uvWidth = (kWidth + 1) / 2;
  const int32_t uvHeight = (kHeight + 1) / 2;
  const int32_t kYStride = GetAlignedStride<32>(kWidth, 1).value();
  const int32_t kUVStride = GetAlignedStride<32>(uvWidth, 2).value();

  const size_t yPlaneSize = kYStride * kHeight;
  const size_t uvPlaneSize = kUVStride * uvHeight;
  nsTArray<uint8_t> buf;
  buf.SetLength(yPlaneSize + uvPlaneSize);
  memset(buf.Elements(), kSentinel, buf.Length());

  uint8_t* yData = buf.Elements();
  uint8_t* uvData = buf.Elements() + yPlaneSize;

  for (int32_t row = 0; row < kHeight; row++) {
    for (int32_t x = 0; x < kWidth; x++) {
      yData[row * kYStride + x] = YValue(row, x);
    }
  }
  // NV12: interleaved U,V pairs.
  for (int32_t row = 0; row < uvHeight; row++) {
    for (int32_t x = 0; x < uvWidth; x++) {
      uvData[row * kUVStride + x * 2] = kUVal;
      uvData[row * kUVStride + x * 2 + 1] = kVVal;
    }
  }

  PlanarYCbCrData data;
  data.mPictureRect = IntRect(0, 0, kWidth, kHeight);
  data.mYChannel = yData;
  data.mYStride = kYStride;
  data.mYSkip = 0;
  data.mCbChannel = uvData;
  data.mCbSkip = 1;
  data.mCrChannel = uvData + 1;
  data.mCrSkip = 1;
  data.mCbCrStride = kUVStride;
  data.mChromaSubsampling = ChromaSubsampling::HALF_WIDTH_AND_HEIGHT;
  data.mYUVColorSpace = YUVColorSpace::BT709;

  auto image = MakeRefPtr<NVImage>();
  ASSERT_EQ(image->SetData(data), NS_OK);

  AutoJSAPI jsapi;
  MOZ_ALWAYS_TRUE(jsapi.Init(xpc::PrivilegedJunkScope()));
  JSContext* cx = jsapi.cx();
  nsCOMPtr<nsIGlobalObject> global =
      xpc::NativeGlobal(xpc::PrivilegedJunkScope());
  ASSERT_NE(global, nullptr);

  IntSize codedSize(kWidth, kHeight);
  IntRect visibleRect(0, 0, kWidth, kHeight);
  VideoColorSpaceInternal colorSpace(false, VideoMatrixCoefficients::Bt709,
                                     VideoColorPrimaries::Bt709,
                                     VideoTransferCharacteristics::Bt709);

  auto result = VideoFrame::CreateFromImage(
      global.get(), RefPtr<layers::Image>(image), Some(VideoPixelFormat::NV12),
      visibleRect, codedSize, Nothing(), int64_t(0), colorSpace);
  ASSERT_TRUE(result.isOk());
  RefPtr<VideoFrame> frame = result.unwrap();

  RootedDictionary<VideoFrameCopyToOptions> options(cx);
  ErrorResult rv;
  uint32_t allocSize = frame->AllocationSize(options, rv);
  ASSERT_FALSE(rv.Failed());
  ASSERT_GT(allocSize, 0u);

  JS::Rooted<JSObject*> arrayBuffer(cx, JS::NewArrayBuffer(cx, allocSize));
  ASSERT_NE(arrayBuffer.get(), nullptr);

  MaybeSharedArrayBufferOrMaybeSharedArrayBufferView bufferSource;
  JS::Rooted<JS::Value> abVal(cx, JS::ObjectValue(*arrayBuffer));
  ASSERT_TRUE(bufferSource.Init(cx, abVal));

  RefPtr<Promise> promise = frame->CopyTo(bufferSource, options, rv);
  ASSERT_FALSE(rv.Failed());
  ASSERT_NE(promise, nullptr);

  bool isShared = false;
  size_t destLen = 0;
  uint8_t* destData = nullptr;
  JS::GetArrayBufferLengthAndData(arrayBuffer, &destLen, &isShared, &destData);
  ASSERT_NE(destData, nullptr);

  // Verify Y plane.
  for (int32_t row = 0; row < kHeight; row++) {
    for (int32_t x = 0; x < kWidth; x++) {
      uint8_t expected = YValue(row, x);
      uint8_t actual = destData[row * kWidth + x];
      EXPECT_EQ(actual, expected)
          << "Y mismatch at row=" << row << " col=" << x;
    }
  }

  // Verify UV plane (NV12: interleaved U,V after Y).
  const uint32_t uvOffset = kWidth * kHeight;
  const int32_t destUVStride = uvWidth * 2;
  for (int32_t row = 0; row < uvHeight; row++) {
    for (int32_t x = 0; x < uvWidth; x++) {
      uint8_t actualU = destData[uvOffset + row * destUVStride + x * 2];
      uint8_t actualV = destData[uvOffset + row * destUVStride + x * 2 + 1];
      EXPECT_EQ(actualU, kUVal) << "U mismatch at row=" << row << " col=" << x;
      EXPECT_EQ(actualV, kVVal) << "V mismatch at row=" << row << " col=" << x;
    }
  }

  frame->Close();
}

TEST(VideoFrameTest, CopyToBGRAAlignedStride)
{
  const int32_t kWidth = 5;
  const int32_t kHeight = 8;
  const int32_t kBytesPerPixel = 4;  // BGRA
  const int32_t kPackedStride = kWidth * kBytesPerPixel;
  const int32_t kAlignedStride =
      GetAlignedStride<16>(kWidth, kBytesPerPixel).value();

  // Create a BGRA surface with the aligned stride.
  RefPtr<DataSourceSurface> surface =
      Factory::CreateDataSourceSurfaceWithStride(
          IntSize(kWidth, kHeight), SurfaceFormat::B8G8R8A8, kAlignedStride);
  ASSERT_NE(surface, nullptr);

  {
    DataSourceSurface::ScopedMap map(surface, DataSourceSurface::WRITE);
    ASSERT_TRUE(map.IsMapped());
    ASSERT_EQ(map.GetStride(), kAlignedStride);

    // Fill entire buffer with sentinel so incorrect reads are detectable.
    memset(map.GetData(), kSentinel, map.GetStride() * kHeight);

    // Write known BGRA pixel values: B=row*10, G=col*20, R=128, A=255.
    uint8_t* rowPtr = map.GetData();
    for (int32_t row = 0; row < kHeight; row++) {
      for (int32_t x = 0; x < kWidth; x++) {
        rowPtr[x * kBytesPerPixel + 0] = static_cast<uint8_t>(row * 10);  // B
        rowPtr[x * kBytesPerPixel + 1] = static_cast<uint8_t>(x * 20);    // G
        rowPtr[x * kBytesPerPixel + 2] = 128;                             // R
        rowPtr[x * kBytesPerPixel + 3] = 255;                             // A
      }
      rowPtr += kAlignedStride;
    }
  }

  // Wrap in a SourceSurfaceImage (same path as canvas-backed VideoFrame).
  RefPtr<SourceSurfaceImage> image =
      new SourceSurfaceImage(IntSize(kWidth, kHeight), surface);

  AutoJSAPI jsapi;
  MOZ_ALWAYS_TRUE(jsapi.Init(xpc::PrivilegedJunkScope()));
  JSContext* cx = jsapi.cx();
  nsCOMPtr<nsIGlobalObject> global =
      xpc::NativeGlobal(xpc::PrivilegedJunkScope());
  ASSERT_NE(global, nullptr);

  IntSize codedSize(kWidth, kHeight);
  IntRect visibleRect(0, 0, kWidth, kHeight);
  VideoColorSpaceInternal colorSpace;

  auto result = VideoFrame::CreateFromImage(
      global.get(), RefPtr<layers::Image>(image), Some(VideoPixelFormat::BGRA),
      visibleRect, codedSize, Nothing(), int64_t(0), colorSpace);
  ASSERT_TRUE(result.isOk());
  RefPtr<VideoFrame> frame = result.unwrap();

  RootedDictionary<VideoFrameCopyToOptions> options(cx);
  ErrorResult rv;
  uint32_t allocSize = frame->AllocationSize(options, rv);
  ASSERT_FALSE(rv.Failed())
  << "AllocationSize failed";
  ASSERT_GT(allocSize, 0u);

  JS::Rooted<JSObject*> arrayBuffer(cx, JS::NewArrayBuffer(cx, allocSize));
  ASSERT_NE(arrayBuffer.get(), nullptr);

  MaybeSharedArrayBufferOrMaybeSharedArrayBufferView bufferSource;
  JS::Rooted<JS::Value> abVal(cx, JS::ObjectValue(*arrayBuffer));
  ASSERT_TRUE(bufferSource.Init(cx, abVal));

  RefPtr<Promise> promise = frame->CopyTo(bufferSource, options, rv);
  ASSERT_FALSE(rv.Failed())
  << "CopyTo failed";
  ASSERT_NE(promise, nullptr);

  bool isShared = false;
  size_t destLen = 0;
  uint8_t* destData = nullptr;
  JS::GetArrayBufferLengthAndData(arrayBuffer, &destLen, &isShared, &destData);
  ASSERT_NE(destData, nullptr);

  // CopyTo writes packed rows (stride = kPackedStride) into the destination.
  for (int32_t row = 0; row < kHeight; row++) {
    for (int32_t x = 0; x < kWidth; x++) {
      size_t i = row * kPackedStride + x * kBytesPerPixel;
      uint8_t expectedB = static_cast<uint8_t>(row * 10);
      uint8_t expectedG = static_cast<uint8_t>(x * 20);
      uint8_t expectedR = 128;
      uint8_t expectedA = 255;

      EXPECT_EQ(destData[i + 0], expectedB)
          << "B mismatch at row=" << row << " col=" << x;
      EXPECT_EQ(destData[i + 1], expectedG)
          << "G mismatch at row=" << row << " col=" << x;
      EXPECT_EQ(destData[i + 2], expectedR)
          << "R mismatch at row=" << row << " col=" << x;
      EXPECT_EQ(destData[i + 3], expectedA)
          << "A mismatch at row=" << row << " col=" << x;
    }
  }

  frame->Close();
}

// Keep it in sync with kStrideAlign in FFmpegUtils.h.
constexpr int32_t kDecoderStrideAlignment = 64;

// The largest luma plane of a padded test image, and its chroma plane.
constexpr int32_t kMaxLumaWidth = 48;
constexpr int32_t kMaxLumaHeight = 5;
constexpr int32_t kMaxChromaWidth = (kMaxLumaWidth + 1) / 2;
constexpr int32_t kMaxChromaHeight = (kMaxLumaHeight + 1) / 2;
// Every row of a test image, including an interleaved NV12 chroma row, has
// padding.
static_assert(kMaxLumaWidth < kDecoderStrideAlignment);
static_assert(2 * kMaxChromaWidth < kDecoderStrideAlignment);

// The sample values of a padded test image. Each sample holds its row-major
// index in its plane, so a shifted or truncated copy is detectable. Cb holds
// the index in the low 7 bits and Cr also sets the top bit, so a swapped copy
// is detectable too.
static_assert(kMaxLumaWidth * kMaxLumaHeight <= 0x100);
static_assert(kMaxChromaWidth * kMaxChromaHeight <= 0x80);
static uint8_t LumaAt(int32_t aRow, int32_t aCol) {
  MOZ_ASSERT(aRow < kMaxLumaHeight && aCol < kMaxLumaWidth);
  return static_cast<uint8_t>(aRow * kMaxLumaWidth + aCol);
}
static uint8_t CbAt(int32_t aRow, int32_t aCol) {
  MOZ_ASSERT(aRow < kMaxChromaHeight && aCol < kMaxChromaWidth);
  return static_cast<uint8_t>(aRow * kMaxChromaWidth + aCol);
}
static uint8_t CrAt(int32_t aRow, int32_t aCol) {
  return static_cast<uint8_t>(0x80 | CbAt(aRow, aCol));
}

// Returns an I420 or NV12 image like a decoder's: planes covering the picture's
// end at padded strides, holding LumaAt, CbAt and CrAt.
static RefPtr<Image> CreatePaddedYUVImage(VideoPixelFormat aFormat,
                                          const IntRect& aPictureRect) {
  MOZ_ASSERT(aFormat == VideoPixelFormat::I420 ||
             aFormat == VideoPixelFormat::NV12);
  const bool interleaved = aFormat == VideoPixelFormat::NV12;
  const IntSize lumaSize(aPictureRect.XMost(), aPictureRect.YMost());
  const IntSize chromaSize =
      ChromaSize(lumaSize, ChromaSubsampling::HALF_WIDTH_AND_HEIGHT);
  const int32_t chromaSampleBytes = interleaved ? 2 : 1;
  const int32_t lumaStride =
      GetAlignedStride<kDecoderStrideAlignment>(lumaSize.width, 1).value();
  const int32_t chromaStride = GetAlignedStride<kDecoderStrideAlignment>(
                                   chromaSize.width, chromaSampleBytes)
                                   .value();
  const size_t lumaPlaneBytes = size_t(lumaStride) * lumaSize.height;
  const size_t chromaPlaneBytes = size_t(chromaStride) * chromaSize.height;
  nsTArray<uint8_t> buffer;
  buffer.SetLength(lumaPlaneBytes + chromaPlaneBytes * (interleaved ? 1 : 2));
  memset(buffer.Elements(), kSentinel, buffer.Length());

  uint8_t* luma = buffer.Elements();
  uint8_t* cb = luma + lumaPlaneBytes;
  uint8_t* cr = interleaved ? cb + 1 : cb + chromaPlaneBytes;
  for (int32_t row = 0; row < lumaSize.height; ++row) {
    for (int32_t col = 0; col < lumaSize.width; ++col) {
      luma[row * lumaStride + col] = LumaAt(row, col);
    }
  }
  for (int32_t row = 0; row < chromaSize.height; ++row) {
    for (int32_t col = 0; col < chromaSize.width; ++col) {
      const int32_t offset = row * chromaStride + col * chromaSampleBytes;
      cb[offset] = CbAt(row, col);
      cr[offset] = CrAt(row, col);
    }
  }

  PlanarYCbCrData data;
  data.mPictureRect = aPictureRect;
  data.mYChannel = luma;
  data.mYStride = lumaStride;
  data.mCbChannel = cb;
  data.mCrChannel = cr;
  data.mCbSkip = data.mCrSkip = interleaved ? 1 : 0;
  data.mCbCrStride = chromaStride;
  data.mChromaSubsampling = ChromaSubsampling::HALF_WIDTH_AND_HEIGHT;
  data.mYUVColorSpace = YUVColorSpace::BT709;

  if (interleaved) {
    auto image = MakeRefPtr<NVImage>();
    if (NS_FAILED(image->SetData(data))) {
      return nullptr;
    }
    return image;
  }
  auto image = MakeRefPtr<RecyclingPlanarYCbCrImage>(new BufferRecycleBin());
  if (NS_FAILED(image->CopyData(data))) {
    return nullptr;
  }
  return image;
}

// Returns the tightly packed copy of aRect that copyTo() should produce: the Y
// rows, then the Cb and Cr rows, which NV12 interleaves.
static nsTArray<uint8_t> ExpectedCopy(VideoPixelFormat aFormat,
                                      const IntRect& aRect) {
  MOZ_ASSERT(aRect.X() % 2 == 0 && aRect.Y() % 2 == 0);
  const IntRect chromaRect(
      aRect.TopLeft() / 2,
      ChromaSize(aRect.Size(), ChromaSubsampling::HALF_WIDTH_AND_HEIGHT));
  nsTArray<uint8_t> expected;
  for (int32_t row = aRect.Y(); row < aRect.YMost(); ++row) {
    for (int32_t col = aRect.X(); col < aRect.XMost(); ++col) {
      expected.AppendElement(LumaAt(row, col));
    }
  }
  if (aFormat == VideoPixelFormat::NV12) {
    for (int32_t row = chromaRect.Y(); row < chromaRect.YMost(); ++row) {
      for (int32_t col = chromaRect.X(); col < chromaRect.XMost(); ++col) {
        expected.AppendElement(CbAt(row, col));
        expected.AppendElement(CrAt(row, col));
      }
    }
    return expected;
  }
  for (const auto sampleAt : {CbAt, CrAt}) {
    for (int32_t row = chromaRect.Y(); row < chromaRect.YMost(); ++row) {
      for (int32_t col = chromaRect.X(); col < chromaRect.XMost(); ++col) {
        expected.AppendElement(sampleAt(row, col));
      }
    }
  }
  return expected;
}

TEST(VideoFrameTest, CopiesOddPictureExtentWithPaddedStrides)
{
  // Odd width, odd height, and both, at the coded origin and at an even one.
  const IntRect kPictureRects[] = {
      IntRect(0, 0, 47, 4), IntRect(0, 0, 48, 5), IntRect(0, 0, 47, 5),
      IntRect(2, 2, 5, 3),  IntRect(4, 2, 1, 1),
  };

  for (const IntRect& pictureRect : kPictureRects) {
    for (const VideoPixelFormat format : kSubsampledFormats) {
      SCOPED_TRACE(testing::Message()
                   << "format " << static_cast<int>(format) << ", picture "
                   << pictureRect.X() << "," << pictureRect.Y() << " "
                   << pictureRect.Width() << "x" << pictureRect.Height());
      RefPtr<Image> image = CreatePaddedYUVImage(format, pictureRect);
      ASSERT_TRUE(image);

      auto result = CreateTestVideoFrame(image, pictureRect, pictureRect.Size(),
                                         Some(format));
      ASSERT_TRUE(result.isOk());
      RefPtr<VideoFrame> frame = result.unwrap();
      EXPECT_EQ(frame->NativeCodedSize(),
                IntSize(pictureRect.XMost(), pictureRect.YMost()));

      const nsTArray<uint8_t> expected = ExpectedCopy(format, pictureRect);
      ExpectAllocationResult(frame, AsVariant(uint32_t(expected.Length())));
      nsTArray<uint8_t> copy;
      CopyFrame(frame, copy);
      EXPECT_EQ(copy, expected);
      frame->Close();
    }
  }
}

TEST(VideoFrameTest, ComputesAllocationSizeOfOddExtentsAtInt32Limits)
{
  constexpr int32_t kMax = std::numeric_limits<int32_t>::max();
  // An extent of kMax rounds up to (kMax + 1) / 2 chroma samples, so in I420
  // and NV12 a rect one sample across the other axis needs
  // kMax + 2 * (kMax + 1) / 2 bytes, the largest allocation size there is. Two
  // samples across overflow it.
  constexpr uint32_t kThinRectBytes = std::numeric_limits<uint32_t>::max();
  static_assert(uint64_t(kMax) + 2 * ((uint64_t(kMax) + 1) / 2) ==
                kThinRectBytes);
  const IntSize kCodedSize(kMax, kMax);
  const IntRect kCodedRect(IntPoint(), kCodedSize);
  const struct {
    IntRect mVisibleRect;
    AllocationResult mExpected;
  } kCases[] = {
      {IntRect(0, 0, kMax, 1), AsVariant(kThinRectBytes)},
      {IntRect(0, 0, 1, kMax), AsVariant(kThinRectBytes)},
      {IntRect(0, 0, kMax, 2),
       AsVariant(NS_ERROR_INTERNAL_ERRORRESULT_TYPEERROR)},
      {IntRect(0, 0, 2, kMax),
       AsVariant(NS_ERROR_INTERNAL_ERRORRESULT_TYPEERROR)},
      {IntRect(kMax - 1, kMax - 1, 1, 1), AsVariant(uint32_t(3))},
  };

  for (const VideoPixelFormat format : kSubsampledFormats) {
    auto image = MakeRefPtr<DummyTestImage>(Some(kCodedSize), kCodedRect);
    for (const auto& c : kCases) {
      SCOPED_TRACE(testing::Message()
                   << "format " << static_cast<int>(format) << ", rect "
                   << c.mVisibleRect.X() << "," << c.mVisibleRect.Y() << " "
                   << c.mVisibleRect.Width() << "x" << c.mVisibleRect.Height());
      auto result = CreateTestVideoFrame(image, c.mVisibleRect,
                                         c.mVisibleRect.Size(), Some(format));
      ASSERT_TRUE(result.isOk());
      RefPtr<VideoFrame> frame = result.unwrap();
      ExpectAllocationResult(frame, c.mExpected);
      frame->Close();
    }
  }
}

// RemoteSampleValue gives every sample of a test image's planes a value that
// tells which plane the sample is in and where. It splits the 256 values of a
// byte into blocks, one per Plane value:
// - kSampleValuePlanes is the number of blocks. Plane::A is the last Plane
//   value, so there are four, for Y, U, V and A. RGBA and UV share the values
//   of Y and U.
// - kSampleValuesPerPlane is the size of each block: 256 / 4 = 64, the most
//   that still gives every plane a block of its own within a byte. A plane can
//   hold at most 64 samples, which RemoteSampleValue asserts.
//
// The sample at index i of plane p holds p * 64 + i, so value / 64 is the plane
// and value % 64 the index. For example, in a U plane (p = 1) 4 samples wide,
// the sample at row 1, column 3 has index 1 * 4 + 3 = 7, and holds 64 + 7 = 71.
// A copy that finds 71 where it expected a V sample (128 to 191) read U's row
// 1, column 3 instead.
static constexpr int32_t kSampleValuePlanes =
    static_cast<int32_t>(VideoFrame::Format::Plane::A) + 1;
static constexpr int32_t kSampleValuesPerPlane =
    (std::numeric_limits<uint8_t>::max() + 1) / kSampleValuePlanes;

// A value unique to aPlane and to the sample at (aRow, aCol) of a plane aWidth
// samples wide.
static uint8_t RemoteSampleValue(VideoFrame::Format::Plane aPlane, int32_t aRow,
                                 int32_t aCol, int32_t aWidth) {
  const int32_t index = aRow * aWidth + aCol;
  MOZ_RELEASE_ASSERT(index >= 0 && index < kSampleValuesPerPlane);
  return static_cast<uint8_t>(
      static_cast<int32_t>(aPlane) * kSampleValuesPerPlane + index);
}

// An I420 image whose picture starts at aPicture's origin in its planes, the
// way a remote image reads back.
static RefPtr<RecyclingPlanarYCbCrImage> CreateOffsetI420Image(
    const IntRect& aPicture) {
  using Plane = VideoFrame::Format::Plane;
  const IntSize ySize(aPicture.XMost(), aPicture.YMost());
  const IntSize cbcrSize =
      ChromaSize(ySize, ChromaSubsampling::HALF_WIDTH_AND_HEIGHT);

  nsTArray<uint8_t> y(ySize.width * ySize.height);
  for (int32_t row = 0; row < ySize.height; row++) {
    for (int32_t col = 0; col < ySize.width; col++) {
      y.AppendElement(RemoteSampleValue(Plane::Y, row, col, ySize.width));
    }
  }
  nsTArray<uint8_t> u(cbcrSize.width * cbcrSize.height);
  nsTArray<uint8_t> v(cbcrSize.width * cbcrSize.height);
  for (int32_t row = 0; row < cbcrSize.height; row++) {
    for (int32_t col = 0; col < cbcrSize.width; col++) {
      u.AppendElement(RemoteSampleValue(Plane::U, row, col, cbcrSize.width));
      v.AppendElement(RemoteSampleValue(Plane::V, row, col, cbcrSize.width));
    }
  }

  PlanarYCbCrData data;
  data.mPictureRect = aPicture;
  data.mYChannel = y.Elements();
  data.mYStride = ySize.width;
  data.mCbChannel = u.Elements();
  data.mCrChannel = v.Elements();
  data.mCbCrStride = cbcrSize.width;
  data.mChromaSubsampling = ChromaSubsampling::HALF_WIDTH_AND_HEIGHT;
  data.mYUVColorSpace = YUVColorSpace::BT709;

  auto image = MakeRefPtr<RecyclingPlanarYCbCrImage>(new BufferRecycleBin());
  if (NS_FAILED(image->CopyData(data))) {
    return nullptr;
  }
  EXPECT_EQ(image->GetOrigin(), aPicture.TopLeft());
  return image;
}

TEST(VideoFrameTest, CopyToRemoteI420WithOrigin)
{
  using Plane = VideoFrame::Format::Plane;
  // Different on the two axes, so swapping them in the origin shift shows.
  const IntRect kPicture(4, 2, 4, 4);
  const IntRect kChromaPicture(
      kPicture.TopLeft() / 2,
      ChromaSize(kPicture.Size(), ChromaSubsampling::HALF_WIDTH_AND_HEIGHT));

  RefPtr<RecyclingPlanarYCbCrImage> planes = CreateOffsetI420Image(kPicture);
  ASSERT_TRUE(planes);
  const auto planeSizes = planes->GetData()->GetPlaneSizes();
  ASSERT_TRUE(planeSizes);

  auto manager = MakeRefPtr<MockGPUVideoSurfaceManager>(planes);
  SurfaceDescriptorGPUVideo sd{SurfaceDescriptorRemoteDecoder()};
  auto image = MakeRefPtr<GPUVideoImage>(
      manager, sd, kPicture.Size(), ColorDepth::COLOR_8,
      Some(ChromaSubsampling::HALF_WIDTH_AND_HEIGHT), YUVColorSpace::BT709,
      ColorSpace2::BT709, TransferFunction::BT709, ColorRange::LIMITED);
  const Maybe<VideoPixelFormat> format =
      ImageToPixelFormat(image).andThen(ToVideoPixelFormat);
  ASSERT_EQ(format, Some(VideoPixelFormat::I420));

  auto result = CreateTestVideoFrame(
      image, IntRect(IntPoint(), kPicture.Size()), kPicture.Size(), format);
  ASSERT_TRUE(result.isOk());
  RefPtr<VideoFrame> frame = result.unwrap();

  // Clone before the first copy, so the clone has to share the readback.
  ErrorResult rv;
  RefPtr<VideoFrame> clone = frame->Clone(rv);
  ASSERT_FALSE(rv.Failed());

  nsTArray<uint8_t> expected;
  for (int32_t row = kPicture.Y(); row < kPicture.YMost(); row++) {
    for (int32_t col = kPicture.X(); col < kPicture.XMost(); col++) {
      expected.AppendElement(
          RemoteSampleValue(Plane::Y, row, col, planeSizes->mY.width));
    }
  }
  for (const Plane plane : {Plane::U, Plane::V}) {
    for (int32_t row = kChromaPicture.Y(); row < kChromaPicture.YMost();
         row++) {
      for (int32_t col = kChromaPicture.X(); col < kChromaPicture.XMost();
           col++) {
        expected.AppendElement(
            RemoteSampleValue(plane, row, col, planeSizes->mCbCr.width));
      }
    }
  }

  for (VideoFrame* f : {frame.get(), frame.get(), clone.get()}) {
    ExpectAllocationResult(f, AsVariant(uint32_t(expected.Length())));
    nsTArray<uint8_t> copy;
    CopyFrame(f, copy);
    EXPECT_EQ(copy, expected);
  }

  // Two copies and a clone's copy cost one readback.
  EXPECT_EQ(manager->ReadbackYCbCrCount(), 1u);

  clone->Close();
  frame->Close();
}
