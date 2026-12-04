/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Stroke-to-fill conversion.
//!
//! [`Stroker`] converts a stroked path into a fillable outline. See
//! [`StrokeToFillOptions`].
//!
//! The output has self-overlapping contours and must be filled with the
//! non-zero fill rule.
//!
//! Imported from lyon's `lyon_algorithms::stroke` and `lyon_algorithms::offset`
//! modules (<https://github.com/nical/lyon>).

#![allow(dead_code)]

use std::ops::Range;

use api::{LineCap, LineJoin, Path, PathBuilder, PathEvent, StrokeStyle};
use api::units::{LayoutPixel, LayoutPoint, LayoutVector2D};
use smallvec::SmallVec;

use crate::bezier::{self, cubic_polynomial_roots};
use crate::intern::ItemUid;
use crate::internal_types::FastHashMap;

type Point = LayoutPoint;
type Vector = LayoutVector2D;
type QuadraticBezierSegment = bezier::QuadraticBezierSegment<LayoutPixel>;
type CubicBezierSegment = bezier::CubicBezierSegment<LayoutPixel>;
type LineSegment = bezier::LineSegment<LayoutPixel>;
type Line = bezier::Line<LayoutPixel>;

/// Receives the outline produced by the stroker.
pub trait PathSink {
    fn begin(&mut self, at: Point);
    fn end(&mut self, close: bool);
    fn line_to(&mut self, to: Point);
    fn quadratic_bezier_to(&mut self, ctrl: Point, to: Point);
    fn cubic_bezier_to(&mut self, ctrl1: Point, ctrl2: Point, to: Point);
}

impl PathSink for PathBuilder {
    fn begin(&mut self, at: Point) {
        PathBuilder::begin(self, at);
    }

    fn end(&mut self, close: bool) {
        PathBuilder::end(self, close);
    }

    fn line_to(&mut self, to: Point) {
        PathBuilder::line_to(self, to);
    }

    fn quadratic_bezier_to(&mut self, ctrl: Point, to: Point) {
        PathBuilder::quadratic_bezier_to(self, ctrl, to);
    }

    fn cubic_bezier_to(&mut self, ctrl1: Point, ctrl2: Point, to: Point) {
        PathBuilder::cubic_bezier_to(self, ctrl1, ctrl2, to);
    }
}

/// Parameters for converting a stroked path into a fill.
///
/// The produced path must be filled with the non-zero fill rule.
#[derive(Copy, Clone, Debug, PartialEq)]
pub struct StrokeToFillOptions {
    pub offsets: (f32, f32),
    pub miter_limit: f32,
    pub tolerance: f32,
    pub line_join: LineJoin,
    pub start_cap: LineCap,
    pub end_cap: LineCap,
}

impl StrokeToFillOptions {
    /// Minimum miter limit as defined by the SVG specification.
    ///
    /// See [StrokeMiterLimitProperty](https://svgwg.org/specs/strokes/#StrokeMiterlimitProperty)
    pub const MINIMUM_MITER_LIMIT: f32 = 1.0;
    /// Default miter limit as defined by the SVG specification.
    ///
    /// See [StrokeMiterLimitProperty](https://svgwg.org/specs/strokes/#StrokeMiterlimitProperty)
    pub const DEFAULT_MITER_LIMIT: f32 = 4.0;
    pub const DEFAULT_LINE_CAP: LineCap = LineCap::Butt;
    pub const DEFAULT_LINE_JOIN: LineJoin = LineJoin::Miter;
    pub const DEFAULT_LINE_WIDTH: f32 = 1.0;
    pub const DEFAULT_TOLERANCE: f32 = 0.2;

    #[inline]
    pub fn new(width: f32) -> Self {
        StrokeToFillOptions {
            offsets: (-width * 0.5, width * 0.5),
            miter_limit: Self::DEFAULT_MITER_LIMIT,
            tolerance: Self::DEFAULT_TOLERANCE,
            line_join: Self::DEFAULT_LINE_JOIN,
            start_cap: Self::DEFAULT_LINE_CAP,
            end_cap: Self::DEFAULT_LINE_CAP,
        }
    }

    #[inline]
    pub fn with_line_width(mut self, width: f32) -> Self {
        self.offsets = (-width * 0.5, width * 0.5);
        self
    }

    /// Instead of using a symmetric line width along the path, specify
    /// two offsets.
    ///
    /// `StrokeToFillOptions::with_line_width(w)` is equivalent to
    /// `StrokeToFillOptions::with_offsets(-w * 0.5, w * 0.5)`.
    #[inline]
    pub fn with_offsets(mut self, first: f32, second: f32) -> Self {
        self.offsets = (first, second);
        self
    }

    #[inline]
    pub fn with_line_join(mut self, join: LineJoin) -> Self {
        self.line_join = join;
        self
    }

    #[inline]
    pub fn with_line_cap(mut self, cap: LineCap) -> Self {
        self.start_cap = cap;
        self.end_cap = cap;
        self
    }

    #[inline]
    pub fn with_start_cap(mut self, cap: LineCap) -> Self {
        self.start_cap = cap;
        self
    }

    #[inline]
    pub fn with_end_cap(mut self, cap: LineCap) -> Self {
        self.end_cap = cap;
        self
    }

    /// Sets the miter limit, clamped to at least
    /// [`StrokeToFillOptions::MINIMUM_MITER_LIMIT`].
    #[inline]
    pub fn with_miter_limit(mut self, limit: f32) -> Self {
        self.miter_limit = limit.max(Self::MINIMUM_MITER_LIMIT);
        self
    }

    #[inline]
    pub fn with_tolerance(mut self, tolerance: f32) -> Self {
        self.tolerance = tolerance;
        self
    }
}

impl Default for StrokeToFillOptions {
    fn default() -> Self {
        StrokeToFillOptions::new(StrokeToFillOptions::DEFAULT_LINE_WIDTH)
    }
}

/// Builds the outline of a stroked path, to be filled with the non-zero fill
/// rule. `tolerance` is in the path's space.
pub fn stroke_path_to_fill(path: &Path, style: &StrokeStyle, tolerance: f32) -> Path {
    let options = StrokeToFillOptions::new(style.width)
        .with_line_cap(style.line_cap)
        .with_line_join(style.line_join)
        .with_miter_limit(style.miter_limit)
        .with_tolerance(tolerance);

    let mut builder = PathBuilder::new();
    Stroker::new().stroke_to_fill(path.iter(), &options, &mut builder);

    builder.build()
}

/// Number of frames a stroked path stays in the `StrokedPathCache` without
/// being used.
const STROKED_PATH_MAX_AGE: u64 = 20;

/// Rounds the scale that is used to compute the approximation tolerance of the
/// stroke expansion up to a power of 1.25.
///
/// In other words, when continuously zooming, we only want to invalidate the cached stroke
/// geometry when the scale has changed by more than 25%. This does not affect the actual
/// scale applied, just the precision of the stroke-to-fill approximation.
///
/// Returns 1.0 for scales that are not positive or not finite.
pub fn quantize_scale(scale: f32) -> f32 {
    const RATIO: f32 = 1.25;
    const LN_RATIO: f32 = 0.223_143_551_314_209_76; // ln(RATIO)

    if scale <= 0.0 {
        return 1.0;
    }
    let s = RATIO.powf((scale.ln() / LN_RATIO).ceil());

    if !s.is_finite() {
        return 1.0;
    }

    s
}

#[derive(Copy, Clone, Debug, PartialEq, Eq, Hash)]
struct StrokedPathKey {
    /// Identifies the source path within the document.
    path: ItemUid,
    style: StrokeStyle,
    tolerance: u32,
}

struct StrokedPath {
    path: Path,
    last_used: u64,
}

/// The outlines of the stroked paths of a document, at the scales they were
/// recently rasterized at.
///
/// Paths are identified by their uid in the document's interners.
pub struct StrokedPathCache {
    entries: FastHashMap<StrokedPathKey, StrokedPath>,
    stroker: Stroker,
    builder: PathBuilder,
    frame: u64,
}

impl StrokedPathCache {
    pub fn new() -> Self {
        StrokedPathCache {
            entries: FastHashMap::default(),
            stroker: Stroker::new(),
            builder: PathBuilder::new(),
            frame: 0,
        }
    }

    pub fn begin_frame(&mut self) {
        self.frame += 1;
    }

