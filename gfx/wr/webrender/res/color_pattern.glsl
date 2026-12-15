/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/// A pattern that outputs the base color.

#include pattern

#ifdef WR_VERTEX_SHADER
void pattern_vertex(PrimitiveInfo info) {}
#endif

#ifdef WR_FRAGMENT_SHADER
vec4 pattern_fragment(vec4 base_color) {
    return base_color;
}
#endif
