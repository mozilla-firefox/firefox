/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/HTMLUnknownElement.h"

#include "jsapi.h"
#include "mozilla/dom/CustomElementRegistry.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/HTMLElement.h"
#include "mozilla/dom/HTMLElementBinding.h"

NS_IMPL_NS_NEW_HTML_ELEMENT(Unknown)

namespace mozilla::dom {

NS_IMPL_ISUPPORTS_INHERITED(HTMLUnknownElement, nsGenericHTMLElement,
                            HTMLUnknownElement)

JSObject* HTMLUnknownElement::WrapNode(JSContext* aCx,
                                       JS::Handle<JSObject*> aGivenProto) {
  return HTMLUnknownElement_Binding::Wrap(aCx, this, aGivenProto);
}

nsresult HTMLUnknownElement::Clone(dom::NodeInfo* aNodeInfo,
                                   nsINode** aResult) const {
  *aResult = nullptr;
  // An autonomous custom element here means it failed its custom element
  // constructor. Its clone is an HTMLElement, which may get upgraded, see
  // https://dom.spec.whatwg.org/#clone-a-single-node and
  // https://dom.spec.whatwg.org/#concept-create-element
  RefPtr<nsGenericHTMLElement> it;
  auto* nim = aNodeInfo->NodeInfoManager();
  if (HasCustomElementData() &&
      nsContentUtils::IsCustomElementName(aNodeInfo->NameAtom(),
                                          kNameSpaceID_XHTML)) {
    it = new (nim) HTMLElement(do_AddRef(aNodeInfo));
  } else {
    it = new (nim) HTMLUnknownElement(do_AddRef(aNodeInfo));
  }
  MOZ_TRY(const_cast<HTMLUnknownElement*>(this)->CopyInnerTo(it));
  it.forget(aResult);
  return NS_OK;
}

}  // namespace mozilla::dom