    /// Drops the stroked paths that have not been used recently.
    pub fn end_frame(&mut self) {
        let frame = self.frame;
        self.entries.retain(|_, entry| frame - entry.last_used < STROKED_PATH_MAX_AGE);
    }

    /// The outline of `path` stroked with `style`, to be filled with the
    /// non-zero fill rule.
    ///
    /// `scale` is the scale from the path's space to device
    /// pixels. We use a quantized version of it to choose the precision of the
    /// stroke-to-fill approximation.
    pub fn get_or_stroke(
        &mut self,
        path_uid: ItemUid,
        path: &Path,
        style: &StrokeStyle,
        scale: f32,
    ) -> Path {
        let scale = quantize_scale(scale);
        let tolerance = StrokeToFillOptions::DEFAULT_TOLERANCE / scale;
        let tolerance = tolerance.clamp(1e-4, 1024.0);

        let key = StrokedPathKey {
            path: path_uid,
            style: *style,
            tolerance: tolerance.to_bits(),
        };

        let frame = self.frame;
        let stroker = &mut self.stroker;
        let builder = &mut self.builder;
        let entry = self.entries.entry(key).or_insert_with(|| {
            let options = StrokeToFillOptions::new(style.width)
                .with_line_cap(style.line_cap)
                .with_line_join(style.line_join)
                .with_miter_limit(style.miter_limit)
                .with_tolerance(tolerance);
            stroker.stroke_to_fill(path.iter(), &options, builder);

            StrokedPath {
                path: builder.build(),
                last_used: frame,
            }
        });
        entry.last_used = frame;

        entry.path.clone()
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }
}

/// A context object that can build the contour of a stroked path.
///
/// Reusing the same `Stroker` can avoid memory allocations.
#[derive(Default)]
pub struct Stroker {
    /// Storage for StrokeToFillBuilder::opposite, kept between calls to avoid
    /// reallocating it.
    opposite: SegmentBuffer,
}

impl Stroker {
    pub fn new() -> Stroker {
        Stroker {
            opposite: SegmentBuffer::default(),
        }
    }

    pub fn with_capacity(cap: usize) -> Stroker {
        Stroker {
            opposite: SegmentBuffer {
                start: Point::zero(),
                segments: Vec::with_capacity(cap),
            }
        }
    }

    pub fn capacity(&self) -> usize {
        self.opposite.segments.capacity()
    }

    /// Return a builder that computes the stroke's contour.
    pub fn builder<'l>(
        &'l mut self,
        output: &'l mut dyn PathSink,
        options: &StrokeToFillOptions
    ) -> StrokeToFillBuilder<'l> {
        StrokeToFillBuilder::new(self, output, options)
    }

    /// Compute the contour of a stroked path.
    ///
    /// The produced paths self-overlap and must be filled with the non-zero
    /// fill rule to properly represent the stroke.
    pub fn stroke_to_fill(
        &mut self,
        input: impl Iterator<Item = PathEvent>,
        options: &StrokeToFillOptions,
        output: &mut dyn PathSink,
    ) {
        let mut builder = self.builder(output, options);

        for event in input {
            match event {
                PathEvent::Begin { at } => {
                    builder.begin(at);
                }
                PathEvent::End { close, .. } => {
                    builder.end(close);
                }
                PathEvent::Line { to, .. } => {
                    builder.line_to(to);
                }
                PathEvent::Quadratic { ctrl, to, .. } => {
                    builder.quadratic_bezier_to(ctrl, to);
                }
                PathEvent::Cubic {
                    ctrl1, ctrl2, to, ..
                } => {
                    builder.cubic_bezier_to(ctrl1, ctrl2, to);
                }
            }
        }
    }
}

/// Computes the contour of a stroked path using a path building API.
///
/// See [`Stroker::builder`].
pub struct StrokeToFillBuilder<'l> {
    stroker: &'l mut Stroker,
    output: &'l mut dyn PathSink,
    /// The second side of the stroke, in the direction of the source path. It
    /// is added to the output in reverse order at the end of each sub-path.
    opposite: SegmentBuffer,
    offsetter: Offsetter<2>,
    offsets: (f32, f32),
    start_cap: LineCap,
    end_cap: LineCap,
    /// Whether the current sub-path has segments, including the ones that are
    /// discarded for being too short.
    has_segments: bool,
}

impl<'l> StrokeToFillBuilder<'l> {
    fn new(
        stroker: &'l mut Stroker,
        output: &'l mut dyn PathSink,
        options: &StrokeToFillOptions
    ) -> Self {
        let mut offsetter = Offsetter::new(
            [options.offsets.0, options.offsets.1],
            options.line_join,
            options.miter_limit,
            options.tolerance,
            true,
        );
        // Open sub-paths get caps even if they end at their start point.
        offsetter.close_if_end_at_start = false;

        let opposite = std::mem::take(&mut stroker.opposite);

        StrokeToFillBuilder {
            stroker,
            output,
            opposite,
            offsetter,
            offsets: options.offsets,
            start_cap: options.start_cap,
            end_cap: options.end_cap,
            has_segments: false,
        }
    }

    #[inline]
    pub fn begin(&mut self, at: Point) {
        self.offsetter.begin(at);
        self.has_segments = false;
    }

    #[inline]
    pub fn line_to(&mut self, to: Point) {
        self.has_segments = true;
        let mut outputs: [&mut dyn PathSink; 2] = [&mut *self.output, &mut self.opposite];
        self.offsetter.line_to(to, &mut outputs);
    }

    #[inline]
    pub fn quadratic_bezier_to(&mut self, ctrl: Point, to: Point) {
        self.has_segments = true;
        let mut outputs: [&mut dyn PathSink; 2] = [&mut *self.output, &mut self.opposite];
        self.offsetter.quadratic_bezier_to(ctrl, to, &mut outputs);
    }

    #[inline]
    pub fn cubic_bezier_to(&mut self, ctrl1: Point, ctrl2: Point, to: Point) {
        self.has_segments = true;
        let mut outputs: [&mut dyn PathSink; 2] = [&mut *self.output, &mut self.opposite];
        self.offsetter.cubic_bezier_to(ctrl1, ctrl2, to, &mut outputs);
    }

    pub fn end(&mut self, close: bool) {
        let mut outputs: [&mut dyn PathSink; 2] = [&mut *self.output, &mut self.opposite];
        let Some(closed) = self.offsetter.end(close, &mut outputs) else {
            // A lone move draws nothing, while zero-length segments and closed
            // sub-paths draw their caps around the point.
            if self.has_segments || close {
                self.add_empty_cap();
            }
            return;
        };

        if closed {
            // Each side is a separate contour.
            self.output.end(true);
            self.output.begin(self.opposite.last_point());
            self.opposite.add_reversed_to(&mut *self.output);
            self.output.end(true);
        } else {
            // A single contour that goes along one side, around the end cap, back
            // along the other side and around the start cap.
            self.add_end_cap();
            self.opposite.add_reversed_to(&mut *self.output);
            self.add_start_cap();
            self.output.end(true);
        }
    }

    fn add_start_cap(&mut self) {
        let endpoint = self.offsetter.first_endpoint;
        let tangent = -self.offsetter.first_tangent;
        let n = normal(tangent);
        let width = (self.offsets.0 - self.offsets.1).abs() * 0.5;
        let pivot_offset = (self.offsets.0 + self.offsets.1) * 0.5;
        let pivot = endpoint - n * pivot_offset;
        let end = endpoint - n * self.offsets.0;
        let sign = (self.offsets.0 - self.offsets.1).signum();
        get_cap_fn(self.start_cap)(
            &mut *self.output,
            pivot,
            tangent,
            end,
            width,
            sign,
            self.offsetter.tolerance,
        );
    }

    fn add_end_cap(&mut self) {
        let tangent = self.offsetter.prev_tangent;
        let n = normal(tangent);
        let width = (self.offsets.0 - self.offsets.1).abs() * 0.5;
        let pivot_offset = (self.offsets.0 + self.offsets.1) * 0.5;
        let pivot = self.offsetter.prev_endpoint + n * pivot_offset;
        let end = self.offsetter.prev_endpoint + n * self.offsets.1;
        let sign = (self.offsets.0 - self.offsets.1).signum();
        get_cap_fn(self.end_cap)(
            &mut *self.output,
            pivot,
            tangent,
            end,
            width,
            sign,
            self.offsetter.tolerance,
        );
    }

