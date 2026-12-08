/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

#include <algorithm>
#include <bit>
#include <compare>
#include <iterator>
#include <random>
#include <ranges>
#include <set>
#include <stdint.h>
#include <type_traits>
#include <utility>
#include <vector>

#include "mozilla/Assertions.h"
#include "mozilla/IntrusiveRedBlackTree.h"
#include "mozilla/RefPtr.h"

using mozilla::IntrusiveRedBlackTree;
using mozilla::IntrusiveRedBlackTreeNode;
using mozilla::IntrusiveRedBlackTreeRawOwnership;
using mozilla::IntrusiveRedBlackTreeRefPtrOwnership;
using mozilla::IntrusiveRedBlackTreeTrait;

struct Item {
  int mValue = 0;
  IntrusiveRedBlackTreeNode<Item> mNode;
};

struct ItemTrait : IntrusiveRedBlackTreeRawOwnership<Item> {
  static IntrusiveRedBlackTreeNode<Item>& GetTreeNode(Item* aItem) {
    return aItem->mNode;
  }

  static std::strong_ordering Compare(Item* aItem, Item* aOther) {
    return aItem->mValue <=> aOther->mValue;
  }

  static std::strong_ordering Compare(int aKey, Item* aOther) {
    return aKey <=> aOther->mValue;
  }
};

struct IntResultTrait : IntrusiveRedBlackTreeRawOwnership<Item> {
  static IntrusiveRedBlackTreeNode<Item>& GetTreeNode(Item* aItem) {
    return aItem->mNode;
  }

  static int Compare(Item* aItem, Item* aOther) {
    return aItem->mValue - aOther->mValue;
  }
};

struct NoOwnershipTrait {
  static IntrusiveRedBlackTreeNode<Item>& GetTreeNode(Item* aItem) {
    return aItem->mNode;
  }

  static std::strong_ordering Compare(Item* aItem, Item* aOther) {
    return aItem->mValue <=> aOther->mValue;
  }
};

using Tree = IntrusiveRedBlackTree<Item, ItemTrait>;

static_assert(IntrusiveRedBlackTreeTrait<ItemTrait, Item>);
static_assert(!IntrusiveRedBlackTreeTrait<IntResultTrait, Item>);
static_assert(!IntrusiveRedBlackTreeTrait<NoOwnershipTrait, Item>);
static_assert(sizeof(IntrusiveRedBlackTreeNode<Item>) == 3 * sizeof(void*));
static_assert(std::bidirectional_iterator<Tree::iterator>);
static_assert(std::bidirectional_iterator<Tree::const_iterator>);
static_assert(std::bidirectional_iterator<Tree::reverse_iterator>);
static_assert(std::ranges::bidirectional_range<Tree>);
static_assert(std::ranges::bidirectional_range<const Tree>);
static_assert(std::is_same_v<std::iter_reference_t<Tree::iterator>, Item&>);
static_assert(
    std::is_same_v<std::iter_reference_t<Tree::const_iterator>, const Item&>);
static_assert(std::is_convertible_v<Tree::iterator, Tree::const_iterator>);
static_assert(!std::is_convertible_v<Tree::const_iterator, Tree::iterator>);

// Deterministic, so that failures reproduce.
class Random {
 public:
  uint32_t Next(uint32_t aBound) { return mEngine() % aBound; }

 private:
  std::mt19937 mEngine;
};

static size_t MaxHeight(size_t aLength) {
  return 2 * (std::bit_width(aLength + 1) - 1);
}

static int ValueOr(const Tree& aTree, Tree::const_iterator aIter, int aEnd) {
  return aIter == aTree.end() ? aEnd : aIter->mValue;
}

static int ValueOr(const std::set<int>& aSet,
                   std::set<int>::const_iterator aIter, int aEnd) {
  return aIter == aSet.end() ? aEnd : *aIter;
}

