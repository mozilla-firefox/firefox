/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "gfxFontUtils.h"
#include "gtest/gtest.h"
#include "harfbuzz/hb-ot.h"
#include "mozilla/Preferences.h"
#include "mozilla/gfx/FontData.h"

TEST(Avar2, ForcePolyfillPref)
{
  gfxPlatform::GetPlatform();
  static const char kPref[] = "gfx.font_rendering.avar2.force_polyfill";
  EXPECT_EQ(NS_OK, mozilla::Preferences::SetBool(kPref, true));
  EXPECT_FALSE(gfxPlatform::HasNativeAvar2Support());
  mozilla::Preferences::ClearUser(kPref);
}

static const char kAvar2KernFont[] = "avar2_kern_test.ttf";

TEST(Avar2, FontHasAvar2)
{
  gfxFontUtils::AutoHBBlob blob(
      hb_blob_create_from_file_or_fail(kAvar2KernFont));
  ASSERT_TRUE(blob != nullptr);
  const uint8_t* data =
      reinterpret_cast<const uint8_t*>(hb_blob_get_data(blob, nullptr));
  EXPECT_TRUE(gfxFontUtils::FontHasAvar2(data));
}

TEST(Avar2, BuildPolyfillFont)
{
  gfxFontUtils::AutoHBBlob srcBlob(
      hb_blob_create_from_file_or_fail(kAvar2KernFont));
  ASSERT_TRUE(srcBlob != nullptr);
  unsigned int len;
  const uint8_t* data =
      reinterpret_cast<const uint8_t*>(hb_blob_get_data(srcBlob, &len));

  RefPtr<FontData> out = gfxFontUtils::BuildAvar2PolyfillFont(data, len);
  ASSERT_TRUE(out != nullptr);

  EXPECT_FALSE(gfxFontUtils::FontHasAvar2(out->Data()));

  gfxFontUtils::AutoHBBlob outBlob(
      hb_blob_create(reinterpret_cast<const char*>(out->Data()), out->Length(),
                     HB_MEMORY_MODE_READONLY, nullptr, nullptr));
  hb_face_t* face = hb_face_create(outBlob, 0);

  gfxFontUtils::AutoHBBlob avar(
      hb_face_reference_table(face, HB_TAG('a', 'v', 'a', 'r')));
  EXPECT_EQ(0u, hb_blob_get_length(avar));

  unsigned int axisCount = hb_ot_var_get_axis_count(face);
  EXPECT_EQ(3u, axisCount);
  AutoTArray<hb_ot_var_axis_info_t, 3> axes;
  axes.SetLength(axisCount);
  hb_ot_var_get_axis_infos(face, 0, &axisCount, axes.Elements());
  for (const auto& axis : axes) {
    EXPECT_FLOAT_EQ(-16384.0f, axis.min_value);
    EXPECT_FLOAT_EQ(0.0f, axis.default_value);
    EXPECT_FLOAT_EQ(16384.0f, axis.max_value);
  }
  EXPECT_EQ(0u, hb_ot_var_get_named_instance_count(face));
  hb_face_destroy(face);
}
