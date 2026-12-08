/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_layers_APZChild_h
#define mozilla_layers_APZChild_h

#include "mozilla/WeakPtr.h"
#include "mozilla/ipc/ProtocolUtils.h"
#include "mozilla/layers/APZBridge.h"
#include "mozilla/layers/APZTaskRunnable.h"
#include "mozilla/layers/IAPZCTreeManager.h"
#include "mozilla/layers/PAPZChild.h"

namespace mozilla {
namespace layers {

class APZBridgeChild;
class GeckoContentController;
class RemoteCompositorSession;

/**
 * APZChild is this process's end of PAPZ, which carries messages both ways.
 * Callers in this process drive APZ through the IAPZCTreeManager that
 * APZChild implements, and APZ drives this process through the
 * GeckoContentController that APZChild holds.
 *
 * SetController() supplies that GeckoContentController, rather than the
 * constructor, and runs before the actor is connected, because receiving
 * messages needs the controller. Note that, in the chrome process,
 * the controller is a ChromeProcessController, and building a
 * ChromeProcessController needs the IAPZCTreeManager that APZChild implements
 * (see nsIWidget::ConfigureAPZCTreeManager), so APZChild has to be created
 * first.
 *
 * In the content process, BrowserChild holds a WeakPtr to APZChild, so it
 * must be destroyed on the main thread. That holds because IPC owns the only
 * strong reference, and PAPZ runs on CompositorBridgeChild's thread, which is
 * the main thread.
 */
class APZChild final : public IAPZCTreeManager,
                       public PAPZChild,
                       public SupportsWeakPtr {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(APZChild, final);

  using APZStateChange = GeckoContentController_APZStateChange;

  APZChild();

  void SetController(RefPtr<GeckoContentController> aController);
  void SetCompositorSession(RemoteCompositorSession* aSession);
  void SetBridge(RefPtr<APZBridgeChild>&& aBridge);
  void Destroy();
  void ReleaseController();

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

  RefPtr<APZBridge> Bridge() override;

  void ActorDestroy(ActorDestroyReason aWhy) override;

  mozilla::ipc::IPCResult RecvRequestContentRepaint(
      const RepaintRequest& aRequest);

  MOZ_CAN_RUN_SCRIPT_BOUNDARY mozilla::ipc::IPCResult
  RecvNotifyMozMouseScrollEvent(const ViewID& aScrollId,
                                const nsString& aEvent);

  mozilla::ipc::IPCResult RecvNotifyAPZStateChange(
      const ScrollableLayerGuid& aGuid, const APZStateChange& aChange,
      const int& aArg, Maybe<uint64_t> aInputBlockId);

  mozilla::ipc::IPCResult RecvNotifyFlushComplete();

  mozilla::ipc::IPCResult RecvNotifyAsyncScrollbarDragInitiated(
      const uint64_t& aDragBlockId, const ViewID& aScrollId,
      const ScrollDirection& aDirection);
  mozilla::ipc::IPCResult RecvNotifyAsyncScrollbarDragRejected(
      const ViewID& aScrollId);

  mozilla::ipc::IPCResult RecvNotifyAsyncAutoscrollRejected(
      const ViewID& aScrollId);

  mozilla::ipc::IPCResult RecvDestroy();

 private:
  virtual ~APZChild();

  void EnsureAPZTaskRunnable() {
    if (!mAPZTaskRunnable) {
      mAPZTaskRunnable = new APZTaskRunnable(mController);
    }
  }

  // Cleared in ActorDestroy() to break the reference cycle that the chrome
  // process forms through ChromeProcessController.
  RefPtr<GeckoContentController> mController;
  // A runnable invoked in a nsRefreshDriver's tick to update multiple
  // RepaintRequests and notify a "apz-repaints-flushed" at the same time.
  RefPtr<APZTaskRunnable> mAPZTaskRunnable;
  RefPtr<APZBridgeChild> mBridge;
};

}  // namespace layers
}  // namespace mozilla

#endif  // mozilla_layers_APZChild_h
