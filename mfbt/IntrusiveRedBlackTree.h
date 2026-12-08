/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// An intrusive red-black tree that keeps its elements sorted.
//
// Each element embeds an IntrusiveRedBlackTreeNode, so inserting and removing
// never allocates. Nodes link to their parents, which lets the tree remove an
// element and step to its neighbors without searching from the root. The tree
// also keeps its first element, so begin(), First() and PopFirst() need no
// search either, while Last(), PopLast() and stepping back from end() descend
// from the root. A tree that is mostly taken from one end should be ordered so
// that this end comes first.
//
// The tree expects the element type and a trait satisfying
// IntrusiveRedBlackTreeTrait, which provides:
//  - static IntrusiveRedBlackTreeNode<T>& GetTreeNode(T* aElement)
//  - static std::weak_ordering Compare(T* aElement, T* aOther)
//  - static void EnterTree(T* aElement)
//  - static ClientType LeaveTree(T* aElement)
// EnterTree and LeaveTree decide who owns the elements. LeaveTree hands an
// element back as a ClientType, which must be constructible from nullptr, for
// Remove(T*) and the Pop functions to return. A trait usually inherits them
// from IntrusiveRedBlackTreeRawOwnership, which leaves the lifetime of the
// elements to the caller, or IntrusiveRedBlackTreeRefPtrOwnership, with which
// the tree holds a reference to each element and hands it back as a RefPtr<T>.
// Compare must give a weak order, and the fields it reads must not change
// while an element is in the tree. An element can be in a tree only once, and
// must be removed from it before it is destroyed. Several elements may compare
// equal: like std::multiset, Insert puts an element after the ones equal to it,
// and Insert with a hint puts it right before the hint when the order allows
// that. For lookups by key, the trait may add overloads of the form
//  - static std::weak_ordering Compare(const Key& aKey, T* aOther)
//
// Iterators are bidirectional, and stay valid until their own element is
// removed. Iterator and lookup functions use the names and meaning of the
// standard associative containers, but the tree is not a drop-in replacement
// for them: it links the elements themselves rather than copies, and its
// iterators give mutable references, as an element usually carries more than
// its key.
//
// Destroying, clearing or moving into a tree removes all its elements.

#ifndef mozilla_IntrusiveRedBlackTree_h
#define mozilla_IntrusiveRedBlackTree_h

#include <compare>
#include <concepts>
#include <cstddef>
#include <iterator>
#include <stdint.h>
#include <type_traits>
#include <utility>

#include "mozilla/AlreadyAddRefed.h"
#include "mozilla/Assertions.h"
#include "mozilla/Attributes.h"
#include "mozilla/RefPtr.h"

namespace mozilla {

template <typename T>
class IntrusiveRedBlackTreeNode;

template <typename Trait, typename T>
concept IntrusiveRedBlackTreeTrait = requires(T* aElement) {
  {
    Trait::GetTreeNode(aElement)
  } -> std::same_as<IntrusiveRedBlackTreeNode<T>&>;
  {
    Trait::Compare(aElement, aElement)
  } -> std::convertible_to<std::weak_ordering>;
  Trait::EnterTree(aElement);
  requires std::constructible_from<decltype(Trait::LeaveTree(aElement)),
                                   std::nullptr_t>;
};

template <typename T>
struct IntrusiveRedBlackTreeRawOwnership {
  static void EnterTree(T* aElement) {}
  static T* LeaveTree(T* aElement) { return aElement; }
};

template <typename T>
struct IntrusiveRedBlackTreeRefPtrOwnership {
  static void EnterTree(T* aElement) { aElement->AddRef(); }
  static RefPtr<T> LeaveTree(T* aElement) {
    return already_AddRefed<T>(aElement);
  }
};

template <typename T>
class IntrusiveRedBlackTreeNode {
 public:
  IntrusiveRedBlackTreeNode() = default;
  IntrusiveRedBlackTreeNode(const IntrusiveRedBlackTreeNode&) = delete;
  IntrusiveRedBlackTreeNode& operator=(const IntrusiveRedBlackTreeNode&) =
      delete;

