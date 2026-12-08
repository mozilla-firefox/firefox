/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/layers/APZChild.h"

#include "InputData.h"  // for InputData
#include "mozilla/dom/BrowserChild.h"
#include "mozilla/ipc/ProtocolUtils.h"
#include "mozilla/layers/APZBridgeChild.h"
#include "mozilla/layers/APZCCallbackHelper.h"
#include "mozilla/layers/GeckoContentController.h"
#include "nsXULAppAPI.h"

namespace mozilla {
namespace layers {

APZChild::APZChild() = default;

APZChild::~APZChild() {
  // This must be destroyed on the main thread in content process. See the class
  // comment.
  MOZ_ASSERT(NS_IsMainThread() || XRE_IsParentProcess());
  ReleaseController();
}

void APZChild::ReleaseController() {
  if (mAPZTaskRunnable) {
    mAPZTaskRunnable->Revoke();
    mAPZTaskRunnable = nullptr;
  }
  if (mController) {
    mController->Destroy();
    mController = nullptr;
  }
}

void APZChild::ActorDestroy(ActorDestroyReason aWhy) {
  // The chrome process reaches this actor back through the controller (see
  // ChromeProcessController), so the controller has to go here rather than in
  // the destructor, which that cycle would keep us from reaching.
  ReleaseController();
}

void APZChild::SetController(RefPtr<GeckoContentController> aController) {
  MOZ_RELEASE_ASSERT(aController);
  MOZ_RELEASE_ASSERT(!mController);
  mController = std::move(aController);
}

void APZChild::SetCompositorSession(RemoteCompositorSession* aSession) {
  if (mBridge) {
    mBridge->SetCompositorSession(aSession);
  }
}

void APZChild::SetBridge(RefPtr<APZBridgeChild>&& aBridge) {
  // The input bridge only exists from the UI process to the GPU process.
  MOZ_RELEASE_ASSERT(XRE_IsParentProcess());
  MOZ_RELEASE_ASSERT(!mBridge);

  mBridge = std::move(aBridge);
}

void APZChild::Destroy() {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  if (mBridge) {
    mBridge->Destroy();
    mBridge = nullptr;
  }
}

RefPtr<APZBridge> APZChild::Bridge() {
  MOZ_RELEASE_ASSERT(XRE_IsParentProcess());
  MOZ_RELEASE_ASSERT(mBridge);

  return mBridge;
}

void APZChild::ZoomToRect(const ScrollableLayerGuid& aGuid,
                          const ZoomTarget& aZoomTarget,
                          const uint32_t aFlags) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  SendZoomToRect(aGuid, aZoomTarget, aFlags);
}

void APZChild::ContentReceivedInputBlock(uint64_t aInputBlockId,
                                         bool aPreventDefault) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  SendContentReceivedInputBlock(aInputBlockId, aPreventDefault);
}

void APZChild::SetTargetAPZC(uint64_t aInputBlockId,
                             const nsTArray<ScrollableLayerGuid>& aTargets) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  SendSetTargetAPZC(aInputBlockId, aTargets);
}

void APZChild::UpdateZoomConstraints(
    const ScrollableLayerGuid& aGuid,
    const Maybe<ZoomConstraints>& aConstraints) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  if (CanSend()) {
    SendUpdateZoomConstraints(aGuid, aConstraints);
  }
}

void APZChild::SetAllowedTouchBehavior(
    uint64_t aInputBlockId, const nsTArray<TouchBehaviorFlags>& aValues) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  SendSetAllowedTouchBehavior(aInputBlockId, aValues);
}

void APZChild::StartScrollbarDrag(const ScrollableLayerGuid& aGuid,
                                  const AsyncDragMetrics& aDragMetrics) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  SendStartScrollbarDrag(aGuid, aDragMetrics);
}

void APZChild::NotifyApzAwareListenerAdded(const ScrollableLayerGuid& aGuid) {
  MOZ_RELEASE_ASSERT(NS_IsMainThread());
  if (CanSend()) {
    SendNotifyApzAwareListenerAdded(aGuid);
  }
}

mozilla::ipc::IPCResult APZChild::RecvRequestContentRepaint(
    const RepaintRequest& aRequest) {
  MOZ_RELEASE_ASSERT(mController->IsRepaintThread());

  EnsureAPZTaskRunnable();

  mAPZTaskRunnable->QueueRequest(aRequest);
  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvNotifyMozMouseScrollEvent(
    const ViewID& aScrollId, const nsString& aEvent) {
  const RefPtr<GeckoContentController> controller = mController;
  controller->NotifyMozMouseScrollEvent(aScrollId, aEvent);
  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvNotifyAPZStateChange(
    const ScrollableLayerGuid& aGuid, const APZStateChange& aChange,
    const int& aArg, Maybe<uint64_t> aInputBlockId) {
  MOZ_RELEASE_ASSERT(mController->IsRepaintThread());
  EnsureAPZTaskRunnable();

  mAPZTaskRunnable->QueueAPZStateChange(aGuid, aChange, aArg, aInputBlockId);

  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvNotifyFlushComplete() {
  MOZ_RELEASE_ASSERT(mController->IsRepaintThread());
  EnsureAPZTaskRunnable();

  mAPZTaskRunnable->QueueFlushCompleteNotification();

  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvNotifyAsyncScrollbarDragInitiated(
    const uint64_t& aDragBlockId, const ViewID& aScrollId,
    const ScrollDirection& aDirection) {
  mController->NotifyAsyncScrollbarDragInitiated(aDragBlockId, aScrollId,
                                                 aDirection);
  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvNotifyAsyncScrollbarDragRejected(
    const ViewID& aScrollId) {
  mController->NotifyAsyncScrollbarDragRejected(aScrollId);
  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvNotifyAsyncAutoscrollRejected(
    const ViewID& aScrollId) {
  mController->NotifyAsyncAutoscrollRejected(aScrollId);
  return IPC_OK();
}

mozilla::ipc::IPCResult APZChild::RecvDestroy() {
  // mController->Destroy will be called from ActorDestroy
  PAPZChild::Send__delete__(this);
  return IPC_OK();
}

}  // namespace layers
}  // namespace mozilla
