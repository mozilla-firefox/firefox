/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef MOZILLA_LAYERS_AndroidImageReader
#define MOZILLA_LAYERS_AndroidImageReader

#include <unordered_map>

#include "GLImages.h"
#include "ImageContainer.h"
#include "mozilla/Atomics.h"
#include "mozilla/Maybe.h"
#include "mozilla/Monitor.h"
#include "mozilla/RefPtr.h"
#include "mozilla/StaticPtr.h"
#include "mozilla/ThreadSafeWeakPtr.h"
#include "mozilla/TimeStamp.h"
#include "mozilla/UniquePtrExtensions.h"
#include "mozilla/gfx/2D.h"
#include "mozilla/gfx/Types.h"
#include "mozilla/java/GeckoSurfaceWrappers.h"
#include "mozilla/layers/LayersSurfaces.h"
#include "mozilla/layers/LayersTypes.h"
#include "nsISupportsImpl.h"

struct AHardwareBuffer;
struct AImage;
struct AImageReader;
struct ANativeWindow;

namespace mozilla {

namespace layers {

class AndroidImageConsumer;
class AndroidImageReader;

// AImages carry no frame ID, but the render timestamp passed to MediaCodec
// reaches AImage_getTimestamp() unchanged, so it carries the frame ID instead.
// The tag bit keeps timestamps set by others, such as the system time, from
// being taken for a frame ID.
constexpr int64_t kFrameIdTimestampTag = int64_t(1) << 62;

inline int64_t FrameIdToTimestamp(AndroidMediaCodecFrameId aFrameId) {
  MOZ_ASSERT(uint64_t(aFrameId) < uint64_t(kFrameIdTimestampTag));
  return kFrameIdTimestampTag | int64_t(uint64_t(aFrameId));
}

inline Maybe<AndroidMediaCodecFrameId> FrameIdFromTimestamp(
    int64_t aTimestamp) {
  if ((aTimestamp & ~(kFrameIdTimestampTag - 1)) != kFrameIdTimestampTag) {
    return Nothing();
  }
  return Some(AndroidMediaCodecFrameId{
      uint64_t(aTimestamp & (kFrameIdTimestampTag - 1))});
}

/**
 * Common codec-side API for a compositor-owned AndroidImageReader. The base
 * class holds the output Surface, registers frame callbacks, and tracks the
 * frame selected for display.
 * The local client forwards GPU decoder requests directly to the reader.
 * The remote client forwards RDD decoder requests through SurfaceAllocator.
 * Image acquisition and readback run in the compositor process.
 */
class AndroidImageReaderClient {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(AndroidImageReaderClient);
  static already_AddRefed<AndroidImageReaderClient> Create();
  virtual bool IsValid() const;
  java::sdk::Surface::LocalRef GetSurface() const;
  void OnFrameSelected(AndroidMediaCodecFrameId aFrameId);
  void DiscardFrames();

  // The frame selected for display. The decoder renders it when it releases
  // the codec buffers, so the compositor can still acquire it after decoder
  // shutdown.
  Maybe<AndroidMediaCodecFrameId> GetSelectedFrame();

  // Retire the codec producer when the decoder shuts down. Display users that
  // hold the compositor-side reader keep its cached image.
  virtual void Shutdown() = 0;

  void RegisterFrame(
      AndroidMediaCodecFrameId aFrameId,
      UniquePtr<SurfaceTextureImage::SetCurrentCallback> aCallback);
  void ForgetFrame(AndroidMediaCodecFrameId aFrameId);

  const GpuProcessAndroidImageReaderId mImageReaderId;

 protected:
  AndroidImageReaderClient(GpuProcessAndroidImageReaderId aId,
                           java::sdk::Surface::LocalRef aSurface);
  virtual ~AndroidImageReaderClient() = default;
  // Derived destructors unregister before releasing the reader or allocation.
  void UnregisterReader();

 private:
  virtual void RenderFirstFrame(AndroidMediaCodecFrameId aFrameId) = 0;
  const java::sdk::Surface::GlobalRef mOutputSurface;
  Mutex mSelectionMutex{"AndroidImageReaderClient::mSelectionMutex"};
  // Reject delayed OnSetCurrent notifications for frames from before a flush.
  AndroidMediaCodecFrameId mDiscardedThrough MOZ_GUARDED_BY(mSelectionMutex);
  Maybe<AndroidMediaCodecFrameId> mSelectedFrameId
      MOZ_GUARDED_BY(mSelectionMutex);
};

/**
 * Identifies a decoded frame and retains its codec-side ImageReader client.
 * OnSetCurrent selects the frame for display and requests the reader's first
 * image. Destruction asks the client to release the codec buffer without
 * rendering if its callback is unconsumed.
 */
class AndroidImageReaderImage final : public Image {
 public:
  AndroidImageReaderImage(AndroidImageReaderClient* aClient,
                          const gfx::IntSize& aSize, bool aHasAlpha);
  gfx::IntSize GetSize() const override { return mSize; }