  bool IsInTree() const { return mParentAndFlags & kInTreeFlag; }

 private:
  template <typename Element, typename Trait>
    requires IntrusiveRedBlackTreeTrait<Trait, Element>
  friend class IntrusiveRedBlackTree;

  static constexpr uintptr_t kRedFlag = 1;
  static constexpr uintptr_t kInTreeFlag = 2;
  static constexpr uintptr_t kFlags = kRedFlag | kInTreeFlag;

  static uintptr_t PackParent(T* aParent) {
    static_assert(alignof(T) >= 4, "The two lowest bits of a T* hold flags");
    return reinterpret_cast<uintptr_t>(aParent);
  }

  T* Parent() const { return reinterpret_cast<T*>(mParentAndFlags & ~kFlags); }
  bool IsRed() const { return mParentAndFlags & kRedFlag; }
  void SetParent(T* aParent) {
    mParentAndFlags = PackParent(aParent) | (mParentAndFlags & kFlags);
  }
  void SetRed(bool aRed) {
    mParentAndFlags =
        aRed ? mParentAndFlags | kRedFlag : mParentAndFlags & ~kRedFlag;
  }
  void LinkTo(T* aParent, bool aRed) {
    mParentAndFlags = PackParent(aParent) | kInTreeFlag | (aRed ? kRedFlag : 0);
  }
  void Reset() {
    mParentAndFlags = 0;
    mLeft = nullptr;
    mRight = nullptr;
  }

  // The parent and the children, null where there is none. The two lowest bits
  // of mParentAndFlags hold kRedFlag and kInTreeFlag, so a node that is not in
  // a tree is all zeroes.
  uintptr_t mParentAndFlags = 0;
  T* mLeft = nullptr;
  T* mRight = nullptr;
};

template <typename T, typename Trait>
  requires IntrusiveRedBlackTreeTrait<Trait, T>
class IntrusiveRedBlackTree {
  using ClientType = decltype(Trait::LeaveTree(std::declval<T*>()));

  using Node = IntrusiveRedBlackTreeNode<T>;

  template <bool IsConst>
  class Iterator {
   public:
    using iterator_category = std::bidirectional_iterator_tag;
    using iterator_concept = std::bidirectional_iterator_tag;
    using value_type = T;
    using difference_type = std::ptrdiff_t;
    using pointer = std::conditional_t<IsConst, const T*, T*>;
    using reference = std::conditional_t<IsConst, const T&, T&>;

    Iterator() = default;

    template <bool OtherIsConst>
      requires(IsConst && !OtherIsConst)
    MOZ_IMPLICIT Iterator(const Iterator<OtherIsConst>& aOther)
        : mTree(aOther.mTree), mElement(aOther.mElement) {}

    reference operator*() const {
      MOZ_ASSERT(mElement);
      return *mElement;
    }
    pointer operator->() const {
      MOZ_ASSERT(mElement);
      return mElement;
    }

    Iterator& operator++() {
      MOZ_ASSERT(mElement);
      mElement = IntrusiveRedBlackTree::Next(mElement);
      return *this;
    }
    Iterator operator++(int) {
      Iterator old = *this;
      ++*this;
      return old;
    }

    Iterator& operator--() {
      mElement =
          mElement ? IntrusiveRedBlackTree::Prev(mElement) : mTree->Last();
      MOZ_ASSERT(mElement);
      return *this;
    }
    Iterator operator--(int) {
      Iterator old = *this;
      --*this;
      return old;
    }

    friend bool operator==(const Iterator& aLeft, const Iterator& aRight) {
      MOZ_ASSERT(aLeft.mTree == aRight.mTree);
      return aLeft.mElement == aRight.mElement;
    }

   private:
    friend class IntrusiveRedBlackTree;
    template <bool>
    friend class Iterator;

    Iterator(const IntrusiveRedBlackTree* aTree, T* aElement)
        : mTree(aTree), mElement(aElement) {}

    // Lets end() step back to the last element.
    const IntrusiveRedBlackTree* mTree = nullptr;
    T* mElement = nullptr;
  };

