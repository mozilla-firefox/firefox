/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Interned primitive scene descriptions.
//!
//! These are the per-primitive "scene description" structs that `webrender`
//! interns (the `T` in its `PrimKey<T>` / `Internable` machinery). Their fields
//! are all api-resident, so they live here in `webrender_api` to let
//! content-process interning in the `DisplayListBuilder` hold them; `webrender`
//! re-exports each from its former home and keeps the `Internable` /
//! `InternablePrimitive` impls and per-frame templates (the trait and templates
//! are webrender-internal). Not part of the public API surface.

use crate::serde::{Serialize, Deserialize};
use crate::{
    AlphaMode, AlphaType, BorderRadius, BorderSide, BorderStyle, BoxShadowClipMode, ClipMode,
    ColorDepth, ColorF, ColorRange, ColorU, ExtendMode, FillRule, FontInstanceKey, GlyphOptions, GlyphShadowMode, ImageKey, ImageMask,
    ImageRendering, LineOrientation, LineStyle, NormalBorder, PropertyBinding, RasterSpace, StrokeStyle, YuvColorSpace,
    YuvFormat,
};
use crate::interning::Handle;
use crate::path::Path;
use crate::key_types::{
    BorderRadiusAu, ConicGradientParams, GlyphInstanceAu, GradientStopKey, NinePatchDescriptor,
    NormalBorderAu, PointKey, PolygonKey, PrimKeyCommonData, RadialGradientParams, SizeKey,
    StretchSizeKey, SubRectKey, VectorKey,
};
use crate::units::{AuHelpers, LayoutSideOffsets, LayoutSideOffsetsAu, TileOffset};
use app_units::Au;
use malloc_size_of::{MallocSizeOf, MallocSizeOfOps};

/// Generic interning key for the `PrimKey<T>`-based primitives: the common
/// per-prim key data plus the interned value `T`. (Bespoke keys such as the
/// gradients don't use this.) `new` takes an already-built `PrimKeyCommonData`
/// so the `LayoutPrimitiveInfo -> common` conversion stays behind in
/// `webrender`'s `into_key`.
#[derive(Debug, Clone, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct PrimKey<T: MallocSizeOf> {
    pub common: PrimKeyCommonData,
    pub kind: T,
}

impl<T: MallocSizeOf> PrimKey<T> {
    pub fn new(common: PrimKeyCommonData, kind: T) -> Self {
        PrimKey { common, kind }
    }
}

#[derive(Debug, Clone, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct RectanglePrim {
    pub color: PropertyBinding<ColorU>,
}

pub type RectangleKey = PrimKey<RectanglePrim>;

/// Builder-side interning key for a run of glyphs.
///
/// This is what `DisplayListBuilder::push_text` interns, so it can only hold
/// what the content process can see: the font is an unresolved
/// `FontInstanceKey` rather than a `glyph_rasterizer::FontInstance`, which the
/// scene builder resolves on the other side. Everything else that distinguishes
/// one run's rasterization from another's is here, so two runs sharing a key
/// really can share one interned entry.
///
/// Distinct from `webrender`'s `prim_store::text_run::TextRun`, which is the
/// receiver's resolved view of the same run.
#[derive(Debug, Clone, Eq, PartialEq, Hash, Serialize, Deserialize)]
pub struct TextRunKey {
    /// Primitive flags and anti-aliasing edges, like every other key.
    pub common: PrimKeyCommonData,
    pub font_key: FontInstanceKey,
    pub color: ColorU,
    pub glyph_options: Option<GlyphOptions>,
    /// Pen positions relative to the run's pre-normalization bounds origin,
    /// quantized to app units. Relative so the key is unaffected by where the
    /// run sits, and quantized so sub-app-unit noise cannot split the key.
    pub glyphs: Vec<GlyphInstanceAu>,
    /// Whether this run is a shadow copy, and if so whether it is blurred.
    /// Shadow glyphs sample colour bitmaps as alpha, so a shadow and its
    /// original are not interchangeable even with identical glyphs.
    pub shadow: GlyphShadowMode,
    /// Raster space resolved from the enclosing stacking contexts at push time
    /// (a blurred shadow overrides it to `Local(1.0)`). Part of the key because
    /// it decides how the glyphs get rasterized.
    pub requested_raster_space: RasterSpace,
}

impl MallocSizeOf for TextRunKey {
    fn size_of(&self, ops: &mut MallocSizeOfOps) -> usize {
        // Only the glyph vector is heap allocated; everything else is inline.
        self.glyphs.size_of(ops)
    }
}