  gl::OriginPos GetOriginPos() const { return gl::OriginPos::TopLeft; }

  already_AddRefed<gfx::SourceSurface> GetAsSourceSurface() override {
    return nullptr;
  }

  nsresult BuildSurfaceDescriptorBuffer(
      SurfaceDescriptorBuffer& aSdBuffer, BuildSdbFlags aFlags,
      const std::function<MemoryOrShmem(uint32_t)>& aAllocate) override;

  AndroidImageReaderImage* AsAndroidImageReaderImage() override { return this; }

  Maybe<SurfaceDescriptor> GetDesc() override;

  void OnSetCurrent() override;

  void RegisterSetCurrentCallback(
      UniquePtr<SurfaceTextureImage::SetCurrentCallback> aCallback) {
    mClient->RegisterFrame(mFrameId, std::move(aCallback));
  }

  const GpuProcessAndroidImageReaderId mImageReaderId;
  const AndroidMediaCodecFrameId mFrameId;
  const gfx::IntSize mSize;
  const bool mHasAlpha;

 private:
  virtual ~AndroidImageReaderImage();

  const RefPtr<AndroidImageReaderClient> mClient;
};

/**
 * Owns the native AImageReader for an AndroidImageReader. AImageReader_delete()
 * returns acquired images to the system without a fence, so acquired images
 * hold this instead of the AndroidImageReader. This keeps the native reader
 * alive for them without a reference cycle through the reader's cached image.
 * It is also the frame listener context, because callbacks posted before the
 * listener is removed are still delivered until AImageReader_delete() returns.
 */
class AImageReaderHandle final {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(AImageReaderHandle)

  static already_AddRefed<AImageReaderHandle> Create(int32_t aMaxImages);

  // Forwards frame notifications to aOwner until DetachOwner() is called.
  bool StartListening(AndroidImageReader* aOwner) MOZ_EXCLUDES(mMutex);
  // Waits for an in-flight frame callback. Later callbacks are ignored.
  void DetachOwner() MOZ_EXCLUDES(mMutex);

  AImageReader* const mAImageReader;
  // Owned by mAImageReader.
  ANativeWindow* const mNativeWindow;
  mozilla::Atomic<int32_t> mAcquiredImageCount{0};

 private:
  AImageReaderHandle(AImageReader* aReader, ANativeWindow* aWindow);
  // Deletion waits for an in-flight frame callback, which takes mMutex and the
  // owner's monitor. Do not drop the last reference while holding either.
  ~AImageReaderHandle();

  static void OnFrameAvailable(void* aContext, AImageReader* aReader);

  Mutex mMutex;
  AndroidImageReader* mOwner MOZ_GUARDED_BY(mMutex);
};

/**
 * A class wraps AHardwareBuffer and AImage. The class is used by
 * AndroidImageReader user to access them.
 */
class AndroidImageWrapper {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(AndroidImageWrapper);

  explicit AndroidImageWrapper(AImageReaderHandle* aReaderHandle,
                               AImage* aImage, AHardwareBuffer* aHardwareBuffer,
                               const gfx::IntSize aSize,
                               const gfx::SurfaceFormat aFormat,
                               mozilla::UniqueFileHandle&& aWriteFenceFd,
                               const gfx::IntRect& aCropRect);

  // Wait on the current GL context before sampling this acquired image.
  bool WaitForWriteFence(gl::GLContext* aGL);
  // Requires a current EGL context. The caller must wait on the write fence
  // before sampling.
  bool BindToTexture(gl::GLContext* aGL, GLuint aTexture);

  // Maps normalized coordinates of the crop rect to the whole buffer.
  gfx::Matrix4x4 GetCropTransform() const;

  bool ReadTexImage(gl::GLContext* aGL, gfx::DataSourceSurface* aSurface);
  already_AddRefed<gfx::DataSourceSurface> GetAsSurface(
      const gfx::IntSize& aSize, gfx::SurfaceFormat aFormat);

  // On failure the existing fence is preserved; the caller must complete
  // its GL reads before dropping its reference to this image.
  bool SetReadFenceFd(UniqueFileHandle&& aFenceFd);

  const AHardwareBuffer* mHardwareBuffer;
  const gfx::IntSize mSize;
  const gfx::IntRect mCropRect;
  const gfx::SurfaceFormat mFormat;

