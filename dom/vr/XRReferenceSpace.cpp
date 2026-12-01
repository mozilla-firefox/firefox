/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/XRReferenceSpace.h"

#include "VRDisplayClient.h"
#include "mozilla/dom/XRRigidTransform.h"

namespace mozilla::dom {

XRReferenceSpace::XRReferenceSpace(nsIGlobalObject* aParent,
                                   XRSession* aSession,
                                   XRNativeOrigin* aNativeOrigin,
                                   XRReferenceSpaceType aType)
    : XRSpace(aParent, aSession, aNativeOrigin), mType(aType) {}

already_AddRefed<XRReferenceSpace> XRReferenceSpace::GetOffsetReferenceSpace(
    const XRRigidTransform& aOriginOffset) {
  RefPtr<XRReferenceSpace> offsetReferenceSpace =
      new XRReferenceSpace(GetParentObject(), mSession, mNativeOrigin, mType);

  // https://immersive-web.github.io/webxr/#dom-xrreferencespace-getoffsetreferencespace
  offsetReferenceSpace->mOriginOffset =
      aOriginOffset.RawTransform() * mOriginOffset;

  return offsetReferenceSpace.forget();
}

JSObject* XRReferenceSpace::WrapObject(JSContext* aCx,
                                       JS::Handle<JSObject*> aGivenProto) {
  return XRReferenceSpace_Binding::Wrap(aCx, this, aGivenProto);
}

}  // namespace mozilla::dom
