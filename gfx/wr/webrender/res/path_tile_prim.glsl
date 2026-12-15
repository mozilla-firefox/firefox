/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/// Fills path tiles with a pattern, directly in a picture task.
///
/// The pattern is provided by including a file that implements the entry
/// points of pattern.glsl after this one.

#include shared,rect,render_task,pattern,path_tile

// Position in pixels relative to the tile's origin.
varying highp vec2 vUv;
// The tile's edge range, backdrop and fill rule.
flat varying highp ivec4 vTileData;
// Premultiplied.
flat varying mediump vec4 vColor;

#ifdef WR_VERTEX_SHADER

PER_INSTANCE in ivec4 aData;

void pattern_vertex(PrimitiveInfo info);

void main(void) {
    PathTile tile = decode_path_tile(aData);
    PathInfo path = fetch_path_info(tile.path_address);
    PathPrimInfo prim = fetch_path_prim_info(tile.path_address);
    RectWithEndpoint task_rect = fetch_render_task_rect(path.render_task_address);

    // Tiles along the edges of the scissor rect can extend past it.
    vec2 p0 = clamp(tile.rect.xy, prim.scissor.xy, prim.scissor.zw);
    vec2 p1 = clamp(tile.rect.zw, prim.scissor.xy, prim.scissor.zw);
    vec2 pos = mix(p0, p1, aPosition.xy);

    vUv = pos - tile.rect.xy;
    vTileData = ivec4(tile.edges, tile.backdrop, path.fill_rule);
    vColor = prim.color;

    gl_Position = uTransform * vec4(task_rect.p0 + pos, float(prim.z_id), 1.0);

    vec4 pattern_tx = prim.pattern_transform;
    vec2 pattern_pos = pos * pattern_tx.xy + pattern_tx.zw;
    vec2 bounds_p0 = prim.scissor.xy * pattern_tx.xy + pattern_tx.zw;
    vec2 bounds_p1 = prim.scissor.zw * pattern_tx.xy + pattern_tx.zw;
    RectWithEndpoint bounds = RectWithEndpoint(min(bounds_p0, bounds_p1), max(bounds_p0, bounds_p1));
    RectWithEndpoint empty_rect = RectWithEndpoint(vec2(0.0), vec2(0.0));
    pattern_vertex(PrimitiveInfo(
        pattern_pos,
        bounds,
        bounds,
        QuadSegment(empty_rect, empty_rect),
        0,
        0,
        prim.pattern_input
    ));
}

#endif

#ifdef WR_FRAGMENT_SHADER

vec4 pattern_fragment(vec4 base_color);

void main(void) {
    float coverage = path_tile_coverage(vUv, vTileData.xy, vTileData.z, vTileData.w);
    oFragColor = pattern_fragment(vColor) * coverage;
}

#endif