 protected:
  ~AndroidImageWrapper();

  Mutex mMutex;

  const RefPtr<AImageReaderHandle> mReaderHandle;
  AImage* mImage;
  const mozilla::UniqueFileHandle mWriteFenceFd MOZ_GUARDED_BY(mMutex);
  mozilla::UniqueFileHandle mReadFenceFd MOZ_GUARDED_BY(mMutex);
};

/**
 * AndroidImageReader is a wrapper of AImageReader. It gets AImage, an opaque
 * type that allows direct application access to image data rendered into a
 * ANativeWindow. And it allows to get AHardwareBuffer from AImage.
 * AHardwareBuffer wraps android GraphicBuffer.
 */
class AndroidImageReader final
    : public SupportsThreadSafeWeakPtr<AndroidImageReader> {
 public:
  MOZ_DECLARE_REFCOUNTED_TYPENAME(AndroidImageReader)

  virtual ~AndroidImageReader();

  static already_AddRefed<AndroidImageReader> Create(
      GpuProcessAndroidImageReaderId aId = {});

  // Entry points used by the compositor-side remote Surface allocator.
  // InitRemote is called once before the allocator publishes the reader
  // under its remote handle.
  void InitRemote(int64_t aHandle);
  void NotifyRemoteFrameReleaseFailed(AndroidMediaCodecFrameId aFrameId);
  void DisconnectRemote();

  // Stop requesting output from the decoder. Display users that hold this
  // reader can still use its cached image, which is released with the reader.
  void OnDecoderShutdown();

  // Retain the requested frame before releasing the monitor. A newer cached
  // frame supersedes an earlier requested one and is returned instead.
  RefPtr<AndroidImageWrapper> AcquireImage(AndroidMediaCodecFrameId aFrameId);

  // Remote Canvas can use the last acquired image if the target is unavailable.
  RefPtr<AndroidImageWrapper> AcquireImageForCanvas(
      AndroidMediaCodecFrameId aFrameId);

  void MaybeRenderFirstFrame(AndroidMediaCodecFrameId aFrameId);

  ANativeWindow* GetANativeWindow() const {
    return mReaderHandle->mNativeWindow;
  }

  // Returns the consumer shared by this reader's render texture hosts, and
  // creates it on first use. Render thread only.
  RefPtr<AndroidImageConsumer> GetOrCreateImageConsumer(gl::GLContext* aGL);

  // Allow WebRender and Remote Canvas to hold different acquired images at
  // the same time.
  static constexpr int32_t kMaxImageCount = 2;
  const GpuProcessAndroidImageReaderId mImageReaderId;

 protected:
  friend class AImageReaderHandle;
  friend class AndroidImageConsumer;

  AndroidImageReader(GpuProcessAndroidImageReaderId aId,
                     AImageReaderHandle* aReaderHandle);

  // Called by the consumer's destructor on the render thread.
  void ForgetImageConsumer(AndroidImageConsumer* aConsumer);

  enum class AcquireImageResult { Success, NoBufferAvailable, Failure };
  // Drops images for earlier frames and images without a frame ID.
  AcquireImageResult AcquirePendingImage() MOZ_REQUIRES(mMonitor);

  // An RDD disconnect blocks further updates independently of this state.
  enum class State {
    // Ordinary frame acquisition can request output from the decoder.
    Running,
    // Decoder shutdown blocks new output requests. Display users can still
    // use the cached frame, and a frame that is already queued can still be
    // acquired for display.
    Shutdown
  };
  enum class CachePolicy {
    // When all acquisition slots are in use, keep the cached image available
    // as a Remote Canvas fallback and stop this acquisition attempt.
    PreserveOnFull,
    // When all acquisition slots are in use, try dropping the cached image
    // reference to free a slot. Keep a matching selected image after decoder
    // shutdown.
    EvictOnFull,
  };

  bool IsStopped() const MOZ_REQUIRES(mMonitor) {
    return mState == State::Shutdown || IsRemoteDisconnected();
  }
  bool HasCurrentFrame(AndroidMediaCodecFrameId aFrameId) const
      MOZ_REQUIRES(mMonitor);
  bool HasCachedSelectedFrame() const MOZ_REQUIRES(mMonitor);
  bool EnsureImageCapacity(CachePolicy aCachePolicy) MOZ_REQUIRES(mMonitor);

  void NotifyFrameAvailable();

  bool MaybeReleaseFrameToCodec(const AndroidMediaCodecFrameId aFrameId,
                                const bool aRender) MOZ_REQUIRES(mMonitor);

  // Waits until the notification is received, the pending request is
  // cleared, the reader stops, or the deadline expires.
  void WaitForFrameNotification(TimeStamp aDeadline) MOZ_REQUIRES(mMonitor);
  bool IsPendingFrame(AndroidMediaCodecFrameId aFrameId) const
      MOZ_REQUIRES(mMonitor) {
    return mPendingFrameId.isSome() && mPendingFrameId.value() == aFrameId;
  }
  void ClearPendingFrame() MOZ_REQUIRES(mMonitor);
  bool IsRemoteDisconnected() const MOZ_REQUIRES(mMonitor) {
    return mRemoteState.isSome() && mRemoteState->mDisconnected;
  }
  // Marks the remote reader as disconnected and drops its cached image.
  void DisconnectRemoteLocked() MOZ_REQUIRES(mMonitor);

  struct RemoteState {
    explicit RemoteState(int64_t aHandle) : mHandle(aHandle) {}

    const int64_t mHandle;
    bool mDisconnected = false;
  };

  Monitor mMonitor;
  // Only remote readers have this state. Disconnection is terminal, so keep
  // the state with mDisconnected set for the rest of the reader's lifetime.
  Maybe<RemoteState> mRemoteState MOZ_GUARDED_BY(mMonitor);

  const RefPtr<AImageReaderHandle> mReaderHandle;
  // Not a strong reference, because the consumer holds this reader. The
  // consumer clears it in its destructor, so it never dangles. It is created,
  // used and destroyed only on the render thread, so it needs no lock.
  AndroidImageConsumer* mImageConsumer = nullptr;
  AndroidMediaCodecFrameId mCurrentFrameId MOZ_GUARDED_BY(mMonitor);
  // Can be released while holding mMonitor, without temporarily unlocking it,
  // even though the frame callback takes mMonitor. Releasing an image only
  // deletes its AImage, which does not wait for the callback. Deleting the
  // native AImageReader would wait for it, but cannot happen here, because
  // this reader holds mReaderHandle.
  RefPtr<AndroidImageWrapper> mCurrentImage MOZ_GUARDED_BY(mMonitor);
  // The most recently requested frame, until its image or a newer one is
  // acquired or the request is cleared. A new request replaces it. A
  // frame-available notification or notification wait timeout leaves it.
  Maybe<AndroidMediaCodecFrameId> mPendingFrameId MOZ_GUARDED_BY(mMonitor);
  bool mWaitingFrameAvailable MOZ_GUARDED_BY(mMonitor) = false;
  bool mIsPendingNextImage MOZ_GUARDED_BY(mMonitor) = false;
  State mState MOZ_GUARDED_BY(mMonitor) = State::Running;
  // Frame selected for display. When acquisition slots are full, retain a
  // matching cached image after decoder shutdown.
  Maybe<AndroidMediaCodecFrameId> mSelectedFrameId MOZ_GUARDED_BY(mMonitor);

 private:
  void DoUpdateTexImage(AndroidMediaCodecFrameId aFrameId,
                        CachePolicy aCachePolicy) MOZ_REQUIRES(mMonitor);
};

/**
 * Indexes the AndroidImageReaders of the compositing process (GPU or parent)
 * by GpuProcessAndroidImageReaderId. It holds only weak references.
 */
class GpuProcessAndroidImageReaderMap final {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(GpuProcessAndroidImageReaderMap)

  static void Init();
  static void Shutdown();

  GpuProcessAndroidImageReaderMap();

  // Keep the map alive for callers that overlap Shutdown().
  static RefPtr<GpuProcessAndroidImageReaderMap> Get();
  // Returns null if the reader is gone, or if there is no map in this process.
  static RefPtr<AndroidImageReader> LookupImageReader(
      GpuProcessAndroidImageReaderId aImageReaderId);

  void Register(AndroidImageReader* aImageReader);
  void Unregister(GpuProcessAndroidImageReaderId aImageReaderId);

 private:
  ~GpuProcessAndroidImageReaderMap();

  RefPtr<AndroidImageReader> GetImageReader(
      GpuProcessAndroidImageReaderId aImageReaderId);

  // Never release a strong reader reference while holding this monitor. The
  // reader's destructor takes it to unregister the reader.
  Monitor mMonitor;
  std::unordered_map<GpuProcessAndroidImageReaderId,
                     ThreadSafeWeakPtr<AndroidImageReader>,
                     GpuProcessAndroidImageReaderId::HashFn>
      mImageReaders MOZ_GUARDED_BY(mMonitor);
};

}  // namespace layers
}  // namespace mozilla

#endif
