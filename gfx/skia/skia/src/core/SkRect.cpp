/*
 * Copyright 2006 The Android Open Source Project
 *
 * Use of this source code is governed by a BSD-style license that can be
 * found in the LICENSE file.
 */

#include "include/core/SkRect.h"

#include "include/core/SkM44.h"
#include "include/private/SkDebug.h"
#include "include/private/SkFloatingPoint.h"
#include "include/private/SkTPin.h"
#include "src/core/SkRectPriv.h"

#include <cmath>

class SkMatrix;

bool SkIRect::intersect(const SkIRect& a, const SkIRect& b) {
    SkIRect tmp = {
        std::max(a.fLeft,   b.fLeft),
        std::max(a.fTop,    b.fTop),
        std::min(a.fRight,  b.fRight),
        std::min(a.fBottom, b.fBottom)
    };
    if (tmp.isEmpty()) {
        return false;
    }
    *this = tmp;
    return true;
}

void SkIRect::join(const SkIRect& r) {
    // do nothing if the params are empty
    if (r.fLeft >= r.fRight || r.fTop >= r.fBottom) {
        return;
    }

    // if we are empty, just assign
    if (fLeft >= fRight || fTop >= fBottom) {
        *this = r;
    } else {
        if (r.fLeft < fLeft)     fLeft = r.fLeft;
        if (r.fTop < fTop)       fTop = r.fTop;
        if (r.fRight > fRight)   fRight = r.fRight;
        if (r.fBottom > fBottom) fBottom = r.fBottom;
    }
}

/////////////////////////////////////////////////////////////////////////////

std::optional<SkRect> SkRect::Bounds(SkSpan<const SkPoint> points) {
    if (points.empty()) {
        return SkRect::MakeEmpty();
    }

    /*
     *  Both of these variants compute the same numerics.
     *
     *  But, the "simple" one (no explicit skvx) runs faster (most of the time) on 64bit
     *  machines, and the tricky skvx version runs faster (most of the time) on 32bit machines.
     *
     *  Hence the if/else
     */

    if constexpr (sizeof(void*) == 8) {
        float L = points[0].fX, T = points[0].fY, R = points[0].fX, B = points[0].fY;
        float nx = 0, ny = 0;
        for (auto p : points) {
            L = std::fminf(p.fX, L);
            T = std::fminf(p.fY, T);
            R = std::fmaxf(p.fX, R);
            B = std::fmaxf(p.fY, B);

            // we do this to look for infinities or nans
            nx *= p.fX;
            ny *= p.fY;
        }

        // if this is true, all our values were finite
        if (nx == 0 && ny == 0) {
            return {{L, T, R, B}};
        }
    } else {
        auto count = points.size();
        auto pts = points.data();

        skvx::float4 min, max;
        if (count & 1) {
            min = max = skvx::float2::Load(pts).xyxy();
            pts   += 1;
            count -= 1;
        } else {
            min = max = skvx::float4::Load(pts);
            pts   += 2;
            count -= 2;
        }

        skvx::float4 accum = min * 0;
        while (count) {
            skvx::float4 xy = skvx::float4::Load(pts);
            accum = accum * xy;
            min = skvx::min(min, xy);
            max = skvx::max(max, xy);
            pts   += 2;
            count -= 2;
        }

        const bool all_finite = all(accum * 0 == 0);
        if (all_finite) {
            return MakeLTRB(std::min(min[0], min[2]), std::min(min[1], min[3]),
                            std::max(max[0], max[2]), std::max(max[1], max[3]));
        }
    }

    /*
     *  If we got here, we were not empty, and at least one of the span values was
     *  either an Infinity or NaN -- so we return failure (no finite bounds)
     */
    return {};
}

bool SkRect::setBoundsCheck(SkSpan<const SkPoint> pts) {
    if (auto bounds = Bounds(pts)) {
        *this = bounds.value();
        return true;
    } else {
        *this = MakeEmpty();
        return false;
    }
}

void SkRect::setBoundsNoCheck(SkSpan<const SkPoint> pts) {
    if (auto bounds = Bounds(pts)) {
        *this = bounds.value();
    } else {
        this->setLTRB(SK_FloatNaN, SK_FloatNaN, SK_FloatNaN, SK_FloatNaN);
    }
}