 public:
  using value_type = T;
  using reference = T&;
  using const_reference = const T&;
  using pointer = T*;
  using const_pointer = const T*;
  using size_type = size_t;
  using difference_type = std::ptrdiff_t;
  using iterator = Iterator<false>;
  using const_iterator = Iterator<true>;
  using reverse_iterator = std::reverse_iterator<iterator>;
  using const_reverse_iterator = std::reverse_iterator<const_iterator>;

  constexpr IntrusiveRedBlackTree() = default;
  IntrusiveRedBlackTree(const IntrusiveRedBlackTree&) = delete;
  IntrusiveRedBlackTree& operator=(const IntrusiveRedBlackTree&) = delete;

  // Both moves hand all elements to the new tree, which first removes its own,
  // and leave the moved-from tree empty and reusable. They invalidate all
  // iterators of both trees.
  IntrusiveRedBlackTree(IntrusiveRedBlackTree&& aOther)
      : mRoot(std::exchange(aOther.mRoot, nullptr)),
        mFirst(std::exchange(aOther.mFirst, nullptr)),
        mLength(std::exchange(aOther.mLength, 0)) {}
  IntrusiveRedBlackTree& operator=(IntrusiveRedBlackTree&& aOther) {
    if (this == &aOther) {
      return *this;
    }
    Clear();
    mRoot = std::exchange(aOther.mRoot, nullptr);
    mFirst = std::exchange(aOther.mFirst, nullptr);
    mLength = std::exchange(aOther.mLength, 0);
    return *this;
  }

  ~IntrusiveRedBlackTree() { Clear(); }

  bool IsEmpty() const { return !mRoot; }
  size_t Length() const { return mLength; }

  // The first and last elements, or null if the tree is empty.
  T* First() const { return mFirst; }
  T* Last() const {
    T* last = mRoot;
    while (last && GetNode(last).mRight) {
      last = GetNode(last).mRight;
    }
    return last;
  }

  iterator begin() { return iterator(this, mFirst); }
  const_iterator begin() const { return const_iterator(this, mFirst); }
  const_iterator cbegin() const { return begin(); }
  iterator end() { return iterator(this, nullptr); }
  const_iterator end() const { return const_iterator(this, nullptr); }
  const_iterator cend() const { return end(); }
  reverse_iterator rbegin() { return reverse_iterator(end()); }
  const_reverse_iterator rbegin() const {
    return const_reverse_iterator(end());
  }
  const_reverse_iterator crbegin() const { return rbegin(); }
  reverse_iterator rend() { return reverse_iterator(begin()); }
  const_reverse_iterator rend() const {
    return const_reverse_iterator(begin());
  }
  const_reverse_iterator crend() const { return rend(); }

  // Returns an iterator to aElement, which must be in this tree.
  iterator iterator_to(T* aElement) {
    AssertIsInThisTree(aElement);
    return iterator(this, aElement);
  }
  const_iterator iterator_to(T* aElement) const {
    AssertIsInThisTree(aElement);
    return const_iterator(this, aElement);
  }

  // The lookups take a key that the trait can compare to elements, which may
  // be an element itself.
  template <typename Key>
  iterator find(const Key& aKey) {
    return iterator(this, FindImpl(aKey));
  }
  template <typename Key>
  const_iterator find(const Key& aKey) const {
    return const_iterator(this, FindImpl(aKey));
  }

  // The first element not ordered before aKey.
  template <typename Key>
  iterator lower_bound(const Key& aKey) {
    return iterator(this, LowerBoundImpl(aKey));
  }
  template <typename Key>
  const_iterator lower_bound(const Key& aKey) const {
    return const_iterator(this, LowerBoundImpl(aKey));
  }

  // The first element ordered after aKey.
  template <typename Key>
  iterator upper_bound(const Key& aKey) {
    return iterator(this, UpperBoundImpl(aKey));
  }
  template <typename Key>
  const_iterator upper_bound(const Key& aKey) const {
    return const_iterator(this, UpperBoundImpl(aKey));
  }

  template <typename Key>
  std::pair<iterator, iterator> equal_range(const Key& aKey) {
    return {lower_bound(aKey), upper_bound(aKey)};
  }
  template <typename Key>
  std::pair<const_iterator, const_iterator> equal_range(const Key& aKey) const {
    return {lower_bound(aKey), upper_bound(aKey)};
  }

