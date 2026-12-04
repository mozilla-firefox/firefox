/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "WebTransportSessionProxy.h"

#include "Http3WebTransportSession.h"
#include "Http3WebTransportStream.h"
#include "ScopedNSSTypes.h"
#include "WebTransportEventService.h"
#include "WebTransportLog.h"
#include "WebTransportStreamProxy.h"
#include "mozilla/LoadInfo.h"
#include "mozilla/Logging.h"
#include "mozilla/ScopeExit.h"
#include "mozilla/StaticPrefs_network.h"
#include "mozilla/net/SFVService.h"
#include "nsIAsyncVerifyRedirectCallback.h"
#include "nsIHttpChannel.h"
#include "nsIHttpChannelInternal.h"
#include "nsILoadInfo.h"
#include "nsIRequest.h"
#include "nsITransportSecurityInfo.h"
#include "nsIX509Cert.h"
#include "nsNetUtil.h"
#include "nsProxyRelease.h"
#include "nsSocketTransportService2.h"

namespace mozilla::net {

LazyLogModule webTransportLog("nsWebTransport");

NS_IMPL_ISUPPORTS(WebTransportSessionProxy, WebTransportSessionEventListener,
                  WebTransportSessionEventListenerInternal,
                  WebTransportConnectionSettings, nsIWebTransport,
                  nsIRedirectResultListener, nsIStreamListener,
                  nsIChannelEventSink, nsIInterfaceRequestor);

WebTransportSessionProxy::WebTransportSessionProxy()
    : mMutex("WebTransportSessionProxy::mMutex"),
      mTarget(GetMainThreadSerialEventTarget()) {
  LOG(("WebTransportSessionProxy constructor"));
}

WebTransportSessionProxy::~WebTransportSessionProxy() {
  if (OnSocketThread()) {
    return;
  }

  MutexAutoLock lock(mMutex);
  if ((mState != WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED) &&
      (mState != WebTransportSessionProxyState::ACTIVE) &&
      (mState != WebTransportSessionProxyState::SESSION_CLOSE_PENDING)) {
    return;
  }

  MOZ_ASSERT(mState != WebTransportSessionProxyState::SESSION_CLOSE_PENDING,
             "We can not be in the SESSION_CLOSE_PENDING state in destructor, "
             "because should be a runnable that holds reference to this"
             "object.");

  (void)gSocketTransportService->Dispatch(NS_NewRunnableFunction(
      "WebTransportSessionProxy::ProxyHttp3WebTransportSessionRelease",
      [self{std::move(mWebTransportSession)}]() {}));
}

//-----------------------------------------------------------------------------
// WebTransportSessionProxy::nsIWebTransport
//-----------------------------------------------------------------------------

nsresult WebTransportSessionProxy::AsyncConnect(
    nsIURI* aURI, bool aDedicated,
    const nsTArray<RefPtr<nsIWebTransportHash>>& aServerCertHashes,
    nsIPrincipal* aPrincipal, uint32_t aSecurityFlags,
    WebTransportSessionEventListener* aListener,
    nsIWebTransport::HTTPVersion aVersion) {
  nsTArray<nsString> emptyProtocols;
  nsTArray<nsCString> emptyHeaders;
  return AsyncConnectWithClient(aURI, aDedicated, std::move(aServerCertHashes),
                                aPrincipal, 0, aSecurityFlags, aListener,
                                Maybe<dom::ClientInfo>(), emptyProtocols,
                                emptyHeaders, emptyHeaders, aVersion, 0, 0);
}

nsresult WebTransportSessionProxy::AsyncConnectWithClient(
    nsIURI* aURI, bool aDedicated,
    const nsTArray<RefPtr<nsIWebTransportHash>>& aServerCertHashes,
    nsIPrincipal* aPrincipal, uint64_t aBrowsingContextID,
    uint32_t aSecurityFlags, WebTransportSessionEventListener* aListener,
    const Maybe<dom::ClientInfo>& aClientInfo,
    const nsTArray<nsString>& aProtocols,
    const nsTArray<nsCString>& aHeaderNames,
    const nsTArray<nsCString>& aHeaderValues,
    nsIWebTransport::HTTPVersion aVersion,
    uint16_t aAnticipatedConcurrentIncomingUnidirectionalStreams,
    uint16_t aAnticipatedConcurrentIncomingBidirectionalStreams) {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_ASSERT(aHeaderNames.Length() == aHeaderValues.Length());

  if (aVersion == nsIWebTransport::HTTPVersion::h2) {
    mHTTPVersion = nsIWebTransport::HTTPVersion::h2;
  }
  LOG(("WebTransportSessionProxy::AsyncConnect"));
  {
    MutexAutoLock lock(mMutex);
    mListener = aListener;
    mAnticipatedConcurrentIncomingUnidirectionalStreams =
        aAnticipatedConcurrentIncomingUnidirectionalStreams;
    mAnticipatedConcurrentIncomingBidirectionalStreams =
        aAnticipatedConcurrentIncomingBidirectionalStreams;
  }
  auto cleanup = MakeScopeExit([self = RefPtr<WebTransportSessionProxy>(this)] {
    MutexAutoLock lock(self->mMutex);
    mozilla::dom::WebTransportStatsData stats;  // Zero-initialized
    nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
        new WebTransportSessionStatsWrapper(stats);
    self->mListener->OnSessionClosed(
        false, 0, ""_ns,
        statsWrapper);  // TODO: find a better error.
    self->mChannel = nullptr;
    self->mListener = nullptr;
    self->ChangeState(WebTransportSessionProxyState::DONE);
  });

  nsSecurityFlags flags = nsILoadInfo::SEC_COOKIES_OMIT | aSecurityFlags;
  nsLoadFlags loadFlags = nsIRequest::LOAD_NORMAL |
                          nsIRequest::LOAD_BYPASS_CACHE |
                          nsIRequest::INHIBIT_CACHING;
  nsresult rv = NS_ERROR_FAILURE;

  if (aClientInfo.isSome()) {
    rv = NS_NewChannel(getter_AddRefs(mChannel), aURI, aPrincipal,
                       aClientInfo.ref(), Maybe<dom::ServiceWorkerDescriptor>(),
                       flags, nsContentPolicyType::TYPE_WEB_TRANSPORT,
                       /* aCookieJarSettings */ nullptr,
                       /* aPerformanceStorage */ nullptr,
                       /* aLoadGroup */ nullptr,
                       /* aCallbacks */ this, loadFlags);
  } else {
    rv = NS_NewChannel(getter_AddRefs(mChannel), aURI, aPrincipal, flags,
                       nsContentPolicyType::TYPE_WEB_TRANSPORT,
                       /* aCookieJarSettings */ nullptr,
                       /* aPerformanceStorage */ nullptr,
                       /* aLoadGroup */ nullptr,
                       /* aCallbacks */ this, loadFlags);
  }

  NS_ENSURE_SUCCESS(rv, rv);

  // configure HTTP specific stuff
  nsCOMPtr<nsIHttpChannel> httpChannel = do_QueryInterface(mChannel);
  if (!httpChannel) {
    mChannel = nullptr;
    return NS_ERROR_ABORT;
  }

  mDedicatedConnection = aDedicated;

  {
    MutexAutoLock lock(mMutex);
    if (!aServerCertHashes.IsEmpty()) {
      mServerCertHashes.Clear();
      mServerCertHashes.AppendElements(aServerCertHashes);
    }
    ChangeState(WebTransportSessionProxyState::NEGOTIATING);
  }

  if (aVersion == nsIWebTransport::HTTPVersion::h2 &&
      !StaticPrefs::network_webtransport_http2_enabled()) {
    LOG(("WebTransport over HTTP/2 is disabled"));
    return NS_ERROR_NOT_AVAILABLE;
  }

  // https://www.ietf.org/archive/id/draft-ietf-webtrans-http3-04.html#section-6
  rv = httpChannel->SetRequestHeader("Sec-Webtransport-Http3-Draft02"_ns,
                                     "1"_ns, false);
  if (NS_FAILED(rv)) {
    return rv;
  }

  // To establish a WebTransport session with an origin origin, follow
  // [WEB-TRANSPORT-HTTP3] section 3.3, with using origin, serialized and
  // isomorphic encoded, as the `Origin` header of the request.
  // https://www.w3.org/TR/webtransport/#protocol-concepts
  nsAutoCString serializedOrigin;
  if (NS_FAILED(
          aPrincipal->GetWebExposedOriginSerialization(serializedOrigin))) {
    // origin/URI will be missing for system principals
    // assign null origin
    serializedOrigin = "null"_ns;
  }

  rv = httpChannel->SetRequestHeader("Origin"_ns, serializedOrigin, false);
  if (NS_FAILED(rv)) {
    return rv;
  }

  for (size_t i = 0; i < aHeaderNames.Length(); i++) {
    rv = httpChannel->SetRequestHeader(aHeaderNames[i], aHeaderValues[i], true);
    if (NS_FAILED(rv)) {
      return rv;
    }
  }

  // Set wt-available-protocols header if protocols were provided
  // Format: "protocol1", "protocol2", "protocol3"
  if (!aProtocols.IsEmpty()) {
    // Store offered protocols for later validation
    {
      MutexAutoLock lock(mMutex);
      mOfferedProtocols = aProtocols.Clone();
    }

    // wt-available-protocols is an SF List of SF Strings (RFC 8941); build it
    // with the SFV service so the quoting/escaping matches the spec exactly.
    nsCOMPtr<nsISFVService> sfv = mozilla::net::GetSFVService();
    if (!sfv) {
      return NS_ERROR_FAILURE;
    }
    nsTArray<RefPtr<nsISFVItemOrInnerList>> members;
    for (const auto& p : aProtocols) {
      NS_ConvertUTF16toUTF8 protocol(p);
      // SF strings only allow printable ASCII (0x20-0x7E); reject any protocol
      // containing characters outside that range to prevent a compromised
      // content process from injecting malformed header values.
      for (size_t j = 0; j < protocol.Length(); j++) {
        unsigned char c = static_cast<unsigned char>(protocol[j]);
        if (c < 0x20 || c > 0x7E) {
          return NS_ERROR_INVALID_ARG;
        }
      }
      nsCOMPtr<nsISFVString> str;
      rv = sfv->NewString(protocol, getter_AddRefs(str));
      if (NS_FAILED(rv)) {
        return rv;
      }
      nsCOMPtr<nsISFVParams> params;
      rv = sfv->NewParameters(getter_AddRefs(params));
      if (NS_FAILED(rv)) {
        return rv;
      }
      nsCOMPtr<nsISFVItem> item;
      rv = sfv->NewItem(str, params, getter_AddRefs(item));
      if (NS_FAILED(rv)) {
        return rv;
      }
      members.AppendElement(item);
    }
    nsCOMPtr<nsISFVList> list;
    rv = sfv->NewList(members, getter_AddRefs(list));
    if (NS_FAILED(rv)) {
      return rv;
    }
    nsAutoCString protocolsHeader;
    rv = list->Serialize(protocolsHeader);
    if (NS_FAILED(rv)) {
      return rv;
    }
    rv = httpChannel->SetRequestHeader("wt-available-protocols"_ns,
                                       protocolsHeader, false);
    if (NS_FAILED(rv)) {
      return rv;
    }
  }

  nsCOMPtr<nsIHttpChannelInternal> internalChannel =
      do_QueryInterface(mChannel);
  if (!internalChannel) {
    mChannel = nullptr;
    return NS_ERROR_ABORT;
  }
  (void)internalChannel->SetWebTransportSessionEventListener(this);

  rv = mChannel->AsyncOpen(this);
  if (NS_SUCCEEDED(rv)) {
    cleanup.release();
  }

  mHttpChannelID = httpChannel->ChannelId();

  // Setting the BrowsingContextID here to let WebTransport requests show up in
  // devtools. Normally that would automatically happen if we would pass the
  // nsILoadGroup in ns_NewChannel above, but the nsILoadGroup is inaccessible
  // here in the ParentProcess. The nsILoadGroup only exists in ContentProcess
  // as part of the document and nsDocShell. It is also not yet determined which
  // ContentProcess this load belongs to.
  if (aBrowsingContextID != 0) {
    nsCOMPtr<nsILoadInfo> loadInfo = mChannel->LoadInfo();
    static_cast<LoadInfo*>(loadInfo.get())
        ->UpdateBrowsingContextID(aBrowsingContextID);
  }

  return rv;
}

NS_IMETHODIMP
WebTransportSessionProxy::RetargetTo(nsIEventTarget* aTarget) {
  if (!aTarget) {
    return NS_ERROR_INVALID_ARG;
  }

  {
    MutexAutoLock lock(mMutex);
    LOG(("WebTransportSessionProxy::RetargetTo mState=%d", mState));
    // Once connecting, events may already be on their way to the old target.
    if (mState != WebTransportSessionProxyState::INIT) {
      return NS_ERROR_UNEXPECTED;
    }

    mTarget = aTarget;
  }

  return NS_OK;
}

void WebTransportSessionProxy::GetStatsInternal(
    const RefPtr<WebTransportSessionBase>& aSession) {
  MOZ_ASSERT(OnSocketThread());

  aSession->GetStats();
}

NS_IMETHODIMP
WebTransportSessionProxy::ExportKeyingMaterial(
    const nsTArray<uint8_t>& aLabel, const nsTArray<uint8_t>& aContext,
    uint32_t aOutputLength, nsTArray<uint8_t>& aKeyingMaterial) {
  MOZ_ASSERT(OnSocketThread(),
             "ExportKeyingMaterial must be called on socket thread");

  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_ERROR_NOT_CONNECTED;
    }
    session = mWebTransportSession;
  }

  return session->ExportKeyingMaterial(aLabel, aContext, aOutputLength,
                                       aKeyingMaterial);
}

