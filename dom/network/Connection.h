/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_dom_network_Connection_h
#define mozilla_dom_network_Connection_h

#include "mozilla/DOMEventTargetHelper.h"
#include "mozilla/dom/NetworkInformationBinding.h"
#include "nsCycleCollectionParticipant.h"

namespace mozilla {

namespace hal {
class NetworkInformation;
}  // namespace hal

namespace dom {

class WorkerPrivate;

namespace network {

class Connection : public DOMEventTargetHelper {
 public:
  NS_DECL_ISUPPORTS_INHERITED

  static already_AddRefed<Connection> CreateForWindow(
      nsPIDOMWindowInner* aWindow, bool aShouldResistFingerprinting);

  static already_AddRefed<Connection> CreateForWorker(
      WorkerPrivate* aWorkerPrivate, ErrorResult& aRv);

  void Shutdown();

  // WebIDL

  virtual JSObject* WrapObject(JSContext* aCx,
                               JS::Handle<JSObject*> aGivenProto) override;

  ConnectionType Type() const {
    return mShouldResistFingerprinting
               ? static_cast<ConnectionType>(ConnectionType::Unknown)
               : mType;
  }

  IMPL_EVENT_HANDLER(typechange)

 protected:
  Connection(nsPIDOMWindowInner* aWindow, bool aShouldResistFingerprinting);
  virtual ~Connection();

  void Update(ConnectionType aType, bool aNotify);

  virtual void ShutdownInternal() = 0;

 private:
  /**
   * If ResistFingerprinting is enabled or disabled.
   */
  bool mShouldResistFingerprinting;

  /**
   * The type of current connection.
   */
  ConnectionType mType;

  bool mBeenShutDown;
};

}  // namespace network
}  // namespace dom
}  // namespace mozilla

#endif  // mozilla_dom_network_Connection_h