// std::set serves as a reference for the results of the standard container
// operations only, not for how they are implemented.
static void CheckLookups(const Tree& aTree, const std::set<int>& aExpected,
                         int aKey) {
  static constexpr int kEnd = -1000;
  MOZ_RELEASE_ASSERT(ValueOr(aTree, aTree.find(aKey), kEnd) ==
                     ValueOr(aExpected, aExpected.find(aKey), kEnd));
  MOZ_RELEASE_ASSERT(ValueOr(aTree, aTree.lower_bound(aKey), kEnd) ==
                     ValueOr(aExpected, aExpected.lower_bound(aKey), kEnd));
  MOZ_RELEASE_ASSERT(ValueOr(aTree, aTree.upper_bound(aKey), kEnd) ==
                     ValueOr(aExpected, aExpected.upper_bound(aKey), kEnd));
  auto range = aTree.equal_range(aKey);
  auto expectedRange = aExpected.equal_range(aKey);
  MOZ_RELEASE_ASSERT(ValueOr(aTree, range.first, kEnd) ==
                     ValueOr(aExpected, expectedRange.first, kEnd));
  MOZ_RELEASE_ASSERT(ValueOr(aTree, range.second, kEnd) ==
                     ValueOr(aExpected, expectedRange.second, kEnd));
  MOZ_RELEASE_ASSERT(aTree.Contains(aKey) == aExpected.contains(aKey));
}

static void CheckMatches(const Tree& aTree, const std::set<int>& aExpected) {
  size_t height = aTree.CheckInvariants();
  MOZ_RELEASE_ASSERT(height <= MaxHeight(aExpected.size()));
  MOZ_RELEASE_ASSERT(aTree.Length() == aExpected.size());
  MOZ_RELEASE_ASSERT(aTree.IsEmpty() == aExpected.empty());
  MOZ_RELEASE_ASSERT(size_t(std::distance(aTree.begin(), aTree.end())) ==
                     aExpected.size());
  MOZ_RELEASE_ASSERT(std::equal(
      aTree.begin(), aTree.end(), aExpected.begin(), aExpected.end(),
      [](const Item& aItem, int aValue) { return aItem.mValue == aValue; }));
  MOZ_RELEASE_ASSERT(std::equal(
      aTree.rbegin(), aTree.rend(), aExpected.rbegin(), aExpected.rend(),
      [](const Item& aItem, int aValue) { return aItem.mValue == aValue; }));
  if (aExpected.empty()) {
    MOZ_RELEASE_ASSERT(!aTree.First() && !aTree.Last());
    MOZ_RELEASE_ASSERT(aTree.begin() == aTree.end());
  } else {
    MOZ_RELEASE_ASSERT(aTree.First()->mValue == *aExpected.begin());
    MOZ_RELEASE_ASSERT(aTree.Last()->mValue == *aExpected.rbegin());
    MOZ_RELEASE_ASSERT(std::prev(aTree.end())->mValue == *aExpected.rbegin());
  }
}

static void CheckAllLookups(const Tree& aTree, const std::set<int>& aExpected,
                            int aMaxValue) {
  for (int key = -1; key <= aMaxValue + 1; key++) {
    CheckLookups(aTree, aExpected, key);
  }
}

static std::vector<Item> MakeItems(int aCount) {
  std::vector<Item> items(aCount);
  for (int i = 0; i < aCount; i++) {
    items[i].mValue = 2 * i;
  }
  return items;
}

static void TestEmpty() {
  Tree tree;
  std::set<int> expected;
  CheckMatches(tree, expected);
  CheckAllLookups(tree, expected, 2);
  MOZ_RELEASE_ASSERT(!tree.PopFirst());
  MOZ_RELEASE_ASSERT(!tree.PopLast());
  tree.Clear();
}

