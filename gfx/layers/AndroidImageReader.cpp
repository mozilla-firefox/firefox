/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "AndroidImageReader.h"

#include <android/api-level.h>
#include <android/hardware_buffer.h>
#include <android/native_window_jni.h>
#include <media/NdkImage.h>
#include <media/NdkImageReader.h>

#include <mutex>

#include "GLContext.h"
#include "GLContextEGL.h"
#include "GLContextProvider.h"
#include "GLLibraryEGL.h"
#include "GLReadTexImageHelper.h"
#include "OGLShaderConfig.h"
#include "ScopedGLHelpers.h"
#include "mozilla/DataMutex.h"
#include "mozilla/ProfilerMarkers.h"
#include "mozilla/RemoteMediaManagerParent.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/StaticMutex.h"
#include "mozilla/TimeStamp.h"
#include "mozilla/gfx/2D.h"
#include "mozilla/gfx/Logging.h"
#include "mozilla/java/RemoteSurfaceAllocatorNatives.h"
#include "mozilla/java/RemoteSurfaceAllocatorWrappers.h"
#include "mozilla/java/SurfaceAllocatorNatives.h"
#include "mozilla/java/SurfaceAllocatorWrappers.h"
#include "mozilla/layers/AndroidHardwareBuffer.h"
#include "mozilla/layers/AndroidImageConsumer.h"
#include "mozilla/webrender/RenderThread.h"
#include "nsProxyRelease.h"
#include "nsThreadUtils.h"

namespace mozilla {
namespace layers {

static StaticMutex sAImageReadbackMutex;
// Serialize readback and shutdown, including EGL context handoff between
// workers.
static bool sAImageReadbackShuttingDown MOZ_GUARDED_BY(sAImageReadbackMutex) =
    false;
constinit static RefPtr<gl::GLContext> sAImageSnapshotContext
    MOZ_GUARDED_BY(sAImageReadbackMutex);

static void DestroyAImageSnapshotContext() MOZ_REQUIRES(sAImageReadbackMutex) {
  if (!sAImageSnapshotContext) {
    return;
  }

  // Destruction can make the context current to delete GL resources. Keep the
  // EGL display alive and unbind afterwards, including for surfaceless
  // contexts.
  const auto egl = gl::GLContextEGL::Cast(sAImageSnapshotContext)->mEgl;
  sAImageSnapshotContext = nullptr;
  if (!egl->fMakeCurrent(EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT)) {
    gfxCriticalNote
        << "Failed to release destroyed ImageReader snapshot context";
  }
  gl::GLContext::ResetTLSCurrentContext();
}

static void ReleaseAImageSnapshotContext() MOZ_REQUIRES(sAImageReadbackMutex) {
  if (!sAImageSnapshotContext) {
    return;
  }

  const auto egl = gl::GLContextEGL::Cast(sAImageSnapshotContext)->mEgl;
  if (!egl->fMakeCurrent(EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT)) {
    // Never reuse a context which may still be current on another pool worker.
    gfxCriticalNote << "Failed to release ImageReader snapshot context";
    DestroyAImageSnapshotContext();
  }
  gl::GLContext::ResetTLSCurrentContext();
}

static bool EnsureAImageSnapshotContext() MOZ_REQUIRES(sAImageReadbackMutex) {
  if (!sAImageSnapshotContext) {
    nsCString failureId;
    sAImageSnapshotContext =
        gl::GLContextProvider::CreateHeadless({}, &failureId);
    if (!sAImageSnapshotContext) {
      return false;
    }
    // Readback may run on a media pool worker or the canvas thread. The mutex
    // and EGL unbind serialize ownership across those threads.
    sAImageSnapshotContext->mOwningThreadId = Nothing();
  }
  return true;
}

namespace {
// Codec-side callbacks are grouped by reader so flush only visits that reader.
using FrameReleaseCallback = SurfaceTextureImage::SetCurrentCallback;
using FrameCallbackMap =
    std::unordered_map<uint64_t, UniquePtr<FrameReleaseCallback>>;
using ReaderFrameMap = std::unordered_map<uint64_t, FrameCallbackMap>;
MOZ_RUNINIT static StaticDataMutex<ReaderFrameMap> sReaderFrames(
    "ImageReaderClientFrames");

/**
 * Owns codec-side frame callbacks for each ImageReader client. Release consumes
 * a callback exactly once. Flush drops callbacks after the decoder has released
 * its codec buffers. Invoke or destroy callbacks outside the registry lock:
 * they can release decoder resources and reenter the client.
 */
class ImageReaderFrameRegistry final {
 public:
  static void RegisterReader(uint64_t aReaderId) {
    auto readers = sReaderFrames.Lock();
    [[maybe_unused]] const bool inserted =
        readers->try_emplace(aReaderId).second;
    MOZ_ASSERT(inserted);
  }

  // Allocator loss is terminal. Removing the entry prevents new callbacks
  // from being registered while the client is still alive.
  static void UnregisterReader(uint64_t aReaderId) {
    FrameCallbackMap discarded;
    {
      auto readers = sReaderFrames.Lock();
      auto it = readers->find(aReaderId);
      if (it == readers->end()) {
        return;
      }
      discarded.swap(it->second);
      readers->erase(it);
    }
  }

  static void RegisterFrame(uint64_t aReaderId, uint64_t aFrameId,
                            UniquePtr<FrameReleaseCallback> aCallback) {
    auto readers = sReaderFrames.Lock();
    auto it = readers->find(aReaderId);
    if (it == readers->end()) {
      return;
    }
    // try_emplace leaves aCallback untouched on a duplicate. Any rejected
    // callback is destroyed after the lock guard above leaves scope.
    [[maybe_unused]] const bool inserted =
        it->second.try_emplace(aFrameId, std::move(aCallback)).second;
    MOZ_ASSERT(inserted);
  }

  static bool ReleaseFrame(uint64_t aReaderId, uint64_t aFrameId,
                           bool aRender) {
    UniquePtr<FrameReleaseCallback> callback;
    {
      auto readers = sReaderFrames.Lock();
      auto reader = readers->find(aReaderId);
      if (reader == readers->end()) {
        return false;
      }
      auto frame = reader->second.find(aFrameId);
      if (frame == reader->second.end()) {
        return false;
      }
      callback = std::move(frame->second);
      reader->second.erase(frame);
    }
    return (*callback)(aRender);
  }