    fn add_empty_cap(&mut self) {
        let start_cap = self.start_cap;
        let end_cap = self.end_cap;

        // Butt caps have no area, so a zero-length sub-path with them draws
        // nothing.
        if start_cap == LineCap::Butt && end_cap == LineCap::Butt {
            return;
        }

        let tangent = Vector::new(1.0, 0.0);
        let normal = normal(tangent);

        // There is no real tangent so the pivot is not offset.
        let pivot = self.offsetter.first_endpoint;

        // The contour winds in the same direction as the ones of the other
        // sub-paths, so that overlapping it with them does not cancel out with
        // the non-zero fill rule.
        let width = (self.offsets.0 - self.offsets.1).abs() * 0.5;
        let sign = (self.offsets.0 - self.offsets.1).signum();
        let p0 = pivot + normal * width * sign;
        let p1 = pivot - normal * width * sign;

        let tolerance = self.offsetter.tolerance;
        let output = &mut *self.output;
        output.begin(p0);
        get_cap_fn(end_cap)(output, pivot, tangent, p1, width, sign, tolerance);
        get_cap_fn(start_cap)(output, pivot, -tangent, p0, width, sign, tolerance);
        output.end(true);
    }
}

impl<'l> Drop for StrokeToFillBuilder<'l> {
    fn drop(&mut self) {
        std::mem::swap(&mut self.opposite, &mut self.stroker.opposite);
    }
}

impl<'l> PathSink for StrokeToFillBuilder<'l> {
    fn begin(&mut self, at: Point) {
        self.begin(at);
    }

    fn end(&mut self, close: bool) {
        self.end(close);
    }

    fn line_to(&mut self, to: Point) {
        self.line_to(to);
    }

    fn quadratic_bezier_to(&mut self, ctrl: Point, to: Point) {
        self.quadratic_bezier_to(ctrl, to);
    }

    fn cubic_bezier_to(&mut self, ctrl1: Point, ctrl2: Point, to: Point) {
        self.cubic_bezier_to(ctrl1, ctrl2, to);
    }
}

fn get_cap_fn(cap: LineCap) -> CapBuilder {
    match cap {
        LineCap::Butt => butt_cap,
        LineCap::Square => square_cap,
        LineCap::Round => round_cap_cubic,
    }
}

#[derive(Copy, Clone)]
enum RecordedSegment {
    Line { to: Point },
    Quadratic { ctrl: Point, to: Point },
    Cubic { ctrl1: Point, ctrl2: Point, to: Point },
}

impl RecordedSegment {
    fn to(&self) -> Point {
        match *self {
            RecordedSegment::Line { to }
            | RecordedSegment::Quadratic { to, .. }
            | RecordedSegment::Cubic { to, .. } => to,
        }
    }
}

/// Records a sub-path, to add it to another path in reverse order.
#[derive(Default)]
struct SegmentBuffer {
    start: Point,
    segments: Vec<RecordedSegment>,
}

impl SegmentBuffer {
    fn last_point(&self) -> Point {
        self.segments.last().map_or(self.start, RecordedSegment::to)
    }

    /// Adds the segments to `output` in reverse order, starting from the
    /// current position of `output`.
    fn add_reversed_to(&self, output: &mut dyn PathSink) {
        // Each segment, reversed, ends where the previous one starts.
        for (i, segment) in self.segments.iter().enumerate().rev() {
            let to = match i {
                0 => self.start,
                _ => self.segments[i - 1].to(),
            };
            match *segment {
                RecordedSegment::Line { .. } => {
                    output.line_to(to);
                }
                RecordedSegment::Quadratic { ctrl, .. } => {
                    output.quadratic_bezier_to(ctrl, to);
                }
                RecordedSegment::Cubic { ctrl1, ctrl2, .. } => {
                    output.cubic_bezier_to(ctrl2, ctrl1, to);
                }
            }
        }
    }
}

impl PathSink for SegmentBuffer {
    fn begin(&mut self, at: Point) {
        self.start = at;
        self.segments.clear();
    }

    fn end(&mut self, _close: bool) {}

    fn line_to(&mut self, to: Point) {
        self.segments.push(RecordedSegment::Line { to });
    }

    fn quadratic_bezier_to(&mut self, ctrl: Point, to: Point) {
        self.segments.push(RecordedSegment::Quadratic { ctrl, to });
    }

    fn cubic_bezier_to(&mut self, ctrl1: Point, ctrl2: Point, to: Point) {
        self.segments.push(RecordedSegment::Cubic { ctrl1, ctrl2, to });
    }
}

type CapBuilder = fn(
    output: &mut dyn PathSink,
    position: Point,
    tangent: Vector,
    end: Point,
    width: f32,
    sign: f32,
    tolerance: f32,
);

fn butt_cap(
    output: &mut dyn PathSink,
    _position: Point,
    _tangent: Vector,
    end: Point,
    _width: f32,
    _sign: f32,
    _tolerance: f32,
) {
    output.line_to(end);
}

fn square_cap(
    output: &mut dyn PathSink,
    pivot: Point,
    tangent: Vector,
    end: Point,
    width: f32,
    sign: f32,
    _tolerance: f32,
) {
    let tw = tangent * width;
    let n = normal(tw) * sign;
    let mid = pivot + tw;
    let a = mid + n;
    let b = mid - n;

    output.line_to(a);
    output.line_to(b);
    output.line_to(end);
}

fn round_cap_cubic(
    output: &mut dyn PathSink,
    pivot: Point,
    tangent: Vector,
    end: Point,
    width: f32,
    sign: f32,
    _tolerance: f32,
) {
    let normal = normal(tangent) * sign;
    let start = pivot + normal * width;

    // From https://pomax.github.io/bezierinfo/#circles
    let angle = std::f32::consts::PI * 0.5;
    let k = width.abs() * 4.0 / 3.0 * (angle * 0.25).tan();

    let mid = pivot + tangent * width;
    let ctrl1 = start + tangent * k;
    let ctrl2 = mid + normal * k;
    output.cubic_bezier_to(ctrl1, ctrl2, mid);
    let ctrl1 = mid - normal * k;
    let ctrl2 = end + tangent * k;
    output.cubic_bezier_to(ctrl1, ctrl2, end);
}

/// Offsets a path by one or two distances, each one being a side of the
/// offset path.
///
/// The source path is processed once for all sides: short segments are
/// discarded, curves are split and approximated, and joins are classified as
/// inner or outer. The sides can't disagree about any of these decisions.
///
/// Each side is written to its own output. The methods take the outputs in the
/// order of the sides.
struct Offsetter<const N: usize> {
    sides: [Side; N],
    /// End of the last segment of the source path, including the segments that
    /// were discarded for being too short. The next segment starts here, and is
    /// displaced to start at `prev_endpoint` instead (see
    /// `displace_quadratic_bezier` and `displace_cubic_bezier`).
    position: Point,
    /// End of the last segment added to the outputs.
    prev_endpoint: Point,
    first_endpoint: Point,
    prev_tangent: Vector,
    first_tangent: Vector,
    tolerance: f32,
    miter_limit: f32,
    simplify_inner_joins: bool,
    /// Treat open sub-paths that end at their start point as closed.
    close_if_end_at_start: bool,
    is_first_segment: bool,
    /// Line segments shorter than this are discarded. See
    /// `default_min_segment_length`.
    min_segment_length: f32,
    /// Number of segments added to the outputs so far.
    num_steps: u32,
    join: JoinBuilder,
}

impl<const N: usize> Offsetter<N> {
    fn new(
        offsets: [f32; N],
        join: LineJoin,
        miter_limit: f32,
        tolerance: f32,
        simplify_inner_joins: bool,
    ) -> Self {
        let no_segment = Seg::Line(LineSegment {
            from: Point::zero(),
            to: Point::zero(),
        });
        Offsetter {
            sides: offsets.map(|offset| Side {
                offset,
                prev: no_segment,
            }),
            miter_limit: miter_limit.max(1.0),
            tolerance: tolerance.max(0.0001),
            prev_endpoint: Point::zero(),
            position: Point::zero(),
            prev_tangent: Vector::zero(),
            first_endpoint: Point::zero(),
            first_tangent: Vector::zero(),
            is_first_segment: true,
            min_segment_length: tolerance.max(0.0001) * 0.25,
            num_steps: 0,
            close_if_end_at_start: true,
            join: match join {
                LineJoin::Bevel => bevel_join,
                LineJoin::Miter => miter_join,
                LineJoin::MiterClip => miter_clip_join,
                LineJoin::Round => round_join,
            },
            simplify_inner_joins,
        }
    }

