/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/// Fills a path tile with a solid color, directly in a picture task.

#include path_tile_prim,color_pattern

#ifdef WR_FRAGMENT_SHADER
#ifdef SWGL_DRAW_SPAN
#if defined(WR_FEATURE_PATH_SSAA8)
#define PATH_SAMPLES 8
#elif defined(WR_FEATURE_PATH_SSAA4)
#define PATH_SAMPLES 4
#endif

#ifdef PATH_SAMPLES
void swgl_drawSpanRGBA8() {
    swgl_commitPathTileColorRGBA8(sPathEdges, vUv, vTileData, PATH_SAMPLES, vColor);
}
#endif
#endif
#endif