  template <typename Key>
  bool Contains(const Key& aKey) const {
    return FindImpl(aKey);
  }

  iterator Insert(T* aElement) {
    MOZ_RELEASE_ASSERT(!GetNode(aElement).IsInTree());
    Trait::EnterTree(aElement);
    if (!mRoot) {
      Link(aElement, nullptr, false);
      return iterator(this, aElement);
    }
    T* parent = mRoot;
    while (true) {
      bool left = Trait::Compare(aElement, parent) < 0;
      T* child = left ? GetNode(parent).mLeft : GetNode(parent).mRight;
      if (!child) {
        Link(aElement, parent, left);
        break;
      }
      parent = child;
    }
    return iterator(this, aElement);
  }

  // Inserts aElement right before aHint without a search if the order allows
  // that, and like Insert(aElement) otherwise.
  iterator Insert(const_iterator aHint, T* aElement) {
    MOZ_ASSERT(aHint.mTree == this);
    MOZ_RELEASE_ASSERT(!GetNode(aElement).IsInTree());
    T* next = aHint.mElement;
    T* prev = next ? Prev(next) : Last();
    if ((next && Trait::Compare(aElement, next) > 0) ||
        (prev && Trait::Compare(aElement, prev) < 0)) {
      return Insert(aElement);
    }
    Trait::EnterTree(aElement);
    if (!mRoot) {
      Link(aElement, nullptr, false);
    } else if (next && !GetNode(next).mLeft) {
      Link(aElement, next, true);
    } else {
      // prev is next's in-order predecessor, or the last element, so it has no
      // right child.
      Link(aElement, prev, false);
    }
    return iterator(this, aElement);
  }

  ClientType Remove(T* aElement) {
    AssertIsInThisTree(aElement);
    Unlink(aElement);
    return Trait::LeaveTree(aElement);
  }

  // Removes the element at aPosition and returns the one after it. If LeaveTree
  // releases the removed element, that must not remove the next one.
  iterator Remove(const_iterator aPosition) {
    MOZ_ASSERT(aPosition.mTree == this);
    T* element = aPosition.mElement;
    MOZ_ASSERT(element);
    T* next = Next(element);
    Remove(element);
    return iterator(this, next);
  }

  // Remove and return the first or last element, or null if the tree is empty.
  ClientType PopFirst() {
    T* first = mFirst;
    if (!first) {
      return nullptr;
    }
    Unlink(first);
    return Trait::LeaveTree(first);
  }
  ClientType PopLast() {
    T* last = Last();
    if (!last) {
      return nullptr;
    }
    Unlink(last);
    return Trait::LeaveTree(last);
  }

  void Clear() {
    while (PopFirst()) {
    }
  }

#ifdef ENABLE_TESTS
  // Checks the structure, order, colors and cached values of the tree, crashing
  // if anything is off, and returns its height.
  size_t CheckInvariants() const {
    size_t count = 0;
    size_t height = 0;
    if (mRoot) {
      MOZ_RELEASE_ASSERT(!GetNode(mRoot).Parent());
      MOZ_RELEASE_ASSERT(!GetNode(mRoot).IsRed());
      CheckSubtree(mRoot, nullptr, nullptr, 1, count, height);
    }
    MOZ_RELEASE_ASSERT(count == mLength);
    T* first = mRoot;
    while (first && GetNode(first).mLeft) {
      first = GetNode(first).mLeft;
    }
    MOZ_RELEASE_ASSERT(first == mFirst);
    return height;
  }
#endif

 private:
  static Node& GetNode(T* aElement) { return Trait::GetTreeNode(aElement); }

  static bool IsRed(T* aElement) {
    return aElement && GetNode(aElement).IsRed();
  }

  static T* Next(T* aElement) {
    if (T* next = GetNode(aElement).mRight) {
      while (T* left = GetNode(next).mLeft) {
        next = left;
      }
      return next;
    }
    T* parent = GetNode(aElement).Parent();
    while (parent && aElement == GetNode(parent).mRight) {
      aElement = parent;
      parent = GetNode(parent).Parent();
    }
    return parent;
  }