    #[inline]
    fn begin(&mut self, at: Point) {
        self.prev_endpoint = at;
        self.position = at;
        self.first_endpoint = at;
        self.is_first_segment = true;
    }

    /// Ends the current sub-path.
    ///
    /// Returns `None` if nothing was added to the outputs, otherwise whether
    /// the sub-path is closed. The sub-paths of the outputs are not ended. If
    /// the sub-path is closed, they stop after the closing join.
    fn end(&mut self, close: bool, outputs: &mut [&mut dyn PathSink; N]) -> Option<bool> {
        if self.is_first_segment {
            self.min_segment_length = self.default_min_segment_length();
            return None;
        }

        let end_at_start = (self.prev_endpoint - self.first_endpoint).square_length()
            <= self.tolerance * self.tolerance;
        let close = close || (self.close_if_end_at_start && end_at_start);

        if close {
            // The closing segment is kept even if it is too short.
            // Discarding it would merge the joins at both of its ends into a single
            // one, which turns the wrong way when their angles add up to more than
            // 180 degrees.
            let min_segment_length = self.min_segment_length;
            self.min_segment_length = min_segment_length.min(self.tolerance * 0.001);
            self.line_to(self.first_endpoint, outputs);
            self.min_segment_length = min_segment_length;

            // Add the join between the last and first segments by stepping into
            // a stand-in for the first segment. It bypasses line_to so that it is
            // never discarded for being too short.
            let n = normal(self.first_tangent);
            let mut first = self.sides.map(|side| {
                let d = n * side.offset;
                Seg::Line(LineSegment {
                    from: self.first_endpoint + d,
                    to: self.first_endpoint + self.first_tangent + d,
                })
            });
            self.step(&mut first, self.first_tangent, false, outputs);
        } else {
            for (side, output) in self.sides.iter().zip(outputs.iter_mut()) {
                add_segment(&side.prev, *output);
            }
        }

        self.min_segment_length = self.default_min_segment_length();

        Some(close)
    }

    fn line_to(&mut self, to: Point, outputs: &mut [&mut dyn PathSink; N]) {
        self.position = to;
        if (to - self.prev_endpoint).square_length()
            < self.min_segment_length * self.min_segment_length
        {
            return;
        }

        let unit_tangent = (to - self.prev_endpoint).normalize();
        let n = normal(unit_tangent);
        let mut segments = self.sides.map(|side| {
            let d = n * side.offset;
            Seg::Line(LineSegment {
                from: self.prev_endpoint + d,
                to: to + d,
            })
        });

        self.step(&mut segments, unit_tangent, self.simplify_inner_joins, outputs);
        self.prev_tangent = unit_tangent;
        self.prev_endpoint = to;
    }

    fn quadratic_bezier_to(&mut self, ctrl: Point, to: Point, outputs: &mut [&mut dyn PathSink; N]) {
        let (displaced_ctrl, displaced_to) = self.displace_quadratic_bezier(ctrl, to);
        let curve = QuadraticBezierSegment {
            from: self.prev_endpoint,
            ctrl: displaced_ctrl,
            to: displaced_to,
        };
        let num_steps = self.num_steps;
        self.add_quadratic_bezier(&curve, outputs);
        if self.num_steps != num_steps {
            // See cubic_bezier_to.
            self.prev_endpoint = curve.to;
        }
        self.position = to;
    }

    fn cubic_bezier_to(&mut self, ctrl1: Point, ctrl2: Point, to: Point, outputs: &mut [&mut dyn PathSink; N]) {
        let (ctrl1, ctrl2, to) = self.displace_cubic_bezier(ctrl1, ctrl2, to);
        let curve = CubicBezierSegment {
            from: self.prev_endpoint,
            ctrl1,
            ctrl2,
            to,
        };
        // The quadratic bézier curves that approximate the cubic bézier curve
        // start on the displaced curve.
        self.position = curve.from;
        let num_steps = self.num_steps;
        self.add_cubic_bezier(&curve, outputs);

        // If the curve added segments to the outputs, it ends exactly at `to`,
        // even where its last part does not: split_range has rounding errors, the
        // last part can stop before a cusp, or be discarded for being too short.
        // This avoids tiny closing segments with arbitrary directions.
        if self.num_steps != num_steps {
            self.prev_endpoint = to;
        }
        self.position = to;
    }

    /// Length below which line segments are discarded, outside of the special
    /// cases that reduce it.
    ///
    /// The following curve is displaced by up to this distance to start where
    /// the output stops (see `displace_cubic_bezier`), on top of the error of the
    /// offset curves, which can reach the tolerance. Half of the tolerance keeps
    /// the sum of both reasonably close to the tolerance.
    fn default_min_segment_length(&self) -> f32 {
        self.tolerance * 0.25
    }

    /// Control point and endpoint of a quadratic bézier curve that starts at
    /// the current position, displaced so that the curve starts at
    /// `prev_endpoint`.
    ///
    /// The control point moves with the start of the curve, weighted by how
    /// close it is to the start along the largest axis of the curve's extent
    /// between its endpoints. This keeps the tangent at the end the control
    /// point is closest to. If the curve ends where it starts, the whole curve
    /// moves, and the next segment absorbs the displacement.
    fn displace_quadratic_bezier(&self, ctrl: Point, to: Point) -> (Point, Point) {
        let from = self.position;
        let delta = self.prev_endpoint - from;
        if delta == Vector::zero() {
            return (ctrl, to);
        }
        if to == from {
            return (ctrl + delta, to + delta);
        }

        let v = to - from;
        let weight = if v.x.abs() >= v.y.abs() {
            (to.x - ctrl.x) / v.x
        } else {
            (to.y - ctrl.y) / v.y
        };

        (ctrl + delta * weight.max(0.0).min(1.0), to)
    }

    /// Control points and endpoint of a cubic bézier curve that starts at the
    /// current position, displaced so that the curve starts at `prev_endpoint`.
    ///
    /// The first control point moves with the start of the curve, so the
    /// tangents at both ends are unchanged and the curve moves by at most the
    /// displacement.
    fn displace_cubic_bezier(&self, ctrl1: Point, ctrl2: Point, to: Point) -> (Point, Point, Point) {
        let delta = self.prev_endpoint - self.position;
        (ctrl1 + delta, ctrl2, to)
    }

    fn add_quadratic_bezier(&mut self, curve: &QuadraticBezierSegment, outputs: &mut [&mut dyn PathSink; N]) {
        match classify_quadratic_bezier(curve, self.tolerance) {
            QuadType::Linear => {
                self.line_to(curve.to, outputs);
                return;
            }
            QuadType::Degenerate(t) => {
                self.line_to(curve.sample(t), outputs);
                self.line_to(curve.to, outputs);
                return;
            }
            QuadType::Curve => {}
        }

        let offsets = self.sides.map(|side| side.offset);
        let mut first = true;
        for_each_offsets(curve, offsets, self.tolerance, &mut |sub_curves| {
            let mut segments = sub_curves.map(Seg::Quadratic);
            if first {
                first = false;
                let start_tangent = (curve.ctrl - curve.from).normalize();
                self.step(&mut segments, start_tangent, self.simplify_inner_joins, outputs);
            } else {
                self.step_without_join(&segments, outputs)
            }
        });
        self.prev_tangent = (curve.to - curve.ctrl).normalize();
        self.prev_endpoint = curve.to;
    }

    fn add_cubic_bezier(&mut self, curve: &CubicBezierSegment, outputs: &mut [&mut dyn PathSink; N]) {
        if cubic_bezier_is_linear(curve, self.tolerance) {
            for t in cubic_bezier_turnarounds(curve) {
                self.line_to(curve.sample(t), outputs);
            }
            self.line_to(curve.to, outputs);
            return;
        }

        // Leave a small gap around the cusps, where the tangent is undefined. The
        // sub-curves on each side are connected with a join.
        let cusps = find_cubic_bezier_cusps(curve, self.tolerance);
        let mut t0 = 0.0;
        let eps = 0.0001;
        for cusp in cusps {
            if cusp - eps > t0 {
                let sub_curve = curve.split_range(t0..(cusp - eps));
                sub_curve.for_each_quadratic_bezier(self.tolerance, &mut |quad| {
                    self.quadratic_bezier_to(quad.ctrl, quad.to, outputs);
                });
            }
            t0 = cusp + eps;
        }

        if t0 < 1.0 {
            let sub_curve = curve.split_range(t0..1.0);
            sub_curve.for_each_quadratic_bezier(self.tolerance, &mut |quad| {
                self.quadratic_bezier_to(quad.ctrl, quad.to, outputs)
            });
        }
    }

