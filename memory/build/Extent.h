/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

#ifndef EXTENT_H
#define EXTENT_H

#include "mozjemalloc_types.h"

#include "BaseAlloc.h"
#include "RedBlackTree.h"

// ***************************************************************************
// Extent data structures.

struct arena_t;

enum ChunkType {
  UNKNOWN_CHUNK,
  ZEROED_CHUNK,    // chunk only contains zeroes.
  ARENA_CHUNK,     // used to back arena runs created by arena_t::AllocRun.
  HUGE_CHUNK,      // used to back huge allocations (e.g. arena_t::MallocHuge).
  RECYCLED_CHUNK,  // chunk has been stored for future use by chunk_recycle.
};

// Tree of extents.
template <typename T>
struct ExtentNodeBase : public BaseAllocClass {
  // Linkage for the address-ordered tree.
  RedBlackTreeNode<T> mLinkByAddr;

  // Pointer to the extent that this tree node is responsible for.
  void* mAddr;

  // Total region size.
  size_t mSize;
};

template <typename T>
struct ExtentTreeTrait {
  static RedBlackTreeNode<T>& GetTreeNode(T* aThis) {
    return aThis->mLinkByAddr;
  }

  static inline Order Compare(T* aNode, T* aOther) {
    return CompareAddr(aNode->mAddr, aOther->mAddr);
  }

  using SearchKey = void*;

  static inline Order Compare(SearchKey aKey, T* aOther) {
    // aKey is a pointer to memory that may be within a node.
    return CompareAddr(aKey, aOther->mAddr);
  }
};

#endif /* ! EXTENT_H */
