/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use std::ops::Range;
use smallvec::SmallVec;

pub type Point<U> = crate::euclid::Point2D<f32, U>;
pub type Vector<U> = crate::euclid::Vector2D<f32, U>;

// The two bézier flattening approximations are based on Wang's formula
// See chapter "15.4 Tessellation of Bézier Curves and Surfaces" of
// "Thomas W. Sederberg, Computer Aided Geometric Design course notes"
// https://scholarsarchive.byu.edu/cgi/viewcontent.cgi?article=1000&context=facpub

/// Approximate the curve with a sequence of line segments.
pub fn flatten_cubic<U>(
    from: Point<U>,
    ctrl1: Point<U>,
    ctrl2: Point<U>,
    to: Point<U>,
    tolerance: f32,
    callback: &mut impl FnMut(Point<U>)
) {
    let n = num_cubic_segments_wang(from, ctrl1, ctrl2, to, tolerance);

    let step = 1.0 / n;
    let mut t = step;

    let curve = CubicBezierPolynomial::new(from, ctrl1, ctrl2, to);

    let n = n as u32 - 1;
    for _ in 0..n {
        let next = curve.sample(t);
        callback(next);
        t += step;
    }

    callback(to);
}

/// Approximate the curve with a sequence of line segments.
pub fn flatten_quadratic<U>(
    from: Point<U>,
    ctrl: Point<U>,
    to: Point<U>,
    tolerance: f32,
    callback: &mut impl FnMut(Point<U>)
) {
    let n = num_quadratic_segments_wang(from, ctrl, to, tolerance);

    let step = 1.0 / n;
    let mut t = step;

    let curve = QuadraticBezierPolynomial::new(from, ctrl, to);

    let n = n as u32 - 1;
    for _ in 0..n {
        let next = curve.sample(t);
        callback(next);
        t += step;
    }

    callback(to);
}

/// Use Wang's formula to compute the number of line segments required
/// to build a flattened approximation of the curve with segments placed
/// at regular `t` intervals.
fn num_cubic_segments_wang<U>(
    from: Point<U>,
    ctrl1: Point<U>,
    ctrl2: Point<U>,
    to: Point<U>,
    tolerance: f32
) -> f32 {
    let from = from.to_vector();
    let ctrl1 = ctrl1.to_vector();
    let ctrl2 = ctrl2.to_vector();
    let to = to.to_vector();
    let v1 = (from - ctrl1 * 2.0 + ctrl2) * 6.0;
    let v2 = (ctrl1 - ctrl2 * 2.0 + to) * 6.0;
    let l = v1.dot(v1).max(v2.dot(v2));
    let d = 1.0 / (8.0 * tolerance);
    let err4 = l * d * d;

    // Avoid two square roots using a lookup table that contains
    // i^4 for  i in 1..25.
    const N: usize = 24;
    const LUT: [f32; N] = [
        1.0, 16.0, 81.0, 256.0, 625.0, 1296.0, 2401.0, 4096.0, 6561.0,
        10000.0, 14641.0, 20736.0, 28561.0, 38416.0, 50625.0, 65536.0,
        83521.0, 104976.0, 130321.0, 160000.0, 194481.0, 234256.0,
        279841.0, 331776.0
    ];

    // If the value we are looking for is within the LUT, take the fast path
    if err4 <= 331776.0 {
        #[allow(clippy::needless_range_loop)]
        for i in 0..N {
            if err4 <= LUT[i] {
                return i as f32 + 1.0;
            }
        }
    }

    // Otherwise fall back to computing via two square roots.
    err4.sqrt().sqrt().ceil().max(1.0)
}