  static T* Prev(T* aElement) {
    if (T* prev = GetNode(aElement).mLeft) {
      while (T* right = GetNode(prev).mRight) {
        prev = right;
      }
      return prev;
    }
    T* parent = GetNode(aElement).Parent();
    while (parent && aElement == GetNode(parent).mLeft) {
      aElement = parent;
      parent = GetNode(parent).Parent();
    }
    return parent;
  }

  void AssertIsInThisTree(T* aElement) const {
#ifdef DEBUG
    MOZ_ASSERT(GetNode(aElement).IsInTree());
    T* root = aElement;
    while (T* parent = GetNode(root).Parent()) {
      root = parent;
    }
    MOZ_ASSERT(root == mRoot, "The element is in another tree");
#endif
  }

  template <typename Key>
  T* LowerBoundImpl(const Key& aKey) const {
    T* result = nullptr;
    for (T* element = mRoot; element;) {
      if (Trait::Compare(aKey, element) <= 0) {
        result = element;
        element = GetNode(element).mLeft;
      } else {
        element = GetNode(element).mRight;
      }
    }
    return result;
  }

  template <typename Key>
  T* UpperBoundImpl(const Key& aKey) const {
    T* result = nullptr;
    for (T* element = mRoot; element;) {
      if (Trait::Compare(aKey, element) < 0) {
        result = element;
        element = GetNode(element).mLeft;
      } else {
        element = GetNode(element).mRight;
      }
    }
    return result;
  }

  template <typename Key>
  T* FindImpl(const Key& aKey) const {
    T* element = LowerBoundImpl(aKey);
    return element && Trait::Compare(aKey, element) == 0 ? element : nullptr;
  }

  // Links aElement as a leaf below aParent, which must have no child on that
  // side, or as the root if aParent is null, and rebalances.
  void Link(T* aElement, T* aParent, bool aLeft) {
    Node& node = GetNode(aElement);
    node.mLeft = nullptr;
    node.mRight = nullptr;
    mLength++;
    if (!aParent) {
      MOZ_ASSERT(!mRoot);
      node.LinkTo(nullptr, false);
      mRoot = mFirst = aElement;
      return;
    }
    node.LinkTo(aParent, true);
    if (aLeft) {
      MOZ_ASSERT(!GetNode(aParent).mLeft);
      GetNode(aParent).mLeft = aElement;
      if (aParent == mFirst) {
        mFirst = aElement;
      }
    } else {
      MOZ_ASSERT(!GetNode(aParent).mRight);
      GetNode(aParent).mRight = aElement;
    }
    RebalanceAfterInsert(aElement);
  }

  void Unlink(T* aElement) {
    if (aElement == mFirst) {
      mFirst = Next(aElement);
    }
    mLength--;

    Node& node = GetNode(aElement);
    // The element that takes the removed position, which may be null, and its
    // parent.
    T* child;
    T* childParent;
    bool removedRed;
    if (!node.mLeft || !node.mRight) {
      child = node.mLeft ? node.mLeft : node.mRight;
      childParent = node.Parent();
      removedRed = node.IsRed();
      if (child) {
        GetNode(child).SetParent(childParent);
      }
      ReplaceChild(childParent, aElement, child);
    } else {
      // Move the successor, which has no left child, into aElement's place.
      T* successor = node.mRight;
      while (T* left = GetNode(successor).mLeft) {
        successor = left;
      }
      Node& successorNode = GetNode(successor);
      removedRed = successorNode.IsRed();
      child = successorNode.mRight;
      if (successorNode.Parent() == aElement) {
        childParent = successor;
      } else {
        childParent = successorNode.Parent();
        GetNode(childParent).mLeft = child;
        if (child) {
          GetNode(child).SetParent(childParent);
        }
        successorNode.mRight = node.mRight;
        GetNode(node.mRight).SetParent(successor);
      }
      ReplaceChild(node.Parent(), aElement, successor);
      successorNode.LinkTo(node.Parent(), node.IsRed());
      successorNode.mLeft = node.mLeft;
      GetNode(node.mLeft).SetParent(successor);
    }

    node.Reset();

    if (!removedRed) {
      RebalanceAfterRemove(child, childParent);
    }
  }