bool WebTransportSessionProxy::CloseSessionAndGetStats(
    uint32_t aStatus, const nsACString& aReason,
    mozilla::dom::WebTransportStatsData& aStats) {
  MOZ_ASSERT(OnSocketThread());
  LOG(("WebTransportSessionProxy::CloseSessionAndGetStats"));
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return false;
    }
    session = mWebTransportSession;
  }

  Http3WebTransportSession* http3Session =
      session->GetHttp3WebTransportSession();
  return http3Session &&
         http3Session->CloseSessionAndGetStats(aStatus, aReason, aStats);
}

bool WebTransportSessionProxy::GetDatagramQueueCapacity(
    size_t* aRemainingBytes, size_t* aQueuedDatagrams,
    size_t* aMaxQueuedBytes) {
  MOZ_ASSERT(OnSocketThread());
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return false;
    }
    session = mWebTransportSession;
  }

  return session->GetDatagramQueueCapacity(aRemainingBytes, aQueuedDatagrams,
                                           aMaxQueuedBytes);
}

bool WebTransportSessionProxy::GetDatagramSessionStats(uint64_t* aSent,
                                                       uint64_t* aExpired,
                                                       uint64_t* aDropped) {
  MOZ_ASSERT(OnSocketThread());
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return false;
    }
    session = mWebTransportSession;
  }

  return session->GetDatagramSessionStats(aSent, aExpired, aDropped);
}

void WebTransportSessionProxy::RequestOutgoingDatagramProgress() {
  MOZ_ASSERT(OnSocketThread());
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return;
    }
    session = mWebTransportSession;
  }

  session->RequestOutgoingDatagramProgress();
}

NS_IMETHODIMP
WebTransportSessionProxy::GetStats() {
  RefPtr<WebTransportSessionBase> session;
  mozilla::dom::WebTransportStatsData cachedStats;
  bool useCachedStats = false;
  {
    MutexAutoLock lock(mMutex);

    if (!mStopRequestCalled) {
      LOG(("WebTransportSessionProxy::GetStats queuing - not ready yet"));
      // Pending events run on the socket thread once the session is ready. If
      // the session went away in the meantime, report the failure rather than
      // dropping it on the floor: the return value of this retry has nowhere
      // to go, and the caller is waiting for exactly one OnStatsAvailable().
      mPendingEvents.AppendElement([self = RefPtr{this}]() {
        if (NS_FAILED(self->GetStats())) {
          (void)self->OnStatsAvailable(nullptr);
        }
      });
      return NS_OK;
    }

    // Per spec: If transport.[[State]] is "closed", return the most recent
    // stats available for the connection.
    if (mState == WebTransportSessionProxyState::DONE) {
      if (mHasCachedStats) {
        LOG(
            ("WebTransportSessionProxy::GetStats using cached stats - "
             "connection closed"));
        useCachedStats = true;
        cachedStats = mCachedStats;
      } else {
        return NS_ERROR_NOT_AVAILABLE;
      }
    } else if (mState != WebTransportSessionProxyState::ACTIVE ||
               !mWebTransportSession) {
      return NS_ERROR_NOT_AVAILABLE;
    } else {
      session = mWebTransportSession;
    }
  }

  // If we're using cached stats, call OnStatsAvailable directly
  if (useCachedStats) {
    nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
        new WebTransportSessionStatsWrapper(cachedStats);
    return OnStatsAvailable(statsWrapper);
  }

  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::GetStatsInternal",
        [self = RefPtr{this}, session{std::move(session)}]() {
          self->GetStatsInternal(session);
        }));
  }

  GetStatsInternal(session);
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::GetNegotiatedProtocol(nsACString& aProtocol) {
  MutexAutoLock lock(mMutex);
  aProtocol = mProtocol;
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::GetResponseHeaders(nsTArray<nsCString>& aNames,
                                             nsTArray<nsCString>& aValues) {
  MutexAutoLock lock(mMutex);
  aNames = mResponseHeaderNames.Clone();
  aValues = mResponseHeaderValues.Clone();
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::RegisterSendGroup(uint64_t aGroupId) {
  MOZ_ASSERT(OnSocketThread(), "not on socket thread");

  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (!mWebTransportSession &&
        (mState == WebTransportSessionProxyState::INIT ||
         mState == WebTransportSessionProxyState::NEGOTIATING)) {
      // Content can create a send group before ready resolves;
      // OnSessionReadyInternal() registers it once the session comes up.
      mPendingSendGroups.AppendElement(aGroupId);
      return NS_OK;
    }
    session = mWebTransportSession;
  }

  if (!session) {
    return NS_ERROR_NOT_AVAILABLE;
  }

  LOG(("RegisterSendGroup with ID: %" PRIu64, aGroupId));
  return session->RegisterSendGroup(aGroupId);
}

void WebTransportSessionProxy::
    SetAnticipatedConcurrentIncomingUnidirectionalStreamsInternal(
        const RefPtr<WebTransportSessionBase>& aSession, uint16_t aValue) {
  MOZ_ASSERT(OnSocketThread());

  aSession->SetAnticipatedConcurrentIncomingUnidirectionalStreams(aValue);
}

NS_IMETHODIMP
WebTransportSessionProxy::SetAnticipatedConcurrentIncomingUnidirectionalStreams(
    uint16_t aValue) {
  LOG(("SetAnticipatedConcurrentIncomingUnidirectionalStreams: %u", aValue));
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    // Record it even with no session yet: content can set the attribute
    // before ready resolves, and OnSessionReadyInternal() applies whatever
    // is stored here once the session comes up.
    mAnticipatedConcurrentIncomingUnidirectionalStreams = aValue;
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_OK;
    }
    session = mWebTransportSession;
  }

  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::"
        "SetAnticipatedConcurrentIncomingUnidirectionalStreamsInternal",
        [self = RefPtr{this}, session{std::move(session)}, value(aValue)]() {
          self->SetAnticipatedConcurrentIncomingUnidirectionalStreamsInternal(
              session, value);
        }));
  }

  SetAnticipatedConcurrentIncomingUnidirectionalStreamsInternal(session,
                                                                aValue);
  return NS_OK;
}

