/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "SHMBufSurface.h"

#include <libdrm/drm_fourcc.h>
#include <string.h>

#include "GLContextEGL.h"
#include "GLUploadHelpers.h"
#include "ScopedGLHelpers.h"
#include "gfxPlatform.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/gfx/Tools.h"
#include "mozilla/ipc/FileDescriptor.h"
#include "mozilla/layers/ImageDataSerializer.h"
#include "mozilla/layers/PNativeLayerRemoteChild.h"
#include "mozilla/widget/BufferSurface.h"
#include "mozilla/widget/DMABufSurface.h"
#include "nsRegion.h"
#ifdef MOZ_WAYLAND
#  include "nsWaylandDisplay.h"
#endif

using namespace mozilla;
using namespace mozilla::wr;
using namespace mozilla::gfx;
using namespace mozilla::layers;
using namespace mozilla::widget;

#undef LOGDMABUF
#undef LOGDMABUFS
#ifdef MOZ_LOGGING
#  include "mozilla/Logging.h"

extern mozilla::LazyLogModule gDmabufLog;
#  define LOGDMABUF(str, ...)                     \
    MOZ_LOG(gDmabufLog, mozilla::LogLevel::Debug, \
            ("%s: " str, GetDebugTag().get(), ##__VA_ARGS__))
#  define LOGDMABUFS(str, ...) \
    MOZ_LOG(gDmabufLog, mozilla::LogLevel::Debug, (str, ##__VA_ARGS__))
#else
#  define LOGDMABUF(str, ...)
#  define LOGDMABUFS(str, ...)
#endif /* MOZ_LOGGING */

void* SHMBufSurface::GetImageData() {
  // backed by external data
  if (mBuffer) {
    return mBuffer;
  }
#ifdef MOZ_WAYLAND
  if (!mShm) {
    mShm = mShmHandle.Map();
    if (!mShm) {
      NS_WARNING("SHMBufSurface: Failed to map Shm!");
      return nullptr;
    }
  }
  return mShm.Address();
#else
  return nullptr;
#endif
}

SHMBufSurface::SHMBufSurface() {
  LOGDMABUF("SHMBufSurface::SHMBufSurface()");
  // SHM surfaces can't be recycled
  DisableRecycle();
}

SHMBufSurface::~SHMBufSurface() {
  LOGDMABUF("SHMBufSurface::~SHMBufSurface()");
  ReleaseTextures();
}

bool SHMBufSurface::Serialize(SurfaceDescriptorSHMSurface& aOutDescriptor) {
#ifdef MOZ_WAYLAND
  mozilla::ipc::MutableSharedMemoryHandle handle = CloneShmHandle();
  if (!handle) {
    return false;
  }

  RGBDescriptor rgbDesc(GetSize(0), GetFormat(), mColorPrimaries,
                        mTransferFunction);

  Maybe<ipc::FileDescriptor> refCount;
  if (GetGlobalRefCountFd()) {
    refCount = Some(ipc::FileDescriptor(GlobalRefCountExport()));
  }

  aOutDescriptor = SurfaceDescriptorSHMSurface(rgbDesc, std::move(handle),
                                               std::move(refCount));
  return true;
#else
  return false;
#endif
}

bool SHMBufSurface::CreateTexture(mozilla::gl::GLContext* aGLContext,
                                  int aPlane) {
  MOZ_DIAGNOSTIC_ASSERT(aGLContext);
  MOZ_DIAGNOSTIC_ASSERT(aPlane >= 0 && aPlane < GetTextureCount());
  MOZ_DIAGNOSTIC_ASSERT(!mGL || mGL == aGLContext);

  if (mTexture[aPlane] && !mTextureIsDirty) {
    return true;
  }

  LOGDMABUF("SHMBufSurface::CreateTexture() plane %d dirty %d", aPlane,
            mTextureIsDirty);

  if (!GetImageData()) {
    LOGDMABUF("  missing surface data!");
    return false;
  }

  if (!aGLContext->MakeCurrent()) {
    LOGDMABUF("  failed to make GL context current");
    return false;
  }

  mGL = aGLContext;
  auto releaseTextures = MakeScopeExit([&] { ReleaseTextures(); });

  const bool needInit = !mTexture[aPlane];
  if (needInit) {
    mGL->fGenTextures(1, &mTexture[aPlane]);
  }
  if (!UploadTexture(aPlane, needInit)) {
    LOGDMABUF("  failed to upload plane %d data to texture!", aPlane);
    return false;
  }
  if (needInit) {
    SetTextureFilters(mGL, mTexture[aPlane]);
  }

  releaseTextures.release();
  return true;
}

RefPtr<SHMBufSurface> SHMBufSurface::Create(
    uint8_t* aBuffer, const mozilla::layers::BufferDescriptor& aDescriptor) {
  RefPtr<SHMBufSurface> surface;
  if (aDescriptor.type() == layers::BufferDescriptor::TYCbCrDescriptor) {
    surface = SHMBufSurfaceYUV::Create(aBuffer, aDescriptor);
  } else {
    surface = SHMBufSurfaceRGBA::Create(aBuffer, aDescriptor);
  }
  return surface;
}

/* static */
RefPtr<SHMBufSurfaceRGBA> SHMBufSurfaceRGBA::Create(const IntSize& aSize,
                                                    int32_t aFOURCCFormat) {
  RefPtr<SHMBufSurfaceRGBA> surface = new SHMBufSurfaceRGBA();
  if (!surface->CreateImpl(aSize, aFOURCCFormat)) {
    LOGDMABUFS("SHMBufSurfaceRGBA::Create() failed size [%d x %d] format %x",
               aSize.width, aSize.height, aFOURCCFormat);
    return nullptr;
  }
  LOGDMABUFS("SHMBufSurfaceRGBA::Create() [%p] [%d x %d] format %x",
             (void*)surface, aSize.width, aSize.height, aFOURCCFormat);
  return surface;
}

/* static */
RefPtr<SHMBufSurfaceRGBA> SHMBufSurfaceRGBA::Create(
    uint8_t* aBuffer, const mozilla::layers::BufferDescriptor& aDescriptor) {
  RefPtr<SHMBufSurfaceRGBA> surface = new SHMBufSurfaceRGBA();
  if (!surface->CreateImpl(aBuffer, aDescriptor)) {
    LOGDMABUFS("SHMBufSurfaceRGBA::Create() failed size [%d x %d] format %x",
               surface->GetWidth(), surface->GetHeight(),
               surface->mFOURCCFormat);
    return nullptr;
  }
  LOGDMABUFS("SHMBufSurfaceRGBA::Create() [%p] [%d x %d] format %x",
             (void*)surface, surface->GetWidth(), surface->GetHeight(),
             surface->mFOURCCFormat);
  return surface;
}

#ifdef MOZ_WAYLAND
/* static */
RefPtr<SHMBufSurfaceRGBA> SHMBufSurfaceRGBA::Create(
    layers::SurfaceDescriptorSHMSurface&& aDesc) {
  RefPtr<SHMBufSurfaceRGBA> surface = new SHMBufSurfaceRGBA();
  if (!surface->CreateImpl(std::move(aDesc.handle()), aDesc.desc())) {
    LOGDMABUFS("SHMBufSurfaceRGBA::Create() failed to adopt shm handle");
    return nullptr;
  }
  if (aDesc.refCount()) {
    surface->GlobalRefCountImport(
        aDesc.refCount()->ClonePlatformHandle().release());
  }
  LOGDMABUFS("SHMBufSurfaceRGBA::Create() [%p] adopted shm handle [%d x %d]",
             (void*)surface, surface->GetWidth(), surface->GetHeight());
  return surface;
}
#endif

SHMBufSurfaceRGBA::SHMBufSurfaceRGBA() {
  LOGDMABUF("SHMBufSurfaceRGBA::SHMBufSurfaceRGBA()");
  mBufferPlaneCount = 1;
}

bool SHMBufSurfaceRGBA::CreateImpl(const IntSize& aSize,
                                   int32_t aFOURCCFormat) {
  mWidth[0] = aSize.width;
  mHeight[0] = aSize.height;
  mFOURCCFormat = aFOURCCFormat;
  CheckedInt<int> stride = GetWidth() * GetFormatBPP();
  if (!stride.isValid()) {
    return false;
  }
  mStrides[0] = stride.value();

  CheckedInt<int> size = GetStride() * GetHeight();
  if (!size.isValid()) {
    return false;
  }

  mShmHandle = ipc::shared_memory::Create(size.value());
  if (!mShmHandle) {
    NS_WARNING("SHMBufSurfaceRGBA: Unable to allocate shared memory!");
    return false;
  }

  LOGDMABUF("SHMBufSurfaceRGBA::Create() size [%d x %d] format %x", GetWidth(),
            GetHeight(), mFOURCCFormat);
  return true;
}

bool SHMBufSurfaceRGBA::CreateImpl(
    uint8_t* aBuffer, const layers::BufferDescriptor& aDescriptor) {
  LOGDMABUF("SHMBufSurfaceRGBA::CreateImpl() buffer [%p]", aBuffer);
  const layers::RGBDescriptor& rgb = aDescriptor.get_RGBDescriptor();

  mBuffer = aBuffer;
  mColorPrimaries = rgb.colorSpace();
  mTransferFunction = rgb.transferFunction();
  mWidth[0] = rgb.size().width;
  mHeight[0] = rgb.size().height;
  mStrides[0] = 0;
  mOffsets[0] = 0;
  SetFormat(rgb.format());
  CheckedInt<int> stride = GetWidth() * GetFormatBPP();
  if (!stride.isValid()) {
    return false;
  }
  mStrides[0] = stride.value();

  return true;
}

bool SHMBufSurfaceRGBA::CreateImpl(ipc::MutableSharedMemoryHandle&& aHandle,
                                   const layers::RGBDescriptor& aDescriptor) {
  LOGDMABUF("SHMBufSurfaceRGBA::CreateImpl() shm handle");

  mShmHandle = std::move(aHandle);
  mColorPrimaries = aDescriptor.colorSpace();
  mTransferFunction = aDescriptor.transferFunction();
  mWidth[0] = aDescriptor.size().width;
  mHeight[0] = aDescriptor.size().height;
  SetFormat(aDescriptor.format());
  mStrides[0] = GetWidth() * GetFormatBPP();

  return true;
}

uint8_t* SHMBufSurfaceRGBA::MapPlane(uint8_t aPlane, int32_t& aStride,
                                     gfx::IntSize& aSize) {
  // We expect SW decoded RGBA plane
  if (GetTextureCount() != 1 || aPlane != 0) {
    return nullptr;
  }
  aStride = mStrides[0];
  aSize = GetSize();
  return mBuffer;
}

already_AddRefed<DMABufSurface> SHMBufSurfaceRGBA::UploadToDMABufSurface(
    mozilla::gl::GLContext* aGLContext) {
  if (!CreateTextures(aGLContext)) {
    LOGDMABUF("SHMBufSurfaceRGBA::UploadToDMABufSurface() no texture!");
    return nullptr;
  }
  RefPtr surface = DMABufSurfaceRGBA::CreateDMABufSurface(
      aGLContext, GetTexture(), GetSize(), GetFOURCCFormat());
  if (!surface) {
    LOGDMABUF("SHMBufSurfaceRGBA::UploadToDMABufSurface() failed!");
    return nullptr;
  }
  LOGDMABUF("SHMBufSurfaceRGBA::UploadToDMABufSurface() buffer [%p]",
            GetImageData());
  surface->SetColorPrimaries(mColorPrimaries);
  surface->SetTransferFunction(mTransferFunction);
  surface->SetColorRange(mColorRange);
  surface->DisableRecycle();
  return surface.forget();
}

bool SHMBufSurfaceRGBA::UploadTexture(int aPlane, bool aNeedInit) {
  MOZ_DIAGNOSTIC_ASSERT(!aPlane, "SHM RGBA surface has one plane only!");

  LOGDMABUF("SHMBufSurfaceRGBA::UploadTexture()");
  if (GetFormat() != SurfaceFormat::B8G8R8A8 &&
      GetFormat() != SurfaceFormat::B8G8R8X8) {
    LOGDMABUF(
        "  failed, only SurfaceFormat::B8G8R8A8/X8 formats are supported");
    return false;
  }

  unsigned char* data = static_cast<unsigned char*>(GetImageData());
  if (!data) {
    return false;
  }

  const IntSize size = GetSize();
  const int32_t rowLength = mStrides[0] / GetFormatBPP();

  // SHM surface is backed by a single plane so we upload it as a whole.
  const gl::ScopedBindTextureUnit boundTU(mGL, LOCAL_GL_TEXTURE0);
  const gl::ScopedBindTexture boundTex(mGL, mTexture[0]);
  const gl::ResetUnpackState unpack(mGL);
  mGL->fPixelStorei(LOCAL_GL_UNPACK_ROW_LENGTH, rowLength);
  // GLES can't use RGB conversion but supports LOCAL_GL_BGRA.
  int internalFormat = mGL->IsGLES() ? LOCAL_GL_BGRA : LOCAL_GL_RGBA;
  if (aNeedInit) {
    mGL->fTexImage2D(LOCAL_GL_TEXTURE_2D, 0, internalFormat, size.width,
                     size.height, 0, LOCAL_GL_BGRA, LOCAL_GL_UNSIGNED_BYTE,
                     data);
  } else {
    mGL->fTexSubImage2D(LOCAL_GL_TEXTURE_2D, 0, 0, 0, size.width, size.height,
                        LOCAL_GL_BGRA, LOCAL_GL_UNSIGNED_BYTE, data);
  }
  if (mGL->fGetError() != LOCAL_GL_NO_ERROR) {
    LOGDMABUF("  failed to upload texture data");
    return false;
  }
  return true;
}

already_AddRefed<gfx::DrawTarget> SHMBufSurfaceRGBA::Lock() {
  LOGDMABUF("SHMBufSurfaceRGBA::Lock()");
  return gfxPlatform::CreateDrawTargetForData(
      static_cast<unsigned char*>(GetImageData()), GetSize(), mStrides[0],
      GetFormat());
}

#ifdef MOZ_WAYLAND
wl_buffer* SHMBufSurfaceRGBA::CreateWlBuffer() {
  if (!mShmHandle) {
    return nullptr;
  }
  if (!mShmPool) {
    mShmPool = WUniquePtr<wl_shm_pool>(
        wl_shm_create_pool(WaylandDisplayGet()->GetShm(),
                           mShmHandle.Clone().TakePlatformHandle().get(),
                           GetStride() * GetHeight()));
    if (!mShmPool) {
      NS_WARNING(
          "SHMBufSurfaceRGBA::CreateWlBuffer(): Unable to allocate shared "
          "memory pool!");
      return nullptr;
    }
  }
  auto* buffer = wl_shm_pool_create_buffer(
      mShmPool.get(), 0, GetWidth(), GetHeight(), mStrides[0], GetWLFormat());
  LOGDMABUF("SHMBufSurfaceRGBA::CreateWlBuffer() wl_buffer [%p]", buffer);
  return buffer;
}
#endif

already_AddRefed<gfx::DataSourceSurface>
SHMBufSurfaceRGBA::GetAsSourceSurface() {
  LOGDMABUF("SHMBufSurfaceRGBA::GetAsSourceSurface()");

  gfx::IntSize size(GetWidth(), GetHeight());
  const auto format = gfx::SurfaceFormat::B8G8R8A8;
  RefPtr<gfx::DataSourceSurface> source =
      gfx::Factory::CreateDataSourceSurfaceWithStride(size, format,
                                                      mStrides[0]);
  if (NS_WARN_IF(!source)) {
    LOGDMABUF(
        "SHMBufSurfaceRGBA::GetAsSourceSurface(): CreateDataSourceSurface "
        "failed.");
    return nullptr;
  }

  gfx::DataSourceSurface::ScopedMap map(source,
                                        gfx::DataSourceSurface::READ_WRITE);
  if (NS_WARN_IF(!map.IsMapped())) {
    LOGDMABUF(
        "SHMBufSurfaceRGBA::GetAsSourceSurface(): Mapping surface failed.");
    return nullptr;
  }
  if (map.GetStride() != mStrides[0]) {
    LOGDMABUF("SHMBufSurfaceRGBA::GetAsSourceSurface(): wrong stride %d vs. %d",
              map.GetStride(), mStrides[0]);
    return nullptr;
  }

  memcpy(map.GetData(), GetImageData(), GetHeight() * mStrides[0]);
  return source.forget();
}

/* static */
RefPtr<SHMBufSurfaceYUV> SHMBufSurfaceYUV::Create(
    uint8_t* aBuffer, const layers::BufferDescriptor& aDescriptor) {
  if (aDescriptor.type() != layers::BufferDescriptor::TYCbCrDescriptor) {
    LOGDMABUFS("SHMBufSurfaceYUV::Create() RGBA/SHM is not suppored yet");
    return nullptr;
  }
  RefPtr<SHMBufSurfaceYUV> surface = new SHMBufSurfaceYUV();
  if (!surface->CreateImpl(aBuffer, aDescriptor)) {
    LOGDMABUFS("SHMBufSurfaceYUV::Create() failed buffer [%p]", aBuffer);
    return nullptr;
  }
  LOGDMABUFS("SHMBufSurfaceYUV::Create() [%p] buffer [%p]", (void*)surface,
             aBuffer);
  return surface;
}

SHMBufSurfaceYUV::SHMBufSurfaceYUV() {
  LOGDMABUF("SHMBufSurfaceYUV::SHMBufSurfaceYUV()");
}

bool SHMBufSurfaceYUV::CreateImpl(uint8_t* aBuffer,
                                  const layers::BufferDescriptor& aDescriptor) {
  LOGDMABUF("SHMBufSurfaceYUV::CreateImpl() buffer [%p]", aBuffer);

  auto descriptor = aDescriptor.get_YCbCrDescriptor();
  mBuffer = aBuffer;
  mColorSpace = descriptor.yUVColorSpace();
  mColorPrimaries = ToColorSpace2(descriptor.yUVColorSpace());
  mColorRange = descriptor.colorRange();
  mTransferFunction = descriptor.transferFunction();
  if (descriptor.hdrMetadata()) {
    mHDRMetadata = descriptor.hdrMetadata().value();
  }
  if (descriptor.colorDepth() == gfx::ColorDepth::COLOR_10) {
    mFOURCCFormat = DRM_FORMAT_S010;
  } else {
    MOZ_ASSERT(descriptor.colorDepth() == gfx::ColorDepth::COLOR_8);
    mFOURCCFormat = DRM_FORMAT_YUV420;
  }

  // Right now we support YUV with separated planes only produced by
  // SW decoders.
  mBufferPlaneCount = 3;

  const IntSize ySize = descriptor.display().Size();
  const IntSize cbCrSize = ImageDataSerializer::GetCroppedCbCrSize(descriptor);
  mWidth[0] = ySize.width;
  mHeight[0] = ySize.height;
  mWidth[1] = mWidth[2] = cbCrSize.width;
  mHeight[1] = mHeight[2] = cbCrSize.height;
  mStrides[0] = descriptor.yStride();
  mStrides[1] = mStrides[2] = descriptor.cbCrStride();
  mOffsets[0] = static_cast<uint8_t*>(
                    ImageDataSerializer::GetYChannel(aBuffer, descriptor)) -
                aBuffer;
  mOffsets[1] = static_cast<uint8_t*>(
                    ImageDataSerializer::GetCbChannel(aBuffer, descriptor)) -
                aBuffer;
  mOffsets[2] = static_cast<uint8_t*>(
                    ImageDataSerializer::GetCrChannel(aBuffer, descriptor)) -
                aBuffer;
  return true;
}

uint8_t* SHMBufSurfaceYUV::MapPlane(uint8_t aPlane, int32_t& aStride,
                                    gfx::IntSize& aSize) {
  // We expect 3 SW decoded YUV planes
  if (GetTextureCount() != 3 || aPlane > 2) {
    return nullptr;
  }
  aStride = mStrides[aPlane];
  aSize = GetSize(aPlane);
  uint8_t* buffer = static_cast<uint8_t*>(GetImageData());
  return buffer + mOffsets[aPlane];
}

bool SHMBufSurfaceYUV::UploadTexture(int aPlane, bool aNeedInit) {
  LOGDMABUF("SHMBufSurfaceYUV::UploadTexture() plane %d", aPlane);

  int32_t stride;
  gfx::IntSize size;
  auto* data = MapPlane(aPlane, stride, size);
  if (!data) {
    return false;
  }

  // Every plane holds a single color channel, 8 or 16 bits per pixel.
  const auto format = GetColorDepth() == gfx::ColorDepth::COLOR_8
                          ? SurfaceFormat::A8
                          : SurfaceFormat::A16;

  const nsIntRegion region(IntRect(IntPoint(), size));
  return gl::UploadImageDataToTexture(mGL, data, size, IntPoint(), stride,
                                      format, region, mTexture[aPlane], size,
                                      /* aOutUploadSize */ nullptr,
                                      aNeedInit) != SurfaceFormat::UNKNOWN;
}

already_AddRefed<DMABufSurface> SHMBufSurfaceYUV::UploadToDMABufSurface(
    mozilla::gl::GLContext* aGLContext) {
  LOGDMABUF("SHMBufSurfaceYUV::UploadToDMABufSurface() buffer [%p]",
            GetImageData());

  if (!CreateTextures(aGLContext)) {
    LOGDMABUF("  failed to create plane textures!");
    return nullptr;
  }

  RefPtr<DMABufSurfaceYUV> surface =
      DMABufSurfaceYUV::CreateYUVSurface(aGLContext, this);
  if (!surface) {
    LOGDMABUF("  failed to create DMABuf surface!");
    return nullptr;
  }
  surface->SetYUVColorSpace(mColorSpace);
  surface->SetColorPrimaries(mColorPrimaries);
  surface->SetTransferFunction(mTransferFunction);
  surface->SetColorRange(mColorRange);
  surface->SetHDRMetadata(mHDRMetadata);
  return surface.forget();
}
