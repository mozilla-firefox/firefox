/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "Helpers.h"
#include "gtest/gtest.h"
#include "mozilla/InputStreamLengthWrapper.h"
#include "mozilla/ipc/DataPipe.h"
#include "nsCOMPtr.h"
#include "nsIAsyncInputStream.h"
#include "nsIAsyncOutputStream.h"
#include "nsIEventTarget.h"
#include "nsIInputStream.h"
#include "nsIPipe.h"
#include "nsNetCID.h"
#include "nsNetUtil.h"
#include "nsServiceManagerUtils.h"
#include "nsStreamUtils.h"
#include "nsString.h"
#include "nsStringStream.h"
#include "nsTArray.h"

using namespace mozilla;

namespace {

struct WriterState {
  nsIInputStream* mExpectedStream = nullptr;
  uint32_t mCalls = 0;
  bool mSawOnlyExpectedStream = true;
  nsCString mData;
};

nsresult CollectSegments(nsIInputStream* aInputStream, void* aClosure,
                         const char* aFromRawSegment, uint32_t aToOffset,
                         uint32_t aCount, uint32_t* aWriteCount) {
  auto* state = static_cast<WriterState*>(aClosure);
  ++state->mCalls;
  state->mSawOnlyExpectedStream &= aInputStream == state->mExpectedStream;
  *aWriteCount = aCount;
  state->mData.Append(aFromRawSegment, *aWriteCount);
  return NS_OK;
}

already_AddRefed<nsIInputStream> WrapString(const nsACString& aData) {
  nsCOMPtr<nsIInputStream> inner;
  MOZ_ALWAYS_SUCCEEDS(NS_NewCStringInputStream(getter_AddRefs(inner), aData));
  nsCOMPtr<nsIInputStream> wrapper =
      new InputStreamLengthWrapper(inner.forget(), aData.Length());
  return wrapper.forget();
}

class UnbufferedStream final : public nsIInputStream {
 public:
  NS_DECL_ISUPPORTS

  NS_IMETHOD Close() override { return NS_OK; }
  NS_IMETHOD Available(uint64_t* aAvailable) override {
    *aAvailable = 0;
    return NS_OK;
  }
  NS_IMETHOD StreamStatus() override { return NS_OK; }
  NS_IMETHOD Read(char* aBuf, uint32_t aCount, uint32_t* aReadCount) override {
    *aReadCount = 0;
    return NS_OK;
  }
  NS_IMETHOD ReadSegments(nsWriteSegmentFun aWriter, void* aClosure,
                          uint32_t aCount, uint32_t* aReadCount) override {
    return NS_ERROR_NOT_IMPLEMENTED;
  }
  NS_IMETHOD IsNonBlocking(bool* aNonBlocking) override {
    *aNonBlocking = true;
    return NS_OK;
  }

 private:
  ~UnbufferedStream() = default;
};

NS_IMPL_ISUPPORTS(UnbufferedStream, nsIInputStream)

}  // namespace

TEST(TestInputStreamLengthWrapper, ReadSegments)
{
  constexpr auto data = "Hello world"_ns;
  nsCOMPtr<nsIInputStream> wrapper = WrapString(data);
  ASSERT_TRUE(NS_InputStreamIsBuffered(wrapper));

  WriterState state;
  state.mExpectedStream = wrapper;
  uint32_t count = 0;
  ASSERT_EQ(NS_OK, wrapper->ReadSegments(CollectSegments, &state, data.Length(),
                                         &count));
  ASSERT_EQ(data.Length(), count);
  ASSERT_TRUE(state.mSawOnlyExpectedStream);
  ASSERT_TRUE(state.mData.Equals(data));

  ASSERT_EQ(NS_OK,
            wrapper->ReadSegments(CollectSegments, &state, 1024, &count));
  ASSERT_EQ(0u, count);
}

TEST(TestInputStreamLengthWrapper, NotBuffered)
{
  nsCOMPtr<nsIInputStream> inner = new UnbufferedStream();
  nsCOMPtr<nsIInputStream> wrapper =
      new InputStreamLengthWrapper(inner.forget(), 42);
  ASSERT_FALSE(NS_InputStreamIsBuffered(wrapper));

  WriterState state;
  uint32_t count = 0;
  ASSERT_EQ(NS_ERROR_NOT_IMPLEMENTED,
            wrapper->ReadSegments(CollectSegments, &state, 42, &count));
  ASSERT_EQ(0u, state.mCalls);
}

