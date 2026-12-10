/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_net_AIProtocolHandler_h
#define mozilla_net_AIProtocolHandler_h

#include "mozilla/StaticPtr.h"
#include "mozilla/net/RemoteStreamGetter.h"
#include "nsIProtocolHandler.h"

namespace mozilla::dom {
class ContentParent;
}  // namespace mozilla::dom

namespace mozilla::net {

/**
 * Handler for ai: URLs. Every host is a distinct origin, and its content is
 * stored in the chrome namespace of the Cache API of that origin's principal
 * with default origin attributes, so every container shows the same content.
 * Loads in private browsing are refused. Content processes receive the content
 * from the parent through PNecko.
 */
class AIProtocolHandler final : public nsIProtocolHandler {
 public:
  NS_DECL_ISUPPORTS
  NS_DECL_NSIPROTOCOLHANDLER

  static already_AddRefed<AIProtocolHandler> GetSingleton();

  /**
   * Parent process only. Reads the resource identified by aURI from the Cache
   * of its origin. Rejects when the request is not valid or the resource does
   * not exist.
   */
  static RefPtr<RemoteStreamPromise> NewStream(nsIURI* aURI,
                                               nsILoadInfo* aLoadInfo);

  /**
   * Whether aContentParent is allowed to read aURI for aLoadInfo. When ai:
   * origins are isolated, only the process isolated for the origin of aURI is.
   * Otherwise, a shared web process is, for documents the parent is navigating
   * its browsing contexts to, and for other loads whose loading principal is
   * same-origin with aURI.
   */
  static bool CanBeLoadedBy(nsIURI* aURI, dom::ContentParent* aContentParent,
                            nsILoadInfo* aLoadInfo);

 private:
  AIProtocolHandler() = default;
  ~AIProtocolHandler() = default;

  static StaticRefPtr<AIProtocolHandler> sSingleton;
};

}  // namespace mozilla::net

#endif  // mozilla_net_AIProtocolHandler_h