  void ReplaceChild(T* aParent, T* aOld, T* aNew) {
    if (!aParent) {
      mRoot = aNew;
    } else if (GetNode(aParent).mLeft == aOld) {
      GetNode(aParent).mLeft = aNew;
    } else {
      GetNode(aParent).mRight = aNew;
    }
  }

  // Moves aElement's right child into its place and aElement down to the left,
  // keeping the order. RotateRight is the mirror image.
  void RotateLeft(T* aElement) {
    T* right = GetNode(aElement).mRight;
    T* inner = GetNode(right).mLeft;
    GetNode(aElement).mRight = inner;
    if (inner) {
      GetNode(inner).SetParent(aElement);
    }
    T* parent = GetNode(aElement).Parent();
    GetNode(right).SetParent(parent);
    ReplaceChild(parent, aElement, right);
    GetNode(right).mLeft = aElement;
    GetNode(aElement).SetParent(right);
  }

  void RotateRight(T* aElement) {
    T* left = GetNode(aElement).mLeft;
    T* inner = GetNode(left).mRight;
    GetNode(aElement).mLeft = inner;
    if (inner) {
      GetNode(inner).SetParent(aElement);
    }
    T* parent = GetNode(aElement).Parent();
    GetNode(left).SetParent(parent);
    ReplaceChild(parent, aElement, left);
    GetNode(left).mRight = aElement;
    GetNode(aElement).SetParent(left);
  }

  // aElement is red, so the only rule that can be broken is that a red node
  // has no red children, between aElement and its parent.
  void RebalanceAfterInsert(T* aElement) {
    T* element = aElement;
    while (true) {
      T* parent = GetNode(element).Parent();
      if (!IsRed(parent)) {
        break;
      }
      // A red parent is never the root, so the grandparent exists.
      T* grandparent = GetNode(parent).Parent();
      bool parentIsLeft = parent == GetNode(grandparent).mLeft;
      T* uncle = parentIsLeft ? GetNode(grandparent).mRight
                              : GetNode(grandparent).mLeft;
      // Red uncle: moving the grandparent's red down to both its children keeps
      // the black counts, but the grandparent may now have a red parent.
      if (IsRed(uncle)) {
        GetNode(parent).SetRed(false);
        GetNode(uncle).SetRed(false);
        GetNode(grandparent).SetRed(true);
        element = grandparent;
        continue;
      }
      // Black uncle: an inner grandchild is first rotated to the outside. Then
      // rotating the grandparent down towards the uncle and swapping its color
      // with the parent's fixes the red pair without changing black counts.
      if (parentIsLeft) {
        if (element == GetNode(parent).mRight) {
          RotateLeft(parent);
          parent = element;
        }
        GetNode(parent).SetRed(false);
        GetNode(grandparent).SetRed(true);
        RotateRight(grandparent);
      } else {
        if (element == GetNode(parent).mLeft) {
          RotateRight(parent);
          parent = element;
        }
        GetNode(parent).SetRed(false);
        GetNode(grandparent).SetRed(true);
        RotateLeft(grandparent);
      }
      break;
    }
    // The red-uncle case can make the root red.
    GetNode(mRoot).SetRed(false);
  }