  static void DiscardFrames(uint64_t aReaderId) {
    FrameCallbackMap discarded;
    {
      auto readers = sReaderFrames.Lock();
      auto it = readers->find(aReaderId);
      if (it != readers->end()) {
        discarded.swap(it->second);
      }
    }
  }
};

// Only remote RDD decoding uses JNI; local GPU readers call the registry
// directly.
class NativeImageReaderFrames final
    : public java::SurfaceAllocator::Natives<NativeImageReaderFrames> {
 public:
  static bool ReleaseImageReaderFrame(int64_t aReaderId, int64_t aFrameId,
                                      bool aRender) {
    return ImageReaderFrameRegistry::ReleaseFrame(uint64_t(aReaderId),
                                                  uint64_t(aFrameId), aRender);
  }

  static void DiscardImageReaderFrames(int64_t aReaderId) {
    ImageReaderFrameRegistry::UnregisterReader(uint64_t(aReaderId));
  }
};

using RemoteReaders = std::unordered_map<int64_t, RefPtr<AndroidImageReader>>;
struct RemoteReaderRegistry {
  // Start closed; Init opens allocation after the compositor map is ready.
  bool mShuttingDown = true;
  RemoteReaders mReaders;
};
MOZ_RUNINIT static StaticDataMutex<RemoteReaderRegistry> sRemoteReaders(
    "RemoteImageReaders");

/**
 * Compositing-process (GPU or parent) JNI implementation of the ImageReader
 * operations exposed by RemoteSurfaceAllocator. Creates and retains the actual
 * AndroidImageReaders, returning their output Surfaces to the RDD process.
 * Allocation handles identify readers for first-frame rendering and disconnect
 * when a remote Surface is released. Rendering holds a strong reader reference
 * and runs without the registry lock so a failed codec release can be reported.
 */
class NativeImageReaderAllocator final
    : public java::RemoteSurfaceAllocator::Natives<NativeImageReaderAllocator> {
 public:
  static jni::Object::LocalRef CreateImageReaderSurface(int64_t aHandle) {
    // Keep the allocation gate locked through creation and registration. This
    // also prevents Shutdown from destroying the compositor map during Create.
    auto readers = sRemoteReaders.Lock();
    if (readers->mShuttingDown) {
      return nullptr;
    }
    if ((!XRE_IsGPUProcess() && !XRE_IsParentProcess()) ||
        !wr::RenderThread::Get()) {
      return nullptr;
    }
    // Tag the allocation handle as remote. GetNext() enforces that local IDs
    // never use this bit. Keep the Java encoding in sync with kRemoteIdBit.
    // See RemoteSurfaceAllocator.REMOTE_IMAGE_READER_ID_BIT.
    RefPtr<AndroidImageReader> reader =
        AndroidImageReader::Create(GpuProcessAndroidImageReaderId{
            uint64_t(aHandle) | GpuProcessAndroidImageReaderId::kRemoteIdBit});
    if (!reader) {
      return nullptr;
    }
    JNIEnv* env = jni::GetEnvForThread();
    auto surface = jni::Object::LocalRef::Adopt(
        env, ANativeWindow_toSurface(env, reader->GetANativeWindow()));
    if (!surface) {
      return nullptr;
    }
    reader->InitRemote(aHandle);
    readers->mReaders.emplace(aHandle, reader);
    return surface;
  }

  static void MaybeRenderImageReaderFirstFrameNative(int64_t aHandle,
                                                     int64_t aFrameId) {
    if (RefPtr<AndroidImageReader> reader = GetReader(aHandle)) {
      reader->MaybeRenderFirstFrame(
          AndroidMediaCodecFrameId{uint64_t(aFrameId)});
    }
  }

  static void NotifyImageReaderFrameReleaseFailedNative(int64_t aHandle,
                                                        int64_t aFrameId) {
    if (RefPtr<AndroidImageReader> reader = GetReader(aHandle)) {
      reader->NotifyRemoteFrameReleaseFailed(
          AndroidMediaCodecFrameId{uint64_t(aFrameId)});
    }
  }

  static void DisposeImageReaderSurface(int64_t aHandle, bool aGraceful) {
    RefPtr<AndroidImageReader> reader;
    {
      auto readers = sRemoteReaders.Lock();
      auto it = readers->mReaders.find(aHandle);
      if (it == readers->mReaders.end()) {
        return;
      }
      reader = std::move(it->second);
      readers->mReaders.erase(it);
    }
    // Graceful shutdown can leave a frame available to display users.
    // An unexpected disconnect drops the cached image.
    if (aGraceful) {
      reader->OnDecoderShutdown();
    } else {
      reader->DisconnectRemote();
    }
  }

 private:
  static RefPtr<AndroidImageReader> GetReader(int64_t aHandle) {
    auto readers = sRemoteReaders.Lock();
    auto it = readers->mReaders.find(aHandle);
    return it != readers->mReaders.end() ? it->second : nullptr;
  }
};

class LocalAndroidImageReaderClient final : public AndroidImageReaderClient {
 public:
  static already_AddRefed<AndroidImageReaderClient> Create() {
    RefPtr<AndroidImageReader> reader = AndroidImageReader::Create();
    if (!reader) {
      return nullptr;
    }
    JNIEnv* env = jni::GetEnvForThread();
    auto surface = java::sdk::Surface::LocalRef::Adopt(
        env, ANativeWindow_toSurface(env, reader->GetANativeWindow()));
    if (!surface) {
      return nullptr;
    }
    RefPtr<AndroidImageReaderClient> client =
        new LocalAndroidImageReaderClient(reader, surface);
    return client.forget();
  }

  void Shutdown() override { mReader->OnDecoderShutdown(); }

 private:
  LocalAndroidImageReaderClient(AndroidImageReader* aReader,
                                java::sdk::Surface::LocalRef aSurface)
      : AndroidImageReaderClient(aReader->mImageReaderId, aSurface),
        mReader(aReader) {}

  ~LocalAndroidImageReaderClient() override { UnregisterReader(); }

  void RenderFirstFrame(AndroidMediaCodecFrameId aFrameId) override {
    mReader->MaybeRenderFirstFrame(aFrameId);
  }

  const RefPtr<AndroidImageReader> mReader;
};

class RemoteAndroidImageReaderClient final : public AndroidImageReaderClient {
 public:
  static already_AddRefed<AndroidImageReaderClient> Create() {
    // Register JNI callbacks once before requesting a compositor-owned Surface.
    static std::once_flag sNativeMethodsInitialized;
    std::call_once(sNativeMethodsInitialized,
                   [] { NativeImageReaderFrames::Init(); });
    java::GeckoSurface::GlobalRef surface = java::GeckoSurface::LocalRef(
        java::SurfaceAllocator::AcquireImageReaderSurface());
    if (!surface) {
      return nullptr;
    }
    RefPtr<AndroidImageReaderClient> client =
        new RemoteAndroidImageReaderClient(surface);
    return client.forget();
  }