    fn step_without_join(&mut self, segments: &[Seg; N], outputs: &mut [&mut dyn PathSink; N]) {
        debug_assert!(!self.is_first_segment);
        self.num_steps += 1;
        for ((side, segment), output) in self.sides.iter_mut().zip(segments).zip(outputs.iter_mut()) {
            add_segment(&side.prev, *output);
            side.prev = *segment;
        }
    }

    fn step(
        &mut self,
        segments: &mut [Seg; N],
        unit_tangent: Vector,
        simplify_inner_joins: bool,
        outputs: &mut [&mut dyn PathSink; N],
    ) {
        self.num_steps += 1;

        if self.is_first_segment {
            self.first_tangent = unit_tangent;
            self.is_first_segment = false;
            for ((side, segment), output) in self.sides.iter_mut().zip(segments).zip(outputs.iter_mut()) {
                output.begin(segment.from());
                side.prev = *segment;
            }
            return;
        }

        // Whether a join is inner or outer only depends on the sign of the
        // offset of each side.
        let t01 = unit_tangent - self.prev_tangent;
        let n01 = normal(unit_tangent) + normal(self.prev_tangent);
        let turn = t01.dot(n01);
        // When the next segment goes back along the previous one, the offset
        // segments end on opposite sides of the stroke on both sides, so both
        // sides get an outer join to wrap around the tip.
        let reversal = self.prev_tangent.dot(unit_tangent) < 0.0
            && self.prev_tangent.cross(unit_tangent).abs() < 0.005;

        for i in 0..N {
            let output = &mut *outputs[i];
            let segment = &mut segments[i];
            let side = &mut self.sides[i];
            let no_join =
                (side.prev.to() - segment.from()).square_length() < self.tolerance * self.tolerance;
            // Inner joins are detected conservatively when the dot product is close to zero.
            let inner_join = !reversal && turn * side.offset.signum() > -0.01;

            if no_join {
                add_segment(&side.prev, output);
            } else if inner_join {
                Self::inner_join(side, segment, simplify_inner_joins, output);
            } else {
                // If the previous segment is a line, the join adds its end.
                if let Seg::Quadratic(curve) = side.prev {
                    output.quadratic_bezier_to(curve.ctrl, curve.to);
                }
                (self.join)(
                    output,
                    self.prev_endpoint,
                    self.prev_tangent,
                    unit_tangent,
                    side.offset,
                    self.miter_limit,
                    self.tolerance,
                    side.prev.is_line(),
                    segment.is_line(),
                );
            }

            side.prev = *segment;
        }
    }

    // Inner joins are expected to be inside the shape so they are simplified
    // into a single line segment, and the folding that happens where the two
    // offset segments intersect is avoided in the simple cases.
    fn inner_join(side: &mut Side, next: &mut Seg, simplify: bool, output: &mut dyn PathSink) {
        // If the two segments are lines, unfold the join.
        let mut simplified = false;
        if simplify {
            if let (Seg::Line(l0), Seg::Line(l1)) = (&mut side.prev, &mut *next) {
                if let Some(intersection) = l0.intersection(l1) {
                    l0.to = intersection;
                    l1.from = intersection;
                    simplified = true;
                }
            }
        }

        add_segment(&side.prev, output);

        if !simplified {
            output.line_to(next.from());
        }
    }
}

fn add_segment(segment: &Seg, output: &mut dyn PathSink) {
    match segment {
        Seg::Line(line) => {
            output.line_to(line.to);
        }
        Seg::Quadratic(curve) => {
            output.quadratic_bezier_to(curve.ctrl, curve.to);
        }
    }
}

type JoinBuilder = fn(
    output: &mut dyn PathSink,
    position: Point,
    start_tangent: Vector,
    end_tangent: Vector,
    width: f32,
    miter_limit: f32,
    tolerance: f32,
    prev_is_line: bool,
    next_is_line: bool,
);

fn bevel_join(
    output: &mut dyn PathSink,
    position: Point,
    start_tangent: Vector,
    end_tangent: Vector,
    width: f32,
    _miter_limit: f32,
    _tolerance: f32,
    prev_is_line: bool,
    _next_is_line: bool,
) {
    if prev_is_line {
        let start = position + normal(start_tangent) * width;
        output.line_to(start);
    }
    let end = position + normal(end_tangent) * width;
    output.line_to(end);
}

fn try_miter_join(
    output: &mut dyn PathSink,
    normal: Vector,
    position: Point,
    end_offset: Vector,
    width: f32,
    miter_limit: f32,
    next_is_line: bool,
) -> bool {
    if miter_limit_is_exceeded(normal, miter_limit) {
        return false;
    }

    output.line_to(position + normal * width);
    if !next_is_line {
        output.line_to(position + end_offset);
    }

    true
}

fn miter_join(
    output: &mut dyn PathSink,
    position: Point,
    start_tangent: Vector,
    end_tangent: Vector,
    width: f32,
    miter_limit: f32,
    _tolerance: f32,
    prev_is_line: bool,
    next_is_line: bool,
) {
    if prev_is_line {
        let start = position + normal(start_tangent) * width;
        output.line_to(start);
    }

    let end_offset = normal(end_tangent) * width;
    let normal = compute_normal(start_tangent, end_tangent);

    if try_miter_join(
        output,
        normal,
        position,
        end_offset,
        width,
        miter_limit,
        next_is_line,
    ) {
        return;
    }

    output.line_to(position + end_offset);
}

fn miter_clip_join(
    output: &mut dyn PathSink,
    position: Point,
    start_tangent: Vector,
    end_tangent: Vector,
    width: f32,
    miter_limit: f32,
    _tolerance: f32,
    prev_is_line: bool,
    next_is_line: bool,
) {
    let start_offset = normal(start_tangent) * width;
    let end_offset = normal(end_tangent) * width;
    let normal = compute_normal(start_tangent, end_tangent);

    if prev_is_line {
        output.line_to(position + start_offset);
    }

    if try_miter_join(
        output,
        normal,
        position,
        end_offset,
        width,
        miter_limit,
        next_is_line,
    ) {
        return;
    }

    // A zero normal means that the segments go in (nearly) opposite directions,
    // in which case the miter points forward, along the bisector.
    let miter_direction = if normal == Vector::zero() {
        start_tangent - end_tangent
    } else {
        normal * width.signum()
    };

    let (v0, v1) = get_clip_intersections(
        start_offset,
        end_offset,
        miter_direction,
        // Half of the miter length limit (miter_limit * stroke_width).
        miter_limit * width.abs(),
    );

    output.line_to(position + v0);
    output.line_to(position + v1);
    if !next_is_line {
        output.line_to(position + end_offset);
    }
}

fn round_join(
    output: &mut dyn PathSink,
    position: Point,
    start_tangent: Vector,
    end_tangent: Vector,
    width: f32,
    _miter_limit: f32,
    _tolerance: f32,
    prev_is_line: bool,
    _next_is_line: bool,
) {
    let sign = start_tangent.cross(end_tangent).signum();
    let start_normal = normal(start_tangent);
    let end_normal = normal(end_tangent);
    let start = position + start_normal * width;
    let end = position + end_normal * width;
    if prev_is_line {
        output.line_to(start);
    }

    let angle = (start_normal * sign)
        .angle_to(end_normal * sign)
        .radians
        .abs();

    // From https://pomax.github.io/bezierinfo/#circles
    let k = width.abs() * 4.0 / 3.0 * (angle * 0.25).tan();

    let ctrl1 = start + start_tangent * k;
    let ctrl2 = end - end_tangent * k;

    output.cubic_bezier_to(ctrl1, ctrl2, end);
}

