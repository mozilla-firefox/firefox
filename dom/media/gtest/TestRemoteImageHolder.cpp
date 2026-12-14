/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "GPUVideoImage.h"
#include "ImageContainer.h"
#include "MockGPUVideoSurfaceManager.h"
#include "gtest/gtest.h"
#include "mozilla/RemoteImageHolder.h"
#include "mozilla/gfx/Types.h"
#include "mozilla/ipc/Shmem.h"
#include "mozilla/layers/BufferTexture.h"
#include "mozilla/layers/ImageDataSerializer.h"
#include "mozilla/layers/LayersSurfaces.h"

using namespace mozilla;
using namespace mozilla::gfx;
using namespace mozilla::ipc;
using namespace mozilla::layers;

class TestGPUVideoSurfaceManager final : public MockGPUVideoSurfaceManager {
 public:
  struct ColorMetadata {
    ColorDepth mColorDepth;
    Maybe<ChromaSubsampling> mChromaSubsampling;
    YUVColorSpace mYUVColorSpace;
    ColorSpace2 mColorPrimaries;
    TransferFunction mTransferFunction;
    ColorRange mColorRange;
  };

  already_AddRefed<Image> TransferToImage(
      const SurfaceDescriptorGPUVideo&, const IntSize&,
      const ColorDepth& aColorDepth,
      const Maybe<ChromaSubsampling>& aChromaSubsampling,
      YUVColorSpace aYUVColorSpace, ColorSpace2 aColorPrimaries,
      TransferFunction aTransferFunction, ColorRange aColorRange) override {
    mColorMetadata =
        Some(ColorMetadata{aColorDepth, aChromaSubsampling, aYUVColorSpace,
                           aColorPrimaries, aTransferFunction, aColorRange});
    return nullptr;
  }

  Maybe<ColorMetadata> mColorMetadata;

 private:
  ~TestGPUVideoSurfaceManager() = default;
};

static YCbCrDescriptor MakeInvalidDescriptor() {
  return YCbCrDescriptor(IntRect(0, 0, 4, 4), IntSize(1, 1), 4u, IntSize(1, 1),
                         4u, 8192u, 1u, 9192u, StereoMode::MONO,
                         ColorDepth::COLOR_8, YUVColorSpace::BT601,
                         ColorRange::LIMITED, TransferFunction::BT709,
                         ChromaSubsampling::HALF_WIDTH_AND_HEIGHT, Nothing());
}

static YCbCrDescriptor MakeValidDescriptor() {
  return YCbCrDescriptor(IntRect(0, 0, 4, 4), IntSize(4, 4), 4u, IntSize(2, 2),
                         2u, 0u, 16u, 20u, StereoMode::MONO,
                         ColorDepth::COLOR_8, YUVColorSpace::BT601,
                         ColorRange::LIMITED, TransferFunction::BT709,
                         ChromaSubsampling::HALF_WIDTH_AND_HEIGHT, Nothing());
}

static YCbCrDescriptor MakeHDRMetadataDescriptor(
    const gfx::HDRMetadata& aHDRMetadata) {
  return YCbCrDescriptor(
      IntRect(0, 0, 4, 4), IntSize(4, 4), 4u, IntSize(2, 2), 2u, 0u, 16u, 20u,
      StereoMode::MONO, ColorDepth::COLOR_8, YUVColorSpace::BT2020,
      ColorRange::LIMITED, TransferFunction::PQ,
      ChromaSubsampling::HALF_WIDTH_AND_HEIGHT, Some(aHDRMetadata));
}

static YCbCrDescriptor MakeColorMetadataDescriptor() {
  return YCbCrDescriptor(IntRect(0, 0, 4, 4), IntSize(4, 4), 4u, IntSize(2, 2),
                         2u, 0u, 16u, 20u, StereoMode::MONO,
                         ColorDepth::COLOR_8, YUVColorSpace::BT2020,
                         ColorRange::FULL, TransferFunction::PQ,
                         ChromaSubsampling::HALF_WIDTH_AND_HEIGHT, Nothing());
}

// Valid plane layout but display rect extends beyond ySize.
static YCbCrDescriptor MakeOversizedDisplayDescriptor() {
  return YCbCrDescriptor(IntRect(0, 0, 64, 200), IntSize(64, 2), 64u,
                         IntSize(32, 1), 32u, 0u, 128u, 160u, StereoMode::MONO,
                         ColorDepth::COLOR_8, YUVColorSpace::BT601,
                         ColorRange::LIMITED, TransferFunction::BT709,
                         ChromaSubsampling::HALF_WIDTH_AND_HEIGHT, Nothing());
}