void WebTransportSessionProxy::
    SetAnticipatedConcurrentIncomingBidirectionalStreamsInternal(
        const RefPtr<WebTransportSessionBase>& aSession, uint16_t aValue) {
  MOZ_ASSERT(OnSocketThread());

  aSession->SetAnticipatedConcurrentIncomingBidirectionalStreams(aValue);
}

NS_IMETHODIMP
WebTransportSessionProxy::SetAnticipatedConcurrentIncomingBidirectionalStreams(
    uint16_t aValue) {
  LOG(("SetAnticipatedConcurrentIncomingBidirectionalStreams: %u", aValue));
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    // See the unidirectional setter above.
    mAnticipatedConcurrentIncomingBidirectionalStreams = aValue;
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_OK;
    }
    session = mWebTransportSession;
  }

  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::"
        "SetAnticipatedConcurrentIncomingBidirectionalStreamsInternal",
        [self = RefPtr{this}, session{std::move(session)}, value(aValue)]() {
          self->SetAnticipatedConcurrentIncomingBidirectionalStreamsInternal(
              session, value);
        }));
  }

  SetAnticipatedConcurrentIncomingBidirectionalStreamsInternal(session, aValue);
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::CloseSession(uint32_t status,
                                       const nsACString& reason) {
  MutexAutoLock lock(mMutex);
  MOZ_ASSERT(mTarget->IsOnCurrentThread());
  mCloseStatus = status;
  mReason = reason;
  mListener = nullptr;
  mPendingEvents.Clear();
  mServerCertHashes.Clear();
  switch (mState) {
    case WebTransportSessionProxyState::INIT:
    case WebTransportSessionProxyState::DONE:
      return NS_ERROR_NOT_INITIALIZED;
    case WebTransportSessionProxyState::NEGOTIATING: {
      nsCOMPtr<nsIChannel> channel = mChannel;
      mChannel = nullptr;
      ChangeState(WebTransportSessionProxyState::DONE);
      NS_DispatchToMainThread(
          NS_NewRunnableFunction("WebTransportSessionProxy::CancelChannel",
                                 [channel = std::move(channel)]() {
                                   channel->Cancel(NS_ERROR_ABORT);
                                 }));
      break;
    }
    case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED: {
      nsCOMPtr<nsIChannel> channel = mChannel;
      mChannel = nullptr;
      ChangeState(WebTransportSessionProxyState::SESSION_CLOSE_PENDING);
      NS_DispatchToMainThread(
          NS_NewRunnableFunction("WebTransportSessionProxy::CancelChannel",
                                 [channel = std::move(channel)]() {
                                   channel->Cancel(NS_ERROR_ABORT);
                                 }));
      CloseSessionInternal();
      break;
    }
    case WebTransportSessionProxyState::ACTIVE:
      ChangeState(WebTransportSessionProxyState::SESSION_CLOSE_PENDING);
      CloseSessionInternal();
      break;
    case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
      ChangeState(WebTransportSessionProxyState::DONE);
      break;
    case SESSION_CLOSE_PENDING:
      break;
  }
  return NS_OK;
}

NS_IMETHODIMP WebTransportSessionProxy::GetDedicated(bool* dedicated) {
  *dedicated = mDedicatedConnection;
  return NS_OK;
}

NS_IMETHODIMP WebTransportSessionProxy::GetServerCertificateHashes(
    nsTArray<RefPtr<nsIWebTransportHash>>& aServerCertHashes) {
  MutexAutoLock lock(mMutex);
  aServerCertHashes.Clear();
  aServerCertHashes.AppendElements(mServerCertHashes);
  return NS_OK;
}

NS_IMETHODIMP WebTransportSessionProxy::GetHttpVersion(
    nsIWebTransport::HTTPVersion* aVersion) {
  *aVersion = mHTTPVersion;
  return NS_OK;
}

void WebTransportSessionProxy::CloseSessionInternalLocked() {
  MutexAutoLock lock(mMutex);
  CloseSessionInternal();
}

void WebTransportSessionProxy::CloseSessionInternal() MOZ_REQUIRES(mMutex) {
  if (!OnSocketThread()) {
    mMutex.AssertCurrentThreadOwns();
    RefPtr<WebTransportSessionProxy> self(this);
    (void)gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::CallCloseWebTransportSession",
        [self{std::move(self)}]() { self->CloseSessionInternalLocked(); }));
    return;
  }

  mMutex.AssertCurrentThreadOwns();

  RefPtr<WebTransportSessionBase> wt;
  uint32_t closeStatus = 0;
  nsCString reason;

  if (mState == WebTransportSessionProxyState::SESSION_CLOSE_PENDING) {
    MOZ_ASSERT(mWebTransportSession);
    wt = mWebTransportSession;
    mWebTransportSession = nullptr;
    closeStatus = mCloseStatus;
    reason = mReason;
    ChangeState(WebTransportSessionProxyState::DONE);
  } else {
    MOZ_ASSERT(mState == WebTransportSessionProxyState::DONE);
  }

  if (wt) {
    MutexAutoUnlock unlock(mMutex);
    wt->CloseSession(closeStatus, reason);
  }
}

class WebTransportStreamCallbackWrapper final {
 public:
  NS_INLINE_DECL_THREADSAFE_REFCOUNTING(WebTransportStreamCallbackWrapper)

  explicit WebTransportStreamCallbackWrapper(
      nsIWebTransportStreamCallback* aCallback, bool aBidi)
      : mCallback(aCallback),
        mTarget(GetCurrentSerialEventTarget()),
        mBidi(aBidi) {}

  void CallOnError(nsresult aError) {
    if (!mTarget->IsOnCurrentThread()) {
      RefPtr<WebTransportStreamCallbackWrapper> self(this);
      (void)mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportStreamCallbackWrapper::CallOnError",
          [self{std::move(self)}, error{aError}]() {
            self->CallOnError(error);
          }));
      return;
    }

    LOG(("WebTransportStreamCallbackWrapper::OnError aError=0x%" PRIx32,
         static_cast<uint32_t>(aError)));
    (void)mCallback->OnError(nsIWebTransport::INVALID_STATE_ERROR);
  }

  void CallOnStreamReady(WebTransportStreamProxy* aStream) {
    if (!mTarget->IsOnCurrentThread()) {
      RefPtr<WebTransportStreamCallbackWrapper> self(this);
      RefPtr<WebTransportStreamProxy> stream = aStream;
      (void)mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportStreamCallbackWrapper::CallOnStreamReady",
          [self{std::move(self)}, stream{std::move(stream)}]() {
            self->CallOnStreamReady(stream);
          }));
      return;
    }

    if (mBidi) {
      (void)mCallback->OnBidirectionalStreamReady(aStream);
      return;
    }

    (void)mCallback->OnUnidirectionalStreamReady(aStream);
  }

 private:
  virtual ~WebTransportStreamCallbackWrapper() {
    NS_ProxyRelease(
        "WebTransportStreamCallbackWrapper::~WebTransportStreamCallbackWrapper",
        mTarget, mCallback.forget());
  }

  nsCOMPtr<nsIWebTransportStreamCallback> mCallback;
  nsCOMPtr<nsIEventTarget> mTarget;
  bool mBidi = false;
};