/// Offsets a curve by up to two distances at once.
///
/// The offset curves are approximated over the same parameter ranges, so
/// that the analysis of the curve is shared: the curve is split at the
/// critical points of every distance, and a range is split further until
/// the offset sub-curves of every distance are within the tolerance. The
/// callback receives the offset sub-curves of each range, in the order of
/// `dists`.
///
/// The sub-curves are contiguous in the parameter of the curve but are not
/// necessarily connected in space. In particular, the curve is split at its
/// cusps, where the tangent reverses and the offset jumps from one side of
/// the cusp to the other; the resulting gap is not filled. Joining
/// consecutive sub-curves is left to the caller, which is what lets the
/// stroker choose a join style there (a round join adds the arc around the
/// cusp).
fn for_each_offsets<F, const N: usize>(
    curve: &QuadraticBezierSegment,
    dists: [f32; N],
    tolerance: f32,
    cb: &mut F,
) where
    F: FnMut(&[QuadraticBezierSegment; N]),
{
    const { assert!(N >= 1 && N <= 2) };

    let tolerance = tolerance.max(0.001);

    let mut splits: SmallVec<[f32; 7]> = SmallVec::new();
    for (i, dist) in dists.iter().enumerate() {
        // The critical points only depend on the magnitude of the distance.
        if dists[..i].iter().any(|d| d.abs() == dist.abs()) {
            continue;
        }
        let (t1, t2) = critical_points(curve, *dist);
        splits.extend(t1);
        splits.extend(t2);
    }
    // A tangent reversal (a cusp) turns by 180 degrees, so turn_splits places
    // a split at it (within rounding). The critical points above do it as
    // well for the cusps of collinear curves, but they may discard a point
    // close to an end of the curve.
    splits.extend(turn_splits(curve));
    splits.sort_by(|a, b| a.partial_cmp(b).unwrap());

    let mut t0 = 0.0;
    for t1 in splits.into_iter().chain(Some(1.0)) {
        if t1 > t0 {
            for_each_offset_inner(curve, t0..t1, dists, tolerance, cb);
            t0 = t1;
        }
    }
}

/// Parameters, in increasing order, at which a cubic bézier curve that lies on
/// a line changes direction.
fn cubic_bezier_turnarounds(curve: &CubicBezierSegment) -> SmallVec<[f32; 3]> {
    let mut turnarounds = SmallVec::new();

    let direction = cubic_bezier_direction(curve);

    // The derivative is a quadratic bézier curve with control points 3 times
    // the control vectors of the curve. If their projections on the line all
    // have the same sign, so does the projection of the derivative, and the
    // curve doesn't change direction. This is the common case, for example
    // with lines written as cubic bézier curves.
    let p0 = (curve.ctrl1 - curve.from).dot(direction);
    let p1 = (curve.ctrl2 - curve.ctrl1).dot(direction);
    let p2 = (curve.to - curve.ctrl2).dot(direction);
    if (p0 >= 0.0 && p1 >= 0.0 && p2 >= 0.0) || (p0 <= 0.0 && p1 <= 0.0 && p2 <= 0.0) {
        return turnarounds;
    }

    // The derivative is 3 (a + 2 b t + c t²). Find where its projection on the
    // line vanishes.
    let a = curve.ctrl1 - curve.from;
    let b = curve.ctrl2.to_vector() - curve.ctrl1.to_vector() * 2.0 + curve.from.to_vector();
    let c = curve.to.to_vector() + (curve.ctrl1 - curve.ctrl2) * 3.0 - curve.from.to_vector();
    let roots = cubic_polynomial_roots(0.0, c.dot(direction), 2.0 * b.dot(direction), a.dot(direction));
    for t in roots {
        if t > 0.0 && t < 1.0 {
            turnarounds.push(t);
        }
    }
    turnarounds.sort_by(|a, b| a.total_cmp(b));

    turnarounds
}

/// Parameters, in increasing order, at which a cubic bézier curve has a cusp,
/// or turns so tightly that it is indistinguishable from one at this tolerance.
fn find_cubic_bezier_cusps(curve: &CubicBezierSegment, tolerance: f32) -> SmallVec<[f32; 3]> {
    let mut cusps = SmallVec::new();

    // F' = 3 (a + 2 b t + c t²) and F'' = 6 (b + c t).
    let a = curve.ctrl1 - curve.from;
    let b = curve.ctrl2.to_vector() - curve.ctrl1.to_vector() * 2.0 + curve.from.to_vector();
    let c = curve.to.to_vector() + (curve.ctrl1 - curve.ctrl2) * 3.0 - curve.from.to_vector();

    // Rule out cusps without solving the cubic polynomial below, which is
    // comparatively expensive. F' is a quadratic bézier curve with control
    // points h0, h1 and h2, and F'' = 2 ((1 - t) (h1 - h0) + t (h2 - h1)). If
    // the control points of F' are all on the positive side of a direction u,
    // so is F', and |F'| >= min(h.u) / |u|. |F''| is at most twice the longest
    // of h1 - h0 and h2 - h1. Together, they bound the radius of curvature at
    // the extrema of the speed from below.
    let h0 = curve.ctrl1 - curve.from;
    let h1 = curve.ctrl2 - curve.ctrl1;
    let h2 = curve.to - curve.ctrl2;
    let u = curve.to - curve.from;
    let min_speed = h0.dot(u).min(h1.dot(u)).min(h2.dot(u));
    if min_speed > 0.0 {
        let max_d2 = (h1 - h0).square_length().max((h2 - h1).square_length()).sqrt() * 6.0;
        // Both sides are multiplied by |u|² and divided by 9.
        if min_speed * min_speed > tolerance * max_d2 * u.square_length() / 9.0 {
            return cusps;
        }
    }

    // The speed |F'| has its extrema where F'.F'' = 0, and cusps are among them.
    // F'.F'' / 18 = c.c t³ + 3 b.c t² + (2 b.b + a.c) t + a.b
    let p3 = c.dot(c);
    let p2 = 3.0 * b.dot(c);
    let p1 = 2.0 * b.dot(b) + a.dot(c);
    let p0 = a.dot(b);
    // When a control point is on an endpoint, the speed vanishes there and the
    // polynomial has a root at that end. Factoring it out leaves a quadratic
    // polynomial, which is cheaper to solve. It is a common case in SVG files.
    let roots = if h0 == Vector::zero() {
        cubic_polynomial_roots(0.0, p3, p2, p1)
    } else if h2 == Vector::zero() {
        cubic_polynomial_roots(0.0, p3, p3 + p2, p3 + p2 + p1)
    } else {
        cubic_polynomial_roots(p3, p2, p1, p0)
    };
    for t in roots {
        if !(t > 0.0 && t < 1.0) {
            continue;
        }

        // F' and F'' are orthogonal at the extrema of the speed, so the radius
        // of curvature there is |F'|² / |F''|.
        let d1 = (a + b * (2.0 * t) + c * (t * t)) * 3.0;
        let d2 = (b + c * t) * 6.0;
        if d1.square_length() <= tolerance * d2.length() {
            cusps.push(t);
        }
    }

    cusps.sort_by(|a, b| a.total_cmp(b));

    cusps
}

fn normal(v: Vector) -> Vector {
    Vector::new(-v.y, v.x)
}

/// Direction of the line that a cubic bézier curve lies on, if it does. The
/// longest vector from the start to another point still gives it when the
/// endpoints are equal.
fn cubic_bezier_direction(curve: &CubicBezierSegment) -> Vector {
    let dirs = [
        curve.ctrl1 - curve.from,
        curve.ctrl2 - curve.from,
        curve.to - curve.from,
    ];

    *dirs.iter()
        .max_by(|a, b| a.square_length().total_cmp(&b.square_length()))
        .unwrap()
}

fn cubic_bezier_is_linear(curve: &CubicBezierSegment, tolerance: f32) -> bool {
    if curve.from != curve.to {
        return curve.is_linear(tolerance);
    }

    // CubicBezierSegment::is_linear measures the distance to the line that goes
    // through the endpoints, which is not defined when they are equal.
    let line = Line {
        point: curve.from,
        vector: cubic_bezier_direction(curve),
    };
    if line.vector == Vector::zero() {
        return true;
    }

    let tolerance2 = tolerance * tolerance;
    line.square_distance_to_point(curve.ctrl1) <= tolerance2
        && line.square_distance_to_point(curve.ctrl2) <= tolerance2
}