  bool IsValid() const override {
    return AndroidImageReaderClient::IsValid() && !mAllocation->IsReleased();
  }

  void Shutdown() override { Dispose(/* aGraceful */ true); }

 private:
  explicit RemoteAndroidImageReaderClient(
      java::GeckoSurface::GlobalRef aSurface)
      : AndroidImageReaderClient(GpuProcessAndroidImageReaderId{uint64_t(
                                     aSurface->GetImageReaderId())},
                                 aSurface->GetSurface()),
        mAllocation(aSurface) {
    // The base constructor registers the reader. If the allocator loss
    // callback already ran, the released Java Surface lets us detect that
    // and undo the registration.
    if (!IsValid()) {
      UnregisterReader();
    }
  }

  ~RemoteAndroidImageReaderClient() override { Dispose(/* aGraceful */ false); }

  void Dispose(bool aGraceful) {
    // Unregister first so no new callbacks can be registered while disposing
    // the Surface allocation.
    UnregisterReader();
    java::SurfaceAllocator::DisposeImageReaderSurface(mAllocation, aGraceful);
  }

  void RenderFirstFrame(AndroidMediaCodecFrameId aFrameId) override {
    AUTO_PROFILER_MARKER_TEXT("RDD ImageReader first frame IPC", MEDIA_PLAYBACK,
                              {}, "Wait for compositor ImageReader"_ns);
    java::SurfaceAllocator::MaybeRenderImageReaderFirstFrame(
        mAllocation->GetHandle(), int64_t(aFrameId.mId));
  }

