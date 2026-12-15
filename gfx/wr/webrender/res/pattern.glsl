/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/// The interface between patterns and the shaders that draw them.
///
/// A pattern written against this interface can be drawn by any primitive
/// shader that includes this file, for example ps_quad and path_tile_prim.
/// The pattern defines the following entry points:
/// - void pattern_vertex(PrimitiveInfo info)
/// - vec4 pattern_fragment(vec4 base_color)
///
/// Some fields of PrimitiveInfo are only meaningful for quads. Primitive
/// shaders that have no equivalent set them to zero, so patterns that read
/// them can only be drawn by ps_quad.

#include rect

#ifdef WR_VERTEX_SHADER

struct QuadSegment {
    RectWithEndpoint rect;
    RectWithEndpoint uv_rect;
};

struct PrimitiveInfo {
    // The position of the vertex in the pattern's coordinate space.
    vec2 local_pos;

    RectWithEndpoint pattern_rect;
    RectWithEndpoint bounds;

    // Only meaningful for quads.
    QuadSegment segment;

    // Only meaningful for quads.
    int edge_flags;
    // Only meaningful for quads.
    int quad_flags;
    // Pattern-specific data, typically gpu buffer addresses.
    ivec2 pattern_input;
};

#endif