// cbCrSize is smaller than what chromaSubsampling implies.
static YCbCrDescriptor MakeInvalidChromaDimensionsDescriptor() {
  return YCbCrDescriptor(IntRect(0, 0, 64, 2), IntSize(64, 2), 64u,
                         IntSize(64, 1), 64u, 0u, 128u, 192u, StereoMode::MONO,
                         ColorDepth::COLOR_8, YUVColorSpace::BT601,
                         ColorRange::LIMITED, TransferFunction::BT709,
                         ChromaSubsampling::FULL, Nothing());
}

// Padded frame from a real decoder: ySize is taller than the display rect and
// cbCrSize is larger than ySize implies.
static YCbCrDescriptor MakePaddedChromaDescriptor() {
  return YCbCrDescriptor(
      IntRect(0, 0, 1920, 1080), IntSize(1920, 1090), 1920u, IntSize(1024, 546),
      1024u, 0u, 2092800u, 2651904u, StereoMode::MONO, ColorDepth::COLOR_8,
      YUVColorSpace::BT709, ColorRange::LIMITED, TransferFunction::BT709,
      ChromaSubsampling::HALF_WIDTH_AND_HEIGHT, Nothing());
}

TEST(TestRemoteImageHolder, InvalidDescriptorValidation)
{
  auto desc = MakeInvalidDescriptor();

  Maybe<uint32_t> descriptorSize = ImageDataSerializer::ComputeYCbCrBufferSize(
      desc.display(), desc.ySize(), desc.yStride(), desc.cbCrSize(),
      desc.cbCrStride(), desc.yOffset(), desc.cbOffset(), desc.crOffset(),
      desc.colorDepth(), desc.chromaSubsampling());

  ASSERT_TRUE(descriptorSize.isNothing());
}

TEST(TestRemoteImageHolder, ValidDescriptorPassesValidation)
{
  auto desc = MakeValidDescriptor();

  Maybe<uint32_t> descriptorSize = ImageDataSerializer::ComputeYCbCrBufferSize(
      desc.display(), desc.ySize(), desc.yStride(), desc.cbCrSize(),
      desc.cbCrStride(), desc.yOffset(), desc.cbOffset(), desc.crOffset(),
      desc.colorDepth(), desc.chromaSubsampling());

  ASSERT_GT(descriptorSize.extract(), 0u);
}

TEST(TestRemoteImageHolder, RejectsInvalidShmemDescriptor)
{
  auto shmemBuilder = Shmem::Builder(128);
  ASSERT_TRUE(shmemBuilder)
  << "Failed to create Shmem::Builder";

  auto [msg, shmem] = shmemBuilder.Build(1, false, 0);

  ASSERT_TRUE(shmem.IsWritable())
  << "Shmem should be writable";
  ASSERT_EQ(shmem.Size<uint8_t>(), 128u) << "Shmem should be 128 bytes";

  auto invalidDesc = MakeInvalidDescriptor();

  BufferDescriptor bufferDesc(invalidDesc);
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(std::move(sd));

  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();

  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  EXPECT_TRUE(image == nullptr) << "RemoteImageHolder::TransferToImage should "
                                   "return null for invalid descriptors";
}

TEST(TestRemoteImageHolder, AcceptsValidShmemDescriptor)
{
  auto shmemBuilder = Shmem::Builder(128);
  ASSERT_TRUE(shmemBuilder)
  << "Failed to create Shmem::Builder";

  auto [msg, shmem] = shmemBuilder.Build(2, false, 0);

  ASSERT_TRUE(shmem.IsWritable())
  << "Shmem should be writable";
  ASSERT_EQ(shmem.Size<uint8_t>(), 128u) << "Shmem should be 128 bytes";

  auto validDesc = MakeValidDescriptor();

  uint8_t* buffer = shmem.get<uint8_t>();
  memset(buffer, 0, 128);

  BufferDescriptor bufferDesc(validDesc);
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(std::move(sd));

  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();

  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  ASSERT_TRUE(image);
  const PlanarYCbCrImage* planarImage = image->AsPlanarYCbCrImage();
  ASSERT_TRUE(planarImage);
  const PlanarYCbCrData* data = planarImage->GetData();
  ASSERT_TRUE(data);
  // HDR metadata is absent by default.
  EXPECT_EQ(data->mHDRMetadata, Nothing());
  EXPECT_EQ(data->mYUVColorSpace, YUVColorSpace::BT601);
  EXPECT_EQ(data->mColorPrimaries, ColorSpace2::UNKNOWN);
  EXPECT_EQ(data->mTransferFunction, TransferFunction::BT709);
  EXPECT_EQ(data->mColorRange, ColorRange::LIMITED);
}