  // aElement, which may be null, is one black node short on its paths. A red
  // element or the root is fixed by making it black at the end.
  void RebalanceAfterRemove(T* aElement, T* aParent) {
    T* element = aElement;
    T* parent = aParent;
    while (element != mRoot && !IsRed(element)) {
      if (element == GetNode(parent).mLeft) {
        // The sibling's side has a black node more, so the sibling exists.
        T* sibling = GetNode(parent).mRight;
        // Red sibling: rotating it above the parent gives the element a black
        // sibling and a red parent, so one of the cases below applies.
        if (IsRed(sibling)) {
          GetNode(sibling).SetRed(false);
          GetNode(parent).SetRed(true);
          RotateLeft(parent);
          sibling = GetNode(parent).mRight;
        }
        // Black sibling with black children: making the sibling red takes a
        // black node off its side too, so now the parent is one short.
        if (!IsRed(GetNode(sibling).mLeft) && !IsRed(GetNode(sibling).mRight)) {
          GetNode(sibling).SetRed(true);
          element = parent;
          parent = GetNode(element).Parent();
          continue;
        }
        // Black sibling whose only red child is the inner one: rotate that
        // child up, so that the sibling's outer child is red.
        if (!IsRed(GetNode(sibling).mRight)) {
          GetNode(GetNode(sibling).mLeft).SetRed(false);
          GetNode(sibling).SetRed(true);
          RotateRight(sibling);
          sibling = GetNode(parent).mRight;
        }
        // Black sibling with a red outer child: rotating the parent down
        // towards the element and repainting adds a black node to the
        // element's paths and keeps the others, which ends the rebalancing.
        GetNode(sibling).SetRed(GetNode(parent).IsRed());
        GetNode(parent).SetRed(false);
        GetNode(GetNode(sibling).mRight).SetRed(false);
        RotateLeft(parent);
      } else {
        // The mirror image of the cases above.
        T* sibling = GetNode(parent).mLeft;
        if (IsRed(sibling)) {
          GetNode(sibling).SetRed(false);
          GetNode(parent).SetRed(true);
          RotateRight(parent);
          sibling = GetNode(parent).mLeft;
        }
        if (!IsRed(GetNode(sibling).mLeft) && !IsRed(GetNode(sibling).mRight)) {
          GetNode(sibling).SetRed(true);
          element = parent;
          parent = GetNode(element).Parent();
          continue;
        }
        if (!IsRed(GetNode(sibling).mLeft)) {
          GetNode(GetNode(sibling).mRight).SetRed(false);
          GetNode(sibling).SetRed(true);
          RotateLeft(sibling);
          sibling = GetNode(parent).mLeft;
        }
        GetNode(sibling).SetRed(GetNode(parent).IsRed());
        GetNode(parent).SetRed(false);
        GetNode(GetNode(sibling).mLeft).SetRed(false);
        RotateRight(parent);
      }
      element = mRoot;
      break;
    }
    if (element) {
      GetNode(element).SetRed(false);
    }
  }

#ifdef ENABLE_TESTS
  // Returns the black height of aElement's subtree, and accumulates the number
  // of elements and the height.
  static size_t CheckSubtree(T* aElement, T* aLowerBound, T* aUpperBound,
                             size_t aDepth, size_t& aCount, size_t& aHeight) {
    if (!aElement) {
      return 1;
    }
    aCount++;
    aHeight = aDepth > aHeight ? aDepth : aHeight;
    MOZ_RELEASE_ASSERT(GetNode(aElement).IsInTree());
    MOZ_RELEASE_ASSERT(!aLowerBound ||
                       Trait::Compare(aLowerBound, aElement) <= 0);
    MOZ_RELEASE_ASSERT(!aUpperBound ||
                       Trait::Compare(aElement, aUpperBound) <= 0);
    T* left = GetNode(aElement).mLeft;
    T* right = GetNode(aElement).mRight;
    MOZ_RELEASE_ASSERT(!left || GetNode(left).Parent() == aElement);
    MOZ_RELEASE_ASSERT(!right || GetNode(right).Parent() == aElement);
    MOZ_RELEASE_ASSERT(!IsRed(aElement) || (!IsRed(left) && !IsRed(right)));
    size_t leftHeight =
        CheckSubtree(left, aLowerBound, aElement, aDepth + 1, aCount, aHeight);
    size_t rightHeight =
        CheckSubtree(right, aElement, aUpperBound, aDepth + 1, aCount, aHeight);
    MOZ_RELEASE_ASSERT(leftHeight == rightHeight);
    return leftHeight + (IsRed(aElement) ? 0 : 1);
  }
#endif

  T* mRoot = nullptr;
  T* mFirst = nullptr;
  size_t mLength = 0;
};

}  // namespace mozilla

#endif  // mozilla_IntrusiveRedBlackTree_h
