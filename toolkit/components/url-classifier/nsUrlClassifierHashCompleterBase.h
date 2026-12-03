/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsUrlClassifierHashCompleterBase_h_
#define nsUrlClassifierHashCompleterBase_h_

#include "Entries.h"
#include "nsCOMPtr.h"
#include "nsIUrlClassifierDBService.h"
#include "nsIUrlClassifierHashCompleter.h"
#include "nsUrlClassifierDBService.h"

// Base class for handling hash completion callbacks. This class provides
// common functionality for processing hash completion responses from the
// SafeBrowsing server.

class nsUrlClassifierHashCompleterBase
    : public nsIUrlClassifierHashCompleterCallback {
 public:
  NS_DECL_THREADSAFE_ISUPPORTS
  NS_DECL_NSIURLCLASSIFIERHASHCOMPLETERCALLBACK

 protected:
  nsUrlClassifierHashCompleterBase(nsUrlClassifierDBService* aDBService,
                                   nsIUrlClassifierCallback* aCallback)
      : mDBService(aDBService), mCallback(aCallback) {}

  virtual ~nsUrlClassifierHashCompleterBase();

  // Initiates hash completion requests for unconfirmed results in aResults.
  nsresult RequestHashCompletions(LookupResultArray* aResults);

  // Processes a single hash completion response by updating matching results
  // and storing the cache result.
  nsresult ProcessComplete(RefPtr<CacheResult> aCacheResult);

  // Called when all pending hash completions have finished.
  nsresult OnAllCompletionsFinished();

  // Returns the lookup results array for hash completion matching.
  virtual LookupResultArray* GetResultsForCompletion() = 0;

  // Hook called before caching completions (e.g., to cache miss entries).
  virtual void OnBeforeCacheCompletions() {}

  RefPtr<nsUrlClassifierDBService> mDBService;
  nsCOMPtr<nsIUrlClassifierCallback> mCallback;
  ConstCacheResultArray mCacheResults;
  uint32_t mPendingCompletions = 0;
};

#endif  // nsUrlClassifierHashCompleterBase_h_
