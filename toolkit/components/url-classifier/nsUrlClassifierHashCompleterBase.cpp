/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "nsUrlClassifierHashCompleterBase.h"

#include "V5FullHashCache.h"
#include "mozilla/ErrorNames.h"
#include "mozilla/Logging.h"
#include "mozilla/glean/UrlClassifierMetrics.h"
#include "nsArrayUtils.h"
#include "nsIArray.h"
#include "nsIUrlListManager.h"
#include "nsProxyRelease.h"
#include "nsReadableUtils.h"
#include "nsServiceManagerUtils.h"
#include "nsUrlClassifierUtils.h"
#include "prtime.h"

#include <algorithm>

using namespace mozilla;
using namespace mozilla::safebrowsing;

extern mozilla::LazyLogModule gUrlClassifierDbServiceLog;
#define LOG(args) \
  MOZ_LOG(gUrlClassifierDbServiceLog, mozilla::LogLevel::Debug, args)
#define LOG_ENABLED() \
  MOZ_LOG_TEST(gUrlClassifierDbServiceLog, mozilla::LogLevel::Debug)

NS_IMPL_ISUPPORTS(nsUrlClassifierHashCompleterBase,
                  nsIUrlClassifierHashCompleterCallback)

nsUrlClassifierHashCompleterBase::~nsUrlClassifierHashCompleterBase() {
  if (mCallback) {
    NS_ReleaseOnMainThread("nsUrlClassifierHashCompleterBase::mCallback",
                           mCallback.forget());
  }
}

nsresult nsUrlClassifierHashCompleterBase::RequestHashCompletions(
    LookupResultArray* aResults) {
  MOZ_ASSERT(NS_IsMainThread());
  NS_ENSURE_ARG_POINTER(aResults);

  for (const auto& result : *aResults) {
    if (!result->Confirmed()) {
      nsCOMPtr<nsIUrlClassifierHashCompleter> completer;
      nsCString gethashUrl;
      nsresult rv;
      nsCOMPtr<nsIUrlListManager> listManager =
          do_GetService("@mozilla.org/url-classifier/listmanager;1", &rv);
      NS_ENSURE_SUCCESS(rv, rv);
      rv = listManager->GetGethashUrl(result->mTableName, gethashUrl);
      NS_ENSURE_SUCCESS(rv, rv);
      LOG(("The match from %s needs to be completed at %s",
           result->mTableName.get(), gethashUrl.get()));
      // gethashUrls may be empty in 2 cases: test tables, and on startup where
      // we may have found a prefix in an existing table before the listmanager
      // has registered the table. In the second case we should not call
      // complete.
      if ((!gethashUrl.IsEmpty() ||
           nsUrlClassifierUtils::IsTestTable(result->mTableName)) &&
          mDBService->GetCompleter(result->mTableName,
                                   getter_AddRefs(completer))) {
        // Bug 1323953 - Send the first 4 bytes for completion no matter how
        // long we matched the prefix.
        rv = completer->Complete(result->PartialHash(), gethashUrl,
                                 result->mTableName, false, this);
        if (NS_SUCCEEDED(rv)) {
          mPendingCompletions++;
        }
      } else {
        // For tables with no hash completer, a complete hash match is
        // good enough, we'll consider it is valid.
        if (result->Complete()) {
          result->mConfirmed = true;
          LOG(("Skipping completion in a table without a valid completer (%s).",
               result->mTableName.get()));
        } else {
          NS_WARNING(
              "Partial match in a table without a valid completer, ignoring "
              "partial match.");
        }
      }
    }
  }

  return NS_OK;
}

nsresult nsUrlClassifierHashCompleterBase::ProcessComplete(
    RefPtr<CacheResult> aCacheResult) {
  LookupResultArray* results = GetResultsForCompletion();
  NS_ENSURE_TRUE(results, NS_ERROR_FAILURE);

  if (!mCacheResults.AppendElement(aCacheResult, fallible)) {
    // OK if this failed, we just won't cache the item.
  }

  for (const auto& result : *results) {
    if (!result->mNoise && result->mTableName.Equals(aCacheResult->table) &&
        aCacheResult->findCompletion(result->CompleteHash())) {
      result->mProtocolConfirmed = true;
    }
  }

  return NS_OK;
}

