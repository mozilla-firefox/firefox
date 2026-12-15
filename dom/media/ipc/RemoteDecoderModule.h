/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
#ifndef include_dom_media_ipc_RemoteDecoderModule_h
#define include_dom_media_ipc_RemoteDecoderModule_h
#include "PlatformDecoderModule.h"

namespace mozilla {

enum class RemoteMediaIn;

// A decoder module that proxies decoding to either GPU or RDD process.
class RemoteDecoderModule : public PlatformDecoderModule {
  template <typename T, typename... Args>
  friend already_AddRefed<T> MakeAndAddRef(Args&&...);

 public:
  const char* Name() const override;
  static already_AddRefed<PlatformDecoderModule> Create(
      RemoteMediaIn aLocation);

  media::DecodeSupportSet SupportsMimeType(
      const nsACString& aMimeType,
      DecoderDoctorDiagnostics* aDiagnostics) const override;

  media::DecodeSupportSet Supports(
      const SupportDecoderParams& aParams,
      DecoderDoctorDiagnostics* aDiagnostics) const override;

  RefPtr<SupportsDecoderPromise> SupportsAsync(
      const SupportDecoderParams& aParams) const override;

  RefPtr<QueryDecodeSupportPromise> QueryDecodeSupport(
      const SupportDecoderParams& aParams) const override;

  RefPtr<CreateDecoderPromise> AsyncCreateDecoder(
      const CreateDecoderParams& aParams) override;

 private:
  explicit RemoteDecoderModule(RemoteMediaIn aLocation);

  const RemoteMediaIn mLocation;
};

}  // namespace mozilla

#endif  // include_dom_media_ipc_RemoteDecoderModule_h