void WebTransportSessionProxy::CreateStreamInternal(
    nsIWebTransportStreamCallback* callback, bool aBidi) {
  mMutex.AssertCurrentThreadOwns();
  LOG(
      ("WebTransportSessionProxy::CreateStreamInternal %p "
       "mState=%d, bidi=%d",
       this, mState, aBidi));
  switch (mState) {
    case WebTransportSessionProxyState::INIT:
    case WebTransportSessionProxyState::NEGOTIATING:
    case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
    case WebTransportSessionProxyState::ACTIVE: {
      RefPtr<WebTransportStreamCallbackWrapper> wrapper =
          new WebTransportStreamCallbackWrapper(callback, aBidi);
      if (mState == WebTransportSessionProxyState::ACTIVE &&
          mWebTransportSession) {
        DoCreateStream(wrapper, mWebTransportSession, aBidi);
      } else {
        LOG(
            ("WebTransportSessionProxy::CreateStreamInternal %p "
             " queue create stream event",
             this));
        auto task = [self = RefPtr{this}, wrapper{std::move(wrapper)},
                     bidi(aBidi)](nsresult aStatus) {
          if (NS_FAILED(aStatus)) {
            wrapper->CallOnError(aStatus);
            return;
          }

          self->DoCreateStream(wrapper, nullptr, bidi);
        };
        // TODO: we should do this properly in bug 1830362.
        mPendingCreateStreamEvents.AppendElement(std::move(task));
      }
    } break;
    case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
    case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
    case WebTransportSessionProxyState::DONE: {
      nsCOMPtr<nsIWebTransportStreamCallback> cb(callback);
      NS_DispatchToCurrentThread(NS_NewRunnableFunction(
          "WebTransportSessionProxy::CreateStreamInternal",
          [cb{std::move(cb)}]() {
            cb->OnError(nsIWebTransport::INVALID_STATE_ERROR);
          }));
    } break;
  }
}

void WebTransportSessionProxy::DoCreateStream(
    WebTransportStreamCallbackWrapper* aCallback,
    WebTransportSessionBase* aSession, bool aBidi) {
  if (!OnSocketThread()) {
    RefPtr<WebTransportSessionProxy> self(this);
    RefPtr<WebTransportStreamCallbackWrapper> wrapper(aCallback);
    (void)gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::DoCreateStream",
        [self{std::move(self)}, wrapper{std::move(wrapper)}, bidi(aBidi)]() {
          self->DoCreateStream(wrapper, nullptr, bidi);
        }));
    return;
  }

  LOG(("WebTransportSessionProxy::DoCreateStream %p bidi=%d", this, aBidi));

  RefPtr<WebTransportSessionBase> session = aSession;
  // Having no session here means that this is called by dispatching tasks.
  // The mState may be already changed, so we need to check it again.
  if (!aSession) {
    MutexAutoLock lock(mMutex);
    switch (mState) {
      case WebTransportSessionProxyState::INIT:
      case WebTransportSessionProxyState::NEGOTIATING:
      case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
        MOZ_ASSERT(false, "DoCreateStream called with invalid state");
        aCallback->CallOnError(NS_ERROR_UNEXPECTED);
        return;
      case WebTransportSessionProxyState::ACTIVE: {
        session = mWebTransportSession;
      } break;
      case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
      case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
      case WebTransportSessionProxyState::DONE:
        // Session is going to be closed.
        aCallback->CallOnError(NS_ERROR_NOT_AVAILABLE);
        return;
    }
  }

  if (!session) {
    MOZ_ASSERT_UNREACHABLE("This should not happen");
    aCallback->CallOnError(NS_ERROR_UNEXPECTED);
    return;
  }

  RefPtr<WebTransportStreamCallbackWrapper> wrapper(aCallback);
  auto callback =
      [wrapper{std::move(wrapper)}](
          Result<RefPtr<WebTransportStreamBase>, nsresult>&& aResult) {
        if (aResult.isErr()) {
          wrapper->CallOnError(aResult.unwrapErr());
          return;
        }

        RefPtr<WebTransportStreamBase> stream = aResult.unwrap();
        RefPtr<WebTransportStreamProxy> streamProxy =
            new WebTransportStreamProxy(stream);
        wrapper->CallOnStreamReady(streamProxy);
      };

  if (aBidi) {
    session->CreateOutgoingBidirectionalStream(std::move(callback));
  } else {
    session->CreateOutgoingUnidirectionalStream(std::move(callback));
  }
}

NS_IMETHODIMP
WebTransportSessionProxy::CreateOutgoingUnidirectionalStream(
    nsIWebTransportStreamCallback* callback) {
  if (!callback) {
    return NS_ERROR_INVALID_ARG;
  }

  MutexAutoLock lock(mMutex);
  CreateStreamInternal(callback, false);
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::CreateOutgoingBidirectionalStream(
    nsIWebTransportStreamCallback* callback) {
  if (!callback) {
    return NS_ERROR_INVALID_ARG;
  }

  MutexAutoLock lock(mMutex);
  CreateStreamInternal(callback, true);
  return NS_OK;
}

void WebTransportSessionProxy::SendDatagramInternal(
    const RefPtr<WebTransportSessionBase>& aSession, nsTArray<uint8_t>&& aData,
    uint64_t aSendGroupId, int64_t aSendOrder, TimeStamp aTimestamp) {
  MOZ_ASSERT(OnSocketThread());

  aSession->SendDatagram(std::move(aData), aSendGroupId, aSendOrder,
                         aTimestamp);
}

NS_IMETHODIMP
WebTransportSessionProxy::SendDatagram(const nsTArray<uint8_t>& aData,
                                       uint64_t aSendGroupId,
                                       int64_t aSendOrder) {
  return SendDatagramAt(aData, aSendGroupId, aSendOrder, TimeStamp::Now());
}

NS_IMETHODIMP
WebTransportSessionProxy::SendDatagramAt(const nsTArray<uint8_t>& aData,
                                         uint64_t aSendGroupId,
                                         int64_t aSendOrder,
                                         TimeStamp aTimestamp) {
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_ERROR_NOT_AVAILABLE;
    }
    session = mWebTransportSession;
  }

  nsTArray<uint8_t> copied;
  copied.Assign(aData);
  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::SendDatagramInternal",
        [self = RefPtr{this}, session{std::move(session)},
         data{std::move(copied)}, sendGroupId(aSendGroupId),
         sendOrder(aSendOrder), timestamp(aTimestamp)]() mutable {
          self->SendDatagramInternal(session, std::move(data), sendGroupId,
                                     sendOrder, timestamp);
        }));
  }

  SendDatagramInternal(session, std::move(copied), aSendGroupId, aSendOrder,
                       aTimestamp);
  return NS_OK;
}

void WebTransportSessionProxy::GetMaxDatagramSizeInternal(
    const RefPtr<WebTransportSessionBase>& aSession) {
  MOZ_ASSERT(OnSocketThread());

  aSession->GetMaxDatagramSize();
}

NS_IMETHODIMP
WebTransportSessionProxy::GetMaxDatagramSize() {
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_ERROR_NOT_AVAILABLE;
    }
    session = mWebTransportSession;
  }

  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::GetMaxDatagramSizeInternal",
        [self = RefPtr{this}, session{std::move(session)}]() {
          self->GetMaxDatagramSizeInternal(session);
        }));
  }

  GetMaxDatagramSizeInternal(session);
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::GetHttpChannelID(uint64_t* _retval) {
  *_retval = mHttpChannelID;
  return NS_OK;
}

void WebTransportSessionProxy::SetDatagramMaxBufferedDatagramsInternal(
    const RefPtr<WebTransportSessionBase>& aSession,
    uint32_t aMaxBufferedDatagrams) {
  MOZ_ASSERT(OnSocketThread());

  aSession->SetDatagramMaxBufferedDatagrams(aMaxBufferedDatagrams);
}

NS_IMETHODIMP
WebTransportSessionProxy::SetDatagramMaxBufferedDatagrams(
    uint32_t aMaxBufferedDatagrams) {
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_ERROR_NOT_AVAILABLE;
    }
    session = mWebTransportSession;
  }

  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::SetDatagramMaxBufferedDatagramsInternal",
        [self = RefPtr{this}, session{std::move(session)},
         maxBufferedDatagrams(aMaxBufferedDatagrams)]() {
          self->SetDatagramMaxBufferedDatagramsInternal(session,
                                                        maxBufferedDatagrams);
        }));
  }

  SetDatagramMaxBufferedDatagramsInternal(session, aMaxBufferedDatagrams);
  return NS_OK;
}

void WebTransportSessionProxy::SetDatagramMaxAgeInternal(
    const RefPtr<WebTransportSessionBase>& aSession, double aMaxAge) {
  MOZ_ASSERT(OnSocketThread());

  aSession->SetDatagramMaxAge(aMaxAge);
}

NS_IMETHODIMP
WebTransportSessionProxy::SetDatagramMaxAge(double aMaxAge) {
  RefPtr<WebTransportSessionBase> session;
  {
    MutexAutoLock lock(mMutex);
    if (mState != WebTransportSessionProxyState::ACTIVE ||
        !mWebTransportSession) {
      return NS_ERROR_NOT_AVAILABLE;
    }
    session = mWebTransportSession;
  }

  if (!OnSocketThread()) {
    return gSocketTransportService->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::SetDatagramMaxAgeInternal",
        [self = RefPtr{this}, session{std::move(session)}, maxAge(aMaxAge)]() {
          self->SetDatagramMaxAgeInternal(session, maxAge);
        }));
  }

  SetDatagramMaxAgeInternal(session, aMaxAge);
  return NS_OK;
}