#define CHECK_INTERSECT(al, at, ar, ab, bl, bt, br, bb) \
    float L = std::max(al, bl);                         \
    float R = std::min(ar, br);                         \
    float T = std::max(at, bt);                         \
    float B = std::min(ab, bb);                         \
    do { if (!(L < R && T < B)) return false; } while (0)
    // do the !(opposite) check so we return false if either arg is NaN

bool SkRect::intersect(const SkRect& r) {
    CHECK_INTERSECT(r.fLeft, r.fTop, r.fRight, r.fBottom, fLeft, fTop, fRight, fBottom);
    this->setLTRB(L, T, R, B);
    return true;
}

bool SkRect::intersect(const SkRect& a, const SkRect& b) {
    CHECK_INTERSECT(a.fLeft, a.fTop, a.fRight, a.fBottom, b.fLeft, b.fTop, b.fRight, b.fBottom);
    this->setLTRB(L, T, R, B);
    return true;
}

void SkRect::join(const SkRect& r) {
    if (r.isEmpty()) {
        return;
    }

    if (this->isEmpty()) {
        *this = r;
    } else {
        fLeft   = std::min(fLeft, r.fLeft);
        fTop    = std::min(fTop, r.fTop);
        fRight  = std::max(fRight, r.fRight);
        fBottom = std::max(fBottom, r.fBottom);
    }
}

////////////////////////////////////////////////////////////////////////////////////////////////

#include "include/core/SkString.h"
#include "src/core/SkStringUtils.h"

static const char* set_scalar(SkString* storage, float value, SkScalarAsStringType asType) {
    storage->reset();
    SkAppendScalar(storage, value, asType);
    return storage->c_str();
}

SkString SkRect::dumpToString(bool asHex) const {
    SkScalarAsStringType asType = asHex ? kHex_SkScalarAsStringType : kDec_SkScalarAsStringType;

    SkString line;
    if (asHex) {
        SkString tmp;
        line.printf( "SkRect::MakeLTRB(%s, /* %f */\n", set_scalar(&tmp, fLeft, asType), fLeft);
        line.appendf("                 %s, /* %f */\n", set_scalar(&tmp, fTop, asType), fTop);
        line.appendf("                 %s, /* %f */\n", set_scalar(&tmp, fRight, asType), fRight);
        line.appendf("                 %s  /* %f */);", set_scalar(&tmp, fBottom, asType), fBottom);
    } else {
        SkString strL, strT, strR, strB;
        SkAppendScalarDec(&strL, fLeft);
        SkAppendScalarDec(&strT, fTop);
        SkAppendScalarDec(&strR, fRight);
        SkAppendScalarDec(&strB, fBottom);
        line.printf("SkRect::MakeLTRB(%s, %s, %s, %s);",
                    strL.c_str(), strT.c_str(), strR.c_str(), strB.c_str());
    }
    return line;
}

void SkRect::dump(bool asHex) const {
    SkDebugf("%s\n", this->dumpToString(asHex).c_str());
}

////////////////////////////////////////////////////////////////////////////////////////////////

