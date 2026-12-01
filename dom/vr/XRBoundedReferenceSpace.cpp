/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/XRBoundedReferenceSpace.h"

#include "VRDisplayClient.h"
#include "mozilla/dom/DOMPoint.h"
#include "mozilla/dom/XRRigidTransform.h"

namespace mozilla::dom {

XRBoundedReferenceSpace::XRBoundedReferenceSpace(nsIGlobalObject* aParent,
                                                 XRSession* aSession,
                                                 XRNativeOrigin* aNativeOrigin)
    : XRReferenceSpace(aParent, aSession, aNativeOrigin,
                       XRReferenceSpaceType::Bounded_floor) {}

JSObject* XRBoundedReferenceSpace::WrapObject(
    JSContext* aCx, JS::Handle<JSObject*> aGivenProto) {
  return XRBoundedReferenceSpace_Binding::Wrap(aCx, this, aGivenProto);
}

void XRBoundedReferenceSpace::GetBoundsGeometry(
    nsTArray<RefPtr<DOMPointReadOnly>>& result) {
  const auto size =
      mSession->GetDisplayClient()->GetDisplayInfo().GetStageSize();
  if (size.width == 0 || size.height == 0) {
    return;
  }

  // https://immersive-web.github.io/webxr/#dom-xrboundedreferencespace-boundsgeometry
  // bounds geometry must be premultiplied by the inverse of the origin offset.
  gfx::PointDouble3D offset = mNativeOrigin->GetPosition();

  const auto addPoint = [&](const double x, const double z) {
    RefPtr<DOMPointReadOnly> obj = new DOMPointReadOnly(
        GetParentObject(), x - offset.x, 0.0f, z - offset.z, 1.0f);
    result.EmplaceBack(obj);
  };

  addPoint(-size.width * 0.5f, size.height * 0.5f);
  addPoint(size.width * 0.5f, size.height * 0.5f);
  addPoint(size.width * 0.5f, -size.height * 0.5f);
  addPoint(-size.width * 0.5f, -size.height * 0.5f);

  // TODO (Bug 1611526): Support WebXR bounded reference spaces
}

already_AddRefed<XRReferenceSpace>
XRBoundedReferenceSpace::GetOffsetReferenceSpace(
    const XRRigidTransform& aOriginOffset) {
  RefPtr<XRBoundedReferenceSpace> offsetReferenceSpace =
      new XRBoundedReferenceSpace(GetParentObject(), mSession, mNativeOrigin);

  // https://immersive-web.github.io/webxr/#dom-xrreferencespace-getoffsetreferencespace
  offsetReferenceSpace->mOriginOffset =
      aOriginOffset.RawTransform() * mOriginOffset;

  return offsetReferenceSpace.forget();
}

}  // namespace mozilla::dom
