/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "nsHttpChallengeParser.h"

namespace mozilla::net {

// RFC 9110 tchar, minus the letters, digits and '_' that Tokenizer already
// treats as word characters.
static constexpr char kHttpTokenChars[] = "!#$%&'*+-.^`|~";

ChallengeParser::ChallengeParser(const nsACString& aChallenges, Mode aMode)
    : Tokenizer(aChallenges, nullptr,
                aMode == Mode::RFC9110 ? kHttpTokenChars : ""),
      mMode(aMode) {
  Record();
}

Maybe<nsDependentCSubstring> ChallengeParser::GetNext() {
  Token t;
  nsDependentCSubstring result;

  bool inQuote = false;
  bool escaped = false;

  while (Next(t)) {
    if (t.Type() == TOKEN_EOL) {
      Claim(result, ClaimInclusion::EXCLUDE_LAST);
      SkipWhites(WhiteSkipping::INCLUDE_NEW_LINE);
      Record();
      inQuote = false;
      escaped = false;
      if (!result.IsEmpty()) {
        return Some(result);
      }
    } else if (escaped) {
      escaped = false;
    } else if (mMode == Mode::RFC9110 && inQuote &&
               t.Equals(Token::Char('\\'))) {
      // quoted-pair (RFC 9110): the next character is taken literally.
      escaped = true;
    } else if (t.Equals(Token::Char(',')) && !inQuote) {
      // Sometimes we get multiple challenges separated by a comma.
      // This is not great, as it's slightly ambiguous. We check if something
      // is a new challenge by matching against <param_name> =
      // If the , isn't followed by a word and = then most likely
      // it is the name of an authType.

      const char* prevCursorPos = mCursor;
      const char* prevRollbackPos = mRollback;

      auto hasWordAndEqual = [&]() {
        SkipWhites();
        nsDependentCSubstring word;
        if (!ReadWord(word)) {
          return false;
        }
        SkipWhites();
        return Check(Token::Char('='));
      };
      if (!hasWordAndEqual()) {
        // This is not a parameter. It means the `,` character starts a
        // different challenge.
        // We'll revert the cursor and return the contents so far.
        mCursor = prevCursorPos;
        mRollback = prevRollbackPos;
        Claim(result, ClaimInclusion::EXCLUDE_LAST);
        SkipWhites();
        Record();
        if (!result.IsEmpty()) {
          return Some(result);
        }
      }
    } else if (t.Equals(Token::Char('"'))) {
      inQuote = !inQuote;
    }
  }

  Claim(result, Tokenizer::ClaimInclusion::INCLUDE_LAST);
  SkipWhites();
  Record();
  if (!result.IsEmpty()) {
    return Some(result);
  }
  return Nothing{};
}

// Reads the rest of a quoted-string whose opening quote was already consumed.
// An unterminated string runs to the end of the input.
static void ReadQuotedString(Tokenizer& aTokenizer, nsACString& aValue) {
  Tokenizer::Token token;
  while (aTokenizer.Next(token) && token.Type() != Tokenizer::TOKEN_EOF) {
    if (token.Equals(Tokenizer::Token::Char('"'))) {
      return;
    }
    if (token.Equals(Tokenizer::Token::Char('\\')) &&
        (!aTokenizer.Next(token) || token.Type() == Tokenizer::TOKEN_EOF)) {
      return;
    }
    aValue.Append(token.Fragment());
  }
}

// Reads an unquoted value up to the next whitespace, comma or end of input.
static void ReadUnquotedValue(Tokenizer& aTokenizer, nsACString& aValue) {
  aTokenizer.Record();
  Tokenizer::Token token;
  while (aTokenizer.Next(token)) {
    if (token.Type() == Tokenizer::TOKEN_EOF ||
        token.Type() == Tokenizer::TOKEN_WS ||
        token.Type() == Tokenizer::TOKEN_EOL ||
        token.Equals(Tokenizer::Token::Char(','))) {
      aTokenizer.Rollback();
      break;
    }
  }
  aTokenizer.Claim(aValue, Tokenizer::ClaimInclusion::INCLUDE_LAST);
}

bool ParseChallengeParams(const nsACString& aChallenge, nsACString& aScheme,
                          nsTArray<ChallengeParam>& aParams) {
  aScheme.Truncate();
  aParams.Clear();

  Tokenizer t(aChallenge, nullptr, kHttpTokenChars);
  t.SkipWhites();
  nsDependentCSubstring scheme;
  if (!t.ReadWord(scheme)) {
    return false;
  }
  aScheme = scheme;

  while (true) {
    t.SkipWhites();
    if (t.CheckEOF()) {
      break;
    }
    if (t.CheckChar(',')) {
      continue;
    }

    // An auth-param is always name=value (RFC 9110 section 11.2). Anything
    // else, e.g. "abc", "a/b==" or a lone "abc=", is a token68 or malformed.
    nsDependentCSubstring name;
    if (!t.ReadWord(name)) {
      break;
    }
    t.SkipWhites();
    if (!t.CheckChar('=')) {
      break;
    }
    t.SkipWhites();
    if (t.CheckChar('=') || (aParams.IsEmpty() && t.CheckEOF())) {
      break;
    }

    ChallengeParam* param = aParams.AppendElement();
    param->mName = name;
    if (t.CheckChar('"')) {
      ReadQuotedString(t, param->mValue);
    } else {
      ReadUnquotedValue(t, param->mValue);
    }
  }

  return true;
}

namespace {

class HttpChallengeParam final : public nsIHttpChallengeParam {
 public:
  NS_DECL_ISUPPORTS
  NS_DECL_NSIHTTPCHALLENGEPARAM