static void TestRandomOperations() {
  static constexpr int kItems = 300;
  std::vector<Item> items = MakeItems(kItems);
  Tree tree;
  std::set<int> expected;
  Random random;

  for (int step = 0; step < 40000; step++) {
    Item& item = items[random.Next(kItems)];
    if (!item.mNode.IsInTree()) {
      switch (random.Next(3)) {
        case 0:
          tree.Insert(&item);
          break;
        case 1:
          // Where it belongs, so the hint is taken.
          tree.Insert(tree.lower_bound(item.mValue), &item);
          break;
        default: {
          // Anywhere, which is usually wrong.
          auto hint = tree.begin();
          std::advance(hint, random.Next(tree.Length() + 1));
          tree.Insert(hint, &item);
          break;
        }
      }
      MOZ_RELEASE_ASSERT(item.mNode.IsInTree());
      expected.insert(item.mValue);
    } else {
      switch (random.Next(4)) {
        case 0:
          tree.Remove(&item);
          expected.erase(item.mValue);
          break;
        case 1: {
          auto next = tree.Remove(tree.iterator_to(&item));
          auto expectedNext = expected.erase(expected.find(item.mValue));
          MOZ_RELEASE_ASSERT(ValueOr(tree, next, -1) ==
                             ValueOr(expected, expectedNext, -1));
          break;
        }
        case 2: {
          Item* first = tree.PopFirst();
          MOZ_RELEASE_ASSERT(first->mValue == *expected.begin());
          MOZ_RELEASE_ASSERT(!first->mNode.IsInTree());
          expected.erase(expected.begin());
          break;
        }
        default: {
          Item* last = tree.PopLast();
          MOZ_RELEASE_ASSERT(last->mValue == *expected.rbegin());
          MOZ_RELEASE_ASSERT(!last->mNode.IsInTree());
          expected.erase(std::prev(expected.end()));
          break;
        }
      }
    }
    if (step % 101 == 0) {
      CheckMatches(tree, expected);
    }
    if (step % 1009 == 0) {
      CheckAllLookups(tree, expected, 2 * kItems);
    }
  }
  CheckMatches(tree, expected);
  CheckAllLookups(tree, expected, 2 * kItems);

  tree.Clear();
  expected.clear();
  CheckMatches(tree, expected);
  for (const Item& item : items) {
    MOZ_RELEASE_ASSERT(!item.mNode.IsInTree());
  }
}

struct ByValue {
  bool operator()(const Item* aItem, const Item* aOther) const {
    return aItem->mValue < aOther->mValue;
  }
};

// Several elements share each value. std::multiset places equal elements the
// same way for plain inserts and for hints the order allows, so the trees must
// hold the same elements in the same order.
static void TestEqualElements() {
  static constexpr int kItems = 300;
  static constexpr int kValues = 20;
  std::vector<Item> items(kItems);
  for (int i = 0; i < kItems; i++) {
    items[i].mValue = i % kValues;
  }
  Tree tree;
  std::multiset<Item*, ByValue> expected;
  Random random;

  for (int step = 0; step < 40000; step++) {
    Item& item = items[random.Next(kItems)];
    if (!item.mNode.IsInTree()) {
      switch (random.Next(3)) {
        case 0:
          tree.Insert(&item);
          expected.insert(&item);
          break;
        case 1: {
          // Anywhere among the equal elements, so the hint is taken.
          auto [first, last] = tree.equal_range(item.mValue);
          auto hint = first;
          std::advance(hint, random.Next(std::distance(first, last) + 1));
          auto expectedHint = expected.lower_bound(&item);
          std::advance(expectedHint, std::distance(first, hint));
          tree.Insert(hint, &item);
          expected.insert(expectedHint, &item);
          break;
        }
        default:
          tree.Insert(tree.end(), &item);
          expected.insert(expected.end(), &item);
          break;
      }
    } else if (random.Next(2)) {
      tree.Remove(&item);
      expected.erase(std::find(expected.lower_bound(&item),
                               expected.upper_bound(&item), &item));
    } else {
      MOZ_RELEASE_ASSERT(tree.PopFirst() == *expected.begin());
      expected.erase(expected.begin());
    }
    if (step % 101 == 0) {
      tree.CheckInvariants();
      MOZ_RELEASE_ASSERT(std::equal(tree.begin(), tree.end(), expected.begin(),
                                    expected.end(),
                                    [](const Item& aItem, const Item* aOther) {
                                      return &aItem == aOther;
                                    }));
      for (int value = -1; value <= kValues; value++) {
        Item key;
        key.mValue = value;
        auto range = tree.equal_range(value);
        auto expectedRange = expected.equal_range(&key);
        MOZ_RELEASE_ASSERT(
            std::distance(range.first, range.second) ==
            std::distance(expectedRange.first, expectedRange.second));
        MOZ_RELEASE_ASSERT((tree.find(value) == tree.end()) ==
                           (expectedRange.first == expectedRange.second));
      }
    }
  }
  tree.Clear();
}

