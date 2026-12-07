/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsServedMenuBarX_h_
#define nsServedMenuBarX_h_

#include "mozilla/RefPtr.h"
#include "nsStubMutationObserver.h"
#include "nsTArray.h"

namespace mozilla::dom {
class Element;
}  // namespace mozilla::dom

// The menubar of a window that the hidden window's native menubar serves. It
// copies the disabled state of each menuitem's command onto the menuitem, as
// nsMenuItemX does, also while the native menubar shows another window.
class nsServedMenuBarX final : public nsStubMultiMutationObserver {
 public:
  NS_DECL_ISUPPORTS

  explicit nsServedMenuBarX(mozilla::dom::Element* aMenuBarElement);

  mozilla::dom::Element* MenuBarElement() const { return mMenuBarElement; }

  // Starts observing the menubar and copies the current command state.
  void Connect();

  // Stops observing. Called when the window goes away.
  void Disconnect();

  void AttributeChanged(mozilla::dom::Element* aElement, int32_t aNameSpaceID,
                        nsAtom* aAttribute, AttrModType aModType,
                        const nsAttrValue* aOldValue) override;
  void ContentAppended(nsIContent* aFirstNewContent,
                       const ContentAppendInfo& aInfo) override;
  void ContentInserted(nsIContent* aChild,
                       const ContentInsertInfo& aInfo) override;
  void NodeWillBeDestroyed(nsINode* aNode) override;

 private:
  ~nsServedMenuBarX() = default;

  // Observes the commands of the menuitems in aRoot's subtree and copies
  // their disabled state.
  void FollowMenuItems(nsIContent* aRoot);
  void CopyCommandStateToMenuItems(mozilla::dom::Element* aCommand);

  RefPtr<mozilla::dom::Element> mMenuBarElement;
  // The menubar element and the observed commands. NodeWillBeDestroyed drops
  // them.
  nsTArray<nsINode*> mObservedNodes;
};

#endif  // nsServedMenuBarX_h_