//-----------------------------------------------------------------------------
// WebTransportSessionProxy::nsIStreamListener
//-----------------------------------------------------------------------------

NS_IMETHODIMP
WebTransportSessionProxy::OnStartRequest(nsIRequest* aRequest) {
  MOZ_ASSERT(NS_IsMainThread());
  LOG(("WebTransportSessionProxy::OnStartRequest\n"));
  nsCOMPtr<WebTransportSessionEventListener> listener;
  nsAutoCString reason;
  uint32_t closeStatus = 0;
  {
    MutexAutoLock lock(mMutex);
    switch (mState) {
      case WebTransportSessionProxyState::INIT:
      case WebTransportSessionProxyState::DONE:
      case WebTransportSessionProxyState::ACTIVE:
      case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
        MOZ_ASSERT(false, "OnStartRequest cannot be called in this state.");
        break;
      case WebTransportSessionProxyState::NEGOTIATING:
      case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING: {
        nsresult rv;
        if (NS_SUCCEEDED(mChannel->GetStatus(&rv)) &&
            rv == NS_ERROR_WEBTRANSPORT_SESSION_LIMIT_EXCEEDED) {
          mReason = "WebTransport session limit exceeded"_ns;
          mCloseStatus = 0;
        }
        listener = mListener;
        mListener = nullptr;
        mChannel = nullptr;
        reason = mReason;
        closeStatus = mCloseStatus;
        ChangeState(WebTransportSessionProxyState::DONE);
        break;
      }
      case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED: {
        uint32_t status;

        nsCOMPtr<nsIHttpChannel> httpChannel = do_QueryInterface(mChannel);
        if (!httpChannel ||
            NS_FAILED(httpChannel->GetResponseStatus(&status)) ||
            !(status >= 200 && status < 300)) {
          listener = mListener;
          mListener = nullptr;
          mChannel = nullptr;
          mReason = ""_ns;
          reason = ""_ns;
          mCloseStatus =
              0;  // TODO: find a better error. Currently error code 0 is used
          ChangeState(WebTransportSessionProxyState::SESSION_CLOSE_PENDING);
          CloseSessionInternal();  // TODO: find a better error. Currently error
                                   // code 0 is used.
        }
        // The success cases will be handled in OnStopRequest.
      } break;
    }
  }
  if (listener) {
    mozilla::dom::WebTransportStatsData stats;  // Zero-initialized
    nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
        new WebTransportSessionStatsWrapper(stats);
    listener->OnSessionClosed(false, closeStatus, reason, statsWrapper);
  }
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::OnDataAvailable(nsIRequest* aRequest,
                                          nsIInputStream* aStream,
                                          uint64_t aOffset, uint32_t aCount) {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_RELEASE_ASSERT(
      false, "WebTransportSessionProxy::OnDataAvailable should not be called");
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::OnStopRequest(nsIRequest* aRequest,
                                        nsresult aStatus) {
  MOZ_ASSERT(NS_IsMainThread());
  mChannel = nullptr;
  nsCOMPtr<WebTransportSessionEventListener> listener;
  nsAutoCString reason;
  uint32_t closeStatus = 0;
  bool succeeded = false;
  nsCOMPtr<nsIEventTarget> target;
  nsTArray<std::function<void(nsresult)>> pendingCreateStreamEvents;
  {
    MutexAutoLock lock(mMutex);
    switch (mState) {
      case WebTransportSessionProxyState::INIT:
      case WebTransportSessionProxyState::ACTIVE:
      case WebTransportSessionProxyState::NEGOTIATING:
        MOZ_ASSERT(false, "OnStopRequest cannot be called in this state.");
        break;
      case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
        reason = mReason;
        closeStatus = mCloseStatus;
        listener = mListener;
        mListener = nullptr;
        ChangeState(WebTransportSessionProxyState::DONE);
        break;
      case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
        if (NS_FAILED(aStatus)) {
          listener = mListener;
          mListener = nullptr;
          mReason = ""_ns;
          reason = ""_ns;
          mCloseStatus = 0;
          ChangeState(WebTransportSessionProxyState::SESSION_CLOSE_PENDING);
          CloseSessionInternal();  // TODO: find a better error. Currently error
                                   // code 0 is used.
        } else {
          succeeded = true;
          ChangeState(WebTransportSessionProxyState::ACTIVE);
        }
        break;
      case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
      case WebTransportSessionProxyState::DONE:
        break;
    }

    if (succeeded) {
      target = mTarget;
    } else {
      mPendingEvents.Clear();
      pendingCreateStreamEvents = std::move(mPendingCreateStreamEvents);
      if (!pendingCreateStreamEvents.IsEmpty()) {
        if (NS_SUCCEEDED(aStatus) &&
            (mState == WebTransportSessionProxyState::DONE ||
             mState == WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING ||
             mState == WebTransportSessionProxyState::SESSION_CLOSE_PENDING)) {
          aStatus = NS_ERROR_FAILURE;
        }
      }

      mStopRequestCalled = true;
    }
  }

  if (succeeded) {
    if (target->IsOnCurrentThread()) {
      NotifySessionReady();
    } else {
      (void)target->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::NotifySessionReady",
          [self = RefPtr{this}] { self->NotifySessionReady(); }));
    }
    return NS_OK;
  }

  if (listener) {
    mozilla::dom::WebTransportStatsData stats;  // Zero-initialized
    nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
        new WebTransportSessionStatsWrapper(stats);
    listener->OnSessionClosed(false, closeStatus, reason,
                              statsWrapper);  // TODO: find a better error.
                                              // Currently error code 0 is used.
  }

  DispatchPendingCreateStreamEvents(std::move(pendingCreateStreamEvents),
                                    aStatus);
  return NS_OK;
}

// Runs on mTarget.  Events queued while !mStopRequestCalled are released only
// here, after OnSessionReady, so the listener never sees an event before it.
void WebTransportSessionProxy::NotifySessionReady() {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  uint64_t sessionId;
  nsTArray<std::function<void()>> pendingEvents;
  nsTArray<std::function<void(nsresult)>> pendingCreateStreamEvents;
  {
    MutexAutoLock lock(mMutex);
    MOZ_ASSERT(mTarget->IsOnCurrentThread());
    if (mState == WebTransportSessionProxyState::ACTIVE) {
      listener = mListener;
    }
    sessionId = mSessionId;
    pendingEvents = std::move(mPendingEvents);
    pendingCreateStreamEvents = std::move(mPendingCreateStreamEvents);
    mStopRequestCalled = true;
  }

  if (listener) {
    listener->OnSessionReady(sessionId);
  }

  // Activate queued streams only after OnSessionReady, so that their
  // OnStopSending/OnResetReceived events follow it.
  DispatchPendingCreateStreamEvents(std::move(pendingCreateStreamEvents),
                                    listener ? NS_OK : NS_ERROR_FAILURE);

  if (!listener || pendingEvents.IsEmpty()) {
    return;
  }
  // On the socket thread, run them now: once mStopRequestCalled is set a new
  // event would otherwise be delivered ahead of the queued ones.
  if (OnSocketThread()) {
    for (const auto& event : pendingEvents) {
      event();
    }
    return;
  }
  (void)gSocketTransportService->Dispatch(
      NS_NewRunnableFunction("WebTransportSessionProxy::DispatchPendingEvents",
                             [pendingEvents = std::move(pendingEvents)]() {
                               for (const auto& event : pendingEvents) {
                                 event();
                               }
                             }));
}

// static
void WebTransportSessionProxy::DispatchPendingCreateStreamEvents(
    nsTArray<std::function<void(nsresult)>>&& aEvents, nsresult aStatus) {
  if (aEvents.IsEmpty()) {
    return;  // otherwise let the CreateStreams just go away
  }
  (void)gSocketTransportService->Dispatch(NS_NewRunnableFunction(
      "WebTransportSessionProxy::DispatchPendingCreateStreamEvents",
      [events = std::move(aEvents), status(aStatus)]() {
        for (const auto& event : events) {
          event(status);
        }
      }));
}

//-----------------------------------------------------------------------------
// WebTransportSessionProxy::nsIChannelEventSink
//-----------------------------------------------------------------------------

NS_IMETHODIMP
WebTransportSessionProxy::AsyncOnChannelRedirect(
    nsIChannel* aOldChannel, nsIChannel* aNewChannel, uint32_t aFlags,
    nsIAsyncVerifyRedirectCallback* callback) {
  // Currently implementation we do not reach this part of the code
  // as location headers are not forwarded by the http3 stack to the applicaion.
  // Hence, the channel is aborted due to the location header check in
  // nsHttpChannel::AsyncProcessRedirection This comment must be removed  after
  // the  following neqo bug is resolved
  // https://github.com/mozilla/neqo/issues/1364
  if (!StaticPrefs::network_webtransport_redirect_enabled()) {
    LOG(("Channel Redirects are disabled for WebTransport sessions"));
    return NS_ERROR_ABORT;
  }

  nsCOMPtr<nsIURI> newURI;
  nsresult rv = NS_GetFinalChannelURI(aNewChannel, getter_AddRefs(newURI));
  NS_ENSURE_SUCCESS(rv, rv);

  rv = aNewChannel->GetURI(getter_AddRefs(newURI));
  if (NS_FAILED(rv)) {
    callback->OnRedirectVerifyCallback(rv);
    return NS_OK;
  }

  // abort the request if redirecting to insecure context
  if (!newURI->SchemeIs("https")) {
    callback->OnRedirectVerifyCallback(NS_ERROR_ABORT);
    return NS_OK;
  }

  // Assign to mChannel after we get notification about success of the
  // redirect in OnRedirectResult.
  mRedirectChannel = aNewChannel;

  callback->OnRedirectVerifyCallback(NS_OK);
  return NS_OK;
}