/// Use Wang's formula to compute the number of line segments required
/// to build a flattened approximation of the curve with segments placed
/// at regular `t` intervals.
fn num_quadratic_segments_wang<U>(from: Point<U>, ctrl: Point<U>, to: Point<U>, tolerance: f32) -> f32 {
    let from = from.to_vector();
    let ctrl = ctrl.to_vector();
    let to = to.to_vector();
    let l = (from - ctrl * 2.0 + to) * 2.0;
    let d = 1.0 / (8.0 * tolerance);
    let err4 = l.dot(l) * d * d;

    // Avoid two square roots using a lookup table that contains
    // i^4 for  i in 1..25.
    const N: usize = 24;
    const LUT: [f32; N] = [
        1.0, 16.0, 81.0, 256.0, 625.0, 1296.0, 2401.0, 4096.0, 6561.0,
        10000.0, 14641.0, 20736.0, 28561.0, 38416.0, 50625.0, 65536.0,
        83521.0, 104976.0, 130321.0, 160000.0, 194481.0, 234256.0,
        279841.0, 331776.0
    ];

    // If the value we are looking for is within the LUT, take the fast path
    if err4 <= 331776.0 {
        #[allow(clippy::needless_range_loop)]
        for i in 0..N {
            if err4 <= LUT[i] {
                return i as f32 + 1.0;
            }
        }
    }

    // Otherwise fall back to computing via two square roots.
    err4.sqrt().sqrt().ceil().max(1.0)
}


/// The polynomial form of a cubic bézier segment.
///
/// The `sample` implementation uses Horner's method and is faster than the
/// classic way of sampling cubic bézier curves.
struct CubicBezierPolynomial<U> {
    a0: Vector<U>,
    a1: Vector<U>,
    a2: Vector<U>,
    a3: Vector<U>,
}

impl<U> CubicBezierPolynomial<U> {
    #[inline(always)]
    fn new(from: Point<U>, ctrl1: Point<U>, ctrl2: Point<U>, to: Point<U>) -> Self {
        CubicBezierPolynomial {
            a0: from.to_vector(),
            a1: (ctrl1 - from) * 3.0,
            a2: from * 3.0 - ctrl1 * 6.0 + ctrl2.to_vector() * 3.0,
            a3: to - from + (ctrl1 - ctrl2) * 3.0
        }
    }

    #[inline(always)]
    fn sample(&self, t: f32) -> Point<U> {
        // Horner's method.
        let mut v = self.a0;
        let mut t2 = t;
        v += self.a1 * t2;
        t2 *= t;
        v += self.a2 * t2;
        t2 *= t;
        v += self.a3 * t2;

        v.to_point()
    }
}

struct QuadraticBezierPolynomial<U> {
    a0: Vector<U>,
    a1: Vector<U>,
    a2: Vector<U>,
}

impl<U> QuadraticBezierPolynomial<U> {
    #[inline(always)]
    fn new(from: Point<U>, ctrl: Point<U>, to: Point<U>) -> QuadraticBezierPolynomial<U> {
        let from = from.to_vector();
        let ctrl = ctrl.to_vector();
        let to = to.to_vector();
        QuadraticBezierPolynomial {
            a0: from,
            a1: (ctrl - from) * 2.0,
            a2: from + to - ctrl * 2.0,
        }
    }

    #[inline(always)]
    fn sample(&self, t: f32) -> Point<U> {
        // Horner's method.
        let mut v = self.a0;
        let mut t2 = t;
        v += self.a1 * t2;
        t2 *= t;
        v += self.a2 * t2;

        v.to_point()
    }
}

/// Threshold below which the coefficients of a polynomial are considered to
/// be zero in `cubic_polynomial_roots`.
const EPSILON: f32 = 1e-4;

/// A quadratic bézier curve segment.
///
/// `∀ t ∈ [0..1],  P(t) = (1 - t)² * from + 2 * (1 - t) * t * ctrl + t² * to`
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct QuadraticBezierSegment<U> {
    pub from: Point<U>,
    pub ctrl: Point<U>,
    pub to: Point<U>,
}

impl<U> QuadraticBezierSegment<U> {
    #[inline(always)]
    pub fn sample(&self, t: f32) -> Point<U> {
        let t2 = t * t;
        let one_t = 1.0 - t;
        let one_t2 = one_t * one_t;

        self.from * one_t2 + self.ctrl.to_vector() * 2.0 * one_t * t + self.to.to_vector() * t2
    }