NS_IMETHODIMP
nsUrlClassifierHashCompleterBase::CompletionV2(const nsACString& aCompleteHash,
                                               const nsACString& aTableName,
                                               uint32_t aChunkId) {
  MOZ_ASSERT_UNREACHABLE(
      "CompletionV2 should be overridden by subclasses that need it");
  return NS_ERROR_NOT_IMPLEMENTED;
}

NS_IMETHODIMP
nsUrlClassifierHashCompleterBase::CompletionV4(const nsACString& aPartialHash,
                                               const nsACString& aTableName,
                                               uint32_t aNegativeCacheDuration,
                                               nsIArray* aFullHashes) {
  LOG(("nsUrlClassifierHashCompleterBase::CompletionV4 [%p, %s, %d]", this,
       PromiseFlatCString(aTableName).get(), aNegativeCacheDuration));

  MOZ_ASSERT(StringEndsWith(aTableName, "-proto"_ns));

  if (!aFullHashes) {
    return NS_ERROR_INVALID_ARG;
  }

  if (aNegativeCacheDuration > MAXIMUM_NEGATIVE_CACHE_DURATION_SEC) {
    LOG(
        ("Negative cache duration too large, clamping it down to "
         "a reasonable value."));
    aNegativeCacheDuration = MAXIMUM_NEGATIVE_CACHE_DURATION_SEC;
  }

  RefPtr<CacheResultV4> result = new CacheResultV4();

  int64_t nowSec = PR_Now() / PR_USEC_PER_SEC;

  result->table = aTableName;
  result->prefix.Assign(aPartialHash);
  result->response.negativeCacheExpirySec = nowSec + aNegativeCacheDuration;

  uint32_t fullHashCount = 0;
  nsresult rv = aFullHashes->GetLength(&fullHashCount);
  if (NS_FAILED(rv)) {
    return rv;
  }

  for (uint32_t i = 0; i < fullHashCount; i++) {
    nsCOMPtr<nsIFullHashMatch> match = do_QueryElementAt(aFullHashes, i);

    nsCString fullHash;
    match->GetFullHash(fullHash);

    uint32_t duration;
    match->GetCacheDuration(&duration);

    result->response.fullHashes.InsertOrUpdate(fullHash, nowSec + duration);
  }

  return ProcessComplete(result);
}

NS_IMETHODIMP
nsUrlClassifierHashCompleterBase::CompletionV5(
    const nsACString& aPartialHash, const nsACString& aTableName,
    const nsACString& aResponseBody) {
  LOG(("nsUrlClassifierHashCompleterBase::CompletionV5 [%p, %s]", this,
       PromiseFlatCString(aTableName).get()));

  if (aPartialHash.Length() < PREFIX_SIZE) {
    return NS_ERROR_INVALID_ARG;
  }

  auto parsed = ParseSearchHashesResponse(aResponseBody);
  if (parsed.isErr()) {
    LOG(
        ("nsUrlClassifierHashCompleterBase::CompletionV5 failed to parse the "
         "hashes.search response [%p]",
         this));
    return NS_OK;
  }
  ParsedSearchHashesResponse response = parsed.unwrap();

  Prefix prefix;
  prefix.Assign(aPartialHash);

  uint32_t threatBit = ThreatTypeBitForTable(aTableName);
  // Tables without a V5 threat type, like goog-badbinurl-proto and
  // goog-downloadwhite-proto, keep their own V4 cache instead of the shared
  // one. No full hash of the response can confirm them, so only the prefix is
  // cached, as not listed for the response's cache duration.
  if (!threatBit) {
    RefPtr<CacheResultV4> result = new CacheResultV4();
    result->table = aTableName;
    result->prefix = prefix;
    result->response.negativeCacheExpirySec =
        PR_Now() / PR_USEC_PER_SEC +
        std::min<int64_t>(response.mCacheDurationSec,
                          MAXIMUM_NEGATIVE_CACHE_DURATION_SEC);
    return ProcessComplete(result);
  }

  LookupResultArray* results = GetResultsForCompletion();
  NS_ENSURE_TRUE(results, NS_ERROR_FAILURE);

  for (const auto& result : *results) {
    if (result->mNoise || !result->mTableName.Equals(aTableName)) {
      continue;
    }
    for (const V5FullHash& fullHash : response.mFullHashes) {
      if ((fullHash.mThreatTypes & threatBit) &&
          fullHash.mHash == result->CompleteHash()) {
        result->mProtocolConfirmed = true;
        break;
      }
    }
  }

  nsTArray<Prefix> queriedPrefixes;
  queriedPrefixes.AppendElement(prefix);
  (void)mDBService->CacheSearchHashesResponse(std::move(queriedPrefixes),
                                              std::move(response));
  return NS_OK;
}