TEST(TestRemoteImageHolder, PreservesShmemHDRMetadata)
{
  auto shmemBuilder = Shmem::Builder(128);
  ASSERT_TRUE(shmemBuilder);

  auto [msg, shmem] = shmemBuilder.Build(5, false, 0);
  ASSERT_TRUE(shmem.IsWritable());

  gfx::HDRMetadata hdrMetadata;
  hdrMetadata.mContentLightLevel = Some(gfx::ContentLightLevel{1000, 400});
  BufferDescriptor bufferDesc(MakeHDRMetadataDescriptor(hdrMetadata));
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(std::move(sd));
  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();
  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  ASSERT_TRUE(image);
  const PlanarYCbCrImage* planarImage = image->AsPlanarYCbCrImage();
  ASSERT_TRUE(planarImage);
  const PlanarYCbCrData* data = planarImage->GetData();
  ASSERT_TRUE(data);
  EXPECT_EQ(data->mHDRMetadata, Some(hdrMetadata));
}

TEST(TestRemoteImageHolder, PreservesShmemColorMetadata)
{
  auto shmemBuilder = Shmem::Builder(128);
  ASSERT_TRUE(shmemBuilder);

  auto [msg, shmem] = shmemBuilder.Build(6, false, 0);
  ASSERT_TRUE(shmem.IsWritable());

  BufferDescriptor bufferDesc(MakeColorMetadataDescriptor());
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(nullptr, VideoBridgeSource::RddProcess,
                           IntSize(4, 4), ColorDepth::COLOR_8, Nothing(), sd,
                           YUVColorSpace::BT2020, ColorSpace2::BT2020,
                           TransferFunction::PQ, ColorRange::FULL);
  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();
  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  ASSERT_TRUE(image);
  const PlanarYCbCrImage* planarImage = image->AsPlanarYCbCrImage();
  ASSERT_TRUE(planarImage);
  const PlanarYCbCrData* data = planarImage->GetData();
  ASSERT_TRUE(data);
  EXPECT_EQ(data->mYUVColorSpace, YUVColorSpace::BT2020);
  EXPECT_EQ(data->mColorPrimaries, ColorSpace2::BT2020);
  EXPECT_EQ(data->mTransferFunction, TransferFunction::PQ);
  EXPECT_EQ(data->mColorRange, ColorRange::FULL);
}

TEST(TestRemoteImageHolder, ForwardsTextureColorMetadata)
{
  RefPtr<TestGPUVideoSurfaceManager> manager = new TestGPUVideoSurfaceManager();
  SurfaceDescriptorGPUVideo gpuDescriptor{SurfaceDescriptorRemoteDecoder()};
  SurfaceDescriptor sd(gpuDescriptor);

  RemoteImageHolder holder(manager, VideoBridgeSource::RddProcess,
                           IntSize(4, 4), ColorDepth::COLOR_10,
                           Some(ChromaSubsampling::HALF_WIDTH), sd,
                           YUVColorSpace::BT2020, ColorSpace2::BT2020,
                           TransferFunction::PQ, ColorRange::FULL);
  RefPtr<layers::Image> image = holder.TransferToImage();

  EXPECT_FALSE(image);
  ASSERT_TRUE(manager->mColorMetadata);
  const auto& metadata = manager->mColorMetadata.ref();
  EXPECT_EQ(metadata.mColorDepth, ColorDepth::COLOR_10);
  EXPECT_EQ(metadata.mChromaSubsampling, Some(ChromaSubsampling::HALF_WIDTH));
  EXPECT_EQ(metadata.mYUVColorSpace, YUVColorSpace::BT2020);
  EXPECT_EQ(metadata.mColorPrimaries, ColorSpace2::BT2020);
  EXPECT_EQ(metadata.mTransferFunction, TransferFunction::PQ);
  EXPECT_EQ(metadata.mColorRange, ColorRange::FULL);
}

