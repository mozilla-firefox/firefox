/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef NETWERK_PROTOCOL_HTTP_NSHTTPCHALLENGE_PARSER_H_
#define NETWERK_PROTOCOL_HTTP_NSHTTPCHALLENGE_PARSER_H_

#include "mozilla/Maybe.h"
#include "mozilla/Tokenizer.h"
#include "nsIHttpChallengeParser.h"
#include "nsString.h"
#include "nsTArray.h"

namespace mozilla::net {

struct ChallengeParam {
  nsCString mName;
  nsCString mValue;
};

// Splits a single challenge (as returned by ChallengeParser::GetNext) into its
// auth-scheme and auth-params (RFC 9110 section 11). Quoted-string values are
// unquoted and unescaped, and a token68 yields no params. Returns false if no
// scheme could be read.
bool ParseChallengeParams(const nsACString& aChallenge, nsACString& aScheme,
                          nsTArray<ChallengeParam>& aParams);

// Tokenizer-based parser for HTTP authentication challenge headers
// (WWW-Authenticate / Proxy-Authenticate). Correctly handles the ambiguity
// of commas that can separate challenges or appear within a single challenge
// (e.g. between parameters or inside quoted strings).
class MOZ_STACK_CLASS ChallengeParser final : Tokenizer {
 public:
  enum class Mode {
    RFC9110,
    // The parser used before RFC 9110 support: quoted-pairs are not honoured
    // and only alphanumeric parameter names are recognised.
    Legacy,
  };

  explicit ChallengeParser(const nsACString& aChallenges,
                           Mode aMode = Mode::RFC9110);

  Maybe<nsDependentCSubstring> GetNext();

 private:
  const Mode mMode;
};

// XPCOM wrapper exposing ChallengeParser to privileged JS.
class HttpChallengeParser final : public nsIHttpChallengeParser {
 public:
  NS_DECL_THREADSAFE_ISUPPORTS
  NS_DECL_NSIHTTPCHALLENGEPARSER

 private:
  ~HttpChallengeParser() = default;
};

}  // namespace mozilla::net

#endif  // NETWERK_PROTOCOL_HTTP_NSHTTPCHALLENGE_PARSER_H_
