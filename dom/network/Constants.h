/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_dom_network_Constants_h_
#define mozilla_dom_network_Constants_h_

#include <cstdint>

/**
 * A set of constants to be used by network backends.
 */
namespace mozilla::dom::network {

static const uint32_t kDefaultType = 5;  // ConnectionType::None

}  // namespace mozilla::dom::network

#endif  // mozilla_dom_network_Constants_h_