#[derive(Debug, Clone, MallocSizeOf, Hash, Eq, PartialEq, Serialize, Deserialize)]
pub struct BoxShadow {
    pub color: ColorU,
    pub blur_radius: Au,
    pub clip_mode: BoxShadowClipMode,
    pub shadow_radius: BorderRadiusAu,
    pub element_radius: BorderRadiusAu,
    /// `box-shadow` offset of the shadow relative to the element, in
    /// local space.
    pub box_offset: VectorKey,
    /// Signed spread radius. Positive for Outset, negative for Inset
    /// (matches the convention in `DisplayListBuilder::push_box_shadow`).
    pub spread_amount: Au,
}

pub type BoxShadowKey = PrimKey<BoxShadow>;

#[derive(Debug, Clone, Eq, PartialEq, MallocSizeOf, Hash, Serialize, Deserialize)]
pub struct Image {
    pub key: ImageKey,
    pub stretch_size: StretchSizeKey,
    pub tile_spacing: SizeKey,
    pub color: ColorU,
    pub image_rendering: ImageRendering,
    pub alpha_type: AlphaType,
    /// The visible part of the image, derived at scene build from the item's
    /// bounds and clip rect. Restricts sampling so that filtering cannot pull in
    /// texels outside it, which for a CSS sprite sheet is the neighbouring cell.
    pub sub_rect: Option<SubRectKey>,
}

/// Named to stay clear of `crate::ImageKey`, the resource key that is one of
/// the fields.
pub type ImagePrimKey = PrimKey<Image>;

#[derive(Debug, Clone, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct YuvImage {
    pub color_depth: ColorDepth,
    pub yuv_key: [ImageKey; 3],
    pub format: YuvFormat,
    pub color_space: YuvColorSpace,
    pub color_range: ColorRange,
    pub image_rendering: ImageRendering,
}

pub type YuvImagePrimKey = PrimKey<YuvImage>;

#[derive(Clone, Debug, Hash, MallocSizeOf, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineDecoration {
    pub style: LineStyle,
    pub orientation: LineOrientation,
    pub wavy_line_thickness: Au,
    pub color: ColorU,
}

pub type LineDecorationKey = PrimKey<LineDecoration>;

#[derive(Debug, Clone, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct NormalBorderPrim {
    pub border: NormalBorderAu,
    pub widths: LayoutSideOffsetsAu,
}

pub type NormalBorderKey = PrimKey<NormalBorderPrim>;

/// Interned representation of an image-source nine-patch border. The interned
/// key stores the image request's parts directly (rather than a webrender
/// `ImageRequest`) so the value is api-resident; the frame-time
/// `ImageBorderData` template rebuilds the `ImageRequest`.
#[derive(Debug, Clone, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct ImageBorder {
    pub key: ImageKey,
    pub rendering: ImageRendering,
    pub tile: Option<TileOffset>,
    pub nine_patch: NinePatchDescriptor,
}

pub type ImageBorderKey = PrimKey<ImageBorder>;

#[derive(Debug, Clone, Eq, PartialEq, MallocSizeOf, Hash, Serialize, Deserialize)]
pub struct BackdropCapture {
}

#[derive(Debug, Clone, Eq, PartialEq, MallocSizeOf, Hash, Serialize, Deserialize)]
pub struct BackdropRender {
}

#[derive(Clone, Debug, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct LinearGradient {
    pub extend_mode: ExtendMode,
    pub alpha_mode: AlphaMode,
    pub start_point: VectorKey,
    pub end_point: VectorKey,
    /// Per-axis tile size encoded as a fraction of the prim's size. See the
    /// matching `stretch_ratio` field on `LinearGradientKey`.
    pub stretch_ratio: SizeKey,
    pub tile_spacing: SizeKey,
    pub stops: Vec<GradientStopKey>,
    pub reverse_stops: bool,
    pub nine_patch: Option<Box<NinePatchDescriptor>>,
}

#[derive(Clone, Debug, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct RadialGradient {
    pub extend_mode: ExtendMode,
    pub alpha_mode: AlphaMode,
    pub center: VectorKey,
    pub params: RadialGradientParams,
    /// Per-axis tile size encoded as a fraction of the prim's size. See the
    /// matching `stretch_ratio` field on `RadialGradientKey`.
    pub stretch_ratio: SizeKey,
    pub stops: Vec<GradientStopKey>,
    pub tile_spacing: SizeKey,
    pub nine_patch: Option<Box<NinePatchDescriptor>>,
}