template<typename R>
static bool subtract(const R& a, const R& b, R* out) {
    if (a.isEmpty() || b.isEmpty() || !R::Intersects(a, b)) {
        // Either already empty, or subtracting the empty rect, or there's no intersection, so
        // in all cases the answer is A.
        *out = a;
        return true;
    }

    // 4 rectangles to consider. If the edge in A is contained in B, the resulting difference can
    // be represented exactly as a rectangle. Otherwise the difference is the largest subrectangle
    // that is disjoint from B:
    // 1. Left part of A:   (A.left,  A.top,    B.left,  A.bottom)
    // 2. Right part of A:  (B.right, A.top,    A.right, A.bottom)
    // 3. Top part of A:    (A.left,  A.top,    A.right, B.top)
    // 4. Bottom part of A: (A.left,  B.bottom, A.right, A.bottom)
    //
    // Depending on how B intersects A, there will be 1 to 4 positive areas:
    //  - 4 occur when A contains B
    //  - 3 occur when B intersects a single edge
    //  - 2 occur when B intersects at a corner, or spans two opposing edges
    //  - 1 occurs when B spans two opposing edges and contains a 3rd, resulting in an exact rect
    //  - 0 occurs when B contains A, resulting in the empty rect
    //
    // Compute the relative areas of the 4 rects described above. Since each subrectangle shares
    // either the width or height of A, we only have to divide by the other dimension, which avoids
    // overflow on int32 types, and even if the float relative areas overflow to infinity, the
    // comparisons work out correctly and (one of) the infinitely large subrects will be chosen.
    float aHeight = (float) a.height();
    float aWidth = (float) a.width();
    float leftArea = 0.f, rightArea = 0.f, topArea = 0.f, bottomArea = 0.f;
    int positiveCount = 0;
    if (b.fLeft > a.fLeft) {
        leftArea = (b.fLeft - a.fLeft) / aWidth;
        positiveCount++;
    }
    if (a.fRight > b.fRight) {
        rightArea = (a.fRight - b.fRight) / aWidth;
        positiveCount++;
    }
    if (b.fTop > a.fTop) {
        topArea = (b.fTop - a.fTop) / aHeight;
        positiveCount++;
    }
    if (a.fBottom > b.fBottom) {
        bottomArea = (a.fBottom - b.fBottom) / aHeight;
        positiveCount++;
    }

    if (positiveCount == 0) {
        SkASSERT(b.contains(a));
        *out = R::MakeEmpty();
        return true;
    }

    *out = a;
    if (leftArea > rightArea && leftArea > topArea && leftArea > bottomArea) {
        // Left chunk of A, so the new right edge is B's left edge
        out->fRight = b.fLeft;
    } else if (rightArea > topArea && rightArea > bottomArea) {
        // Right chunk of A, so the new left edge is B's right edge
        out->fLeft = b.fRight;
    } else if (topArea > bottomArea) {
        // Top chunk of A, so the new bottom edge is B's top edge
        out->fBottom = b.fTop;
    } else {
        // Bottom chunk of A, so the new top edge is B's bottom edge
        SkASSERT(bottomArea > 0.f);
        out->fTop = b.fBottom;
    }

    // If we have 1 valid area, the disjoint shape is representable as a rectangle.
    SkASSERT(!R::Intersects(*out, b));
    return positiveCount == 1;
}

bool SkRectPriv::Subtract(const SkRect& a, const SkRect& b, SkRect* out) {
    return subtract<SkRect>(a, b, out);
}

bool SkRectPriv::Subtract(const SkIRect& a, const SkIRect& b, SkIRect* out) {
    return subtract<SkIRect>(a, b, out);
}


bool SkRectPriv::QuadContainsRect(const SkMatrix& m,
                                  const SkIRect& a,
                                  const SkIRect& b,
                                  float tol) {
    return QuadContainsRect(SkM44(m), SkRect::Make(a), SkRect::Make(b), tol);
}

bool SkRectPriv::QuadContainsRect(const SkM44& m, const SkRect& a, const SkRect& b, float tol) {
    return all(QuadContainsRectMask(m, a, b, tol));
}

