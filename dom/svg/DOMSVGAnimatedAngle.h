/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_SVG_DOMSVGANIMATEDANGLE_H_
#define DOM_SVG_DOMSVGANIMATEDANGLE_H_

#include "SVGElement.h"
#include "nsWrapperCache.h"

namespace mozilla {

class SVGAnimatedOrient;

namespace dom {

class DOMSVGAngle;

class DOMSVGAnimatedAngle final : public nsWrapperCache {
 public:
  NS_INLINE_DECL_CYCLE_COLLECTING_NATIVE_REFCOUNTING(DOMSVGAnimatedAngle)
  NS_DECL_CYCLE_COLLECTION_SCRIPT_HOLDER_NATIVE_CLASS(DOMSVGAnimatedAngle)

  DOMSVGAnimatedAngle(SVGAnimatedOrient* aVal, SVGElement* aSVGElement)
      : mVal(aVal), mSVGElement(aSVGElement) {}

  // WebIDL
  SVGElement* GetParentObject() { return mSVGElement; }
  JSObject* WrapObject(JSContext* aCx,
                       JS::Handle<JSObject*> aGivenProto) override;
  already_AddRefed<DOMSVGAngle> BaseVal();
  already_AddRefed<DOMSVGAngle> AnimVal();

 protected:
  ~DOMSVGAnimatedAngle();

  // Called from Unlink and the destructor.
  void RemoveFromTearoffTable();

  SVGAnimatedOrient* mVal;  // kept alive because it belongs to content
  RefPtr<SVGElement> mSVGElement;
};

}  // namespace dom
}  // namespace mozilla

#endif  // DOM_SVG_DOMSVGANIMATEDANGLE_H_