TEST(TestRemoteImageHolder, ForwardsTextureWithoutSubsampling)
{
  RefPtr<TestGPUVideoSurfaceManager> manager = new TestGPUVideoSurfaceManager();
  SurfaceDescriptorGPUVideo gpuDescriptor{SurfaceDescriptorRemoteDecoder()};
  SurfaceDescriptor sd(gpuDescriptor);

  RemoteImageHolder holder(manager, VideoBridgeSource::RddProcess,
                           IntSize(4, 4), ColorDepth::COLOR_8, Nothing(), sd,
                           YUVColorSpace::BT709, ColorSpace2::BT709,
                           TransferFunction::BT709, ColorRange::LIMITED);
  RefPtr<layers::Image> image = holder.TransferToImage();

  EXPECT_FALSE(image);
  ASSERT_TRUE(manager->mColorMetadata);
  EXPECT_EQ(manager->mColorMetadata->mChromaSubsampling, Nothing());
}

TEST(TestRemoteImageHolder, RejectsOversizedDisplayRect)
{
  auto desc = MakeOversizedDisplayDescriptor();

  // ComputeYCbCrBufferSize itself rejects the oversized display rect, so size
  // a Shmem big enough to hold the planes from the descriptor's offsets.
  uint32_t descriptorSize =
      desc.crOffset() + desc.cbCrStride() * desc.cbCrSize().height;

  auto shmemBuilder = Shmem::Builder(descriptorSize);
  ASSERT_TRUE(shmemBuilder)
  << "Failed to create Shmem::Builder";

  auto [msg, shmem] = shmemBuilder.Build(3, false, 0);

  ASSERT_TRUE(shmem.IsWritable())
  << "Shmem should be writable";
  ASSERT_GE(shmem.Size<uint8_t>(), descriptorSize)
      << "Shmem should fit descriptor";

  memset(shmem.get<uint8_t>(), 0, descriptorSize);

  BufferDescriptor bufferDesc(desc);
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(std::move(sd));

  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();

  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  EXPECT_TRUE(image == nullptr)
      << "TransferToImage should reject descriptor whose display rect exceeds "
         "plane dimensions";
}

TEST(TestRemoteImageHolder, RejectsInvalidChromaDimensions)
{
  auto desc = MakeInvalidChromaDimensionsDescriptor();

  // ComputeYCbCrBufferSize itself rejects mismatched chroma dimensions, so
  // size a Shmem big enough to hold the planes from the descriptor's offsets.
  uint32_t descriptorSize =
      desc.crOffset() + desc.cbCrStride() * desc.cbCrSize().height;

  auto shmemBuilder = Shmem::Builder(descriptorSize);
  ASSERT_TRUE(shmemBuilder)
  << "Failed to create Shmem::Builder";

  auto [msg, shmem] = shmemBuilder.Build(4, false, 0);

  ASSERT_TRUE(shmem.IsWritable())
  << "Shmem should be writable";
  ASSERT_GE(shmem.Size<uint8_t>(), descriptorSize)
      << "Shmem should fit descriptor";

  memset(shmem.get<uint8_t>(), 0, descriptorSize);

  BufferDescriptor bufferDesc(desc);
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(std::move(sd));

  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();

  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  EXPECT_TRUE(image == nullptr)
      << "TransferToImage should reject descriptor with inconsistent chroma "
         "dimensions";
}

TEST(TestRemoteImageHolder, AcceptsPaddedChromaPlanes)
{
  auto desc = MakePaddedChromaDescriptor();

  uint32_t descriptorSize =
      desc.crOffset() + desc.cbCrStride() * desc.cbCrSize().height;

  auto shmemBuilder = Shmem::Builder(descriptorSize);
  ASSERT_TRUE(shmemBuilder);

  auto [msg, shmem] = shmemBuilder.Build(7, false, 0);
  ASSERT_TRUE(shmem.IsWritable());
  ASSERT_GE(shmem.Size<uint8_t>(), descriptorSize);

  memset(shmem.get<uint8_t>(), 0, descriptorSize);

  BufferDescriptor bufferDesc(desc);
  MemoryOrShmem memOrShmem(shmem);
  SurfaceDescriptorBuffer sdBuffer(bufferDesc, memOrShmem);
  SurfaceDescriptor sd(sdBuffer);

  RemoteImageHolder holder(std::move(sd));
  RefPtr<BufferRecycleBin> recycleBin = new BufferRecycleBin();
  RefPtr<layers::Image> image = holder.TransferToImage(recycleBin);

  EXPECT_TRUE(image);
}