skvx::int4 SkRectPriv::QuadContainsRectMask(const SkM44& m,
                                            const SkRect& a,
                                            const SkRect& b,
                                            float tol) {
    SkDEBUGCODE(SkM44 inverse;)
    SkASSERT(m.invert(&inverse));
    // With empty rectangles, the calculated edges could give surprising results. If 'a' were not
    // sorted, its normals would point outside the sorted rectangle, so lots of potential rects
    // would be seen as "contained". If 'a' is all 0s, its edge equations are also (0,0,0) so every
    // point has a distance of 0, and would be interpreted as inside.
    if (a.isEmpty()) {
        return skvx::int4(0); // all "false"
    }
    // However, 'b' is only used to define its 4 corners to check against the transformed edges.
    // This is valid regardless of b's emptiness or sortedness. A 'b' with non-finite edges can't be
    // contained by the bounded mapped 'a', and would otherwise produce a mix of results depending
    // on how infinities and NaNs propagate through the edge equations, so report it as outside of
    // every edge.
    if (!b.isFinite()) {
        return skvx::int4(0); // all "false"
    }

    // Calculate the 4 homogenous coordinates of 'a' transformed by 'm' where Z=0 and W=1.
    // All edge-equation arithmetic is performed in double to avoid float32 rounding and
    // catastrophic cancellation under strong minification or ill-conditioned shears.
    const double m00 = m.rc(0, 0), m01 = m.rc(0, 1), m03 = m.rc(0, 3);
    const double m10 = m.rc(1, 0), m11 = m.rc(1, 1), m13 = m.rc(1, 3);
    const double m30 = m.rc(3, 0), m31 = m.rc(3, 1), m33 = m.rc(3, 3);

    const skvx::double4 ax{a.fLeft, a.fRight, a.fRight, a.fLeft};
    const skvx::double4 ay{a.fTop, a.fTop, a.fBottom, a.fBottom};
    const skvx::double4 maw = m30*ax + m31*ay + m33;

    if (all(maw <= 0.0)) {
        // If all points of A are mapped to w <= 0, then the edge equations end up representing the
        // convex hull of projected points (or degenerate lines) when A should be considered empty.
        return skvx::int4(0); // all "false"
    }

    // The edge equations below are formed from products of the mapped coordinates, which can still
    // lose precision when inputs are far from the origin. Only the position of 'b' relative to the
    // mapped 'a' matters, so recenter both on an integer origin near the center of 'b' to keep
    // those products small and symmetric across all four edges (and avoid shifting origin-centered
    // large rects away from 0). When all corners of 'a' have w > 0 (so the projected quad is
    // bounded), clamp the origin into mapped 'a''s bounding box so a distant or huge one-sided 'b'
    // cannot shift 'a' so far that its corners collapse. The recentering is folded into the rows
    // of 'm' (equivalent to post-translating it) so that no large intermediate mapped coordinates
    // are rounded. Callers should apply any sub-pixel inset of 'b' via 'tol' rather than
    // beforehand, so that it is also applied to the recentered values.
    double cx = 0.5 * (static_cast<double>(b.fLeft) + b.fRight);
    double cy = 0.5 * (static_cast<double>(b.fTop)  + b.fBottom);
    if (all(maw > 0.0)) {
        const skvx::double4 px = (m00*ax + m01*ay + m03) / maw;
        const skvx::double4 py = (m10*ax + m11*ay + m13) / maw;
        if (skvx::isfinite(px)) {
            cx = SkTPin(cx, skvx::min(px), skvx::max(px));
        }
        if (skvx::isfinite(py)) {
            cy = SkTPin(cy, skvx::min(py), skvx::max(py));
        }
    }
    const double ox = std::round(cx);
    const double oy = std::round(cy);

    const double r00 = m00 - ox*m30;
    const double r01 = m01 - ox*m31;
    const double r03 = m03 - ox*m33;
    const double r10 = m10 - oy*m30;
    const double r11 = m11 - oy*m31;
    const double r13 = m13 - oy*m33;

    const skvx::double4 max = r00*ax + r01*ay + r03;
    const skvx::double4 may = r10*ax + r11*ay + r13;

    // Cross product of adjacent vertices provides homogenous lines for the 4 sides of the quad.
    const skvx::double4 lA = may*skvx::shuffle<1,2,3,0>(maw) - maw*skvx::shuffle<1,2,3,0>(may);
    const skvx::double4 lB = maw*skvx::shuffle<1,2,3,0>(max) - max*skvx::shuffle<1,2,3,0>(maw);
    const skvx::double4 lC = max*skvx::shuffle<1,2,3,0>(may) - may*skvx::shuffle<1,2,3,0>(max);

    // If any edge's spatial normal (lA, lB) collapsed to (0, 0), the mapped quad is degenerate (a
    // line or a point) and none of its per-edge half-planes can be trusted (b/578686744).
    if (!all((lA != 0.0) | (lB != 0.0))) {
        return skvx::int4(0);
    }

    // Before transforming, the corners of 'a' were in CW order, but afterwards they may become CCW,
    // so the sign corrects the direction of the edge normals to point inwards. For any interior
    // point q = (x, y, 1) of 'a' and the 2D projective submatrix M (rows {0,1,3}, cols {0,1,3}),
    // (M*a_i x M*a_{i+1}) . (M*q) = det([M*a_i, M*a_{i+1}, M*q]) = det(M) * det([a_i, a_{i+1}, q]).
    // Since det([a_i, a_{i+1}, q]) > 0 for CW edges, sign(det(M)) gives the inward orientation
    // regardless of whether any corner has w <= 0. Expanding det along column 2 via
    // (wA, wB, wC) = col0 x col1 (the bottom row of adj(M')) also gives the preimage W check below.
    // Evaluating on the recentered rows is algebraically identical and avoids translation
    // cancellation.
    const double wA = r10*m31 - m30*r11;
    const double wB = m30*r01 - r00*m31;
    const double wC = r00*r11 - r10*r01;
    const double det = wA*r03 + wB*r13 + wC*m33;
    if (det == 0.0 || !std::isfinite(det)) {
        return skvx::int4(0);
    }
    const double sign = det < 0.0 ? -1.0 : 1.0;

    // Calculate distance from 'b' to each edge. Since 'b' has presumably been transformed by 'm'
    // *and* projected, this assumes W = 1. 'b' is recentered to match the edge equations.
    const double bLeft   = b.fLeft   - ox + tol;
    const double bTop    = b.fTop    - oy + tol;
    const double bRight  = b.fRight  - ox - tol;
    const double bBottom = b.fBottom - oy - tol;

    // For a recentered dst corner q = (x, y, 1), its preimage homogeneous W is
    // w' = (wA*x + wB*y + wC) / det (the reciprocal of the forward W). Since
    // sign * (l_i . q) = |det(M)| * w' * inside_i(p), any corner with w' <= 0 maps onto or behind
    // the projection plane and inverts every edge lane's sign, which would break callers that
    // inspect per-lane masks (e.g. edgeMask | hwEdge). Require w' > 0 for all four corners.
    if (m30 != 0.0 || m31 != 0.0) {
        const skvx::double4 bx{bLeft, bRight, bRight, bLeft};
        const skvx::double4 by{bTop,  bTop,   bBottom, bBottom};
        if (!all(sign * (wA*bx + wB*by + wC) > 0.0)) {
            return skvx::int4(0);
        }
    }

    const skvx::double4 d0 = sign * (lA*bLeft  + lB*bTop    + lC);
    const skvx::double4 d1 = sign * (lA*bRight + lB*bTop    + lC);
    const skvx::double4 d2 = sign * (lA*bRight + lB*bBottom + lC);
    const skvx::double4 d3 = sign * (lA*bLeft  + lB*bBottom + lC);

    // 'b' is contained in the mapped rectangle if all distances are >= 0.
    return skvx::cast<int32_t>((d0 >= 0.0) & (d1 >= 0.0) & (d2 >= 0.0) & (d3 >= 0.0));
}

SkIRect SkRectPriv::ClosestDisjointEdge(const SkIRect& src, const SkIRect& dst) {
    if (src.isEmpty() || dst.isEmpty()) {
        return SkIRect::MakeEmpty();
    }

    int l = src.fLeft;
    int r = src.fRight;
    if (r <= dst.fLeft) {
        // Select right column of pixels in crop
        l = r - 1;
    } else if (l >= dst.fRight) {
        // Left column of 'crop'
        r = l + 1;
    } else {
        // Regular intersection along X axis.
        l = SkTPin(l, dst.fLeft, dst.fRight);
        r = SkTPin(r, dst.fLeft, dst.fRight);
    }

    int t = src.fTop;
    int b = src.fBottom;
    if (b <= dst.fTop) {
        // Select bottom row of pixels in crop
        t = b - 1;
    } else if (t >= dst.fBottom) {
        // Top row of 'crop'
        b = t + 1;
    } else {
        t = SkTPin(t, dst.fTop, dst.fBottom);
        b = SkTPin(b, dst.fTop, dst.fBottom);
    }

    return SkIRect::MakeLTRB(l,t,r,b);
}