#[derive(Clone, Debug, Eq, MallocSizeOf, PartialEq, Hash, Serialize, Deserialize)]
pub struct ConicGradient {
    pub extend_mode: ExtendMode,
    pub alpha_mode: AlphaMode,
    pub center: VectorKey,
    pub params: ConicGradientParams,
    /// Per-axis tile size encoded as a fraction of the prim's size. See the
    /// matching `stretch_ratio` field on `ConicGradientKey`.
    pub stretch_ratio: SizeKey,
    pub stops: Vec<GradientStopKey>,
    pub tile_spacing: SizeKey,
    pub nine_patch: Option<Box<NinePatchDescriptor>>,
}

// Interning keys for the gradient primitives. Unlike the `PrimKey<T>`-based
// prims, gradients use bespoke key structs. The constructors take an
// already-built `PrimKeyCommonData` so the `LayoutPrimitiveInfo -> common`
// conversion can stay behind in `webrender`'s `into_key`. The matching
// `*Template` structs and `Internable` impls also stay in `webrender`.

#[derive(Debug, Clone, Eq, PartialEq, Hash, MallocSizeOf, Serialize, Deserialize)]
pub struct LinearGradientKey {
    pub common: PrimKeyCommonData,
    pub extend_mode: ExtendMode,
    pub alpha_mode: AlphaMode,
    pub start_point: VectorKey,
    pub end_point: VectorKey,
    /// Per-axis tile size encoded as a fraction of `common.prim_size`. The
    /// runtime `stretch_size` is `stretch_ratio * common.prim_size`.
    pub stretch_ratio: SizeKey,
    pub tile_spacing: SizeKey,
    pub stops: Vec<GradientStopKey>,
    pub reverse_stops: bool,
    pub nine_patch: Option<Box<NinePatchDescriptor>>,
}

impl LinearGradientKey {
    pub fn new(common: PrimKeyCommonData, linear_grad: LinearGradient) -> Self {
        LinearGradientKey {
            common,
            extend_mode: linear_grad.extend_mode,
            alpha_mode: linear_grad.alpha_mode,
            start_point: linear_grad.start_point,
            end_point: linear_grad.end_point,
            stretch_ratio: linear_grad.stretch_ratio,
            tile_spacing: linear_grad.tile_spacing,
            stops: linear_grad.stops,
            reverse_stops: linear_grad.reverse_stops,
            nine_patch: linear_grad.nine_patch,
        }
    }
}

#[derive(Debug, Clone, Eq, PartialEq, Hash, MallocSizeOf, Serialize, Deserialize)]
pub struct RadialGradientKey {
    pub common: PrimKeyCommonData,
    pub extend_mode: ExtendMode,
    pub alpha_mode: AlphaMode,
    pub center: VectorKey,
    pub params: RadialGradientParams,
    /// Per-axis tile size encoded as a fraction of `common.prim_size`. The
    /// runtime `stretch_size` is `stretch_ratio * common.prim_size`.
    pub stretch_ratio: SizeKey,
    pub stops: Vec<GradientStopKey>,
    pub tile_spacing: SizeKey,
    pub nine_patch: Option<Box<NinePatchDescriptor>>,
}

impl RadialGradientKey {
    pub fn new(common: PrimKeyCommonData, radial_grad: RadialGradient) -> Self {
        RadialGradientKey {
            common,
            extend_mode: radial_grad.extend_mode,
            alpha_mode: radial_grad.alpha_mode,
            center: radial_grad.center,
            params: radial_grad.params,
            stretch_ratio: radial_grad.stretch_ratio,
            stops: radial_grad.stops,
            tile_spacing: radial_grad.tile_spacing,
            nine_patch: radial_grad.nine_patch,
        }
    }
}

#[derive(Debug, Clone, Eq, PartialEq, Hash, MallocSizeOf, Serialize, Deserialize)]
pub struct ConicGradientKey {
    pub common: PrimKeyCommonData,
    pub extend_mode: ExtendMode,
    pub alpha_mode: AlphaMode,
    pub center: VectorKey,
    pub params: ConicGradientParams,
    /// Per-axis tile size encoded as a fraction of `common.prim_size`. The
    /// runtime `stretch_size` is `stretch_ratio * common.prim_size`.
    pub stretch_ratio: SizeKey,
    pub stops: Vec<GradientStopKey>,
    pub tile_spacing: SizeKey,
    pub nine_patch: Option<Box<NinePatchDescriptor>>,
}

