/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "nsServedMenuBarX.h"

#include "mozilla/dom/Document.h"
#include "mozilla/dom/Element.h"
#include "nsGkAtoms.h"

using namespace mozilla;
using mozilla::dom::Element;

NS_IMPL_ISUPPORTS(nsServedMenuBarX, nsIMutationObserver)

nsServedMenuBarX::nsServedMenuBarX(Element* aMenuBarElement)
    : mMenuBarElement(aMenuBarElement) {}

void nsServedMenuBarX::Connect() {
  RefPtr<nsServedMenuBarX> kungFuDeathGrip(this);
  AddMutationObserverToNode(mMenuBarElement);
  mObservedNodes.AppendElement(mMenuBarElement);
  FollowMenuItems(mMenuBarElement);
}

void nsServedMenuBarX::Disconnect() {
  RefPtr<nsServedMenuBarX> kungFuDeathGrip(this);
  for (nsINode* node : mObservedNodes.Clone()) {
    RemoveMutationObserverFromNode(node);
  }
  mObservedNodes.Clear();
}

void nsServedMenuBarX::FollowMenuItems(nsIContent* aRoot) {
  dom::Document* document = aRoot->OwnerDoc();
  for (nsIContent* node = aRoot; node; node = node->GetNextNode(aRoot)) {
    if (!node->IsXULElement(nsGkAtoms::menuitem)) {
      continue;
    }
    nsAutoString commandId;
    node->AsElement()->GetAttr(nsGkAtoms::command, commandId);
    if (commandId.IsEmpty()) {
      continue;
    }
    RefPtr<Element> command = document->GetElementById(commandId);
    if (!command) {
      continue;
    }
    if (!ContainsNode(command)) {
      AddMutationObserverToNode(command);
      mObservedNodes.AppendElement(command);
    }
    RefPtr<Element> menuItem = node->AsElement();
    bool isDisabled = command->GetBoolAttr(nsGkAtoms::disabled);
    if (menuItem->GetBoolAttr(nsGkAtoms::disabled) != isDisabled) {
      menuItem->SetBoolAttr(nsGkAtoms::disabled, isDisabled);
    }
  }
}

void nsServedMenuBarX::CopyCommandStateToMenuItems(Element* aCommand) {
  nsAutoString commandId;
  aCommand->GetAttr(nsGkAtoms::id, commandId);
  bool isDisabled = aCommand->GetBoolAttr(nsGkAtoms::disabled);
  for (nsIContent* node = mMenuBarElement; node;
       node = node->GetNextNode(mMenuBarElement)) {
    if (!node->IsXULElement(nsGkAtoms::menuitem)) {
      continue;
    }
    RefPtr<Element> menuItem = node->AsElement();
    if (menuItem->AttrValueIs(kNameSpaceID_None, nsGkAtoms::command, commandId,
                              eCaseMatters) &&
        menuItem->GetBoolAttr(nsGkAtoms::disabled) != isDisabled) {
      menuItem->SetBoolAttr(nsGkAtoms::disabled, isDisabled);
    }
  }
}

void nsServedMenuBarX::AttributeChanged(Element* aElement, int32_t aNameSpaceID,
                                        nsAtom* aAttribute,
                                        AttrModType aModType,
                                        const nsAttrValue* aOldValue) {
  if (aNameSpaceID != kNameSpaceID_None || !mMenuBarElement) {
    return;
  }
  RefPtr<nsServedMenuBarX> kungFuDeathGrip(this);
  if (aAttribute == nsGkAtoms::disabled && ContainsNode(aElement) &&
      aElement != mMenuBarElement) {
    CopyCommandStateToMenuItems(aElement);
  } else if (aAttribute == nsGkAtoms::command &&
             aElement->IsInclusiveDescendantOf(mMenuBarElement)) {
    FollowMenuItems(aElement);
  }
}

void nsServedMenuBarX::ContentAppended(nsIContent* aFirstNewContent,
                                       const ContentAppendInfo&) {
  RefPtr<nsServedMenuBarX> kungFuDeathGrip(this);
  for (nsIContent* child = aFirstNewContent; child;
       child = child->GetNextSibling()) {
    FollowMenuItems(child);
  }
}

void nsServedMenuBarX::ContentInserted(nsIContent* aChild,
                                       const ContentInsertInfo&) {
  RefPtr<nsServedMenuBarX> kungFuDeathGrip(this);
  FollowMenuItems(aChild);
}

void nsServedMenuBarX::NodeWillBeDestroyed(nsINode* aNode) {
  mObservedNodes.RemoveElement(aNode);
}