    #[inline(always)]
    pub fn derivative(&self, t: f32) -> Vector<U> {
        let (c0, c1, c2) = (2.0 * t - 2.0, -4.0 * t + 2.0, 2.0 * t);
        self.from.to_vector() * c0 + self.ctrl.to_vector() * c1 + self.to.to_vector() * c2
    }

    /// The sub-curve over a range of t.
    #[inline(always)]
    pub fn split_range(&self, t_range: Range<f32>) -> Self {
        let t0 = t_range.start;
        let t1 = t_range.end;

        let from = self.sample(t0);
        let to = self.sample(t1);
        let ctrl = from + (self.ctrl - self.from).lerp(self.to - self.ctrl, t0) * (t1 - t0);

        QuadraticBezierSegment { from, ctrl, to }
    }

    /// Whether the curve can be approximated with a single line segment
    /// within the tolerance.
    pub fn is_linear(&self, tolerance: f32) -> bool {
        if self.from == self.to {
            return true;
        }

        let baseline = Line { point: self.from, vector: self.to - self.from };
        let d = baseline.square_distance_to_point(self.ctrl);

        d <= tolerance * tolerance * 4.0
    }
}

/// A cubic bézier curve segment.
///
/// `∀ t ∈ [0..1],  P(t) = (1 - t)³ * from + 3 * (1 - t)² * t * ctrl1 + 3 * t² * (1 - t) * ctrl2 + t³ * to`
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct CubicBezierSegment<U> {
    pub from: Point<U>,
    pub ctrl1: Point<U>,
    pub ctrl2: Point<U>,
    pub to: Point<U>,
}

impl<U> CubicBezierSegment<U> {
    #[inline(always)]
    pub fn sample(&self, t: f32) -> Point<U> {
        let t2 = t * t;
        let t3 = t2 * t;
        let one_t = 1.0 - t;
        let one_t2 = one_t * one_t;
        let one_t3 = one_t2 * one_t;

        self.from * one_t3
            + self.ctrl1.to_vector() * 3.0 * one_t2 * t
            + self.ctrl2.to_vector() * 3.0 * one_t * t2
            + self.to.to_vector() * t3
    }

    /// The sub-curve over a range of t.
    #[inline(always)]
    pub fn split_range(&self, t_range: Range<f32>) -> Self {
        let (t0, t1) = (t_range.start, t_range.end);
        let from = self.sample(t0);
        let to = self.sample(t1);

        let d = QuadraticBezierSegment {
            from: (self.ctrl1 - self.from).to_point(),
            ctrl: (self.ctrl2 - self.ctrl1).to_point(),
            to: (self.to - self.ctrl2).to_point(),
        };

        let dt = t1 - t0;
        let ctrl1 = from + d.sample(t0).to_vector() * dt;
        let ctrl2 = to - d.sample(t1).to_vector() * dt;

        CubicBezierSegment { from, ctrl1, ctrl2, to }
    }

    /// Whether the curve can be approximated with a single line segment
    /// within the tolerance.
    pub fn is_linear(&self, tolerance: f32) -> bool {
        // Similar to Line::square_distance_to_point, except that the signs of
        // c1 and c2 are kept to compute tighter upper bounds.
        let baseline = self.to - self.from;
        let v1 = self.ctrl1 - self.from;
        let v2 = self.ctrl2 - self.from;
        let c1 = baseline.cross(v1);
        let c2 = baseline.cross(v2);
        let inv_baseline_len2 = 1.0 / baseline.square_length();
        let d1 = (c1 * c1) * inv_baseline_len2;
        let d2 = (c2 * c2) * inv_baseline_len2;

        let factor = if (c1 * c2) > 0.0 {
            3.0 / 4.0
        } else {
            4.0 / 9.0
        };

        let f2 = factor * factor;
        let threshold = tolerance * tolerance;

        d1 * f2 <= threshold && d2 * f2 <= threshold
    }