impl ConicGradientKey {
    pub fn new(common: PrimKeyCommonData, conic_grad: ConicGradient) -> Self {
        ConicGradientKey {
            common,
            extend_mode: conic_grad.extend_mode,
            alpha_mode: conic_grad.alpha_mode,
            center: conic_grad.center,
            params: conic_grad.params,
            stretch_ratio: conic_grad.stretch_ratio,
            stops: conic_grad.stops,
            tile_spacing: conic_grad.tile_spacing,
            nine_patch: conic_grad.nine_patch,
        }
    }
}

/// The shape of a clip, without its rect: the rect and the spatial node are
/// per instance and stay on the clip tree node, so most rectangle clips on a
/// page share one entry. For rounded-rect clips the stored radii are
/// unclamped; each consumer clamps against the instance clip rect as needed.
#[derive(Debug, Copy, Clone, Eq, PartialEq, Hash, MallocSizeOf, Serialize, Deserialize)]
pub enum ClipItemKeyKind {
    Rectangle(ClipMode),
    RoundedRectangle(BorderRadiusAu, LayoutSideOffsetsAu, ClipMode),
    /// The polygon handle is into the same builder's polygon interner, so it
    /// shares the clip's namespace on the receiver.
    ImageMask(ImageKey, Option<Handle<PolygonKey>>),
    /// The path handle is into the same builder's path interner, so it shares
    /// the clip's namespace on the receiver. A handle names one entry for the
    /// life of the builder, so a recycled path slot gives a different key.
    ///
    /// The point is the origin that the path's coordinates are relative to.
    /// It is separate from the clip's rect, so that a path can be shared by
    /// clips with different rects, such as the fill and the stroke of a shape.
    /// Clip rects are snapped to the device pixel grid, but the path stays at
    /// its unsnapped position.
    Path(Handle<Path>, FillRule, PointKey),
    /// The interior of the outline of a stroked path. The path handle and the
    /// point are the same as for `Path`.
    Stroke(Handle<Path>, StrokeStyle, PointKey),
    Border(BorderClipKey),
}

#[derive(Debug, Copy, Clone, Eq, PartialEq, Hash, MallocSizeOf, Serialize, Deserialize)]
pub struct BorderClipKey {
    pub styles: [BorderStyle; 4],
    pub radius: BorderRadiusAu,
    pub widths: LayoutSideOffsetsAu,
    pub inset: LayoutSideOffsetsAu,
}

impl BorderClipKey {
    pub fn new(border: &NormalBorder, widths: LayoutSideOffsets) -> Self {
        Self {
            styles: [border.top.style, border.right.style, border.bottom.style, border.left.style],
            radius: border.radius.into(),
            widths: widths.to_au(),
            inset: border.inset.to_au(),
        }
    }

    pub fn border(self) -> NormalBorder {
        let side = |style| BorderSide { color: ColorF::WHITE, style };
        let mut border = NormalBorder {
            top: side(self.styles[0]), right: side(self.styles[1]),
            bottom: side(self.styles[2]), left: side(self.styles[3]),
            radius: self.radius.into(),
            inset: LayoutSideOffsets::from_au(self.inset),
            do_aa: true,
        };
        border.normalize(&LayoutSideOffsets::from_au(self.widths));
        border
    }
}

impl ClipItemKeyKind {
    pub fn rectangle(mode: ClipMode) -> Self {
        ClipItemKeyKind::Rectangle(mode)
    }

    /// Zero radii are a plain rectangle, folded here so both render the same
    /// and intern to one entry.
    pub fn rounded_rect(radii: BorderRadius, inset: LayoutSideOffsets, mode: ClipMode) -> Self {
        if radii.is_zero() {
            ClipItemKeyKind::rectangle(mode)
        } else {
            ClipItemKeyKind::RoundedRectangle(radii.into(), inset.to_au(), mode)
        }
    }

    pub fn image_mask(image_mask: &ImageMask, polygon: Option<Handle<PolygonKey>>) -> Self {
        ClipItemKeyKind::ImageMask(image_mask.image, polygon)
    }
}

#[derive(Debug, Copy, Clone, Eq, PartialEq, Hash, MallocSizeOf, Serialize, Deserialize)]
pub struct ClipItemKey {
    pub kind: ClipItemKeyKind,
}