  const java::GeckoSurface::GlobalRef mAllocation;
};

}  // namespace

AndroidImageReaderClient::AndroidImageReaderClient(
    GpuProcessAndroidImageReaderId aId, java::sdk::Surface::LocalRef aSurface)
    : mImageReaderId(aId), mOutputSurface(aSurface) {
  ImageReaderFrameRegistry::RegisterReader(mImageReaderId.mId);
}

void AndroidImageReaderClient::UnregisterReader() {
  ImageReaderFrameRegistry::UnregisterReader(mImageReaderId.mId);
}

bool AndroidImageReaderClient::IsValid() const { return bool(mOutputSurface); }

already_AddRefed<AndroidImageReaderClient> AndroidImageReaderClient::Create() {
  if (XRE_IsGPUProcess()) {
    return LocalAndroidImageReaderClient::Create();
  }
  if (XRE_IsRDDProcess()) {
    return RemoteAndroidImageReaderClient::Create();
  }
  return nullptr;
}

java::sdk::Surface::LocalRef AndroidImageReaderClient::GetSurface() const {
  return java::sdk::Surface::LocalRef(mOutputSurface);
}

void AndroidImageReaderClient::OnFrameSelected(
    AndroidMediaCodecFrameId aFrameId) {
  if (!IsValid()) {
    return;
  }
  {
    MutexAutoLock lock(mSelectionMutex);
    if (aFrameId <= mDiscardedThrough) {
      return;
    }
    mSelectedFrameId = Some(aFrameId);
  }
  // Rendering can call into the reader or wait on Binder.
  RenderFirstFrame(aFrameId);
}

Maybe<AndroidMediaCodecFrameId> AndroidImageReaderClient::GetSelectedFrame() {
  MutexAutoLock lock(mSelectionMutex);
  return mSelectedFrameId;
}

// Invalidate the codec-side selection and drop this reader's callbacks.
// The decoder has already released the codec buffers through its frame map.
void AndroidImageReaderClient::DiscardFrames() {
  {
    MutexAutoLock lock(mSelectionMutex);
    // Reserve a cutoff ID on the codec task queue, between the IDs for
    // frames created before and after this discard.
    mDiscardedThrough = AndroidMediaCodecFrameId::GetNext();
    mSelectedFrameId.reset();
  }
  ImageReaderFrameRegistry::DiscardFrames(mImageReaderId.mId);
}

void AndroidImageReaderClient::RegisterFrame(
    AndroidMediaCodecFrameId aFrameId,
    UniquePtr<SurfaceTextureImage::SetCurrentCallback> aCallback) {
  if (!IsValid()) {
    return;
  }
  ImageReaderFrameRegistry::RegisterFrame(mImageReaderId.mId, aFrameId.mId,
                                          std::move(aCallback));
}

void AndroidImageReaderClient::ForgetFrame(AndroidMediaCodecFrameId aFrameId) {
  ImageReaderFrameRegistry::ReleaseFrame(mImageReaderId.mId, aFrameId.mId,
                                         false);
}

void AndroidImageReader::InitRemote(int64_t aHandle) {
  MonitorAutoLock lock(mMonitor);
  MOZ_ASSERT(mRemoteState.isNothing());
  mRemoteState.emplace(aHandle);
}

void AndroidImageReader::ClearPendingFrame() {
  mPendingFrameId.reset();
  mWaitingFrameAvailable = false;
}

void AndroidImageReader::NotifyRemoteFrameReleaseFailed(
    AndroidMediaCodecFrameId aFrameId) {
  MonitorAutoLock lock(mMonitor);
  // A failure notification can arrive after the pending request has changed.
  // Clear the request and wake waiters only if the frame ID still matches.
  if (!IsPendingFrame(aFrameId)) {
    return;
  }
  ClearPendingFrame();
  mMonitor.NotifyAll();
}

void AndroidImageReader::DisconnectRemote() {
  MonitorAutoLock lock(mMonitor);
  DisconnectRemoteLocked();
}

void AndroidImageReader::DisconnectRemoteLocked() {
  MOZ_ASSERT(mRemoteState.isSome());
  mRemoteState->mDisconnected = true;
  ClearPendingFrame();
  mCurrentImage = nullptr;
  mMonitor.NotifyAll();
}

AndroidImageReaderImage::AndroidImageReaderImage(
    AndroidImageReaderClient* aClient, const gfx::IntSize& aSize,
    bool aHasAlpha)
    : Image(ImageFormat::ANDROID_IMAGE_READER),
      mImageReaderId(aClient->mImageReaderId),
      mFrameId(AndroidMediaCodecFrameId::GetNext()),
      mSize(aSize),
      mHasAlpha(aHasAlpha),
      mClient(aClient) {}

AndroidImageReaderImage::~AndroidImageReaderImage() {
  mClient->ForgetFrame(mFrameId);
}

Maybe<SurfaceDescriptor> AndroidImageReaderImage::GetDesc() {
  return Nothing();
}

void AndroidImageReaderImage::OnSetCurrent() {
  mClient->OnFrameSelected(mFrameId);
}

nsresult AndroidImageReaderImage::BuildSurfaceDescriptorBuffer(
    SurfaceDescriptorBuffer& aSdBuffer, BuildSdbFlags aFlags,
    const std::function<MemoryOrShmem(uint32_t)>& aAllocate) {
  // RDD only owns a proxy and must never read pixels, including through Binder.
  if (XRE_IsRDDProcess()) {
    return NS_ERROR_NOT_AVAILABLE;
  }
  MOZ_ASSERT(RemoteMediaManagerParent::OnManagerThread());

  StaticMutexAutoLock lock(sAImageReadbackMutex);
  if (sAImageReadbackShuttingDown) {
    return NS_ERROR_NOT_AVAILABLE;
  }

  if (!EnsureAImageSnapshotContext()) {
    return NS_ERROR_FAILURE;
  }

  // CreateHeadless also makes the context current. Unbind on every exit, after
  // ReadTexImage has destroyed its scoped GL resources.
  auto releaseContext = MakeScopeExit([]() MOZ_REQUIRES(sAImageReadbackMutex) {
    ReleaseAImageSnapshotContext();
  });

  RefPtr<AndroidImageReader> imageReader =
      GpuProcessAndroidImageReaderMap::LookupImageReader(mImageReaderId);
  if (!imageReader) {
    return NS_ERROR_FAILURE;
  }

  gfx::IntSize size = GetSize();
  // auto format = gfx::SurfaceFormat::R8G8B8X8
  auto format = gfx::SurfaceFormat::B8G8R8A8;

  uint8_t* buffer = nullptr;
  int32_t stride = 0;
  nsresult rv = Image::AllocateSurfaceDescriptorBufferRgb(
      size, format, buffer, aSdBuffer, stride, aAllocate);
  if (NS_FAILED(rv)) {
    return rv;
  }

  RefPtr<gfx::DataSourceSurface> surface;
  surface = gfx::Factory::CreateWrappingDataSourceSurface(buffer, stride, size,
                                                          format);
  if (!surface) {
    return NS_ERROR_FAILURE;
  }

  RefPtr<AndroidImageWrapper> image = imageReader->AcquireImage(mFrameId);
  if (!image || !image->ReadTexImage(sAImageSnapshotContext, surface)) {
    return NS_ERROR_FAILURE;
  }

  return NS_OK;
}

/* static */
already_AddRefed<AImageReaderHandle> AImageReaderHandle::Create(
    int32_t aMaxImages) {
  // Set the width, height and format to some default value. This parameters
  // are/maybe overriden by the producer sending buffers to this imageReader's
  // Surface.
  const int32_t width = 1, height = 1;
  uint64_t usage = AHARDWAREBUFFER_USAGE_GPU_SAMPLED_IMAGE;

  // XXX set if video could be used for overlay.
  // usage |= AHARDWAREBUFFER_USAGE_COMPOSER_OVERLAY;

  // AImageReader of Android 8.0 (API 26) rejects AIMAGE_FORMAT_PRIVATE.
  const int32_t format = android_get_device_api_level() < 27
                             ? AIMAGE_FORMAT_YUV_420_888
                             : AIMAGE_FORMAT_PRIVATE;

  AImageReader* reader = nullptr;
  media_status_t result = AImageReader_newWithUsage(width, height, format,
                                                    usage, aMaxImages, &reader);
  if (result != AMEDIA_OK) {
    gfxCriticalNoteOnce << "AImageReader_newWithUsage failed"
                        << static_cast<int32_t>(result);
    return nullptr;
  }

  ANativeWindow* window = nullptr;
  result = AImageReader_getWindow(reader, &window);
  if (result != AMEDIA_OK) {
    gfxCriticalNoteOnce << "AImageReader_getWindow failed"
                        << static_cast<int32_t>(result);
    AImageReader_delete(reader);
    return nullptr;
  }
  return do_AddRef(new AImageReaderHandle(reader, window));
}

AImageReaderHandle::AImageReaderHandle(AImageReader* aReader,
                                       ANativeWindow* aWindow)
    : mAImageReader(aReader),
      mNativeWindow(aWindow),
      mMutex("AImageReaderHandle::mMutex"),
      mOwner(nullptr) {
  MOZ_ASSERT(mAImageReader);
  MOZ_ASSERT(mNativeWindow);
}

AImageReaderHandle::~AImageReaderHandle() {
  AImageReader_setImageListener(mAImageReader, nullptr);
  AImageReader_delete(mAImageReader);
}

bool AImageReaderHandle::StartListening(AndroidImageReader* aOwner) {
  {
    MutexAutoLock lock(mMutex);
    MOZ_ASSERT(!mOwner);
    mOwner = aOwner;
  }
  AImageReader_ImageListener listener{this, &OnFrameAvailable};
  const media_status_t result =
      AImageReader_setImageListener(mAImageReader, &listener);
  if (result != AMEDIA_OK) {
    gfxCriticalNoteOnce << "setImageListener failed"
                        << static_cast<int32_t>(result);
    return false;
  }
  return true;
}

void AImageReaderHandle::DetachOwner() {
  MutexAutoLock lock(mMutex);
  mOwner = nullptr;
}

/* static */
void AImageReaderHandle::OnFrameAvailable(void* aContext,
                                          AImageReader* aReader) {
  auto* handle = static_cast<AImageReaderHandle*>(aContext);
  // The owner's destructor detaches it under mMutex, so it stays alive here.
  MutexAutoLock lock(handle->mMutex);
  if (handle->mOwner) {
    handle->mOwner->NotifyFrameAvailable();
  }
}

AndroidImageWrapper::AndroidImageWrapper(
    AImageReaderHandle* aReaderHandle, AImage* aImage,
    AHardwareBuffer* aHardwareBuffer, const gfx::IntSize aSize,
    const gfx::SurfaceFormat aFormat, mozilla::UniqueFileHandle&& aWriteFenceFd,
    const gfx::IntRect& aCropRect)
    : mHardwareBuffer(aHardwareBuffer),
      mSize(aSize),
      mCropRect(aCropRect),
      mFormat(aFormat),
      mMutex("AndroidImageWrapper::mMutex"),
      mReaderHandle(aReaderHandle),
      mImage(aImage),
      mWriteFenceFd(std::move(aWriteFenceFd)) {
  MOZ_ASSERT(mReaderHandle);
  mReaderHandle->mAcquiredImageCount++;
}

AndroidImageWrapper::~AndroidImageWrapper() {
  MutexAutoLock lock(mMutex);

  if (mReadFenceFd) {
    AImage_deleteAsync(mImage, mReadFenceFd.get());
    mReadFenceFd.release();
  } else {
    AImage_delete(mImage);
  }
  mReaderHandle->mAcquiredImageCount--;
}

bool AndroidImageWrapper::WaitForWriteFence(gl::GLContext* aGL) {
  UniqueFileHandle writeFenceFd;
  {
    MutexAutoLock lock(mMutex);
    if (!mWriteFenceFd) {
      return true;
    }
    writeFenceFd =
        ipc::FileDescriptor(mWriteFenceFd.get()).TakePlatformHandle();
  }

  const auto& egl = gl::GLContextEGL::Cast(aGL)->mEgl;
  if (!writeFenceFd ||
      !egl->IsExtensionSupported(gl::EGLExtension::ANDROID_native_fence_sync) ||
      !egl->IsExtensionSupported(gl::EGLExtension::KHR_fence_sync)) {
    gfxCriticalNoteOnce << "Cannot import AndroidImageReader acquire fence";
    return false;
  }

  // EGL takes ownership of the duplicated fence FD.
  const EGLint attrs[] = {LOCAL_EGL_SYNC_NATIVE_FENCE_FD_ANDROID,
                          writeFenceFd.release(), LOCAL_EGL_NONE};
  EGLSync sync =
      egl->fCreateSyncKHR(LOCAL_EGL_SYNC_NATIVE_FENCE_ANDROID, attrs);
  if (!sync) {
    gfxCriticalNoteOnce << "Failed to create AndroidImageReader acquire sync";
    return false;
  }

  const bool waited = egl->IsExtensionSupported(gl::EGLExtension::KHR_wait_sync)
                          ? egl->fWaitSync(sync, 0) == LOCAL_EGL_TRUE
                          : egl->fClientWaitSync(sync, 0, LOCAL_EGL_FOREVER) ==
                                LOCAL_EGL_CONDITION_SATISFIED;
  egl->fDestroySync(sync);
  if (!waited) {
    gfxCriticalNoteOnce
        << "Failed to wait for AndroidImageReader acquire fence";
  }
  return waited;
}

bool AndroidImageWrapper::BindToTexture(gl::GLContext* aGL, GLuint aTexture) {
  const auto& egl = gl::GLContextEGL::Cast(aGL)->mEgl;

  EGLClientBuffer buffer =
      egl->mLib->fGetNativeClientBufferANDROID(mHardwareBuffer);
  if (!buffer) {
    return false;
  }
  const EGLint attrs[] = {LOCAL_EGL_IMAGE_PRESERVED, LOCAL_EGL_TRUE,
                          LOCAL_EGL_NONE};
  EGLImage image = egl->fCreateImage(
      EGL_NO_CONTEXT, LOCAL_EGL_NATIVE_BUFFER_ANDROID, buffer, attrs);
  if (!image) {
    return false;
  }
  aGL->fBindTexture(LOCAL_GL_TEXTURE_EXTERNAL, aTexture);
  aGL->TexParams_SetClampNoMips(LOCAL_GL_TEXTURE_EXTERNAL);
  aGL->fEGLImageTargetTexture2D(LOCAL_GL_TEXTURE_EXTERNAL, image);
  egl->fDestroyImage(image);
  return true;
}

gfx::Matrix4x4 AndroidImageWrapper::GetCropTransform() const {
  gfx::Matrix4x4 transform;
  transform._11 = float(mCropRect.width) / mSize.width;
  transform._22 = float(mCropRect.height) / mSize.height;
  transform._41 = float(mCropRect.x) / mSize.width;
  transform._42 = float(mCropRect.y) / mSize.height;
  return transform;
}

bool AndroidImageWrapper::ReadTexImage(gl::GLContext* aGL,
                                       gfx::DataSourceSurface* aSurface) {
  if (!aGL->MakeCurrent() || !WaitForWriteFence(aGL)) {
    return false;
  }
  gl::ScopedTexture tex(aGL);
  gl::ScopedBindTexture bind(aGL, tex.Texture(), LOCAL_GL_TEXTURE_EXTERNAL);
  if (!BindToTexture(aGL, tex.Texture())) {
    return false;
  }
  const auto config = ShaderConfigFromTargetAndFormat(LOCAL_GL_TEXTURE_EXTERNAL,
                                                      aSurface->GetFormat());
  // Sample the acquired image's crop rectangle and scale it to the
  // destination surface.
  const bool success = aGL->ReadTexImageHelper()->ReadTexImage(
      aSurface, tex.Texture(), LOCAL_GL_TEXTURE_EXTERNAL, aSurface->GetSize(),
      GetCropTransform(), config.mFeatures, /* aYInvert */ false);
  if (!success) {
    // A failed readback may still have submitted a draw using this image.
    aGL->fFinish();
  }
  return success;
}

already_AddRefed<gfx::DataSourceSurface> AndroidImageWrapper::GetAsSurface(
    const gfx::IntSize& aSize, gfx::SurfaceFormat aFormat) {
  StaticMutexAutoLock lock(sAImageReadbackMutex);
  if (sAImageReadbackShuttingDown || !EnsureAImageSnapshotContext()) {
    return nullptr;
  }
  auto releaseContext = MakeScopeExit([]() MOZ_REQUIRES(sAImageReadbackMutex) {
    ReleaseAImageSnapshotContext();
  });
  RefPtr<gfx::DataSourceSurface> surface =
      gfx::Factory::CreateDataSourceSurface(aSize, aFormat, /* aZero */ true);
  if (!surface || !ReadTexImage(sAImageSnapshotContext, surface)) {
    return nullptr;
  }
  return surface.forget();
}

bool AndroidImageWrapper::SetReadFenceFd(UniqueFileHandle&& aFenceFd) {
  if (!aFenceFd) {
    return true;
  }

  UniqueFileHandle fence = std::move(aFenceFd);
  MutexAutoLock lock(mMutex);
  if (!mReadFenceFd) {
    mReadFenceFd = std::move(fence);
    return true;
  }

  auto merged = AndroidHardwareBuffer::TryMergeFences(mReadFenceFd, fence);
  if (!merged) {
    gfxCriticalNoteOnce << "Failed to merge AndroidImageReader read fences";
    return false;
  }
  mReadFenceFd = std::move(merged);
  return true;
}

/* static */
already_AddRefed<AndroidImageReader> AndroidImageReader::Create(
    GpuProcessAndroidImageReaderId aId) {
  if ((!XRE_IsGPUProcess() && !XRE_IsParentProcess()) ||
      !wr::RenderThread::Get()) {
    MOZ_ASSERT_UNREACHABLE("unexpected to be called");
    return nullptr;
  }

  auto imageReaderMap = layers::GpuProcessAndroidImageReaderMap::Get();
  if (!imageReaderMap) {
    return nullptr;
  }

  RefPtr<AImageReaderHandle> handle =
      AImageReaderHandle::Create(kMaxImageCount);
  if (!handle) {
    return nullptr;
  }

  RefPtr<AndroidImageReader> imageReader = new AndroidImageReader(aId, handle);
  // Register before listening so a failed start still unregisters in the
  // destructor.
  imageReaderMap->Register(imageReader);
  if (!handle->StartListening(imageReader)) {
    return nullptr;
  }

  return imageReader.forget();
}

AndroidImageReader::AndroidImageReader(GpuProcessAndroidImageReaderId aId,
                                       AImageReaderHandle* aReaderHandle)
    : mImageReaderId(aId.IsValid() ? aId
                                   : GpuProcessAndroidImageReaderId::GetNext()),
      mMonitor("mozilla.layers.AndroidImageReader.mMonitor"),
      mReaderHandle(aReaderHandle) {
  MOZ_ASSERT(mReaderHandle);
}

AndroidImageReader::~AndroidImageReader() {
  // The consumer holds this reader, so it is already gone.
  MOZ_ASSERT(!mImageConsumer);
  auto imageReaderMap = layers::GpuProcessAndroidImageReaderMap::Get();
  if (imageReaderMap) {
    imageReaderMap->Unregister(mImageReaderId);
  }
  // An in-flight frame callback takes mMonitor, so detach without holding it.
  // Acquired images, including the cached one, keep the handle alive.
  mReaderHandle->DetachOwner();
}

void AndroidImageReader::OnDecoderShutdown() {
  MonitorAutoLock lock(mMonitor);
  mState = State::Shutdown;
  mMonitor.NotifyAll();
}

bool AndroidImageReader::HasCurrentFrame(
    AndroidMediaCodecFrameId aFrameId) const {
  return mCurrentImage && mCurrentFrameId == aFrameId;
}

bool AndroidImageReader::HasCachedSelectedFrame() const {
  return mSelectedFrameId.isSome() && HasCurrentFrame(mSelectedFrameId.value());
}

void AndroidImageReader::NotifyFrameAvailable() {
  MonitorAutoLock lock(mMonitor);
  if (IsStopped()) {
    return;
  }
  // The notification wakes the waiter. The acquired image's frame ID tells
  // which codec frame it holds.
  mWaitingFrameAvailable = false;
  mMonitor.NotifyAll();
}

RefPtr<AndroidImageWrapper> AndroidImageReader::AcquireImage(
    AndroidMediaCodecFrameId aFrameId) {
  MonitorAutoLock lock(mMonitor);
  DoUpdateTexImage(aFrameId, CachePolicy::EvictOnFull);
  if (IsRemoteDisconnected() || !mCurrentImage || mCurrentFrameId < aFrameId) {
    return nullptr;
  }
  return mCurrentImage;
}

RefPtr<AndroidImageWrapper> AndroidImageReader::AcquireImageForCanvas(
    AndroidMediaCodecFrameId aFrameId) {
  MonitorAutoLock lock(mMonitor);
  // Retain the cached image in case it is cleared while waiting.
  RefPtr<AndroidImageWrapper> fallback = mCurrentImage;
  DoUpdateTexImage(aFrameId, CachePolicy::PreserveOnFull);
  // After decoder shutdown, the cached frame stays available to display users,
  // including canvas readback. Only an RDD disconnect drops it.
  if (IsRemoteDisconnected()) {
    return nullptr;
  }
  return mCurrentImage ? mCurrentImage : fallback;
}

void AndroidImageReader::MaybeRenderFirstFrame(
    AndroidMediaCodecFrameId aFrameId) {
  MonitorAutoLock lock(mMonitor);
  if (mState == State::Running) {
    mSelectedFrameId = Some(aFrameId);
  }
  if (!mCurrentImage) {
    DoUpdateTexImage(aFrameId, CachePolicy::EvictOnFull);
  }
}

RefPtr<AndroidImageConsumer> AndroidImageReader::GetOrCreateImageConsumer(
    gl::GLContext* aGL) {
  MOZ_ASSERT(wr::RenderThread::IsInRenderThread());
  MOZ_ASSERT(aGL);

  if (mImageConsumer) {
    // Consumers are created and destroyed on this thread, so this one is not
    // being destroyed.
    if (mImageConsumer->mGL == aGL) {
      return mImageConsumer;
    }
    MOZ_ASSERT_UNREACHABLE("unexpected GL context");
    return nullptr;
  }

  RefPtr<AndroidImageConsumer> imageConsumer =
      AndroidImageConsumer::Create(this, aGL);
  if (!imageConsumer) {
    MOZ_ASSERT_UNREACHABLE("unexpected to be called");
    return nullptr;
  }
  mImageConsumer = imageConsumer;
  return imageConsumer;
}

void AndroidImageReader::ForgetImageConsumer(AndroidImageConsumer* aConsumer) {
  MOZ_ASSERT(wr::RenderThread::IsInRenderThread());
  MOZ_ASSERT(mImageConsumer == aConsumer);
  mImageConsumer = nullptr;
}

void AndroidImageReader::DoUpdateTexImage(AndroidMediaCodecFrameId aFrameId,
                                          CachePolicy aCachePolicy) {
  MOZ_ASSERT(mReaderHandle->mAcquiredImageCount.load() <= kMaxImageCount);

  // Decoder shutdown only stops new codec releases. A frame that is already
  // queued can still be acquired for display. A late request for an earlier
  // frame must not render it, because the acquired image would replace the
  // newer cached frame, whose codec buffer has already been rendered and
  // cannot be rendered again.
  if (IsRemoteDisconnected() || mCurrentFrameId >= aFrameId) {
    return;
  }

  // Only one thread can update the reader at a time. Frame notifications can
  // wake this waiter before the active update finishes.
  if (mIsPendingNextImage) {
    const TimeStamp deadline =
        TimeStamp::Now() + TimeDuration::FromMilliseconds(20);
    while (mIsPendingNextImage && !IsRemoteDisconnected()) {
      const TimeDuration remaining = deadline - TimeStamp::Now();
      if (remaining <= TimeDuration()) {
        gfxCriticalNoteOnce << "Pending next image wait timeout";
        return;
      }
      mMonitor.Wait(remaining);
    }
  }
  // Another update may have acquired this frame or a newer one while this one
  // waited.
  if (IsRemoteDisconnected() || mCurrentFrameId >= aFrameId) {
    return;
  }
  MOZ_ASSERT(!mIsPendingNextImage);

  auto scopeExit = MakeScopeExit([&]() MOZ_REQUIRES(mMonitor) {
    mIsPendingNextImage = false;
    mMonitor.NotifyAll();
  });

  mIsPendingNextImage = true;

  // Set when the codec could not release the frame for this request.
  bool releaseFailed = false;
  // An earlier frame left outstanding by a timeout does not block this
  // request. Its image is dropped by frame ID if it arrives later.
  if (!IsPendingFrame(aFrameId)) {
    if (aCachePolicy == CachePolicy::PreserveOnFull &&
        mReaderHandle->mAcquiredImageCount >= kMaxImageCount) {
      return;
    }
    mPendingFrameId = Some(aFrameId);
    mWaitingFrameAvailable = true;
    const bool released = MaybeReleaseFrameToCodec(aFrameId,
                                                   /* aRender */ true);
    // Releasing the codec buffer drops the monitor. Recheck whether the
    // reader disconnected and whether the same frame is still pending before
    // handling the release result.
    if (IsRemoteDisconnected() || !IsPendingFrame(aFrameId)) {
      return;
    }
    if (!released) {
      // The decoder is shut down or no longer holds the frame. It may still
      // have rendered the frame before that, so try once without waiting.
      releaseFailed = true;
      mWaitingFrameAvailable = false;
    }
  }

  WaitForFrameNotification(TimeStamp::Now() +
                           TimeDuration::FromMilliseconds(20));

  // The wait releases the monitor. Recheck whether the reader disconnected or
  // the pending request was cleared before acquiring an image.
  if (IsRemoteDisconnected() || mPendingFrameId.isNothing()) {
    return;
  }

  // A successful acquisition caches the requested frame, or a newer frame that
  // replaced it in the queue.
  const auto result = EnsureImageCapacity(aCachePolicy)
                          ? AcquirePendingImage()
                          : AcquireImageResult::Failure;
  if (result == AcquireImageResult::Success) {
    return;
  }
  if (releaseFailed) {
    // Do not wait for a frame that the decoder may never render.
    ClearPendingFrame();
  } else if (result == AcquireImageResult::NoBufferAvailable) {
    // A notification for a dropped image can clear the wait flag. Re-arm the
    // wait for the next acquisition attempt and keep the pending frame.
    mWaitingFrameAvailable = true;
  }
}

void AndroidImageReader::WaitForFrameNotification(TimeStamp aDeadline) {
  while (mWaitingFrameAvailable && !IsStopped()) {
    const TimeDuration remaining = aDeadline - TimeStamp::Now();
    if (remaining <= TimeDuration()) {
      gfxCriticalNoteOnce << "UpdateTexImage wait timeout";
      // The caller still tries to acquire the image in case it was queued
      // before the notification arrived.
      return;
    }
    mMonitor.Wait(remaining);
  }
}

static Maybe<gfx::IntRect> GetImageCropRect(AImage* aImage,
                                            const gfx::IntSize& aSize) {
  AImageCropRect crop;
  if (aSize.IsEmpty() || AImage_getCropRect(aImage, &crop) != AMEDIA_OK ||
      crop.left < 0 || crop.top < 0 || crop.right <= crop.left ||
      crop.bottom <= crop.top || crop.right > aSize.width ||
      crop.bottom > aSize.height) {
    return Nothing();
  }
  return Some(gfx::IntRect(crop.left, crop.top, crop.right - crop.left,
                           crop.bottom - crop.top));
}

bool AndroidImageReader::EnsureImageCapacity(CachePolicy aCachePolicy) {
  if (mReaderHandle->mAcquiredImageCount.load() < kMaxImageCount) {
    return true;
  }
  // Respect the canvas fallback policy and retain the selected image after
  // the producer shuts down.
  if (aCachePolicy == CachePolicy::PreserveOnFull ||
      (mState != State::Running && HasCachedSelectedFrame())) {
    return false;
  }
  // Release only the replaceable cache. Consumers retain their own images.
  mCurrentImage = nullptr;
  return mReaderHandle->mAcquiredImageCount.load() < kMaxImageCount;
}

AndroidImageReader::AcquireImageResult
AndroidImageReader::AcquirePendingImage() {
  if (IsRemoteDisconnected()) {
    return AcquireImageResult::Failure;
  }
  MOZ_ASSERT(mPendingFrameId.isSome());
  // Acquisition is also allowed before OnFrameAvailable after a timeout.

  AImage* image = nullptr;
  UniqueFileHandle fence;
  Maybe<AndroidMediaCodecFrameId> imageFrameId;
  while (true) {
    const media_status_t ret = AImageReader_acquireNextImageAsync(
        mReaderHandle->mAImageReader, &image, getter_Transfers(fence));
    // XXX Add AImageReader_acquireLatestImageAsync() usage

    switch (ret) {
      case AMEDIA_ERROR_INVALID_PARAMETER:
        MOZ_ASSERT_UNREACHABLE("unexpected to be called");
        return AcquireImageResult::Failure;
      case AMEDIA_IMGREADER_MAX_IMAGES_ACQUIRED:
        // Consumers can still hold the acquired images. Keep the pending frame
        // so the next update can acquire it after an image is released.
        return AcquireImageResult::Failure;
      case AMEDIA_IMGREADER_NO_BUFFER_AVAILABLE:
        return AcquireImageResult::NoBufferAvailable;
      case AMEDIA_ERROR_UNKNOWN:
        return AcquireImageResult::Failure;
      case AMEDIA_OK:
        break;
      default:
        MOZ_ASSERT_UNREACHABLE("unexpected to be called");
        return AcquireImageResult::Failure;
    }

    if (!image) {
      return AcquireImageResult::Failure;
    }

    int64_t timestamp = 0;
    imageFrameId = AImage_getTimestamp(image, &timestamp) == AMEDIA_OK
                       ? FrameIdFromTimestamp(timestamp)
                       : Nothing();
    if (imageFrameId && *imageFrameId >= mPendingFrameId.value()) {
      break;
    }
    // Drop a late image for an earlier request, or a buffer that the decoder
    // did not render, such as a blank frame queued on codec stop.
    AImage_deleteAsync(image, fence.release());
  }
  // A newer frame means the pending one was replaced in the queue and cannot
  // arrive. This buffer has been consumed even if importing it fails.
  const AndroidMediaCodecFrameId frameId = *imageFrameId;
  ClearPendingFrame();

  AHardwareBuffer* nativeBuffer = nullptr;
  media_status_t result = AImage_getHardwareBuffer(image, &nativeBuffer);
  if (!nativeBuffer) {
    gfxCriticalNoteOnce << "AImage_getHardwareBuffer failed"
                        << static_cast<int32_t>(result);
    AImage_deleteAsync(image, fence.release());
    return AcquireImageResult::Failure;
  }

  AHardwareBuffer_Desc bufferInfo = {};
  AHardwareBuffer_describe(nativeBuffer, &bufferInfo);

  const gfx::IntSize size = gfx::IntSize(bufferInfo.width, bufferInfo.height);
  // XXX
  const gfx::SurfaceFormat format = gfx::SurfaceFormat::R8G8B8X8;

  auto crop = GetImageCropRect(image, size);
  if (!crop) {
    AImage_deleteAsync(image, fence.release());
    return AcquireImageResult::Failure;
  }
  mCurrentImage =
      new AndroidImageWrapper(mReaderHandle, image, nativeBuffer, size, format,
                              std::move(fence), *crop);
  mCurrentFrameId = frameId;

  MOZ_ASSERT(mReaderHandle->mAcquiredImageCount.load() <= kMaxImageCount);

  return AcquireImageResult::Success;
}

bool AndroidImageReader::MaybeReleaseFrameToCodec(
    const AndroidMediaCodecFrameId aFrameId, const bool aRender) {
  mMonitor.AssertCurrentThreadOwns();
  if (IsStopped()) {
    return false;
  }
  if (mRemoteState.isSome()) {
    // Copy the handle under mMonitor, then unlock before calling Binder so
    // frame notifications and release-failure callbacks can update the reader.
    const int64_t handle = mRemoteState->mHandle;
    MonitorAutoUnlock unlock(mMonitor);
    // Binder reports whether it accepted the request. RDD reports render
    // failures asynchronously.
    return java::RemoteSurfaceAllocator::ReleaseImageReaderFrame(
        handle, int64_t(mImageReaderId.mId), int64_t(aFrameId.mId), aRender);
  }

  // Local callbacks can reenter the reader and return the codec release result.
  MonitorAutoUnlock unlock(mMonitor);
  return ImageReaderFrameRegistry::ReleaseFrame(mImageReaderId.mId,
                                                aFrameId.mId, aRender);
}

static StaticMutex sImageReaderMapMutex;
static StaticRefPtr<GpuProcessAndroidImageReaderMap> sImageReaderMap
    MOZ_GUARDED_BY(sImageReaderMapMutex);

/* static */
RefPtr<GpuProcessAndroidImageReaderMap> GpuProcessAndroidImageReaderMap::Get() {
  StaticMutexAutoLock lock(sImageReaderMapMutex);
  return sImageReaderMap.get();
}

/* static */
RefPtr<AndroidImageReader> GpuProcessAndroidImageReaderMap::LookupImageReader(
    GpuProcessAndroidImageReaderId aImageReaderId) {
  auto map = Get();
  return map ? map->GetImageReader(aImageReaderId) : nullptr;
}

/* static */
void GpuProcessAndroidImageReaderMap::Init() {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_ASSERT(XRE_IsGPUProcess() || XRE_IsParentProcess());
  NativeImageReaderAllocator::Init();

  {
    StaticMutexAutoLock lock(sAImageReadbackMutex);
    MOZ_ASSERT(!sAImageSnapshotContext);
    sAImageReadbackShuttingDown = false;
  }
  {
    StaticMutexAutoLock lock(sImageReaderMapMutex);
    MOZ_ASSERT(!sImageReaderMap);
    sImageReaderMap = new GpuProcessAndroidImageReaderMap();
  }
  {
    auto readers = sRemoteReaders.Lock();
    readers->mShuttingDown = false;
  }
}

/* static */
void GpuProcessAndroidImageReaderMap::Shutdown() {
  MOZ_ASSERT(NS_IsMainThread());

  RemoteReaders readers;
  {
    auto remoteReaders = sRemoteReaders.Lock();
    remoteReaders->mShuttingDown = true;
    readers.swap(remoteReaders->mReaders);
  }
  for (auto& [handle, reader] : readers) {
    reader->DisconnectRemote();
  }
  readers.clear();

  // Detach the singleton under the same lock used to acquire references.
  // In-flight callers can finish, and the last reference is released unlocked.
  RefPtr<GpuProcessAndroidImageReaderMap> map;
  {
    StaticMutexAutoLock lock(sImageReaderMapMutex);
    map = sImageReaderMap.forget();
  }

  // Wait for any readback to release the context before destroying it here.
  StaticMutexAutoLock lock(sAImageReadbackMutex);
  sAImageReadbackShuttingDown = true;
  DestroyAImageSnapshotContext();
}

GpuProcessAndroidImageReaderMap::GpuProcessAndroidImageReaderMap()
    : mMonitor("GpuProcessAndroidImageReaderMap.mMonitor") {}

GpuProcessAndroidImageReaderMap::~GpuProcessAndroidImageReaderMap() = default;

void GpuProcessAndroidImageReaderMap::Register(
    AndroidImageReader* aImageReader) {
  MOZ_ASSERT(aImageReader);

  if (!aImageReader) {
    MOZ_ASSERT_UNREACHABLE("unexpected to be called");
    return;
  }

  MonitorAutoLock lock(mMonitor);

  auto it = mImageReaders.find(aImageReader->mImageReaderId);
  if (it != mImageReaders.end()) {
    MOZ_ASSERT_UNREACHABLE("unexpected to be called");
    return;
  }

  mImageReaders.emplace(aImageReader->mImageReaderId,
                        ThreadSafeWeakPtr<AndroidImageReader>(aImageReader));
}

void GpuProcessAndroidImageReaderMap::Unregister(
    GpuProcessAndroidImageReaderId aImageReaderId) {
  MonitorAutoLock lock(mMonitor);

  const auto it = mImageReaders.find(aImageReaderId);
  MOZ_ASSERT(it != mImageReaders.end());
  if (it == mImageReaders.end()) {
    MOZ_ASSERT_UNREACHABLE("unexpected to be called");
    return;
  }
  mImageReaders.erase(it);
}

RefPtr<AndroidImageReader> GpuProcessAndroidImageReaderMap::GetImageReader(
    GpuProcessAndroidImageReaderId aImageReaderId) {
  MonitorAutoLock lock(mMonitor);

  const auto it = mImageReaders.find(aImageReaderId);
  if (it == mImageReaders.end()) {
    return nullptr;
  }
  // The caller releases the returned reference after mMonitor is unlocked.
  return RefPtr<AndroidImageReader>(it->second);
}

}  // namespace layers
}  // namespace mozilla
