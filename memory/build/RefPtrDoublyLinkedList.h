/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#ifndef REF_PTR_DOUBLY_LINKED_LIST_H
#define REF_PTR_DOUBLY_LINKED_LIST_H

#include "mozilla/DoublyLinkedList.h"
#include "mozilla/RefPtr.h"

namespace mozilla {

template <typename T, typename ElementAccess>
class DoublyLinkedList<RefPtr<T>, ElementAccess>
    : private DoublyLinkedList<T, ElementAccess> {
 public:
  using Iterator = DoublyLinkedList<T, ElementAccess>::Iterator;
  using DoublyLinkedList<T, ElementAccess>::begin;
  using DoublyLinkedList<T, ElementAccess>::cbegin;
  using DoublyLinkedList<T, ElementAccess>::end;
  using DoublyLinkedList<T, ElementAccess>::cend;
  using DoublyLinkedList<T, ElementAccess>::isEmpty;
  using DoublyLinkedList<T, ElementAccess>::ElementProbablyInList;

  // TODO I should probably add already_Addrefed versions, or something
  // like it, to elude the extra add/release of RefPtr construction.
  void remove(T* aElm) {
    DoublyLinkedList<T, ElementAccess>::remove(aElm);
    aElm->Release();
  }

  void pushBack(T* aElm) {
    aElm->AddRef();
    DoublyLinkedList<T, ElementAccess>::pushBack(aElm);
  }
  void pushFront(T* aElm) {
    aElm->AddRef();
    DoublyLinkedList<T, ElementAccess>::pushFront(aElm);
  }
};

};  // namespace mozilla

#endif /* ! REF_PTR_DOUBLY_LINKED_LIST_H */