// Removes each position of trees of each size up to a limit, which covers
// removing the root, leaves, and elements with one or two children, at every
// depth and color.
static void TestRemoveEveryPosition() {
  static constexpr int kMaxItems = 70;
  std::vector<Item> items = MakeItems(kMaxItems);
  for (int count = 1; count <= kMaxItems; count++) {
    for (int position = 0; position < count; position++) {
      for (int order = 0; order < 2; order++) {
        Tree tree;
        std::set<int> expected;
        for (int i = 0; i < count; i++) {
          Item& item = items[order ? count - 1 - i : i];
          tree.Insert(&item);
          expected.insert(item.mValue);
        }
        tree.Remove(&items[position]);
        expected.erase(items[position].mValue);
        CheckMatches(tree, expected);
        tree.Insert(&items[position]);
        expected.insert(items[position].mValue);
        CheckMatches(tree, expected);
        tree.Clear();
      }
    }
  }
}

// Inserts in orders that would degenerate an unbalanced tree.
static void TestInsertionOrders() {
  static constexpr int kItems = 4096;
  std::vector<Item> items = MakeItems(kItems);
  for (int order = 0; order < 4; order++) {
    Tree tree;
    std::set<int> expected;
    for (int i = 0; i < kItems; i++) {
      int index;
      switch (order) {
        case 0:
          index = i;
          break;
        case 1:
          index = kItems - 1 - i;
          break;
        case 2:
          // From both ends towards the middle.
          index = (i % 2) ? kItems - 1 - i / 2 : i / 2;
          break;
        default:
          // From the middle outwards.
          index = kItems / 2 - 1 + ((i % 2) ? i / 2 + 1 : -(i / 2));
          break;
      }
      tree.Insert(&items[index]);
      expected.insert(items[index].mValue);
    }
    CheckMatches(tree, expected);
    tree.Clear();
  }
}

// Removing the first element and appending is how timers churn.
static void TestQueueChurn() {
  static constexpr int kItems = 1000;
  std::vector<Item> items = MakeItems(kItems);
  Tree tree;
  std::set<int> expected;
  for (Item& item : items) {
    tree.Insert(tree.end(), &item);
    expected.insert(item.mValue);
  }
  int next = *expected.rbegin() + 1;
  for (int i = 0; i < 5 * kItems; i++) {
    Item* first = tree.PopFirst();
    expected.erase(first->mValue);
    first->mValue = next++;
    tree.Insert(first);
    expected.insert(first->mValue);
  }
  CheckMatches(tree, expected);
  tree.Clear();
}