//-----------------------------------------------------------------------------
// WebTransportSessionProxy::nsIRedirectResultListener
//-----------------------------------------------------------------------------

NS_IMETHODIMP
WebTransportSessionProxy::OnRedirectResult(nsresult aStatus) {
  if (NS_SUCCEEDED(aStatus) && mRedirectChannel) {
    mChannel = mRedirectChannel;
  }

  mRedirectChannel = nullptr;

  return NS_OK;
}

//-----------------------------------------------------------------------------
// WebTransportSessionProxy::nsIInterfaceRequestor
//-----------------------------------------------------------------------------

NS_IMETHODIMP
WebTransportSessionProxy::GetInterface(const nsIID& aIID, void** aResult) {
  if (aIID.Equals(NS_GET_IID(nsIChannelEventSink))) {
    NS_ADDREF_THIS();
    *aResult = static_cast<nsIChannelEventSink*>(this);
    return NS_OK;
  }

  if (aIID.Equals(NS_GET_IID(nsIRedirectResultListener))) {
    NS_ADDREF_THIS();
    *aResult = static_cast<nsIRedirectResultListener*>(this);
    return NS_OK;
  }

  return NS_ERROR_NO_INTERFACE;
}

//-----------------------------------------------------------------------------
// WebTransportSessionProxy::WebTransportSessionEventListener
//-----------------------------------------------------------------------------

// This function is called when the WebTransportSessionBase is ready. After
// this call WebTransportSessionProxy is responsible for the
// WebTransportSessionBase, i.e. it is responsible for closing it.
// The listener of the WebTransportSessionProxy will be informed during
// OnStopRequest call.
NS_IMETHODIMP
WebTransportSessionProxy::OnSessionReadyInternal(
    WebTransportSessionBase* aSession) {
  MOZ_ASSERT(OnSocketThread(), "not on socket thread");
  LOG(("WebTransportSessionProxy::OnSessionReadyInternal"));
  MutexAutoLock lock(mMutex);
  switch (mState) {
    case WebTransportSessionProxyState::INIT:
    case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
    case WebTransportSessionProxyState::ACTIVE:
    case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
    case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
      MOZ_ASSERT(false,
                 "OnSessionReadyInternal cannot be called in this state.");
      return NS_ERROR_ABORT;
    case WebTransportSessionProxyState::NEGOTIATING:
      mWebTransportSession = aSession;
      mSessionId = aSession->GetStreamId();
      aSession->GetNegotiatedProtocol(mProtocol);
      aSession->GetResponseHeaders(mResponseHeaderNames, mResponseHeaderValues);
      // Validate the negotiated protocol against offered protocols
      // Note: mOfferedProtocols is only set if protocols were offered (not
      // null) If a protocol is returned but either:
      // - No protocols were offered (empty list was passed), or
      // - The returned protocol isn't in the offered list
      // then we must reject it per spec
      if (!mProtocol.IsEmpty()) {
        bool shouldAccept = false;
        // Only accept if we offered protocols AND the returned one is in the
        // list
        if (!mOfferedProtocols.IsEmpty()) {
          for (const auto& offered : mOfferedProtocols) {
            if (mProtocol.Equals(NS_ConvertUTF16toUTF8(offered))) {
              shouldAccept = true;
              break;
            }
          }
        }
        // If we shouldn't accept it, clear the protocol
        if (!shouldAccept) {
          LOG(("Negotiated protocol '%s' not valid (offered=%zu), rejecting",
               mProtocol.get(), mOfferedProtocols.Length()));
          mProtocol.Truncate();
        }
      }
      if (mAnticipatedConcurrentIncomingUnidirectionalStreams > 0) {
        mWebTransportSession
            ->SetAnticipatedConcurrentIncomingUnidirectionalStreams(
                mAnticipatedConcurrentIncomingUnidirectionalStreams);
      }
      if (mAnticipatedConcurrentIncomingBidirectionalStreams > 0) {
        mWebTransportSession
            ->SetAnticipatedConcurrentIncomingBidirectionalStreams(
                mAnticipatedConcurrentIncomingBidirectionalStreams);
      }
      for (uint64_t groupId : mPendingSendGroups) {
        nsresult rv = mWebTransportSession->RegisterSendGroup(groupId);
        if (NS_FAILED(rv)) {
          LOG(("RegisterSendGroup %" PRIu64 " failed: %" PRIx32, groupId,
               static_cast<uint32_t>(rv)));
        }
      }
      mPendingSendGroups.Clear();
      ChangeState(WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED);
      mWebTransportSession->StartReading();
      break;
    case WebTransportSessionProxyState::DONE:
      // The session has been canceled. We do not need to set
      // mWebTransportSession.
      break;
  }
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::OnIncomingStreamAvailableInternal(
    WebTransportStreamBase* aStream) {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);

    LOG(
        ("WebTransportSessionProxy::OnIncomingStreamAvailableInternal %p "
         "mState=%d "
         "mStopRequestCalled=%d",
         this, mState, mStopRequestCalled));
    // Since OnSessionReady on the listener is called on the main thread,
    // OnIncomingStreamAvailableInternal and OnSessionReady can be racy. If
    // OnStopRequest is not called yet, OnIncomingStreamAvailableInternal needs
    // to wait.
    if (!mStopRequestCalled) {
      mPendingEvents.AppendElement(
          [self = RefPtr{this}, stream = RefPtr{aStream}]() {
            self->OnIncomingStreamAvailableInternal(stream);
          });
      return NS_OK;
    }

    if (!mTarget->IsOnCurrentThread()) {
      RefPtr<WebTransportSessionProxy> self(this);
      RefPtr<WebTransportStreamBase> stream = aStream;
      (void)mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnIncomingStreamAvailableInternal",
          [self{std::move(self)}, stream{std::move(stream)}]() {
            self->OnIncomingStreamAvailableInternal(stream);
          }));
      return NS_OK;
    }

    LOG(
        ("WebTransportSessionProxy::OnIncomingStreamAvailableInternal %p "
         "mState=%d mListener=%p",
         this, mState, mListener.get()));
    if (mState == WebTransportSessionProxyState::ACTIVE) {
      listener = mListener;
    }
  }

  if (!listener) {
    // Session can be already closed.
    return NS_OK;
  }

  RefPtr<WebTransportStreamProxy> streamProxy =
      new WebTransportStreamProxy(aStream);
  if (aStream->StreamType() == WebTransportStreamType::BiDi) {
    (void)listener->OnIncomingBidirectionalStreamAvailable(streamProxy);
  } else {
    (void)listener->OnIncomingUnidirectionalStreamAvailable(streamProxy);
  }
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::OnIncomingBidirectionalStreamAvailable(
    nsIWebTransportBidirectionalStream* aStream) {
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::OnIncomingUnidirectionalStreamAvailable(
    nsIWebTransportReceiveStream* aStream) {
  return NS_OK;
}

NS_IMETHODIMP
WebTransportSessionProxy::OnSessionReady(uint64_t ready) {
  MOZ_ASSERT(false, "Should not be called");
  return NS_OK;
}

// Pointer lifetime: aStats is owned by the caller
// (Http3WebTransportSession::OnSessionClosed) and remains valid for the
// duration of this synchronous call. We copy the data immediately to cache it
// and when capturing it in lambdas for deferred execution.
NS_IMETHODIMP
WebTransportSessionProxy::OnSessionClosed(bool aCleanly, uint32_t aStatus,
                                          const nsACString& aReason,
                                          nsIWebTransportSessionStats* aStats) {
  MOZ_ASSERT(OnSocketThread(), "not on socket thread");
  MutexAutoLock lock(mMutex);
  LOG(
      ("WebTransportSessionProxy::OnSessionClosed %p mState=%d "
       "mStopRequestCalled=%d",
       this, mState, mStopRequestCalled));

  mozilla::dom::WebTransportStatsData* rawStats = nullptr;
  MOZ_ALWAYS_SUCCEEDS(aStats->GetRawStats(&rawStats));
  MOZ_ASSERT(rawStats);

  // Cache stats (spec requirement for GetStats after close)
  if (!mHasCachedStats) {
    mHasCachedStats = true;
    mCachedStats = *rawStats;
  }

  // Since OnSessionReady on the listener is called on the main thread,
  // OnSessionClosed and OnSessionReady can be racy. If OnStopRequest is not
  // called yet, OnSessionClosed needs to wait.
  if (!mStopRequestCalled) {
    nsCString closeReason(aReason);
    mPendingEvents.AppendElement([self = RefPtr{this}, status(aStatus),
                                  closeReason(std::move(closeReason)),
                                  cleanly(aCleanly),
                                  stats = *rawStats]() mutable {
      nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
          new WebTransportSessionStatsWrapper(stats);
      (void)self->OnSessionClosed(cleanly, status, closeReason, statsWrapper);
    });
    return NS_OK;
  }

  switch (mState) {
    case WebTransportSessionProxyState::INIT:
    case WebTransportSessionProxyState::NEGOTIATING:
    case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
      MOZ_ASSERT(false, "OnSessionClosed cannot be called in this state.");
      return NS_ERROR_ABORT;
    case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
    case WebTransportSessionProxyState::ACTIVE: {
      mCleanly = aCleanly;
      mCloseStatus = aStatus;
      mReason = aReason;
      mWebTransportSession = nullptr;
      ChangeState(WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING);
      CallOnSessionClosed();
    } break;
    case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
      ChangeState(WebTransportSessionProxyState::DONE);
      break;
    case WebTransportSessionProxyState::DONE:
      // The session has been canceled. We do not need to set
      // mWebTransportSession.
      break;
  }
  return NS_OK;
}

void WebTransportSessionProxy::OnDrainingInternal() {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      // mTarget changed (RetargetTo) after this runnable was queued; forward to
      // the current target so the listener is only ever invoked on one thread.
      mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnDrainingInternal",
          [self = RefPtr{this}] { self->OnDrainingInternal(); }));
      return;
    }
    listener = mListener;
  }

  if (listener) {
    listener->OnDraining();
  }
}

