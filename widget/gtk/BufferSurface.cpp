/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "BufferSurface.h"

#include <errno.h>
#include <libdrm/drm_fourcc.h>
#include <poll.h>
#include <string.h>
#include <unistd.h>
#ifdef HAVE_EVENTFD
#  include <sys/eventfd.h>
#endif

#ifdef MOZ_LOGGING
#  include "gfxUtils.h"
#  include "mozilla/gfx/Logging.h"
#endif

#ifdef MOZ_WAYLAND
#  include "nsWaylandDisplay.h"
#endif
#include "GLContextEGL.h"
#include "GLContextProvider.h"
#include "ScopedGLHelpers.h"
#include "mozilla/WidgetUtilsGtk.h"
#include "mozilla/widget/DMABufDevice.h"
#include "nsPrintfCString.h"

using namespace mozilla;
using namespace mozilla::widget;
using namespace mozilla::gfx;

#undef LOGDMABUF
#undef LOGDMABUFS
#undef LOGDMABUFREF
#ifdef MOZ_LOGGING
#  include "mozilla/Logging.h"

extern mozilla::LazyLogModule gDmabufLog;
#  define LOGDMABUF(str, ...)                     \
    MOZ_LOG(gDmabufLog, mozilla::LogLevel::Debug, \
            ("%s: " str, GetDebugTag().get(), ##__VA_ARGS__))
#  define LOGDMABUFS(str, ...) \
    MOZ_LOG(gDmabufLog, mozilla::LogLevel::Debug, (str, ##__VA_ARGS__))
static LazyLogModule gDmabufRefLog("DmabufRef");
#  define LOGDMABUFREF(str, ...)                     \
    MOZ_LOG(gDmabufRefLog, mozilla::LogLevel::Debug, \
            ("%s: " str, GetDebugTag().get(), ##__VA_ARGS__))
#else
#  define LOGDMABUF(str, ...)
#  define LOGDMABUFS(str, ...)
#  define LOGDMABUFREF(str, ...)
#endif /* MOZ_LOGGING */

BufferSurface::BufferSurface() : mGlobalRefCountLock("BufferSurface") {}

BufferSurface::~BufferSurface() {
  GlobalRefRelease();
  GlobalRefCountDestroy();
}

bool BufferSurface::IsGlobalRefSet() {
  MutexAutoLock lock(mGlobalRefCountLock);
  if (!mGlobalRefCountFd) {
    return false;
  }
  struct pollfd pfd;
  pfd.fd = mGlobalRefCountFd;
  pfd.events = POLLIN;
  return poll(&pfd, 1, 0) == 1;
}

int BufferSurface::GetGlobalRefCountFd() {
  MutexAutoLock lock(mGlobalRefCountLock);
  return mGlobalRefCountFd;
}

/* static */
void BufferSurface::GetGlobalRefsSet(Span<const int> aRefCountFds,
                                     nsTArray<bool>& aRefSet) {
  // poll() ignores negative fds and reports no events for them, so surfaces
  // without a global refcount still get a slot and the two arrays map 1:1.
  AutoTArray<struct pollfd, 32> pfds;
  pfds.SetCapacity(aRefCountFds.Length());
  for (int fd : aRefCountFds) {
    pfds.AppendElement(pollfd{fd ? fd : -1, POLLIN, 0});
  }
  aRefSet.SetCapacity(aRefCountFds.Length());
  bool ret = poll(pfds.Elements(), pfds.Length(), 0) > 0;
  for (const auto& pfd : pfds) {
    aRefSet.AppendElement(ret && (pfd.revents & POLLIN));
  }
}

void BufferSurface::GlobalRefRelease() {
#ifdef HAVE_EVENTFD
  MutexAutoLock lock(mGlobalRefCountLock);
  if (!mGlobalRefCountFd) {
    return;
  }
  LOGDMABUFREF("BufferSurface::GlobalRefRelease UID %d", mUID);
  uint64_t counter;
  if (read(mGlobalRefCountFd, &counter, sizeof(counter)) != sizeof(counter)) {
    if (errno == EAGAIN) {
      LOGDMABUFREF("  GlobalRefRelease failed: already zero reference! UID %d",
                   mUID);
    }
    // EAGAIN means the refcount is already zero. It happens when we release
    // last reference to the surface.
    if (errno != EAGAIN) {
      NS_WARNING(nsPrintfCString("Failed to unref dmabuf global ref count: %s",
                                 strerror(errno))
                     .get());
    }
  }
#endif
}

void BufferSurface::GlobalRefAddLocked(const MutexAutoLock& aProofOfLock) {
#ifdef HAVE_EVENTFD
  LOGDMABUFREF("BufferSurface::GlobalRefAddLocked UID %d", mUID);
  MOZ_DIAGNOSTIC_ASSERT(mGlobalRefCountFd);
  uint64_t counter = 1;
  if (write(mGlobalRefCountFd, &counter, sizeof(counter)) != sizeof(counter)) {
    NS_WARNING(nsPrintfCString("Failed to ref dmabuf global ref count: %s",
                               strerror(errno))
                   .get());
  }
#endif
}

void BufferSurface::GlobalRefAdd() {
  LOGDMABUFREF("BufferSurface::GlobalRefAdd UID %d", mUID);
  MutexAutoLock lock(mGlobalRefCountLock);
  GlobalRefAddLocked(lock);
}

void BufferSurface::GlobalRefCountCreate() {
#ifdef HAVE_EVENTFD
  LOGDMABUFREF("BufferSurface::GlobalRefCountCreate UID %d", mUID);
  MutexAutoLock lock(mGlobalRefCountLock);
  MOZ_DIAGNOSTIC_ASSERT(!mGlobalRefCountFd);
  // Create global ref count initialized to 0,
  // i.e. is not referenced after create.
  mGlobalRefCountFd = eventfd(0, EFD_CLOEXEC | EFD_NONBLOCK | EFD_SEMAPHORE);
  if (mGlobalRefCountFd < 0) {
    NS_WARNING(nsPrintfCString("Failed to create dmabuf global ref count: %s",
                               strerror(errno))
                   .get());
    mGlobalRefCountFd = 0;
    return;
  }
#endif
}

void BufferSurface::GlobalRefCountImport(int aFd) {
#ifdef HAVE_EVENTFD
  MutexAutoLock lock(mGlobalRefCountLock);
  mGlobalRefCountFd = aFd;
  if (mGlobalRefCountFd) {
    LOGDMABUFREF("BufferSurface::GlobalRefCountImport UID %d", mUID);
    GlobalRefAddLocked(lock);
  }
#endif
}

int BufferSurface::GlobalRefCountExport() {
  MutexAutoLock lock(mGlobalRefCountLock);
#ifdef MOZ_LOGGING
  if (mGlobalRefCountFd) {
    LOGDMABUFREF("BufferSurface::GlobalRefCountExport UID %d", mUID);
  }
#endif
  return mGlobalRefCountFd;
}

void BufferSurface::GlobalRefCountDestroy() {
  MutexAutoLock lock(mGlobalRefCountLock);
  if (mGlobalRefCountFd) {
    LOGDMABUFREF("BufferSurface::GlobalRefCountDestroy UID %d", mUID);
    close(mGlobalRefCountFd);
    mGlobalRefCountFd = 0;
  }
}

nsAutoCString BufferSurface::GetDebugTag() const {
  nsAutoCString tag;
  tag.AppendPrintf("[%p]", this);
  return tag;
}

bool BufferSurface::CreateTextures(gl::GLContext* aGLContext) {
  for (int plane = 0; plane < GetTextureCount(); plane++) {
    if (!CreateTexture(aGLContext, plane)) {
      LOGDMABUF("BufferSurface::CreateTextures() failed at plane %d", plane);
      return false;
    }
  }
  mTextureIsDirty = false;
  return true;
}

/* static */
void BufferSurface::SetTextureFilters(gl::GLContext* aGL, GLuint aTexture,
                                      GLenum aTarget) {
  const gl::ScopedBindTexture savedTex(aGL, aTexture, aTarget);
  aGL->fTexParameteri(aTarget, LOCAL_GL_TEXTURE_WRAP_S, LOCAL_GL_CLAMP_TO_EDGE);
  aGL->fTexParameteri(aTarget, LOCAL_GL_TEXTURE_WRAP_T, LOCAL_GL_CLAMP_TO_EDGE);
  aGL->fTexParameteri(aTarget, LOCAL_GL_TEXTURE_MAG_FILTER, LOCAL_GL_LINEAR);
  aGL->fTexParameteri(aTarget, LOCAL_GL_TEXTURE_MIN_FILTER, LOCAL_GL_LINEAR);
}

/* static */
void BufferSurface::SetTextureFilters(gl::GLContext* aGL, GLuint aTexture) {
  SetTextureFilters(aGL, aTexture, LOCAL_GL_TEXTURE_2D);
}

bool BufferSurface::HoldsTexture() const {
  for (int i = 0; i < BUFFER_SURFACE_PLANES; i++) {
    if (mTexture[i] || mEGLImage[i]) {
      return true;
    }
  }
  return false;
}

void BufferSurface::ReleaseTextures() {
  LOGDMABUF("BufferSurface::ReleaseTextures() UID %d", mUID);

  if (!HoldsTexture()) {
    return;
  }

  if (!mGL) {
#ifdef NIGHTLY_BUILD
    MOZ_DIAGNOSTIC_ASSERT(mGL, "Missing GL context!");
#else
    NS_WARNING(
        "BufferSurface::ReleaseTextures(): Missing GL context! We're "
        "leaking textures!");
    return;
#endif
  }

  if (mGL->MakeCurrent()) {
    mGL->fDeleteTextures(BUFFER_SURFACE_PLANES, mTexture);
    std::fill(std::begin(mTexture), std::end(mTexture), 0);
  } else {
    NS_WARNING(
        "BufferSurface::ReleaseTextures(): MakeCurrent failed. We're "
        "leaking textures!");
  }

  const auto& gle = gl::GLContextEGL::Cast(mGL);
  const auto& egl = gle->mEgl;
  for (auto& eglImage : mEGLImage) {
    if (eglImage) {
      egl->fDestroyImage(eglImage);
      eglImage = nullptr;
    }
  }

  mGL = nullptr;
}

bool BufferSurface::HasValidYUVSize() const {
  return GetSurfaceType() != SURFACE_YUV ||
         (GetWidth() >= 2 && GetHeight() >= 2);
}

bool BufferSurface::SupportsDirectComposition() {
  return GdkIsWaylandDisplay() && HasValidYUVSize() &&
         GetGlobalDMABufFormats()->SupportsDirectComposition(GetFormat());
}

bool BufferSurface::HasAlpha() const {
  return mFOURCCFormat == DRM_FORMAT_ARGB8888 ||
         mFOURCCFormat == DRM_FORMAT_ABGR8888 ||
         mFOURCCFormat == DRM_FORMAT_RGBA8888 ||
         mFOURCCFormat == DRM_FORMAT_BGRA8888 ||
         mFOURCCFormat == DRM_FORMAT_ABGR2101010;
}

BufferSurface::SurfaceType BufferSurface::GetSurfaceType() const {
  switch (mFOURCCFormat) {
    case DRM_FORMAT_ARGB8888:
    case DRM_FORMAT_ABGR8888:
    case DRM_FORMAT_BGRA8888:
    case DRM_FORMAT_RGBA8888:
    case DRM_FORMAT_XRGB8888:
    case DRM_FORMAT_XBGR8888:
    case DRM_FORMAT_BGRX8888:
    case DRM_FORMAT_RGBX8888:
    case DRM_FORMAT_ABGR2101010:
      return SURFACE_RGBA;
    case DRM_FORMAT_P010:
    case DRM_FORMAT_P016:
    case DRM_FORMAT_S010:
    case DRM_FORMAT_NV12:
    case DRM_FORMAT_YUV420:
    case DRM_FORMAT_YVU420:
      return SURFACE_YUV;
    default:
      gfxCriticalNoteOnce << "BufferSurface::GetSurfaceType(): unknown format: "
                          << mFOURCCFormat;
      return SURFACE_RGBA;
  }
}

mozilla::gfx::SurfaceFormat BufferSurface::GetFormat() const {
  switch (mFOURCCFormat) {
    case DRM_FORMAT_ARGB8888:
      return gfx::SurfaceFormat::B8G8R8A8;
    case DRM_FORMAT_ABGR8888:
      return gfx::SurfaceFormat::R8G8B8A8;
    case DRM_FORMAT_BGRA8888:
      return gfx::SurfaceFormat::A8R8G8B8;
    case DRM_FORMAT_RGBA8888:
      gfxCriticalError() << "DMABufSurfaceRGBA::GetFormat(): Unsupported "
                            "format DRM_FORMAT_RGBA8888";
      return gfx::SurfaceFormat::UNKNOWN;
    case DRM_FORMAT_XRGB8888:
      return gfx::SurfaceFormat::B8G8R8X8;
    case DRM_FORMAT_XBGR8888:
      return gfx::SurfaceFormat::R8G8B8X8;
    case DRM_FORMAT_BGRX8888:
      return gfx::SurfaceFormat::X8R8G8B8;
    case DRM_FORMAT_RGBX8888:
      gfxCriticalError() << "DMABufSurfaceRGBA::GetFormat(): Unsupported "
                            "format DRM_FORMAT_RGBX8888";
      return gfx::SurfaceFormat::UNKNOWN;
    case DRM_FORMAT_P010:
      return gfx::SurfaceFormat::P010;
    case DRM_FORMAT_P016:
      return gfx::SurfaceFormat::P016;
    case DRM_FORMAT_S010:
      return gfx::SurfaceFormat::YUV420P10;
    case DRM_FORMAT_NV12:
      return gfx::SurfaceFormat::NV12;
    case DRM_FORMAT_YUV420:
    case DRM_FORMAT_YVU420:
      return gfx::SurfaceFormat::YUV420;
    case DRM_FORMAT_ABGR2101010:
      return gfx::SurfaceFormat::R10G10B10A2_UINT32;
    default:
      gfxCriticalNoteOnce << "DMABufSurfaceYUV::GetFormat() unknown format: "
                          << mFOURCCFormat;
      return gfx::SurfaceFormat::UNKNOWN;
  }
}

gfx::SurfaceFormat BufferSurface::GetHWFormat(gfx::SurfaceFormat aSWFormat) {
  switch (aSWFormat) {
    case gfx::SurfaceFormat::YUV420P10:
      return gfx::SurfaceFormat::P010;
    case gfx::SurfaceFormat::YUV420:
      return gfx::SurfaceFormat::NV12;
    default:
      return gfx::SurfaceFormat::UNKNOWN;
  }
}

void BufferSurface::SetFormat(mozilla::gfx::SurfaceFormat aFormat) {
  mFOURCCFormat = [aFormat]() {
    switch (aFormat) {
      case gfx::SurfaceFormat::B8G8R8A8:
        return DRM_FORMAT_ARGB8888;
      case gfx::SurfaceFormat::R8G8B8A8:
        return DRM_FORMAT_ABGR8888;
      case gfx::SurfaceFormat::A8R8G8B8:
        return DRM_FORMAT_BGRA8888;
      case gfx::SurfaceFormat::B8G8R8X8:
        return DRM_FORMAT_XRGB8888;
      case gfx::SurfaceFormat::R8G8B8X8:
        return DRM_FORMAT_XBGR8888;
      case gfx::SurfaceFormat::X8R8G8B8:
        return DRM_FORMAT_BGRX8888;
      case gfx::SurfaceFormat::R10G10B10A2_UINT32:
        return DRM_FORMAT_ABGR2101010;
      default:
        gfxCriticalNoteOnce << "BufferSurface::SetFormat() unsupported format: "
                            << aFormat;
        MOZ_DIAGNOSTIC_CRASH("unsupported format");
        return (uint32_t)0;
    }
  }();
}

int BufferSurface::GetFormatBPP() const {
  switch (mFOURCCFormat) {
    case DRM_FORMAT_ARGB8888:
    case DRM_FORMAT_ABGR8888:
    case DRM_FORMAT_BGRA8888:
    case DRM_FORMAT_RGBA8888:
    case DRM_FORMAT_XRGB8888:
    case DRM_FORMAT_XBGR8888:
    case DRM_FORMAT_BGRX8888:
    case DRM_FORMAT_RGBX8888:
    case DRM_FORMAT_ABGR2101010:
      return 4;
    default:
      gfxCriticalNoteOnce
          << "BufferSurface::GetFormatBPP() unsupported format: "
          << mFOURCCFormat;
      MOZ_DIAGNOSTIC_CRASH("unsupported format");
      return 0;
  }
}

gfx::ColorDepth BufferSurface::GetColorDepth() const {
  switch (mFOURCCFormat) {
    case DRM_FORMAT_ABGR2101010:
    case DRM_FORMAT_P010:
    case DRM_FORMAT_P016:
    case DRM_FORMAT_S010:
      return gfx::ColorDepth::COLOR_10;
    default:
      return gfx::ColorDepth::COLOR_8;
  }
}

#ifdef MOZ_WAYLAND
int BufferSurface::GetWLFormat() const {
  switch (mFOURCCFormat) {
    case DRM_FORMAT_ARGB8888:
      return WL_SHM_FORMAT_ARGB8888;
    case DRM_FORMAT_XRGB8888:
      return WL_SHM_FORMAT_XRGB8888;
    case DRM_FORMAT_ABGR8888:
    case DRM_FORMAT_BGRA8888:
    case DRM_FORMAT_XBGR8888:
    case DRM_FORMAT_BGRX8888:
    case DRM_FORMAT_ABGR2101010:
    case DRM_FORMAT_P010:
    case DRM_FORMAT_P016:
    case DRM_FORMAT_S010:
    case DRM_FORMAT_NV12:
    case DRM_FORMAT_YVU420:
    case DRM_FORMAT_YUV420:
      return mFOURCCFormat;
    default:
      gfxCriticalNoteOnce << "BufferSurface::GetWLFormat() unknown format: "
                          << mFOURCCFormat;
      return 0;
  }
}

int BufferSurface::GetWLColorCoeficients() {
  if (GetSurfaceType() == SURFACE_RGBA) {
    return WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_IDENTITY;
  }
  switch (mColorSpace) {
    case gfx::YUVColorSpace::BT601:
      return WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT601;
    case gfx::YUVColorSpace::BT709:
      return WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT709;
    case gfx::YUVColorSpace::BT2020:
      return WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT2020;
    case gfx::YUVColorSpace::Identity:
      return WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_IDENTITY;
    default:
      MOZ_DIAGNOSTIC_CRASH("Unsupported YUV color space!");
      return 0;
  }
}

#  ifdef MOZ_LOGGING
const char* BufferSurface::GetWLColorCoeficientsName(int aWLColorCoeficients) {
  switch (aWLColorCoeficients) {
    case WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_IDENTITY:
      return "WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_IDENTITY";
    case WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT601:
      return "WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT601";
    case WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT709:
      return "WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT709";
    case WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT2020:
      return "WP_COLOR_REPRESENTATION_SURFACE_V1_COEFFICIENTS_BT2020";
    default:
      return "Unknow";
  }
}
#  endif
#endif

size_t BufferSurface::GetUsedMemory(int aWidth, int aHeight) const {
  switch (mFOURCCFormat) {
    case DRM_FORMAT_P010:
    case DRM_FORMAT_P016:
    case DRM_FORMAT_S010:
      // one plane 16b + two planes 16b (half sized).
      return aWidth * aHeight * 2 + (aWidth >> 1) * (aHeight >> 1) * 4;
    case DRM_FORMAT_NV12:
    case DRM_FORMAT_YUV420:
    case DRM_FORMAT_YVU420:
      // one plane 8b + two planes 8b (half sized).
      return aWidth * aHeight + (aWidth >> 1) * (aHeight >> 1) * 2;
    default:
      return aWidth * aHeight * GetFormatBPP();
  }
}

#ifdef MOZ_LOGGING
void BufferSurface::DumpToFile(const char* aFileName) {
  RefPtr<gfx::DataSourceSurface> surf = GetAsSourceSurface();
  gfxUtils::WriteAsPNG(surf, aFileName);
}

#  if 0
// A direct mapping version without GL.
// Does not work on AMD/NVIDIA
void DMABufSurfaceRGBA::DumpToFile(const char* pFileName) {
  uint32_t stride;

  if (!MapReadOnly(&stride)) {
    return;
  }
  cairo_surface_t* surface = nullptr;

  auto unmap = MakeScopeExit([&] {
    if (surface) {
      cairo_surface_destroy(surface);
    }
    Unmap();
  });

  surface = cairo_image_surface_create_for_data(
      (unsigned char*)mMappedRegion[0], CAIRO_FORMAT_ARGB32, mWidth, mHeight,
      stride);
  if (cairo_surface_status(surface) == CAIRO_STATUS_SUCCESS) {
    cairo_surface_write_to_png(surface, pFileName);
  }
}
#  endif
#endif
