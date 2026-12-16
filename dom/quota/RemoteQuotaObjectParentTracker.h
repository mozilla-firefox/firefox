/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef DOM_QUOTA_REMOTEQUOTAOBJECTPARENTTRACKER_H_
#define DOM_QUOTA_REMOTEQUOTAOBJECTPARENTTRACKER_H_

#include "mozilla/NotNull.h"
#include "nsISupports.h"

#define MOZILLA_DOM_QUOTA_REMOTEQUOTAOBJECTPARENTTRACKER_IID \
  {0x42f96136, 0x5b2b, 0x4487, {0xa4, 0x4e, 0x45, 0x0a, 0x00, 0x8f, 0xc5, 0xd4}}

namespace mozilla::dom::quota {

class RemoteQuotaObjectParent;

class RemoteQuotaObjectParentTracker : public nsISupports {
 public:
  NS_INLINE_DECL_STATIC_IID(
      MOZILLA_DOM_QUOTA_REMOTEQUOTAOBJECTPARENTTRACKER_IID)

  virtual void RegisterRemoteQuotaObjectParent(
      NotNull<RemoteQuotaObjectParent*> aActor) = 0;

  virtual void UnregisterRemoteQuotaObjectParent(
      NotNull<RemoteQuotaObjectParent*> aActor) = 0;

  /**
   * Called on the actor's thread before the remote stream modifies its file,
   * while the content process waits for the synchronous reply.
   */
  virtual void BeforeRemoteWrite() = 0;

 protected:
  virtual ~RemoteQuotaObjectParentTracker() = default;
};

}  // namespace mozilla::dom::quota

#endif  // DOM_QUOTA_REMOTEQUOTAOBJECTPARENTTRACKER_H_