  explicit HttpChallengeParam(const ChallengeParam& aParam) : mParam(aParam) {}

 private:
  ~HttpChallengeParam() = default;

  const ChallengeParam mParam;
};

NS_IMPL_ISUPPORTS(HttpChallengeParam, nsIHttpChallengeParam)

NS_IMETHODIMP
HttpChallengeParam::GetName(nsACString& aName) {
  aName = mParam.mName;
  return NS_OK;
}

NS_IMETHODIMP
HttpChallengeParam::GetValue(nsACString& aValue) {
  aValue = mParam.mValue;
  return NS_OK;
}

class HttpChallenge final : public nsIHttpChallenge {
 public:
  NS_DECL_ISUPPORTS
  NS_DECL_NSIHTTPCHALLENGE

  HttpChallenge(const nsACString& aChallenge, const nsACString& aScheme,
                nsTArray<ChallengeParam>&& aParams)
      : mChallenge(aChallenge), mScheme(aScheme), mParams(std::move(aParams)) {}

 private:
  ~HttpChallenge() = default;

  const nsCString mChallenge;
  const nsCString mScheme;
  const nsTArray<ChallengeParam> mParams;
};

NS_IMPL_ISUPPORTS(HttpChallenge, nsIHttpChallenge)

NS_IMETHODIMP
HttpChallenge::GetChallenge(nsACString& aChallenge) {
  aChallenge = mChallenge;
  return NS_OK;
}

NS_IMETHODIMP
HttpChallenge::GetScheme(nsACString& aScheme) {
  aScheme = mScheme;
  return NS_OK;
}

NS_IMETHODIMP
HttpChallenge::GetParams(nsTArray<RefPtr<nsIHttpChallengeParam>>& aParams) {
  aParams.Clear();
  for (const auto& param : mParams) {
    aParams.AppendElement(new HttpChallengeParam(param));
  }
  return NS_OK;
}

}  // namespace

NS_IMPL_ISUPPORTS(HttpChallengeParser, nsIHttpChallengeParser)

NS_IMETHODIMP
HttpChallengeParser::ParseChallengeHeader(
    const nsACString& aHeader, nsTArray<RefPtr<nsIHttpChallenge>>& aResult) {
  aResult.Clear();

  ChallengeParser parser(aHeader);
  while (auto next = parser.GetNext()) {
    nsAutoCString scheme;
    nsTArray<ChallengeParam> params;
    if (ParseChallengeParams(*next, scheme, params)) {
      aResult.AppendElement(
          new HttpChallenge(*next, scheme, std::move(params)));
    }
  }

  return NS_OK;
}

}  // namespace mozilla::net
