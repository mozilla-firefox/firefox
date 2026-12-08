/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_layers_APZCTreeManagerParent_h
#define mozilla_layers_APZCTreeManagerParent_h

#include "mozilla/layers/PAPZCTreeManagerParent.h"

namespace mozilla {
namespace layers {

/**
 * PAPZCTreeManager no longer carries any message, so this actor has no state
 * and nothing to do; it exists only because IPDL requires a concrete parent
 * for the protocol.
 */
class APZCTreeManagerParent final : public PAPZCTreeManagerParent {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(APZCTreeManagerParent, final);

  APZCTreeManagerParent() = default;

 private:
  virtual ~APZCTreeManagerParent() = default;
};

}  // namespace layers
}  // namespace mozilla

#endif  // mozilla_layers_APZCTreeManagerParent_h