// Iterators stay valid while other elements come and go.
static void TestIteratorStability() {
  static constexpr int kItems = 200;
  std::vector<Item> items = MakeItems(kItems);
  Tree tree;
  std::set<int> expected;
  for (int i = 0; i < kItems; i += 2) {
    tree.Insert(&items[i]);
    expected.insert(items[i].mValue);
  }
  std::vector<Tree::iterator> held;
  for (int i = 0; i < kItems; i += 10) {
    held.push_back(tree.find(items[i].mValue));
  }

  Random random;
  for (int step = 0; step < 5000; step++) {
    int index = random.Next(kItems);
    if (index % 10 == 0) {
      continue;
    }
    Item& item = items[index];
    if (item.mNode.IsInTree()) {
      tree.Remove(&item);
      expected.erase(item.mValue);
    } else {
      tree.Insert(&item);
      expected.insert(item.mValue);
    }
  }
  CheckMatches(tree, expected);
  for (size_t i = 0; i < held.size(); i++) {
    Tree::iterator iter = held[i];
    MOZ_RELEASE_ASSERT(&*iter == &items[10 * i]);
    auto expectedIter = expected.find(iter->mValue);
    MOZ_RELEASE_ASSERT(ValueOr(tree, std::next(iter), -1) ==
                       ValueOr(expected, std::next(expectedIter), -1));
    if (expectedIter != expected.begin()) {
      MOZ_RELEASE_ASSERT(std::prev(iter)->mValue == *std::prev(expectedIter));
    }
  }
  tree.Clear();
}

static void TestRemoveWhileIterating() {
  static constexpr int kItems = 100;
  std::vector<Item> items = MakeItems(kItems);
  Tree tree;
  std::set<int> expected;
  for (Item& item : items) {
    tree.Insert(&item);
    expected.insert(item.mValue);
  }
  for (auto iter = tree.begin(); iter != tree.end();) {
    if (iter->mValue % 4 == 0) {
      expected.erase(iter->mValue);
      iter = tree.Remove(iter);
    } else {
      ++iter;
    }
  }
  CheckMatches(tree, expected);
  tree.Clear();
}

static void TestAlgorithms() {
  std::vector<Item> items = MakeItems(10);
  Tree tree;
  for (Item& item : items) {
    tree.Insert(&item);
  }

  auto found = std::find_if(tree.begin(), tree.end(),
                            [](const Item& aItem) { return aItem.mValue > 7; });
  MOZ_RELEASE_ASSERT(found->mValue == 8);

  int previous = 100;
  for (const Item& item : std::ranges::reverse_view(tree)) {
    MOZ_RELEASE_ASSERT(item.mValue < previous);
    previous = item.mValue;
  }

  // Iterators give mutable elements.
  for (Item& item : tree) {
    item.mValue *= 2;
  }
  MOZ_RELEASE_ASSERT(tree.Last()->mValue == 36);
  tree.CheckInvariants();

  const Tree& constTree = tree;
  Tree::const_iterator constIter = tree.begin();
  MOZ_RELEASE_ASSERT(constIter == constTree.begin());
  MOZ_RELEASE_ASSERT(constTree.cbegin()->mValue == 0);
  tree.Clear();
}

static void TestMove() {
  std::vector<Item> items = MakeItems(20);
  std::set<int> expected;
  Tree tree;
  for (Item& item : items) {
    tree.Insert(&item);
    expected.insert(item.mValue);
  }
  Tree moved(std::move(tree));
  CheckMatches(moved, expected);
  CheckMatches(tree, {});

  Tree assigned;
  assigned = std::move(moved);
  CheckMatches(assigned, expected);
  CheckMatches(moved, {});

  // Moving into a tree and destroying it unlink its elements.
  std::vector<Item> others = MakeItems(5);
  {
    Tree other;
    for (Item& item : others) {
      other.Insert(&item);
    }
    other = std::move(assigned);
    CheckMatches(other, expected);
  }
  for (const Item& item : items) {
    MOZ_RELEASE_ASSERT(!item.mNode.IsInTree());
  }
  for (const Item& item : others) {
    MOZ_RELEASE_ASSERT(!item.mNode.IsInTree());
  }
}

struct RefItem {
  explicit RefItem(int aValue) : mValue(aValue) {}

  void AddRef() { ++mRefCnt; }
  void Release() {
    MOZ_RELEASE_ASSERT(mRefCnt > 0);
    if (--mRefCnt == 0) {
      sDestroyed++;
      delete this;
    }
  }

  static int sDestroyed;
  int mRefCnt = 0;
  int mValue;
  IntrusiveRedBlackTreeNode<RefItem> mNode;
};

