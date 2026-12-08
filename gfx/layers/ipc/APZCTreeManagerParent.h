/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_layers_APZCTreeManagerParent_h
#define mozilla_layers_APZCTreeManagerParent_h

#include "mozilla/Maybe.h"
#include "mozilla/layers/AsyncDragMetrics.h"
#include "mozilla/layers/DoubleTapToZoom.h"
#include "mozilla/layers/LayersTypes.h"
#include "mozilla/layers/PAPZCTreeManagerParent.h"
#include "mozilla/layers/ScrollableLayerGuid.h"
#include "mozilla/layers/ZoomConstraints.h"
#include "nsTArray.h"

namespace mozilla {
namespace layers {

class APZCTreeManager;
class APZUpdater;

class APZCTreeManagerParent final : public PAPZCTreeManagerParent {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(APZCTreeManagerParent, final);

  APZCTreeManagerParent(LayersId aLayersId,
                        RefPtr<APZCTreeManager> aAPZCTreeManager,
                        RefPtr<APZUpdater> mAPZUpdater);

  LayersId GetLayersId() const { return mLayersId; }

  /**
   * Called when the layer tree that this protocol is connected to
   * is adopted by another compositor, and we need to switch APZCTreeManagers.
   */
  void ChildAdopted(RefPtr<APZCTreeManager> aAPZCTreeManager,
                    RefPtr<APZUpdater> aAPZUpdater);

  bool RecvZoomToRect(const ScrollableLayerGuid& aGuid,
                      const ZoomTarget& aZoomTarget, const uint32_t& aFlags);

  bool RecvContentReceivedInputBlock(const uint64_t& aInputBlockId,
                                     const bool& aPreventDefault);

  bool RecvSetTargetAPZC(const uint64_t& aInputBlockId,
                         nsTArray<ScrollableLayerGuid>&& aTargets);

  bool RecvUpdateZoomConstraints(const ScrollableLayerGuid& aGuid,
                                 const Maybe<ZoomConstraints>& aConstraints);

  bool RecvSetAllowedTouchBehavior(const uint64_t& aInputBlockId,
                                   nsTArray<TouchBehaviorFlags>&& aValues);

  bool RecvStartScrollbarDrag(const ScrollableLayerGuid& aGuid,
                              const AsyncDragMetrics& aDragMetrics);

  bool RecvNotifyApzAwareListenerAdded(const ScrollableLayerGuid& aGuid);

  void ActorDestroy(ActorDestroyReason aWhy) override;

 private:
  virtual ~APZCTreeManagerParent();

  bool IsGuidValid(const ScrollableLayerGuid& aGuid);

  LayersId mLayersId;
  RefPtr<APZCTreeManager> mTreeManager;
  RefPtr<APZUpdater> mUpdater;
};

}  // namespace layers
}  // namespace mozilla

#endif  // mozilla_layers_APZCTreeManagerParent_h