NS_IMETHODIMP
nsUrlClassifierHashCompleterBase::CompletionFinished(nsresult aStatus) {
  if (LOG_ENABLED()) {
    nsAutoCString errorName;
    mozilla::GetErrorName(aStatus, errorName);
    LOG(("nsUrlClassifierHashCompleterBase::CompletionFinished [%p, %s]", this,
         errorName.get()));
  }

  mPendingCompletions--;
  if (mPendingCompletions == 0) {
    OnAllCompletionsFinished();
  }

  return NS_OK;
}

nsresult nsUrlClassifierHashCompleterBase::OnAllCompletionsFinished() {
  MOZ_ASSERT(NS_IsMainThread());
  MOZ_ASSERT(mPendingCompletions == 0);
  MOZ_ASSERT(mCallback);

  if (NS_WARN_IF(!mCallback)) {
    return NS_ERROR_NOT_INITIALIZED;
  }

  LookupResultArray* results = GetResultsForCompletion();
  if (!results) {
    LOG(
        ("nsUrlClassifierHashCompleterBase::OnAllCompletionsFinished "
         "[%p, no results]",
         this));
    return mCallback->HandleEvent(""_ns);
  }

  MOZ_ASSERT(mPendingCompletions == 0,
             "OnAllCompletionsFinished() should never be "
             "called while there are pending completions");

  LOG(
      ("nsUrlClassifierHashCompleterBase::OnAllCompletionsFinished "
       "[%p, %zu results]",
       this, results->Length()));

  nsCOMPtr<nsIUrlClassifierClassifyCallback> classifyCallback =
      do_QueryInterface(mCallback);

  nsTArray<nsCString> tables;
  for (const auto& result : *results) {
    if (result->mNoise) {
      LOG(("Skipping result %s from table %s (noise)",
           result->PartialHashHex().get(), result->mTableName.get()));
      continue;
    }

    if (!result->Confirmed()) {
      LOG(("Skipping result %s from table %s (not confirmed)",
           result->PartialHashHex().get(), result->mTableName.get()));
      glean::urlclassifier::CompletionExtra extra = {
          .hit = Some(false), .tableName = Some(result->mTableName)};
      glean::urlclassifier::completion.Record(Some(extra));
      continue;
    }

    LOG(("Confirmed result %s from table %s", result->PartialHashHex().get(),
         result->mTableName.get()));
    glean::urlclassifier::CompletionExtra extra = {
        .hit = Some(true), .tableName = Some(result->mTableName)};
    glean::urlclassifier::completion.Record(Some(extra));

    if (tables.IndexOf(result->mTableName) == nsTArray<nsCString>::NoIndex) {
      tables.AppendElement(result->mTableName);
    }

    if (classifyCallback) {
      nsCString fullHashString;
      result->hash.complete.ToString(fullHashString);
      classifyCallback->HandleResult(result->mTableName, fullHashString);
    }
  }

  OnBeforeCacheCompletions();

  mDBService->CacheCompletions(mCacheResults);
  mCacheResults.Clear();

  return mCallback->HandleEvent(StringJoin(","_ns, tables));
}