/// Maximum angle that the tangent of the curve turns by over each of the
/// ranges passed to for_each_offset_inner.
///
/// for_each_offset_inner places the control point of each offset sub-curve
/// at dist / cos(turn / 2) from the curve, which grows without bound as the
/// turn gets close to 180 degrees. Bounding the turn also bounds the error of
/// the sub-curves that are accepted without meeting the tolerance (see
/// min_step): a quadratic bézier curve approximates a 45 degree arc within
/// 0.3% of its radius.
const MAX_TURN: f32 = std::f32::consts::FRAC_PI_4;

/// Parameters that split the curve into parts that turn by at most MAX_TURN.
fn turn_splits(curve: &QuadraticBezierSegment) -> SmallVec<[f32; 3]> {
    let mut splits = SmallVec::new();

    // The derivative is 2 (p + t q).
    let p = curve.ctrl - curve.from;
    let q = curve.from.to_vector() - curve.ctrl.to_vector() * 2.0 + curve.to.to_vector();
    let p_end = p + q;
    // Less than 180 degrees.
    let turn = p.cross(p_end).atan2(p.dot(p_end));
    let count = (turn.abs() / MAX_TURN).ceil();
    if !(count > 1.0) {
        return splits;
    }

    let p_unit = p.normalize();
    let mut i = 1.0;
    while i < count {
        // Solve cross(p + t q, direction) = 0.
        let angle = turn * i / count;
        let (sin, cos) = angle.sin_cos();
        let direction = p_unit * cos + normal(p_unit) * sin;
        let t = -p.cross(direction) / q.cross(direction);
        if t > 0.0 && t < 1.0 {
            splits.push(t);
        }
        i += 1.0;
    }

    splits
}

fn for_each_offset_inner<F, const N: usize>(
    curve: &QuadraticBezierSegment,
    range: Range<f32>,
    dists: [f32; N],
    tolerance: f32,
    cb: &mut F,
) where
    F: FnMut(&[QuadraticBezierSegment; N]),
{
    debug_assert!(curve.from.is_finite());
    debug_assert!(curve.ctrl.is_finite());
    debug_assert!(curve.to.is_finite());

    // Sub-curves are accepted regardless of the error below this parameter
    // range, or when the range can't be halved within the precision of the
    // parameters, to guarantee termination. This is reached near the cusps
    // of the offset curve, or when the tolerance is too small for the
    // precision of the coordinates.
    let min_step = (range.end - range.start) * 0.05;

    let end = range.end;
    let mut range = range;

    // Tangents are computed from the derivative of the curve rather than the
    // control points of the sub-curves, which lose precision as the
    // sub-curves get small.
    let tangent = |t: f32| curve.derivative(t).normalize();

    // Distance between a point and the offset curve, estimated from the
    // closest point of the curve. It is found with Newton iterations on the
    // derivative of the squared distance, starting at parameter t and
    // staying within t_min..t_max.
    let second_derivative = (curve.from.to_vector() - curve.ctrl.to_vector() * 2.0
        + curve.to.to_vector())
        * 2.0;

    // Unit tangent at an end of the range. The derivative vanishes at the
    // turning point of degenerate curves, where the tangent is only defined
    // as a one-sided limit: just inside the range B'(t + h) is proportional
    // to h B''(t), so the direction is that of B'' towards increasing t and
    // its opposite towards decreasing t (`toward`).
    let boundary_tangent = |t: f32, toward: f32| {
        let d = curve.derivative(t);
        if d.square_length() > 0.0 {
            d.normalize()
        } else {
            let d2 = second_derivative * toward;
            if d2.square_length() > 0.0 {
                d2.normalize()
            } else {
                Vector::zero()
            }
        }
    };
    let offset_point = |t: f32, dist: f32, toward: f32| {
        curve.sample(t) + normal(boundary_tangent(t, toward)) * dist
    };
    let offset_error = |p: Point, dist: f32, mut t: f32, t_min: f32, t_max: f32| {
        for _ in 0..2 {
            let v = curve.sample(t) - p;
            let d1 = curve.derivative(t);
            let g = v.dot(d1);
            let dg = d1.square_length() + v.dot(second_derivative);
            // Not a minimum of the distance, which is the case on the
            // part of the offset curve that goes backwards between its
            // cusps.
            if !(dg > 0.0) {
                break;
            }
            t = (t - g / dg).max(t_min).min(t_max);
        }
        ((p - curve.sample(t)).dot(normal(tangent(t))) - dist).abs()
    };

    let mut v0 = boundary_tangent(range.start, 1.0);
    let mut from = dists.map(|dist| offset_point(range.start, dist, 1.0));

    while range.start < end {
        let sub_curve = curve.split_range(range.clone());

        // Offset the sub-curve
        let v1 = boundary_tangent(range.end, -1.0);
        let n1 = normal(v1);
        let n = normal((v0 + v1).normalize());
        // At least cos(MAX_TURN / 2).
        let inv_len = n.dot(n1);
        if !(inv_len > 0.0) || !from.iter().all(|p| p.is_finite()) {
            // The range spans a cusp of the curve, where the tangent turns
            // by 180 degrees (or the curve is degenerate). The offset is
            // discontinuous there, so no sub-curve is emitted for the range:
            // the caller joins the sub-curves on each side of the cusp.
            return;
        }
        let offset_curves: [QuadraticBezierSegment; N] =
            std::array::from_fn(|i| QuadraticBezierSegment {
                from: from[i],
                ctrl: sub_curve.ctrl + n * (dists[i] / inv_len),
                to: sub_curve.to + n1 * dists[i],
            });

        // Evaluate the error. The sub-curve matches the offset curve's
        // endpoints and tangents, so the error vanishes at both ends and
        // peaks in between: near the middle, or up to about a quarter of the
        // way from one end when the curvature changes a lot over the range.
        // The peak is then up to about 1.5 times the error at the middle.
        // The error is almost always far below the tolerance, so the other
        // samples are only measured when the middle one is not.
        //
        // The error is first bounded without measuring it (see
        // offset_error_bound), which is enough for most ranges.
        let step = range.end - range.start;
        let mut error_bound: f32 = 0.0;
        for dist in dists {
            error_bound = error_bound.max(offset_error_bound(&sub_curve, inv_len, dist));
        }
        let mut err: f32 = 0.0;
        let half = range.start + step * 0.5;
        let can_split = step > min_step && half > range.start && half < range.end;
        if can_split && !(error_bound <= tolerance) {
            for (offset_curve, dist) in offset_curves.iter().zip(dists) {
                let error_at = |s: f32| {
                    let t = range.start + step * s;
                    offset_error(offset_curve.sample(s), dist, t, range.start, range.end)
                };
                let mut e = error_at(0.5);
                if e > tolerance * 0.5 {
                    e = e.max(error_at(0.25)).max(error_at(0.75));
                }
                err = err.max(e);
            }
        }

        if err <= tolerance {
            cb(&offset_curves);
            range = range.end..end;
            from = offset_curves.map(|c| c.to);
            v0 = v1;
        } else {
            range.end = range.start + step * 0.5;
        }
    }
}