int RefItem::sDestroyed = 0;

struct RefItemTrait : IntrusiveRedBlackTreeRefPtrOwnership<RefItem> {
  static IntrusiveRedBlackTreeNode<RefItem>& GetTreeNode(RefItem* aItem) {
    return aItem->mNode;
  }

  static std::strong_ordering Compare(RefItem* aItem, RefItem* aOther) {
    return aItem->mValue <=> aOther->mValue;
  }
};

static void TestRefPtrElements() {
  using RefTree = IntrusiveRedBlackTree<RefItem, RefItemTrait>;
  static_assert(std::ranges::bidirectional_range<RefTree>);
  static_assert(std::is_same_v<decltype(std::declval<RefTree&>().PopFirst()),
                               RefPtr<RefItem>>);
  static_assert(
      std::is_same_v<decltype(std::declval<Tree&>().PopFirst()), Item*>);

  RefPtr<RefItem> a = new RefItem(1);
  RefPtr<RefItem> b = new RefItem(2);
  RefPtr<RefItem> c = new RefItem(3);
  {
    RefTree tree;
    tree.Insert(a);
    tree.Insert(tree.end(), c);
    tree.Insert(tree.iterator_to(c), b);
    MOZ_RELEASE_ASSERT(a->mRefCnt == 2 && b->mRefCnt == 2 && c->mRefCnt == 2);
    MOZ_RELEASE_ASSERT(tree.CheckInvariants() <= MaxHeight(3));

    RefPtr<RefItem> removed = tree.Remove(b);
    MOZ_RELEASE_ASSERT(removed == b && b->mRefCnt == 2);
    removed = nullptr;
    MOZ_RELEASE_ASSERT(b->mRefCnt == 1);

    // A reference that is not taken is released right away.
    tree.Insert(b);
    tree.Remove(b);
    MOZ_RELEASE_ASSERT(b->mRefCnt == 1 && !b->mNode.IsInTree());

    auto next = tree.Remove(tree.begin());
    MOZ_RELEASE_ASSERT(&*next == c);
    MOZ_RELEASE_ASSERT(a->mRefCnt == 1);

    tree.Insert(a);
    tree.Insert(b);
    RefPtr<RefItem> first = tree.PopFirst();
    RefPtr<RefItem> last = tree.PopLast();
    MOZ_RELEASE_ASSERT(first == a && last == c);
    MOZ_RELEASE_ASSERT(a->mRefCnt == 2 && c->mRefCnt == 2);

    tree.Insert(new RefItem(4));
    tree.Insert(new RefItem(5));
    tree.Clear();
    MOZ_RELEASE_ASSERT(RefItem::sDestroyed == 2);
    MOZ_RELEASE_ASSERT(b->mRefCnt == 1);

    // Moving into a tree releases what it held.
    RefTree other;
    other.Insert(new RefItem(6));
    other.Insert(a);
    tree.Insert(new RefItem(7));
    tree = std::move(other);
    MOZ_RELEASE_ASSERT(RefItem::sDestroyed == 3);
    MOZ_RELEASE_ASSERT(other.IsEmpty() && tree.Length() == 2);
    MOZ_RELEASE_ASSERT(a->mRefCnt == 3);

    // The destructor releases what is left.
    tree.Insert(b);
  }
  MOZ_RELEASE_ASSERT(RefItem::sDestroyed == 4);
  MOZ_RELEASE_ASSERT(a->mRefCnt == 1 && !a->mNode.IsInTree());
  MOZ_RELEASE_ASSERT(b->mRefCnt == 1 && !b->mNode.IsInTree());
}

int main() {
  TestEmpty();
  TestRandomOperations();
  TestEqualElements();
  TestRemoveEveryPosition();
  TestInsertionOrders();
  TestQueueChurn();
  TestIteratorStability();
  TestRemoveWhileIterating();
  TestAlgorithms();
  TestMove();
  TestRefPtrElements();
  return 0;
}
