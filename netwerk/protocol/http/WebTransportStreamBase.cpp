/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "WebTransportStreamBase.h"

#include "nsIOService.h"
#include "nsIPipe.h"
#include "nsSocketTransportService2.h"

namespace mozilla::net {

WebTransportStreamBase::WebTransportStreamBase(
    uint64_t aSessionId,
    std::function<void(Result<RefPtr<WebTransportStreamBase>, nsresult>&&)>&&
        aCallback)
    : mSessionId(aSessionId), mStreamReadyCallback(std::move(aCallback)) {}

WebTransportStreamBase::~WebTransportStreamBase() = default;

nsresult WebTransportStreamBase::InitOutputPipe() {
  nsCOMPtr<nsIAsyncOutputStream> out;
  nsCOMPtr<nsIAsyncInputStream> in;
  NS_NewPipe2(getter_AddRefs(in), getter_AddRefs(out), true, true,
              nsIOService::gDefaultSegmentSize,
              nsIOService::gDefaultSegmentCount);

  mSendStreamPipeIn = std::move(in);
  {
    MutexAutoLock lock(mMutex);
    mSendStreamPipeOut = std::move(out);
  }

  nsresult rv =
      mSendStreamPipeIn->AsyncWait(this, 0, 0, gSocketTransportService);
  if (NS_FAILED(rv)) {
    return rv;
  }

  mSendState = WAITING_DATA;
  return NS_OK;
}

nsresult WebTransportStreamBase::InitInputPipe() {
  nsCOMPtr<nsIAsyncOutputStream> out;
  nsCOMPtr<nsIAsyncInputStream> in;
  NS_NewPipe2(getter_AddRefs(in), getter_AddRefs(out), true, true,
              nsIOService::gDefaultSegmentSize,
              nsIOService::gDefaultSegmentCount);

  mReceiveStreamPipeOut = std::move(out);
  {
    MutexAutoLock lock(mMutex);
    mReceiveStreamPipeIn = std::move(in);
  }

  mRecvState = READING;
  return NS_OK;
}

void WebTransportStreamBase::GetWriterAndReader(
    nsIAsyncOutputStream** aOutOutputStream,
    nsIAsyncInputStream** aOutInputStream) {
  nsCOMPtr<nsIAsyncOutputStream> output;
  nsCOMPtr<nsIAsyncInputStream> input;
  {
    MutexAutoLock lock(mMutex);
    output = mSendStreamPipeOut;
    input = mReceiveStreamPipeIn;
  }

  output.forget(aOutOutputStream);
  input.forget(aOutInputStream);
}

}  // namespace mozilla::net
