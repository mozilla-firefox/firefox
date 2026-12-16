/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "gtest/gtest.h"
#include "mozilla/intl/EncodingToLang.h"
#include "nsGkAtoms.h"
#include "nsLanguageAtomService.h"

using namespace mozilla;
using namespace mozilla::intl;

TEST(Intl_Locale_EncodingToLang, UsesLocaleByDefault)
{
  EXPECT_EQ(EncodingToLang::Lookup(UTF_8_ENCODING, false),
            nsLanguageAtomService::GetService()->GetLocaleLanguage());
}

TEST(Intl_Locale_EncodingToLang, IgnoreLocaleUsesEnUS)
{
  RefPtr<nsAtom> enUS = NS_Atomize("en-us");
  EXPECT_EQ(EncodingToLang::Lookup(UTF_8_ENCODING, true), enUS);
  EXPECT_EQ(EncodingToLang::Lookup(UTF_16LE_ENCODING, true), enUS);
}

TEST(Intl_Locale_EncodingToLang, IgnoreLocaleKeepsEncodingLanguage)
{
  EXPECT_EQ(EncodingToLang::Lookup(SHIFT_JIS_ENCODING, true),
            nsGkAtoms::Japanese);
  EXPECT_EQ(EncodingToLang::Lookup(GBK_ENCODING, true), nsGkAtoms::zh_cn);
}