/// Upper bound of the distance between the offset sub-curve that
/// for_each_offset_inner builds for `curve` and the exact offset curve.
/// `cos_half_turn` is the cosine of half of the angle θ between the
/// tangents at the ends of the curve, which must be less than 180 degrees.
///
/// With a and b the control vectors of the curve, its derivative is
/// proportional to w(t) = (1 - t) a + t b, and the exact offset curve is
/// O(t) = B(t) + dist N(t) with N(t) the unit normal along w(t). The offset
/// sub-curve is Q(t) = B(t) + dist L(t), with L the quadratic bézier curve
/// with control points N(0), n / cos(θ/2) and N(1), where n is the normal of
/// the bisector of the tangents. L(t) is between 1 and
/// r = (cos(θ/2) + 1 / cos(θ/2)) / 2 away from the origin, and at an angle φ
/// from N(t). So Q(t) is O(t) moved by at most dist (r - 1 + φ² / 2) along
/// N(t) and dist r φ along the tangent of O. Moving along the tangent of a
/// curve by δ moves away from the curve by at most k δ² / 2, with k the
/// curvature of the curve.
///
/// L(t) and N(t) are both positive combinations of the normals at the ends,
/// with ratios between the weights of N(1) and N(0) of u(t) and v(t). The
/// angle of such a combination changes by at most tan(θ/2) / 2 per unit of
/// ln(ratio), so φ is at most tan(θ/2) / 2 |ln(u / v)|. Since
/// u / v = (|a| / |b|) g(t) with g(t) between cos²(θ/2) and 1 / cos²(θ/2),
/// |ln(u / v)| is at most |ln(|b| / |a|)| - 2 ln(cos(θ/2)). Both logarithms
/// are bounded with |ln(x)| <= |x - 1 / x| / 2.
///
/// The curvature of the curve is |a x b| / (2 |w(t)|³), and the curvature of
/// the offset curve is k / (1 + dist k) on the convex side and
/// k / (1 - dist k) on the concave side. On the concave side, the bound is
/// infinite if dist k reaches 1 in the range, where the offset curve can
/// have a cusp.
fn offset_error_bound(
    curve: &QuadraticBezierSegment,
    cos_half_turn: f32,
    dist: f32,
) -> f32 {
    let c = cos_half_turn;
    let a = curve.ctrl - curve.from;
    let b = curve.to - curve.ctrl;
    let a2 = a.square_length();
    let b2 = b.square_length();
    // N is on the left of the curve, which is the concave side if the curve
    // turns left.
    let cross = a.cross(b);
    let concave = (dist > 0.0) == (cross > 0.0);
    let dist = dist.abs();

    let max_radius = (c + 1.0 / c) * 0.5;
    let tan_half_turn = (1.0 - c * c).max(0.0).sqrt() / c;
    let ln_ratio = (b2 - a2).abs() / (2.0 * (a2 * b2).sqrt());
    let ln_cos = (1.0 / c - c) * 0.5;
    let angle = tan_half_turn * 0.5 * (ln_ratio + 2.0 * ln_cos);

    // The curvature is the largest where w(t) is the shortest, which is the
    // closest point to the origin on the segment from a to b.
    let ab = b - a;
    let t = (-a.dot(ab) / ab.square_length()).max(0.0).min(1.0);
    let min_w = (a + ab * t).length();
    let k = cross.abs() / (2.0 * min_w * min_w * min_w);
    let offset_k = if concave {
        if !(dist * k < 1.0) {
            return f32::INFINITY;
        }
        k / (1.0 - dist * k)
    } else {
        k / (1.0 + dist * k)
    };

    let tangential = dist * max_radius * angle;
    dist * (max_radius - 1.0 + angle * angle * 0.5)
        + offset_k * tangential * tangential * 0.5
}

fn critical_points(
    curve: &QuadraticBezierSegment,
    offset: f32,
) -> (Option<f32>, Option<f32>) {
    // See https://blend2d.com/research/precise_offset_curves.pdf
    //
    // The offset curve has a cusp where the radius of curvature of the curve
    // is equal to the offset distance d. With B'(t) = 2At + B and B'' = 2A,
    // the radius of curvature is |B'|³ / |B' x B''| = |B'|³ / (2 |A x B|),
    // so these points are the solutions of |B'(t)|² = cbrt(4 d² (A x B)²):
    //
    // 4 |A|² t² + 4 (A.B) t + |B|² - cbrt(4 d² (A x B)²) = 0
    //
    // Only the solutions on the concave side are cusps of the offset curve.
    // Splitting at the others is harmless.
    let from = curve.from.to_vector();
    let ctrl = curve.ctrl.to_vector();
    let to = curve.to.to_vector();
    let a = from - ctrl * 2.0 + to;
    let b = (ctrl - from) * 2.0;

    let a_dot_b = a.dot(b);
    let a_len2 = a.square_length();
    let a_cross_b = a.cross(b);

    let r = (4.0 * offset * offset * a_cross_b * a_cross_b).cbrt();
    // NaN when there is no solution, in which case both comparisons below fail.
    let sqrt_delta = (a_dot_b * a_dot_b - a_len2 * (b.square_length() - r)).sqrt();

    let t1 = (-a_dot_b - sqrt_delta) / (2.0 * a_len2);
    let t2 = (-a_dot_b + sqrt_delta) / (2.0 * a_len2);

    // Avoid splitting very close to the endpoints.
    let eps = 0.05;

    let t1 = if t1 > eps && t1 < 1.0 - eps {
        Some(t1)
    } else {
        None
    };
    let t2 = if t2 > eps && t2 < 1.0 - eps {
        Some(t2)
    } else {
        None
    };

    (t1, t2)
}

/// Compute a normal vector at a point P such that ```x ---e1----> P ---e2---> x```
///
/// The resulting vector is not normalized. The length is such that extruding the shape
/// would yield parallel segments exactly 1 unit away from their original. (useful
/// for generating strokes and vertex-aa).
/// The normal points towards the positive side of e1.
/// Returns a zero vector if v1 and v2 point in (nearly) opposite directions.
///
/// v1 and v2 are expected to be normalized.
fn compute_normal(v1: Vector, v2: Vector) -> Vector {
    let epsilon = 1e-4;

    let n1 = Vector::new(-v1.y, v1.x);

    let v12 = v1 + v2;

    // !(a < b) instead of a <= b to catch NaN situations.
    if !(v12.square_length() > epsilon) {
        return Vector::new(0.0, 0.0);
    }

    let tangent = v12.normalize();
    let n = Vector::new(-tangent.y, tangent.x);

    let inv_len = n.dot(n1);

    if inv_len.abs() < epsilon {
        return n1;
    }

    n / inv_len
}

fn get_clip_intersections(
    start_offset: Vector,
    end_offset: Vector,
    normal: Vector,
    clip_distance: f32,
) -> (Vector, Vector) {
    // The clip line is the set of points p such that u.dot(p) == clip_distance.
    let u = normal.normalize();

    // Intersect the clip line with the offset edge o + t * tangent(o).
    let intersect = |o: Vector| {
        let d = Vector::new(-o.y, o.x);
        let distance_to_clip = clip_distance - u.dot(o);
        let denom = u.dot(d);
        // |denom| is |o| * sin(angle between the edge and the clip line), so the
        // test is relative to the offset length and does not depend on the scale.
        // A (nearly) parallel edge has no intersection, fall back to the closest
        // point of the clip line.
        if denom.abs() <= 1e-4 * o.length() {
            o + u * distance_to_clip
        } else {
            o + d * (distance_to_clip / denom)
        }
    };

    (intersect(start_offset), intersect(end_offset))
}

// The miter length is the distance between the inner corner and the tip of the
// miter, which are both normal.length() * half_width away from the join point.
// miter_limit = miter_length / stroke_width
// miter_limit = (2.0 * normal.length() * half_width) / (2.0 * half_width)
//
// compute_normal returns a zero vector when the miter length is infinite.
fn miter_limit_is_exceeded(normal: Vector, miter_limit: f32) -> bool {
    normal == Vector::zero() || normal.square_length() > miter_limit * miter_limit
}

enum QuadType {
    Curve,
    Linear,
    /// The curve lies on a line and changes direction at the given parameter.
    Degenerate(f32),
}

fn classify_quadratic_bezier(curve: &QuadraticBezierSegment, tolerance: f32) -> QuadType {
    if !curve.is_linear(tolerance) {
        return QuadType::Curve;
    }

    // The derivative is 2 (p + t q). On a line, it vanishes where the curve
    // changes direction. This is where it is the shortest, which also gives the
    // turning point of curves that are only close to a line.
    let p = curve.ctrl - curve.from;
    let q = curve.from.to_vector() - curve.ctrl.to_vector() * 2.0 + curve.to.to_vector();
    // NaN if q is zero, which means that the curve goes straight from start to end.
    let t = -p.dot(q) / q.square_length();
    if t > 0.0 && t < 1.0 {
        return QuadType::Degenerate(t);
    }

    QuadType::Linear
}

#[derive(Copy, Clone, Debug)]
enum Seg {
    Line(LineSegment),
    Quadratic(QuadraticBezierSegment),
}

impl Seg {
    fn from(&self) -> Point {
        match self {
            Seg::Line(line) => line.from,
            Seg::Quadratic(quad) => quad.from,
        }
    }

    fn to(&self) -> Point {
        match self {
            Seg::Line(line) => line.to,
            Seg::Quadratic(quad) => quad.to,
        }
    }

    fn is_line(&self) -> bool {
        match self {
            Seg::Line { .. } => true,
            Seg::Quadratic { .. } => false,
        }
    }
}

/// One side of the offset path.
#[derive(Copy, Clone)]
struct Side {
    offset: f32,
    /// The last offset segment. It is added to the output once the join that
    /// follows it is known, since an inner join can shorten it.
    prev: Seg,
}

#[cfg(test)]
#[path = "stroke_tests.rs"]
mod tests;
