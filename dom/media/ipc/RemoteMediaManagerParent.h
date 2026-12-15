/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
#ifndef include_dom_media_ipc_RemoteMediaManagerParent_h
#define include_dom_media_ipc_RemoteMediaManagerParent_h

#include "GPUVideoImage.h"
#include "mozilla/PRemoteMediaManagerParent.h"
#include "mozilla/dom/ipc/IdType.h"
#include "mozilla/layers/VideoBridgeChild.h"

namespace mozilla {

class PDMFactory;
class PMFCDMParent;
class PMFMediaEngineParent;

class RemoteMediaManagerParent final : public PRemoteMediaManagerParent,
                                       public layers::IGPUVideoSurfaceManager {
  friend class PRemoteMediaManagerParent;

 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(RemoteMediaManagerParent, override)

  static bool CreateForContent(Endpoint<PRemoteMediaManagerParent>&& aEndpoint,
                               dom::ContentParentId aContentId);

  static bool CreateVideoBridgeToOtherProcess(
      Endpoint<layers::PVideoBridgeChild>&& aEndpoint);

  // Must be called on manager thread.
  // Store the image so that it can be used out of process. Will be released
  // when DeallocateSurfaceDescriptor is called.
  void StoreImage(const SurfaceDescriptorGPUVideo& aSD, layers::Image* aImage,
                  layers::TextureClient* aTexture);

  // IGPUVideoSurfaceManager methods
  already_AddRefed<gfx::SourceSurface> Readback(
      const SurfaceDescriptorGPUVideo& aSD) override {
    MOZ_ASSERT_UNREACHABLE("Not usable from the parent");
    return nullptr;
  }
  already_AddRefed<layers::Image> ReadbackYCbCr(
      const SurfaceDescriptorGPUVideo& aSD) override {
    MOZ_ASSERT_UNREACHABLE("Not usable from the parent");
    return nullptr;
  }
  already_AddRefed<layers::Image> TransferToImage(
      const SurfaceDescriptorGPUVideo& aSD, const gfx::IntSize& aSize,
      const gfx::ColorDepth& aColorDepth,
      const Maybe<gfx::ChromaSubsampling>& aChromaSubsampling,
      gfx::YUVColorSpace aYUVColorSpace, gfx::ColorSpace2 aColorPrimaries,
      gfx::TransferFunction aTransferFunction,
      gfx::ColorRange aColorRange) override;
  void DeallocateSurfaceDescriptor(
      const SurfaceDescriptorGPUVideo& aSD) override;

  void OnSetCurrent(const SurfaceDescriptorGPUVideo& aSD) override {
    MOZ_ASSERT_UNREACHABLE("Not usable from the parent");
  }

  static bool StartupThreads();
  static void ShutdownThreads();

  static void ShutdownVideoBridge();

  static bool OnManagerThread();
  static void Dispatch(already_AddRefed<nsIRunnable> aRunnable);

  // Can be called from manager thread only
  PDMFactory& EnsurePDMFactory();

  const dom::ContentParentId& GetContentId() const { return mContentId; }

 protected:
  already_AddRefed<PRemoteDecoderParent> AllocPRemoteDecoderParent(
      const RemoteDecoderInfoIPDL& aRemoteDecoderInfo,
      const CreateDecoderParams::OptionSet& aOptions,
      const Maybe<uint64_t>& aMediaEngineId,
      const Maybe<TrackingId>& aTrackingId, PRemoteCDMParent* aCDM);

  already_AddRefed<PRemoteEncoderParent> AllocPRemoteEncoderParent(
      const EncoderConfig& aConfig);

  already_AddRefed<PMFMediaEngineParent> AllocPMFMediaEngineParent();

  already_AddRefed<PMFCDMParent> AllocPMFCDMParent(const nsAString& aKeySystem);

  already_AddRefed<PRemoteCDMParent> AllocPRemoteCDMParent(
      const nsAString& aKeySystem);

  mozilla::ipc::IPCResult RecvReadback(const SurfaceDescriptorGPUVideo& aSD,
                                       SurfaceDescriptor* aResult);
  mozilla::ipc::IPCResult RecvReadbackYCbCr(
      const SurfaceDescriptorGPUVideo& aSD, SurfaceDescriptor* aResult);
  mozilla::ipc::IPCResult RecvDeallocateSurfaceDescriptorGPUVideo(
      const SurfaceDescriptorGPUVideo& aSD);
  mozilla::ipc::IPCResult RecvOnSetCurrent(
      const SurfaceDescriptorGPUVideo& aSD);
  mozilla::ipc::IPCResult RecvCheckVideoDecodeSupport(
      const VideoDecoderInfoIPDL& aInfo,
      const CreateDecoderParams::OptionSet& aOptions,
      CheckVideoDecodeSupportResolver&& aResolver);

  void ActorDestroy(mozilla::ipc::IProtocol::ActorDestroyReason) override;

 private:
  RemoteMediaManagerParent(nsISerialEventTarget* aThread,
                           dom::ContentParentId aContentId);
  ~RemoteMediaManagerParent();

  void Open(Endpoint<PRemoteMediaManagerParent>&& aEndpoint);

  // Reads the image stored for aSD into a shmem; null_t on failure, or if
  // aFlags allows YCbCr and the image has no planes.
  void ReadbackToShmem(const SurfaceDescriptorGPUVideo& aSD,
                       layers::Image::BuildSdbFlags aFlags,
                       SurfaceDescriptor* aResult);

  std::map<uint64_t, RefPtr<layers::Image>> mImageMap;
  std::map<uint64_t, RefPtr<layers::TextureClient>> mTextureMap;

  nsCOMPtr<nsISerialEventTarget> mThread;
  RefPtr<PDMFactory> mPDMFactory;
  dom::ContentParentId mContentId;
  class CheckDecodeSupportPolicy;
  // Lets this content process create one decoder at a time to check decode
  // support, and none once the actor is destroyed.
  const RefPtr<CheckDecodeSupportPolicy> mCheckDecodeSupportPolicy;
};

}  // namespace mozilla

#endif  // include_dom_media_ipc_RemoteMediaManagerParent_h
