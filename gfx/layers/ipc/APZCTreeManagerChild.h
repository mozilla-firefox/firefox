/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_layers_APZCTreeManagerChild_h
#define mozilla_layers_APZCTreeManagerChild_h

#include "mozilla/layers/PAPZCTreeManagerChild.h"

namespace mozilla {
namespace layers {

/**
 * TODO: Remove this file. Nothing constructs PAPZCTreeManager any more,
 * so this actor is never instantiated.
 */
class APZCTreeManagerChild final : public PAPZCTreeManagerChild {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(APZCTreeManagerChild, final);

  APZCTreeManagerChild() = default;

 private:
  virtual ~APZCTreeManagerChild() = default;
};

}  // namespace layers
}  // namespace mozilla

#endif  // mozilla_layers_APZCTreeManagerChild_h