    /// The quadratic bézier curve whose control point is the average of the
    /// ones that preserve the tangent at each end.
    pub fn to_quadratic(&self) -> QuadraticBezierSegment<U> {
        let c1 = (self.ctrl1 * 3.0 - self.from) * 0.5;
        let c2 = (self.ctrl2 * 3.0 - self.to) * 0.5;
        QuadraticBezierSegment {
            from: self.from,
            ctrl: ((c1 + c2) * 0.5).to_point(),
            to: self.to,
        }
    }

    /// The number of quadratic bézier segments required to approximate this
    /// cubic curve within the tolerance.
    ///
    /// Derived by Raph Levien from section 10.6 of Sedeberg's CAGD notes
    /// <https://scholarsarchive.byu.edu/cgi/viewcontent.cgi?article=1000&context=facpub#section.10.6>
    /// and the error metric from the caffein owl blog post <http://caffeineowl.com/graphics/2d/vectorial/cubic2quad01.html>
    pub fn num_quadratics(&self, tolerance: f32) -> u32 {
        debug_assert!(tolerance > 0.0);

        let x = self.from.x - 3.0 * self.ctrl1.x + 3.0 * self.ctrl2.x - self.to.x;
        let y = self.from.y - 3.0 * self.ctrl1.y + 3.0 * self.ctrl2.y - self.to.y;

        let err = (x * x + y * y) / (432.0 * tolerance * tolerance);

        // Avoid computing powf(1/6).ceil() using a lookup table that contains
        // i^6 for i in 1..17.
        const MAX_QUADS: usize = 16;
        const LUT: [f32; MAX_QUADS] = [
            1.0, 64.0, 729.0, 4096.0, 15625.0, 46656.0, 117649.0, 262144.0, 531441.0, 1000000.0,
            1771561.0, 2985984.0, 4826809.0, 7529536.0, 11390625.0, 16777216.0,
        ];

        if err <= 16777216.0 {
            #[allow(clippy::needless_range_loop)]
            for i in 0..MAX_QUADS {
                if err <= LUT[i] {
                    return (i + 1) as u32;
                }
            }
        }

        err.powf(1.0 / 6.0).ceil().max(1.0) as u32
    }

    /// Approximates the curve with a sequence of quadratic bézier curves.
    pub fn for_each_quadratic_bezier<F>(&self, tolerance: f32, cb: &mut F)
    where
        F: FnMut(&QuadraticBezierSegment<U>),
    {
        let n = self.num_quadratics(tolerance);
        if n == 1 {
            cb(&self.to_quadratic());
            return;
        }

        // The curve is split into `n` ranges of equal length, and each sub-curve
        // is approximated with `to_quadratic`. For the sub-curve over [t0, t1],
        // with h = t1 - t0, its control points are B(t0), B(t0) + h/3 B'(t0),
        // B(t1) - h/3 B'(t1) and B(t1), so the quadratic control point is
        // (B(t0) + B(t1)) / 2 + h/4 (B'(t0) - B'(t1)). Each step only evaluates
        // the curve and its derivative at the end of its range.
        // B(t) - from = t (c + t (b + t a)) and B'(t) = c + t (2 b + 3 t a).
        let from = self.from.to_vector();
        let ctrl1 = self.ctrl1.to_vector();
        let ctrl2 = self.ctrl2.to_vector();
        let to = self.to.to_vector();
        let a = to - from + (ctrl1 - ctrl2) * 3.0;
        let b = (from - ctrl1 * 2.0 + ctrl2) * 3.0;
        let c = (ctrl1 - from) * 3.0;

        let h = 1.0 / n as f32;
        let quarter_h = h * 0.25;
        let mut p0 = self.from;
        let mut d0 = c;
        for i in 1..n {
            let t1 = h * i as f32;
            let p1 = self.from + (c + (b + a * t1) * t1) * t1;
            let d1 = c + (b * 2.0 + a * (3.0 * t1)) * t1;

            let ctrl = p0.lerp(p1, 0.5) + (d0 - d1) * quarter_h;
            cb(&QuadraticBezierSegment { from: p0, ctrl, to: p1 });

            p0 = p1;
            d0 = d1;
        }

        // End exactly at the end of the curve.
        let d1 = (to - ctrl2) * 3.0;
        let ctrl = p0.lerp(self.to, 0.5) + (d0 - d1) * quarter_h;
        cb(&QuadraticBezierSegment { from: p0, ctrl, to: self.to });
    }
}