TEST(TestInputStreamLengthWrapper, AsyncPipe)
{
  constexpr auto data = "Hello world"_ns;
  nsCOMPtr<nsIAsyncInputStream> pipeIn;
  nsCOMPtr<nsIAsyncOutputStream> pipeOut;
  const uint32_t segmentSize = 4; /* bytes */
  NS_NewPipe2(getter_AddRefs(pipeIn), getter_AddRefs(pipeOut),
              true /* aNonBlockingInput */, true /* aNonBlockingOutput */,
              segmentSize);

  nsCOMPtr<nsIInputStream> wrapper =
      new InputStreamLengthWrapper(pipeIn.forget(), data.Length());
  ASSERT_TRUE(NS_InputStreamIsBuffered(wrapper));

  WriterState state;
  state.mExpectedStream = wrapper;
  uint32_t count = 0;
  ASSERT_EQ(NS_BASE_STREAM_WOULD_BLOCK,
            wrapper->ReadSegments(CollectSegments, &state, 1024, &count));
  ASSERT_EQ(0u, state.mCalls);

  uint32_t written = 0;
  ASSERT_EQ(NS_OK, pipeOut->Write(data.get(), data.Length(), &written));
  ASSERT_EQ(data.Length(), written);

  ASSERT_EQ(NS_OK,
            wrapper->ReadSegments(CollectSegments, &state, 1024, &count));
  ASSERT_EQ(data.Length(), count);
  ASSERT_TRUE(state.mData.Equals(data));
  // 4-byte pipe segments: the data spans several writer calls.
  ASSERT_EQ(state.mCalls, (data.Length() + segmentSize - 1) / segmentSize);
  ASSERT_TRUE(state.mSawOnlyExpectedStream);

  ASSERT_EQ(NS_OK, pipeOut->Close());
  ASSERT_EQ(NS_OK,
            wrapper->ReadSegments(CollectSegments, &state, 1024, &count));
  ASSERT_EQ(0u, count);
}

TEST(TestInputStreamLengthWrapper, ReadSegmentsAfterClose)
{
  nsCOMPtr<nsIInputStream> wrapper = WrapString("Hello world"_ns);
  ASSERT_EQ(NS_OK, wrapper->Close());

  WriterState state;
  uint32_t count = 0;
  ASSERT_EQ(NS_BASE_STREAM_CLOSED,
            wrapper->ReadSegments(CollectSegments, &state, 1024, &count));
  ASSERT_EQ(0u, state.mCalls);
}

TEST(TestInputStreamLengthWrapper, ReadInputStreamToStringFromDataPipe)
{
  constexpr uint32_t kDataSize = 256 * 1024;

  nsTArray<char> data;
  testing::CreateData(kDataSize, data);
  const nsDependentCSubstring dataString(data.Elements(), data.Length());

  RefPtr<ipc::DataPipeSender> sender;
  RefPtr<ipc::DataPipeReceiver> receiver;
  ASSERT_EQ(NS_OK,
            ipc::NewDataPipe(ipc::kDefaultDataPipeCapacity,
                             getter_AddRefs(sender), getter_AddRefs(receiver)));

  nsCOMPtr<nsIInputStream> source;
  ASSERT_EQ(NS_OK,
            NS_NewCStringInputStream(getter_AddRefs(source), dataString));
  nsCOMPtr<nsIEventTarget> target =
      do_GetService(NS_STREAMTRANSPORTSERVICE_CONTRACTID);
  ASSERT_TRUE(target);
  ASSERT_EQ(NS_OK,
            NS_AsyncCopy(source, sender, target, NS_ASYNCCOPY_VIA_WRITESEGMENTS,
                         ipc::kDefaultDataPipeCapacity));

  nsCOMPtr<nsIInputStream> wrapper =
      new InputStreamLengthWrapper(receiver.forget(), dataString.Length());

  nsCString result;
  uint64_t written = 0;
  ASSERT_EQ(NS_OK, NS_ReadInputStreamToString(wrapper, result,
                                              dataString.Length(), &written));
  ASSERT_TRUE(result.Equals(dataString));
}