NS_IMETHODIMP
WebTransportSessionProxy::OnDraining() {
  MOZ_ASSERT(OnSocketThread(), "not on socket thread");
  LOG(("WebTransportSessionProxy::OnDraining %p", this));

  {
    MutexAutoLock lock(mMutex);
    // Since OnSessionReady on the listener is called on the main thread,
    // OnDraining and OnSessionReady can be racy. If OnStopRequest is not
    // called yet, mTarget may still be the pre-retargeting default and
    // OnDraining needs to wait.
    if (!mStopRequestCalled) {
      mPendingEvents.AppendElement(
          [self = RefPtr{this}]() { (void)self->OnDraining(); });
      return NS_OK;
    }

    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnDraining",
          [self = RefPtr{this}] { self->OnDrainingInternal(); }));
    }
  }

  OnDrainingInternal();
  return NS_OK;
}

// Pointer lifetime: aStats is owned by the caller (Http3WebTransportSession::
// GetStats) and remains valid for the duration of this synchronous call, or
// null if the caller was unable to gather stats. We copy the data (if any)
// before dispatching to another thread or calling into mListener.
void WebTransportSessionProxy::OnStatsAvailableInternal(
    const Maybe<mozilla::dom::WebTransportStatsData>& aStats) {
  // The listener must be called without mMutex held: it may re-enter this
  // object (e.g. via GetStats()).
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      // mTarget changed (RetargetTo) after this runnable was queued; forward to
      // the current target so the listener is only ever invoked on one thread.
      mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnStatsAvailableInternal",
          [self = RefPtr{this}, stats = aStats] {
            self->OnStatsAvailableInternal(stats);
          }));
      return;
    }
    listener = mListener;
  }
  if (!listener) {
    return;
  }
  if (aStats) {
    nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
        new WebTransportSessionStatsWrapper(*aStats);
    listener->OnStatsAvailable(statsWrapper);
  } else {
    listener->OnStatsAvailable(nullptr);
  }
}

NS_IMETHODIMP
WebTransportSessionProxy::OnStatsAvailable(
    nsIWebTransportSessionStats* aStats) {
  MOZ_ASSERT(OnSocketThread(), "not on socket thread");
  mozilla::dom::WebTransportStatsData* rawStats = nullptr;
  if (aStats) {
    MOZ_ALWAYS_SUCCEEDS(aStats->GetRawStats(&rawStats));
  }
  if (rawStats) {
    LOG(("WebTransportSessionProxy::OnStatsAvailable %p - bytesSent=%" PRIu64
         ", bytesReceived=%" PRIu64 ", minRtt=%f, smoothedRtt=%f",
         this, rawStats->bytesSent(), rawStats->bytesReceived(),
         rawStats->minRtt(), rawStats->smoothedRtt()));
  } else {
    LOG(("WebTransportSessionProxy::OnStatsAvailable %p - stats unavailable",
         this));
  }

  Maybe<mozilla::dom::WebTransportStatsData> stats =
      rawStats ? Some(*rawStats) : Nothing();

  {
    MutexAutoLock lock(mMutex);
    // Cache stats for use after connection is closed (spec requirement).
    if (rawStats) {
      mHasCachedStats = true;
      mCachedStats = *rawStats;
    }
    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnStatsAvailable",
          [self = RefPtr{this}, stats = std::move(stats)]() {
            self->OnStatsAvailableInternal(stats);
          }));
    }
  }

  OnStatsAvailableInternal(stats);
  return NS_OK;
}

void WebTransportSessionProxy::CallOnSessionClosedLocked() {
  MutexAutoLock lock(mMutex);
  CallOnSessionClosed();
}

void WebTransportSessionProxy::CallOnSessionClosed() MOZ_REQUIRES(mMutex) {
  mMutex.AssertCurrentThreadOwns();

  if (!mTarget->IsOnCurrentThread()) {
    RefPtr<WebTransportSessionProxy> self(this);
    (void)mTarget->Dispatch(NS_NewRunnableFunction(
        "WebTransportSessionProxy::CallOnSessionClosed",
        [self{std::move(self)}]() { self->CallOnSessionClosedLocked(); }));
    return;
  }

  MOZ_ASSERT(mTarget->IsOnCurrentThread());
  nsCOMPtr<WebTransportSessionEventListener> listener;
  bool cleanly = false;
  nsAutoCString reason;
  uint32_t closeStatus = 0;
  mozilla::dom::WebTransportStatsData stats;

  switch (mState) {
    case WebTransportSessionProxyState::INIT:
    case WebTransportSessionProxyState::NEGOTIATING:
    case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
    case WebTransportSessionProxyState::ACTIVE:
    case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
      MOZ_ASSERT(false, "CallOnSessionClosed cannot be called in this state.");
      break;
    case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
      listener = mListener;
      mListener = nullptr;
      cleanly = mCleanly;
      reason = mReason;
      closeStatus = mCloseStatus;
      if (mHasCachedStats) {
        stats = mCachedStats;
      }
      ChangeState(WebTransportSessionProxyState::DONE);
      break;
    case WebTransportSessionProxyState::DONE:
      break;
  }

  if (listener) {
    // Don't invoke the callback under the lock.
    MutexAutoUnlock unlock(mMutex);
    nsCOMPtr<nsIWebTransportSessionStats> statsWrapper =
        new WebTransportSessionStatsWrapper(stats);
    listener->OnSessionClosed(cleanly, closeStatus, reason, statsWrapper);
  }
}

void WebTransportSessionProxy::ChangeState(
    WebTransportSessionProxyState newState) {
  mMutex.AssertCurrentThreadOwns();
  LOG(("WebTransportSessionProxy::ChangeState %d -> %d [this=%p]", mState,
       newState, this));
  switch (newState) {
    case WebTransportSessionProxyState::INIT:
      MOZ_ASSERT(false, "Cannot change into INIT sate.");
      break;
    case WebTransportSessionProxyState::NEGOTIATING:
      MOZ_ASSERT(mState == WebTransportSessionProxyState::INIT,
                 "Only from INIT can be change into NEGOTIATING");
      MOZ_ASSERT(mChannel);
      MOZ_ASSERT(mListener);
      break;
    case WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED:
      MOZ_ASSERT(
          mState == WebTransportSessionProxyState::NEGOTIATING,
          "Only from NEGOTIATING can be change into NEGOTIATING_SUCCEEDED");
      MOZ_ASSERT(mChannel);
      MOZ_ASSERT(mWebTransportSession);
      MOZ_ASSERT(mListener);
      break;
    case WebTransportSessionProxyState::ACTIVE:
      MOZ_ASSERT(mState == WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED,
                 "Only from NEGOTIATING_SUCCEEDED can be change into ACTIVE");
      MOZ_ASSERT(!mChannel);
      MOZ_ASSERT(mWebTransportSession);
      MOZ_ASSERT(mListener);
      break;
    case WebTransportSessionProxyState::SESSION_CLOSE_PENDING:
      MOZ_ASSERT(
          (mState == WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED) ||
              (mState == WebTransportSessionProxyState::ACTIVE),
          "Only from NEGOTIATING_SUCCEEDED and ACTIVE can be change into"
          " SESSION_CLOSE_PENDING");
      MOZ_ASSERT(!mChannel);
      MOZ_ASSERT(mWebTransportSession);
      MOZ_ASSERT(!mListener);
      break;
    case WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING:
      MOZ_ASSERT(
          (mState == WebTransportSessionProxyState::NEGOTIATING_SUCCEEDED) ||
              (mState == WebTransportSessionProxyState::ACTIVE),
          "Only from NEGOTIATING_SUCCEEDED and ACTIVE can be change into"
          " CLOSE_CALLBACK_PENDING");
      MOZ_ASSERT(!mWebTransportSession);
      MOZ_ASSERT(mListener);
      break;
    case WebTransportSessionProxyState::DONE:
      MOZ_ASSERT(
          (mState == WebTransportSessionProxyState::NEGOTIATING) ||
              (mState ==
               WebTransportSessionProxyState::SESSION_CLOSE_PENDING) ||
              (mState == WebTransportSessionProxyState::CLOSE_CALLBACK_PENDING),
          "Only from NEGOTIATING, SESSION_CLOSE_PENDING and "
          "CLOSE_CALLBACK_PENDING can be change into DONE");
      MOZ_ASSERT(!mChannel);
      MOZ_ASSERT(!mWebTransportSession);
      MOZ_ASSERT(!mListener);
      break;
  }
  mState = newState;
}

