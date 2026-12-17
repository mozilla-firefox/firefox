/* -*- Mode: C++; tab-width: 8; indent-tabs-mode: nil; c-basic-offset: 2 -*- */
/* vim: set ts=8 sts=2 et sw=2 tw=80: */
/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef GFX_DISPLAY_PRIMARIES_H
#define GFX_DISPLAY_PRIMARIES_H

#include "qcms.h"

namespace mozilla::gfx {

// CIE 1931 xy chromaticities of a display's primaries and white point. The Y
// components are unused.
struct DisplayPrimaries {
  qcms_CIE_xyYTRIPLE mRGB;
  qcms_CIE_xyY mWhite;
};

// Whether a display's reported primaries and white point could describe a real
// display: every chromaticity inside the CIE xy diagram's bounding triangle,
// with the x + y = 1 edge included since Display P3 and BT.2020 red lie on it,
// give or take the Wayland protocol's rounding to millionths, and the white
// point inside the primaries' triangle.
bool AreDisplayPrimariesPlausible(const DisplayPrimaries& aPrimaries);

// Whether some primary lies outside sRGB once converted to linear sRGB, so a
// profile built from these primaries can show colours sRGB cannot. Both sides
// are assumed to use a D65 white point. Callers check
// AreDisplayPrimariesPlausible() first.
bool DisplayExtendsBeyondSRGB(const qcms_CIE_xyYTRIPLE& aPrimaries);

// The colour space Firefox renders into on Wayland with
// gfx.color_management.wayland_output, and tags its window surfaces with.
struct WaylandOutputDescription {
  DisplayPrimaries mPrimaries;
  float mGamma;
};

}  // namespace mozilla::gfx

#endif  // GFX_DISPLAY_PRIMARIES_H