#[derive(Copy, Clone, Debug, PartialEq)]
pub struct LineSegment<U> {
    pub from: Point<U>,
    pub to: Point<U>,
}

impl<U> LineSegment<U> {
    #[inline]
    pub fn sample(&self, t: f32) -> Point<U> {
        self.from.lerp(self.to, t)
    }

    #[inline]
    pub fn to_vector(&self) -> Vector<U> {
        self.to - self.from
    }

    /// The parameters on each segment of their intersection, if any.
    pub fn intersection_t(&self, other: &Self) -> Option<(f32, f32)> {
        if self.to == other.to
            || self.from == other.from
            || self.from == other.to
            || self.to == other.from
        {
            return None;
        }

        let v1 = self.to_vector();
        let v2 = other.to_vector();

        let v1_cross_v2 = v1.cross(v2);

        if v1_cross_v2 == 0.0 {
            // The segments are parallel.
            return None;
        }

        let sign_v1_cross_v2 = v1_cross_v2.signum();
        let abs_v1_cross_v2 = v1_cross_v2.abs();

        let v3 = other.from - self.from;

        // t and u should be divided by v1_cross_v2, but that is postponed to
        // not lose precision. The sign of v1_cross_v2 is applied now and its
        // absolute value is used afterwards.
        let t = v3.cross(v2) * sign_v1_cross_v2;
        let u = v3.cross(v1) * sign_v1_cross_v2;

        if t < 0.0 || t > abs_v1_cross_v2 || u < 0.0 || u > abs_v1_cross_v2 {
            return None;
        }

        Some((t / abs_v1_cross_v2, u / abs_v1_cross_v2))
    }

    #[inline]
    pub fn intersection(&self, other: &Self) -> Option<Point<U>> {
        self.intersection_t(other).map(|(t, _)| self.sample(t))
    }
}

/// An infinite line defined by a point and a vector.
#[derive(Copy, Clone, Debug)]
pub struct Line<U> {
    pub point: Point<U>,
    pub vector: Vector<U>,
}

impl<U> Line<U> {
    pub fn square_distance_to_point(&self, p: Point<U>) -> f32 {
        let v = p - self.point;
        let c = self.vector.cross(v);
        (c * c) / self.vector.square_length()
    }
}