void WebTransportSessionProxy::NotifyDatagramReceived(
    nsTArray<uint8_t>&& aData) {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      // mTarget changed (RetargetTo) after this runnable was queued; forward to
      // the current target so the listener is only ever invoked on one thread.
      mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::NotifyDatagramReceived",
          [self = RefPtr{this}, data{std::move(aData)}]() mutable {
            self->NotifyDatagramReceived(std::move(data));
          }));
      return;
    }

    if (mState != WebTransportSessionProxyState::ACTIVE || !mListener) {
      return;
    }
    listener = mListener;
  }

  listener->OnDatagramReceived(aData);
}

void WebTransportSessionProxy::NotifyDatagramsFlush() {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    MOZ_ASSERT(mTarget->IsOnCurrentThread());

    if (mState != WebTransportSessionProxyState::ACTIVE || !mListener) {
      return;
    }
    listener = mListener;
  }

  listener->OnDatagramsFlush();
}

NS_IMETHODIMP WebTransportSessionProxy::OnDatagramReceivedInternal(
    nsTArray<uint8_t>&& aData) {
  MOZ_ASSERT(OnSocketThread());

  {
    MutexAutoLock lock(mMutex);
    if (!mStopRequestCalled) {
      CopyableTArray<uint8_t> copied(aData);
      mPendingEvents.AppendElement(
          [self = RefPtr{this}, data = std::move(copied)]() mutable {
            self->OnDatagramReceivedInternal(std::move(data));
          });
      return NS_OK;
    }

    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnDatagramReceived",
          [self = RefPtr{this}, data{std::move(aData)}]() mutable {
            self->NotifyDatagramReceived(std::move(data));
          }));
    }
  }

  NotifyDatagramReceived(std::move(aData));
  return NS_OK;
}

NS_IMETHODIMP WebTransportSessionProxy::OnDatagramsFlushInternal() {
  MOZ_ASSERT(OnSocketThread());

  {
    MutexAutoLock lock(mMutex);
    // Queue or dispatch the flush exactly like the datagrams it belongs to, so
    // that it stays behind them.
    if (!mStopRequestCalled) {
      mPendingEvents.AppendElement(
          [self = RefPtr{this}]() { self->OnDatagramsFlushInternal(); });
      return NS_OK;
    }

    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnDatagramsFlush",
          [self = RefPtr{this}]() { self->NotifyDatagramsFlush(); }));
    }
  }

  NotifyDatagramsFlush();
  return NS_OK;
}

void WebTransportSessionProxy::NotifyOutgoingDatagramSpaceAvailable() {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    MOZ_ASSERT(mTarget->IsOnCurrentThread());

    if (mState != WebTransportSessionProxyState::ACTIVE || !mListener) {
      return;
    }
    listener = mListener;
  }

  listener->OnOutgoingDatagramSpaceAvailable();
}

NS_IMETHODIMP
WebTransportSessionProxy::OnOutgoingDatagramSpaceAvailableInternal() {
  MOZ_ASSERT(OnSocketThread());

  {
    MutexAutoLock lock(mMutex);
    // Ordered with the datagrams it relates to, like OnDatagramsFlushInternal.
    if (!mStopRequestCalled) {
      mPendingEvents.AppendElement([self = RefPtr{this}]() {
        self->OnOutgoingDatagramSpaceAvailableInternal();
      });
      return NS_OK;
    }

    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnOutgoingDatagramSpaceAvailable",
          [self = RefPtr{this}]() {
            self->NotifyOutgoingDatagramSpaceAvailable();
          }));
    }
  }

  // Retakes mMutex: NotifyOutgoingDatagramSpaceAvailable() also runs on its
  // own from the runnable dispatched above.
  NotifyOutgoingDatagramSpaceAvailable();
  return NS_OK;
}

NS_IMETHODIMP WebTransportSessionProxy::OnOutgoingDatagramSpaceAvailable() {
  return NS_ERROR_NOT_IMPLEMENTED;
}

NS_IMETHODIMP WebTransportSessionProxy::OnDatagramReceived(
    const nsTArray<uint8_t>& aData) {
  return NS_ERROR_NOT_IMPLEMENTED;
}

NS_IMETHODIMP WebTransportSessionProxy::OnDatagramsFlush() {
  return NS_ERROR_NOT_IMPLEMENTED;
}

void WebTransportSessionProxy::OnMaxDatagramSizeInternal(uint64_t aSize) {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    if (!mStopRequestCalled) {
      mPendingEvents.AppendElement([self = RefPtr{this}, size(aSize)]() {
        self->OnMaxDatagramSizeInternal(size);
      });
      return;
    }

    if (!mTarget->IsOnCurrentThread()) {
      // mTarget changed (RetargetTo) after this runnable was queued; forward to
      // the current target so the listener is only ever invoked on one thread.
      mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnMaxDatagramSizeInternal",
          [self = RefPtr{this}, size(aSize)] {
            self->OnMaxDatagramSizeInternal(size);
          }));
      return;
    }

    if (mState != WebTransportSessionProxyState::ACTIVE || !mListener) {
      return;
    }
    listener = mListener;
  }

  listener->OnMaxDatagramSize(aSize);
}

NS_IMETHODIMP
WebTransportSessionProxy::GetAnticipatedConcurrentIncomingStreams(
    uint16_t* aUni, uint16_t* aBidi) {
  MutexAutoLock lock(mMutex);
  *aUni = mAnticipatedConcurrentIncomingUnidirectionalStreams;
  *aBidi = mAnticipatedConcurrentIncomingBidirectionalStreams;
  return NS_OK;
}

NS_IMETHODIMP WebTransportSessionProxy::OnMaxDatagramSize(uint64_t aSize) {
  MOZ_ASSERT(OnSocketThread());

  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(
          NS_NewRunnableFunction("WebTransportSessionProxy::OnMaxDatagramSize",
                                 [self = RefPtr{this}, size(aSize)] {
                                   self->OnMaxDatagramSizeInternal(size);
                                 }));
    }
  }

  OnMaxDatagramSizeInternal(aSize);
  return NS_OK;
}

void WebTransportSessionProxy::OnStopSendingInternal(uint64_t aStreamId,
                                                     uint64_t aErrorCode) {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      // mTarget changed (RetargetTo) after this runnable was queued; forward to
      // the current target so the listener is only ever invoked on one thread.
      mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnStopSendingInternal",
          [self = RefPtr{this}, aStreamId, aErrorCode] {
            self->OnStopSendingInternal(aStreamId, aErrorCode);
          }));
      return;
    }
    if (mState != WebTransportSessionProxyState::ACTIVE || !mListener) {
      return;
    }
    listener = mListener;
  }

  listener->OnStopSending(aStreamId, aErrorCode);
}

NS_IMETHODIMP WebTransportSessionProxy::OnStopSending(uint64_t aStreamId,
                                                      uint64_t aErrorCode) {
  MOZ_ASSERT(OnSocketThread());

  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnStopSending",
          [self = RefPtr{this}, aStreamId, aErrorCode] {
            self->OnStopSendingInternal(aStreamId, aErrorCode);
          }));
    }
  }

  OnStopSendingInternal(aStreamId, aErrorCode);
  return NS_OK;
}

void WebTransportSessionProxy::OnResetReceivedInternal(uint64_t aStreamId,
                                                       uint64_t aErrorCode) {
  nsCOMPtr<WebTransportSessionEventListener> listener;
  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      // mTarget changed (RetargetTo) after this runnable was queued; forward to
      // the current target so the listener is only ever invoked on one thread.
      mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnResetReceivedInternal",
          [self = RefPtr{this}, aStreamId, aErrorCode] {
            self->OnResetReceivedInternal(aStreamId, aErrorCode);
          }));
      return;
    }
    if (mState != WebTransportSessionProxyState::ACTIVE || !mListener) {
      return;
    }
    listener = mListener;
  }

  listener->OnResetReceived(aStreamId, aErrorCode);
}

NS_IMETHODIMP WebTransportSessionProxy::OnResetReceived(uint64_t aStreamId,
                                                        uint64_t aErrorCode) {
  MOZ_ASSERT(OnSocketThread());

  {
    MutexAutoLock lock(mMutex);
    if (!mTarget->IsOnCurrentThread()) {
      return mTarget->Dispatch(NS_NewRunnableFunction(
          "WebTransportSessionProxy::OnResetReceived",
          [self = RefPtr{this}, aStreamId, aErrorCode] {
            self->OnResetReceivedInternal(aStreamId, aErrorCode);
          }));
    }
  }

  OnResetReceivedInternal(aStreamId, aErrorCode);
  return NS_OK;
}

}  // namespace mozilla::net
