/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "AnonymousContent.h"

#include "mozilla/dom/AnonymousContentBinding.h"
#include "mozilla/dom/Document.h"
#include "mozilla/dom/Element.h"
#include "mozilla/dom/ElementBinding.h"
#include "mozilla/dom/ShadowRoot.h"
#include "nsCycleCollectionParticipant.h"

namespace mozilla::dom {

// Ref counting and cycle collection
NS_IMPL_CYCLE_COLLECTION(AnonymousContent, mHost, mRoot)

already_AddRefed<AnonymousContent> AnonymousContent::Create(Document& aDoc,
                                                            bool aPrintable) {
  RefPtr<Element> host = aDoc.CreateHTMLElement(nsGkAtoms::div);
  if (!host) {
    return nullptr;
  }
  host->SetAttr(kNameSpaceID_None, nsGkAtoms::role, u"presentation"_ns, false,
                IsKnownNewAttr::Yes);
  host->SetAttr(kNameSpaceID_None, nsGkAtoms::_class,
                u"anonymous-content-host"_ns, false, IsKnownNewAttr::Yes);
  ShadowRootInit init;
  init.mMode = ShadowRootMode::Closed;
  RefPtr<ShadowRoot> root =
      host->AttachShadowWithoutNameChecks(init, Nothing());
  root->SetIsUAWidget();
  return do_AddRef(
      new AnonymousContent(host.forget(), root.forget(), aPrintable));
}

AnonymousContent::AnonymousContent(already_AddRefed<Element> aHost,
                                   already_AddRefed<ShadowRoot> aRoot,
                                   bool aPrintable)
    : mHost(aHost), mRoot(aRoot), mPrintable(aPrintable) {
  MOZ_ASSERT(mHost);
  MOZ_ASSERT(mRoot);
}

AnonymousContent::~AnonymousContent() = default;

bool AnonymousContent::WrapObject(JSContext* aCx,
                                  JS::Handle<JSObject*> aGivenProto,
                                  JS::MutableHandle<JSObject*> aReflector) {
  return AnonymousContent_Binding::Wrap(aCx, this, aGivenProto, aReflector);
}
}  // namespace mozilla::dom