/// The real roots of `a x³ + b x² + c x + d`, in no particular order.
pub fn cubic_polynomial_roots(a: f32, b: f32, c: f32, d: f32) -> SmallVec<[f32; 3]> {
    let mut result = SmallVec::new();

    let m = a.abs().max(b.abs()).max(c.abs()).max(d.abs());
    if !(m > 0.0) {
        // All coefficients are zero, or one of them is not a number.
        return result;
    }
    let (a, b, c, d) = (a / m, b / m, c / m, d / m);

    if a.abs() < EPSILON {
        if b.abs() < EPSILON {
            if c.abs() < EPSILON {
                return result;
            }
            // Linear equation.
            result.push(-d / c);
            return result;
        }
        // Quadratic equation.
        let delta = c * c - 4.0 * b * d;
        // Rounding can move the discriminant of a double root to either side of
        // zero.
        if delta.abs() < EPSILON {
            result.push(-c / (2.0 * b));
        } else if delta > 0.0 {
            // q / b and d / q are the two roots, without subtracting values
            // that are close to each other.
            let sqrt_delta = delta.sqrt();
            let q = if c >= 0.0 { -(c + sqrt_delta) } else { sqrt_delta - c } * 0.5;
            let (r0, r1) = (q / b, d / q);
            if c >= 0.0 {
                result.push(r0);
                result.push(r1);
            } else {
                result.push(r1);
                result.push(r0);
            }
        }
        return result;
    }

    let frac_1_3 = 1.0 / 3.0;

    let bn = b / a;
    let cn = c / a;
    let dn = d / a;

    let delta0 = (3.0 * cn - bn * bn) / 9.0;
    let delta1 = (9.0 * bn * cn - 27.0 * dn - 2.0 * bn * bn * bn) / 54.0;
    let delta_01 = delta0 * delta0 * delta0 + delta1 * delta1;

    if delta_01 >= 0.0 {
        let delta_p_sqrt = delta1 + delta_01.sqrt();
        let delta_m_sqrt = delta1 - delta_01.sqrt();

        let s = delta_p_sqrt.signum() * delta_p_sqrt.abs().powf(frac_1_3);
        let t = delta_m_sqrt.signum() * delta_m_sqrt.abs().powf(frac_1_3);

        result.push(-bn * frac_1_3 + (s + t));

        // Don't add the repeated root when s + t == 0.
        if (s - t).abs() < EPSILON && (s + t).abs() >= EPSILON {
            result.push(-bn * frac_1_3 - (s + t) / 2.0);
        }
    } else {
        let pi = std::f32::consts::PI;
        let theta = (delta1 / (-delta0 * delta0 * delta0).sqrt()).acos();
        let two_sqrt_delta0 = 2.0 * (-delta0).sqrt();
        result.push(two_sqrt_delta0 * (theta * frac_1_3).cos() - bn * frac_1_3);
        result.push(two_sqrt_delta0 * ((theta + 2.0 * pi) * frac_1_3).cos() - bn * frac_1_3);
        result.push(two_sqrt_delta0 * ((theta + 4.0 * pi) * frac_1_3).cos() - bn * frac_1_3);
    }

    result
}

#[test]
fn cubic_polynomial() {
    let cases: [([f32; 4], &[f32], f32); 11] = [
        ([2.0, -4.0, 2.0, 0.0], &[0.0, 1.0], 1e-6),
        ([-1.0, 1.0, -1.0, 1.0], &[1.0], 1e-6),
        ([-2.0, 2.0, -1.0, 10.0], &[2.0], 5e-5),
        // (t - 1)^3, with a triple root.
        ([1.0, -3.0, 3.0, -1.0], &[1.0], 5e-5),
        ([0.0, 1.0, -5.0, -14.0], &[-2.0, 7.0], 5e-5),
        // (t - 3)², with a double root.
        ([0.0, 1.0, -6.0, 9.0], &[3.0], 5e-5),
        ([0.0, 0.0, 2.0, 1.0], &[-0.5], 5e-5),
        ([0.0, 0.0, 0.0, 1.0], &[], 0.0),
        ([0.0, 0.0, 0.0, 0.0], &[], 0.0),
        // (t - 0.5) (t² + 1) * 1e-6.
        ([1e-6, -0.5e-6, 1e-6, -0.5e-6], &[0.5], 1e-5),
        ([0.0, 6.646663e-5, -9.966642e-5, 5.0959364e-4], &[], 0.0),
    ];
    for (coefficients, expected, epsilon) in cases {
        let [a, b, c, d] = coefficients;
        let mut roots = cubic_polynomial_roots(a, b, c, d);
        roots.sort_by(|a, b| a.total_cmp(b));
        assert_eq!(roots.len(), expected.len(), "{coefficients:?}: {roots:?}");
        for (root, expected) in roots.iter().zip(expected.iter()) {
            assert!((root - expected).abs() <= epsilon, "{:?}: {:?}", coefficients, roots);
        }

        // Scaling by powers of two is exact, so the roots are exactly the same.
        for exponent in [-40, -20, -10, 10, 20, 40] {
            let scale = 2.0f32.powi(exponent);
            let [a, b, c, d] = coefficients.map(|v| v * scale);
            let mut scaled_roots = cubic_polynomial_roots(a, b, c, d);
            scaled_roots.sort_by(|a, b| a.total_cmp(b));
            assert_eq!(scaled_roots, roots, "{:?} x 2^{}", coefficients, exponent);
        }
    }
}
