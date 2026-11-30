/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "mozilla/dom/PolicyContainerMessageUtils.h"

#include "mozilla/dom/PolicyContainer.h"
#include "mozilla/ipc/PBackgroundSharedTypes.h"

namespace IPC {

using namespace mozilla::ipc;

void ParamTraits<nsIPolicyContainer*>::Write(MessageWriter* aWriter,
                                             nsIPolicyContainer* aParam) {
  bool isNull = !aParam;
  WriteParam(aWriter, isNull);
  if (isNull) {
    return;
  }

  auto argsOrErr = PolicyContainer::Cast(aParam)->ToArgs();
  if (NS_WARN_IF(argsOrErr.isErr())) {
    aWriter->FatalError("Failed to serialize PolicyContainer");
    return;
  }
  WriteParam(aWriter, argsOrErr.inspect());
}

bool ParamTraits<nsIPolicyContainer*>::Read(
    MessageReader* aReader, RefPtr<nsIPolicyContainer>* aResult) {
  bool isNull;
  if (!ReadParam(aReader, &isNull)) {
    return false;
  }

  if (isNull) {
    *aResult = nullptr;
    return true;
  }

  mozilla::ipc::PolicyContainerArgs args;
  if (!ReadParam(aReader, &args)) {
    return false;
  }

  auto policyContainerOrErr = PolicyContainer::FromArgs(args, nullptr);
  if (NS_WARN_IF(policyContainerOrErr.isErr())) {
    return false;
  }

  *aResult = policyContainerOrErr.unwrap();

  return true;
}

}  // namespace IPC
