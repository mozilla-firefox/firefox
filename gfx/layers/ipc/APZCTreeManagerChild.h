/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_layers_APZCTreeManagerChild_h
#define mozilla_layers_APZCTreeManagerChild_h

#include "mozilla/layers/APZBridge.h"
#include "mozilla/layers/GeckoContentControllerTypes.h"
#include "mozilla/layers/IAPZCTreeManager.h"
#include "mozilla/layers/PAPZCTreeManagerChild.h"

namespace mozilla {
namespace layers {

class APZChild;
class APZBridgeChild;
class RemoteCompositorSession;

class APZCTreeManagerChild final : public IAPZCTreeManager,
                                   public PAPZCTreeManagerChild {
  friend class PAPZCTreeManagerChild;
  using TapType = GeckoContentController_TapType;

 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(APZCTreeManagerChild, final);

  APZCTreeManagerChild();

  void SetCompositorSession(RemoteCompositorSession* aSession);
  void SetBridge(RefPtr<APZBridgeChild>&& aBridge);
  void Destroy();

  void ZoomToRect(const ScrollableLayerGuid& aGuid,
                  const ZoomTarget& aZoomTarget,
                  const uint32_t aFlags = DEFAULT_BEHAVIOR) override;

  void ContentReceivedInputBlock(uint64_t aInputBlockId,
                                 bool aPreventDefault) override;

  void SetTargetAPZC(uint64_t aInputBlockId,
                     const nsTArray<ScrollableLayerGuid>& aTargets) override;

  void UpdateZoomConstraints(
      const ScrollableLayerGuid& aGuid,
      const Maybe<ZoomConstraints>& aConstraints) override;

  void SetAllowedTouchBehavior(
      uint64_t aInputBlockId,
      const nsTArray<TouchBehaviorFlags>& aValues) override;

  void StartScrollbarDrag(const ScrollableLayerGuid& aGuid,
                          const AsyncDragMetrics& aDragMetrics) override;

  void NotifyApzAwareListenerAdded(const ScrollableLayerGuid& aGuid) override;

  void ActorDestroy(ActorDestroyReason aWhy) override;

  void SetAPZChild(APZChild* aAPZChild);

  RefPtr<APZBridge> Bridge() override;

 protected:
  virtual ~APZCTreeManagerChild();

 private:
  RefPtr<APZBridgeChild> mBridge;
  // Cleared in ActorDestroy() to break the reference cycle.
  RefPtr<APZChild> mAPZChild;
};

}  // namespace layers
}  // namespace mozilla

#endif  // mozilla_layers_APZCTreeManagerChild_h
