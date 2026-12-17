/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

#include <cmath>

#include "gtest/gtest.h"
#include "mozilla/gfx/DisplayPrimaries.h"

using namespace mozilla::gfx;

static const qcms_CIE_xyY kWhiteD65 = {0.3127, 0.3290, 1.0};

static constexpr qcms_CIE_xyYTRIPLE MakeTestPrimaries(double aRx, double aRy,
                                                      double aGx, double aGy,
                                                      double aBx, double aBy) {
  return {{aRx, aRy, 1.0}, {aGx, aGy, 1.0}, {aBx, aBy, 1.0}};
}

static constexpr qcms_CIE_xyYTRIPLE kSRGBPrimaries =
    MakeTestPrimaries(0.640, 0.330, 0.300, 0.600, 0.150, 0.060);
static constexpr qcms_CIE_xyYTRIPLE kDisplayP3Primaries =
    MakeTestPrimaries(0.680, 0.320, 0.265, 0.690, 0.150, 0.060);
static constexpr qcms_CIE_xyYTRIPLE kAdobeRGBPrimaries =
    MakeTestPrimaries(0.640, 0.330, 0.210, 0.710, 0.150, 0.060);

// What mutter 50 reports for a Display P3 laptop panel in sdr-native mode,
// taken from its EDID in steps of 1/1024.
static constexpr qcms_CIE_xyYTRIPLE kEdidP3Primaries = MakeTestPrimaries(
    0.679687, 0.320312, 0.264648, 0.690429, 0.150390, 0.059570);

static double EdidRound(double aValue) {
  return std::round(aValue * 1024) / 1024;
}

TEST(GfxDisplayPrimaries, StandardSpacesArePlausible)
{
  EXPECT_TRUE(AreDisplayPrimariesPlausible({kSRGBPrimaries, kWhiteD65}));
  EXPECT_TRUE(AreDisplayPrimariesPlausible({kDisplayP3Primaries, kWhiteD65}));
  EXPECT_TRUE(AreDisplayPrimariesPlausible({kAdobeRGBPrimaries, kWhiteD65}));
  EXPECT_TRUE(AreDisplayPrimariesPlausible(
      {kEdidP3Primaries, {0.313476, 0.329101, 1.0}}));
  // The same panel from a compositor that rounds to the protocol's millionths
  // rather than truncating: red's x + y comes to 1.000001.
  EXPECT_TRUE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(0.679688, 0.320313, 0.264648, 0.690430, 0.150391,
                         0.059570),
       {0.313477, 0.329102, 1.0}}));
  // BT.2020, whose red, like Display P3's, lies on the edge x + y = 1.
  EXPECT_TRUE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(0.708, 0.292, 0.170, 0.797, 0.131, 0.046),
       kWhiteD65}));
}

TEST(GfxDisplayPrimaries, ImplausibleInputIsRejected)
{
  EXPECT_FALSE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(-0.1, 0.33, 0.30, 0.60, 0.15, 0.06), kWhiteD65}));
  EXPECT_FALSE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(0.64, 0.33, 0.30, 0.60, 0.15, 0.0), kWhiteD65}));
  EXPECT_FALSE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(0.64, 0.40, 0.30, 0.60, 0.15, 0.06), kWhiteD65}));
  // Past the x + y = 1 edge by more than the protocol's rounding.
  EXPECT_FALSE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(0.680, 0.3201, 0.265, 0.690, 0.150, 0.060),
       kWhiteD65}));
  EXPECT_FALSE(AreDisplayPrimariesPlausible({kSRGBPrimaries, {0.0, 0.0, 1.0}}));
  // White point outside the primaries' triangle.
  EXPECT_FALSE(
      AreDisplayPrimariesPlausible({kSRGBPrimaries, {0.20, 0.70, 1.0}}));
  // All three primaries on one line.
  EXPECT_FALSE(AreDisplayPrimariesPlausible(
      {MakeTestPrimaries(0.2, 0.2, 0.3, 0.3, 0.4, 0.4), kWhiteD65}));
}

TEST(GfxDisplayPrimaries, SRGBDisplaysAreNotWider)
{
  EXPECT_FALSE(DisplayExtendsBeyondSRGB(kSRGBPrimaries));
  EXPECT_FALSE(DisplayExtendsBeyondSRGB(
      MakeTestPrimaries(EdidRound(0.640), EdidRound(0.330), EdidRound(0.300),
                        EdidRound(0.600), EdidRound(0.150), EdidRound(0.060))));
  // A panel narrower than sRGB.
  EXPECT_FALSE(DisplayExtendsBeyondSRGB(
      MakeTestPrimaries(0.620, 0.340, 0.320, 0.580, 0.155, 0.070)));
}

TEST(GfxDisplayPrimaries, WideGamutDisplaysAreWider)
{
  EXPECT_TRUE(DisplayExtendsBeyondSRGB(kDisplayP3Primaries));
  EXPECT_TRUE(DisplayExtendsBeyondSRGB(kEdidP3Primaries));
  EXPECT_TRUE(DisplayExtendsBeyondSRGB(kAdobeRGBPrimaries));
}

TEST(GfxDisplayPrimaries, DegeneratePrimariesAreNotWider)
{
  EXPECT_FALSE(DisplayExtendsBeyondSRGB(
      MakeTestPrimaries(0.64, 0.33, 0.30, 0.60, 0.15, 0.0)));
  EXPECT_FALSE(DisplayExtendsBeyondSRGB(
      MakeTestPrimaries(0.2, 0.2, 0.4, 0.4, 0.6, 0.6)));
}
