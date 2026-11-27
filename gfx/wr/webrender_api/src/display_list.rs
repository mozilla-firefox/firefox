/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use euclid::SideOffsets2D;
use peek_poke::{ensure_red_zone, peek_from_slice, poke_extend_vec, strip_red_zone};
use peek_poke::{poke_inplace_slice, poke_into_vec, Poke};
#[cfg(feature = "deserialize")]
use serde::de::Deserializer;
#[cfg(feature = "serialize")]
use serde::ser::Serializer;
use serde::{Deserialize, Serialize};
use std::io::Write;
use std::marker::PhantomData;
use std::ops::Range;
use std::mem;
use std::collections::HashMap;
use crate::FastHashMap;
use malloc_size_of::{MallocSizeOf, MallocSizeOfOps};
// local imports
use crate::display_item as di;
use crate::{APZScrollGeneration, HasScrollLinkedEffect, PipelineId, PropertyBinding};
use crate::gradient_builder::GradientBuilder;
use crate::color::{ColorF, ColorU};
use crate::font::{FontInstanceKey, GlyphInstance, GlyphOptions};
use crate::image::{ColorDepth, ImageKey};
use crate::interned_prims::{
    BorderClipKey, BoxShadow, BoxShadowKey, ClipItemKey, ClipItemKeyKind, ConicGradientKey, Image,
    ImageBorder, ImageBorderKey, ImagePrimKey, LineDecoration, LineDecorationKey, LinearGradientKey,
    NormalBorderKey, NormalBorderPrim, RadialGradientKey, RectangleKey, RectanglePrim, TextRunKey,
    YuvImage, YuvImagePrimKey,
};
use crate::interning::{self, DlDelta};
use crate::path::Path;
use crate::key_types::{
    EdgeMask, GlyphInstanceAu, GradientStopKey, NinePatchDescriptor, PointKey, PolygonKey,
    PrimKeyCommonData, StretchSizeKey, SubRectKey, VectorKey,
};
use crate::prim_geometry::{
    apply_gradient_local_clip, conic_gradient_prim, image_stretch_size, linear_gradient_prim,
    optimize_linear_gradient, optimize_radial_gradient, radial_gradient_prim,
    resolve_tile_size, simplify_repeated_primitive,
};
use crate::units::*;


// We don't want to push a long text-run. If a text-run is too long, split it into several parts.
// This needs to be set to (renderer::MAX_VERTEX_TEXTURE_WIDTH - VECS_PER_TEXT_RUN) * 2
pub const MAX_TEXT_RUN_LENGTH: usize = 2040;

/// Whether an item of this colour draws anything. Tested on the quantized
/// colour, which is what the scene builder's primitive data holds, so this
/// is the same predicate it applies.
fn color_is_visible(color: ColorF) -> bool {
    ColorU::from(color).a > 0
}

/// A rectangle with an animated colour is taken to be visible, since the
/// binding resolves at frame time.
fn rect_is_visible(color: &PropertyBinding<ColorF>) -> bool {
    match *color {
        PropertyBinding::Value(color) => color_is_visible(color),
        PropertyBinding::Binding(..) => true,
    }
}

/// The common properties of a shadow copy: clip rect translated by the shadow
/// offset, clip chain dropped. See `DisplayListBuilder::shadow_copy_of_item`.
fn shadow_copy_common(mut common: di::CommonItemProperties, offset: LayoutVector2D) -> di::CommonItemProperties {
    common.clip_rect = common.clip_rect.translate(offset);
    common.clip_chain_id = di::ClipChainId::INVALID;
    common
}

// See ROOT_REFERENCE_FRAME_SPATIAL_ID and ROOT_SCROLL_NODE_SPATIAL_ID
// TODO(mrobinson): It would be a good idea to eliminate the root scroll frame which is only
// used by Servo.
const FIRST_SPATIAL_NODE_INDEX: usize = 2;

// See ROOT_SCROLL_NODE_SPATIAL_ID
const FIRST_CLIP_NODE_INDEX: usize = 1;

#[derive(Debug, Copy, Clone, PartialEq)]
enum BuildState {
    Idle,
    Build,
}

#[repr(C)]
#[derive(Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
pub struct ItemRange<'a, T> {
    bytes: &'a [u8],
    _boo: PhantomData<T>,
}

impl<'a, T> Copy for ItemRange<'a, T> {}
impl<'a, T> Clone for ItemRange<'a, T> {
    fn clone(&self) -> Self {
        *self
    }
}

impl<'a, T> Default for ItemRange<'a, T> {
    fn default() -> Self {
        ItemRange {
            bytes: Default::default(),
            _boo: PhantomData,
        }
    }
}

impl<'a, T> ItemRange<'a, T> {
    pub fn new(bytes: &'a [u8]) -> Self {
        Self {
            bytes,
            _boo: PhantomData
        }
    }

    pub fn is_empty(&self) -> bool {
        // Nothing more than space for a length (0).
        self.bytes.len() <= mem::size_of::<usize>()
    }

    pub fn bytes(&self) -> &[u8] {
        self.bytes
    }
}

impl<'a, T: Default> ItemRange<'a, T> {
    pub fn iter(&self) -> AuxIter<'a, T> {
        AuxIter::new(T::default(), self.bytes)
    }
}

impl<'a, T> IntoIterator for ItemRange<'a, T>
where
    T: Copy + Default + peek_poke::Peek,
{
    type Item = T;
    type IntoIter = AuxIter<'a, T>;
    fn into_iter(self) -> Self::IntoIter {
        self.iter()
    }
}

#[derive(Copy, Clone)]
pub struct TempFilterData<'a> {
    pub func_types: ItemRange<'a, di::ComponentTransferFuncType>,
    pub r_values: ItemRange<'a, f32>,
    pub g_values: ItemRange<'a, f32>,
    pub b_values: ItemRange<'a, f32>,
    pub a_values: ItemRange<'a, f32>,
}

#[derive(Default, Clone)]
pub struct DisplayListPayload {
    /// Serde encoded bytes. Mostly DisplayItems, but some mixed in slices.
    pub items_data: Vec<u8>,

    /// Serde encoded SpatialTreeItem structs
    pub spatial_tree: Vec<u8>,

    /// The build's interner delta, encoded only when the list has to cross a
    /// process boundary. Empty in process, where `BuiltDisplayList::delta`
    /// carries it directly; see `BuiltDisplayList::into_data`.
    pub interner_delta: Vec<u8>,
}

impl DisplayListPayload {
    fn default() -> Self {
        DisplayListPayload {
            items_data: Vec::new(),
            spatial_tree: Vec::new(),
            interner_delta: Vec::new(),
        }
    }

    fn new(capacity: DisplayListCapacity) -> Self {
        let mut payload = Self::default();

        // We can safely ignore the preallocations failing, since we aren't
        // certain about how much memory we need, and this gives a chance for
        // the memory pressure events to run.
        if payload.items_data.try_reserve(capacity.items_size).is_err() {
            return Self::default();
        }
        if payload.spatial_tree.try_reserve(capacity.spatial_tree_size).is_err() {
            return Self::default();
        }
        payload
    }

    fn clear(&mut self) {
        self.items_data.clear();
        self.spatial_tree.clear();
    }

    fn size_in_bytes(&self) -> usize {
        self.items_data.len() +
        self.spatial_tree.len() +
        self.interner_delta.len()
    }

    #[cfg(feature = "serialize")]
    fn create_debug_spatial_tree_items(&self) -> Vec<di::SpatialTreeItem> {
        let mut items = Vec::new();

        iter_spatial_tree(&self.spatial_tree, |item| {
            items.push(*item);
        });

        items
    }
}

impl MallocSizeOf for DisplayListPayload {
    fn size_of(&self, ops: &mut MallocSizeOfOps) -> usize {
        self.items_data.size_of(ops) +
        self.spatial_tree.size_of(ops) +
        self.interner_delta.size_of(ops)
    }
}

/// A display list.
#[derive(Default, Clone)]
pub struct BuiltDisplayList {
    payload: DisplayListPayload,
    descriptor: BuiltDisplayListDescriptor,
    /// What this build did to the builder's interners. The receiver has to
    /// apply it to its stores before it can resolve any handle in `payload`,
    /// including ones minted by earlier builds that this list still references.
    delta: DlDelta,
}

impl MallocSizeOf for BuiltDisplayList {
    fn size_of(&self, ops: &mut MallocSizeOfOps) -> usize {
        self.payload.size_of(ops)
    }
}

#[repr(C)]
#[derive(Copy, Clone, Default, Deserialize, Serialize)]
pub enum GeckoDisplayListType {
    #[default]
    None,
    Partial(f64),
    Full(f64),
}

/// Describes the memory layout of a display list.
///
/// A display list consists of some number of display list items, followed by a number of display
/// items.
#[repr(C)]
#[derive(Copy, Clone, Default, Deserialize, Serialize)]
pub struct BuiltDisplayListDescriptor {
    /// Gecko specific information about the display list.
    gecko_display_list_type: GeckoDisplayListType,
    /// The first IPC time stamp: before any work has been done
    builder_start_time: u64,
    /// The second IPC time stamp: after serialization
    builder_finish_time: u64,
    /// The third IPC time stamp: just before sending
    send_start_time: u64,
    /// The amount of clipping nodes created while building this display list.
    total_clip_nodes: usize,
    /// The amount of spatial nodes created while building this display list.
    total_spatial_nodes: usize,
    /// Coordinates in this display list that were not whole app units on the grid
    /// the builder was given. Normalization by the accumulated external scroll
    /// offset is exact only for coordinates on that grid, so a non-zero value here
    /// means some of this list's positions will drift with the scroll offset.
    /// Reported as a profiler counter rather than asserted, since it is a producer
    /// bug rather than a WebRender one. See bug 2059570.
    pub off_grid_coords: u32,
}


/// A debug (human-readable) representation of a built display list that
/// can be used for capture and replay.
#[cfg(any(feature = "serialize", feature = "deserialize"))]
#[cfg_attr(feature = "serialize", derive(Serialize))]
#[cfg_attr(feature = "deserialize", derive(Deserialize))]
struct DisplayListCapture {
    display_items: Vec<di::DebugDisplayItem>,
    spatial_tree_items: Vec<di::SpatialTreeItem>,
    descriptor: BuiltDisplayListDescriptor,
}

#[cfg(feature = "serialize")]
impl Serialize for BuiltDisplayList {
    fn serialize<S: Serializer>(
        &self,
        serializer: S
    ) -> Result<S::Ok, S::Error> {
        let display_items = BuiltDisplayList::create_debug_display_items(self.iter());
        let spatial_tree_items = self.payload.create_debug_spatial_tree_items();

        let dl = DisplayListCapture {
            display_items,
            spatial_tree_items,
            descriptor: self.descriptor,
        };

        dl.serialize(serializer)
    }
}

#[cfg(feature = "deserialize")]
impl<'de> Deserialize<'de> for BuiltDisplayList {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        use crate::display_item::DisplayItem as Real;
        use crate::display_item::DebugDisplayItem as Debug;

        let capture = DisplayListCapture::deserialize(deserializer)?;

        let mut spatial_tree = Vec::new();
        for item in capture.spatial_tree_items {
            poke_into_vec(&item, &mut spatial_tree);
        }
        ensure_red_zone::<di::SpatialTreeItem>(&mut spatial_tree);

        let mut items_data = Vec::new();
        let mut temp = Vec::new();
        for complete in capture.display_items {
            let item = match complete {
                Debug::ClipChain(v, clip_chain_ids) => {
                    DisplayListBuilder::push_iter_impl(&mut temp, clip_chain_ids);
                    Real::ClipChain(v)
                }
                Debug::Text(v) => Real::Text(v),
                Debug::Iframe(v) => {
                    Real::Iframe(v)
                }
                Debug::SetFilterOps(filters) => {
                    DisplayListBuilder::push_iter_impl(&mut temp, filters);
                    Real::SetFilterOps
                },
                Debug::SetFilterData(filter_data) => {
                    let func_types: Vec<di::ComponentTransferFuncType> =
                        [filter_data.func_r_type,
                         filter_data.func_g_type,
                         filter_data.func_b_type,
                         filter_data.func_a_type].to_vec();
                    DisplayListBuilder::push_iter_impl(&mut temp, func_types);
                    DisplayListBuilder::push_iter_impl(&mut temp, filter_data.r_values);
                    DisplayListBuilder::push_iter_impl(&mut temp, filter_data.g_values);
                    DisplayListBuilder::push_iter_impl(&mut temp, filter_data.b_values);
                    DisplayListBuilder::push_iter_impl(&mut temp, filter_data.a_values);
                    Real::SetFilterData
                },
                Debug::RectClip(v) => Real::RectClip(v),
                Debug::RoundedRectClip(v) => Real::RoundedRectClip(v),
                Debug::BorderClip(v) => Real::BorderClip(v),
                Debug::ImageMaskClip(v) => Real::ImageMaskClip(v),
                Debug::PathClip(v) => Real::PathClip(v),
                Debug::Rectangle(v) => Real::Rectangle(v),
                Debug::HitTest(v) => Real::HitTest(v),
                Debug::Line(v) => Real::Line(v),
                Debug::Image(v) => Real::Image(v),
                Debug::YuvImage(v) => Real::YuvImage(v),
                Debug::Border(v) => Real::Border(v),
                Debug::BoxShadow(v) => Real::BoxShadow(v),
                Debug::Gradient(v) => Real::Gradient(v),
                Debug::RadialGradient(v) => Real::RadialGradient(v),
                Debug::ConicGradient(v) => Real::ConicGradient(v),
                Debug::PushStackingContext(v) => Real::PushStackingContext(v),
                Debug::BackdropFilter(v) => Real::BackdropFilter(v),

                Debug::PopStackingContext => Real::PopStackingContext,
                Debug::DebugMarker(val) => Real::DebugMarker(val),
            };
            poke_into_vec(&item, &mut items_data);
            // the aux data is serialized after the item, hence the temporary
            items_data.extend(temp.drain(..));
        }

        // Add `DisplayItem::max_size` zone of zeroes to the end of display list
        // so there is at least this amount available in the display list during
        // serialization.
        ensure_red_zone::<di::DisplayItem>(&mut items_data);

        Ok(BuiltDisplayList {
            descriptor: capture.descriptor,
            payload: DisplayListPayload {
                items_data,
                spatial_tree,
                interner_delta: Vec::new(),
            },
            // A capture records one build's delta, but the list can reference
            // handles interned by earlier builds, so replaying needs the store
            // contents rather than a delta. Empty until captures carry the
            // stores.
            delta: DlDelta::default(),
        })
    }
}

/// Diagnostic information about the display list being iterated, included in
/// the panic message if the serialized items turn out to be malformed.
#[derive(Copy, Clone, Debug, Default)]
pub struct DlParseContext {
    pub pipeline_id: Option<PipelineId>,
    /// Whether this display list was already walked by a completed scene build.
    pub built_before: bool,
}

pub struct BuiltDisplayListIter<'a> {
    data: &'a [u8],
    /// Address and length of the whole serialized item buffer, so that a parse
    /// failure can report its offset.
    data_start: usize,
    data_len: usize,
    parse_context: DlParseContext,
    cur_item: di::DisplayItem,
    cur_filters: ItemRange<'a, di::FilterOp>,
    cur_filter_data: Vec<TempFilterData<'a>>,
    cur_clip_chain_items: ItemRange<'a, di::ClipId>,
    peeking: Peek,
    /// Should just be initialized but never populated in release builds
    debug_stats: DebugStats,
}

/// Internal info used for more detailed analysis of serialized display lists
#[allow(dead_code)]
struct DebugStats {
    /// Last address in the buffer we pointed to, for computing serialized sizes
    last_addr: usize,
    stats: HashMap<&'static str, ItemStats>,
}

impl DebugStats {
    #[cfg(feature = "display_list_stats")]
    fn _update_entry(&mut self, name: &'static str, item_count: usize, byte_count: usize) {
        let entry = self.stats.entry(name).or_default();
        entry.total_count += item_count;
        entry.num_bytes += byte_count;
    }

    /// Computes the number of bytes we've processed since we last called
    /// this method, so we can compute the serialized size of a display item.
    #[cfg(feature = "display_list_stats")]
    fn debug_num_bytes(&mut self, data: &[u8]) -> usize {
        let old_addr = self.last_addr;
        let new_addr = data.as_ptr() as usize;
        let delta = new_addr - old_addr;
        self.last_addr = new_addr;

        delta
    }

    /// Logs stats for the last deserialized display item
    #[cfg(feature = "display_list_stats")]
    fn log_item(&mut self, data: &[u8], item: &di::DisplayItem) {
        let num_bytes = self.debug_num_bytes(data);
        self._update_entry(item.debug_name(), 1, num_bytes);
    }

    /// Logs the stats for the given serialized slice
    #[cfg(feature = "display_list_stats")]
    fn log_slice<T: Copy + Default + peek_poke::Peek>(
        &mut self,
        slice_name: &'static str,
        range: &ItemRange<T>,
    ) {
        // Run this so log_item_stats is accurate, but ignore its result
        // because log_slice_stats may be called after multiple slices have been
        // processed, and the `range` has everything we need.
        self.last_addr = range.bytes.as_ptr() as usize + range.bytes.len();

        self._update_entry(slice_name, range.iter().len(), range.bytes.len());
    }

    #[cfg(not(feature = "display_list_stats"))]
    fn log_slice<T>(&mut self, _slice_name: &str, _range: &ItemRange<T>) {
        /* no-op */
    }
}

/// Stats for an individual item
#[derive(Copy, Clone, Debug, Default)]
pub struct ItemStats {
    /// How many instances of this kind of item we deserialized
    pub total_count: usize,
    /// How many bytes we processed for this kind of item
    pub num_bytes: usize,
}

pub struct DisplayItemRef<'a: 'b, 'b> {
    iter: &'b BuiltDisplayListIter<'a>,
}

// Some of these might just become ItemRanges
impl<'a, 'b> DisplayItemRef<'a, 'b> {
    // Creates a new iterator where this element's iterator is, to hack around borrowck.
    pub fn sub_iter(&self) -> BuiltDisplayListIter<'a> {
        self.iter.sub_iter()
    }

    pub fn item(&self) -> &di::DisplayItem {
       self.iter.current_item()
    }

    pub fn clip_chain_items(&self) -> ItemRange<di::ClipId> {
        self.iter.cur_clip_chain_items
    }

    pub fn filters(&self) -> ItemRange<di::FilterOp> {
        self.iter.cur_filters
    }

    pub fn filter_datas(&self) -> &Vec<TempFilterData> {
        &self.iter.cur_filter_data
    }
}

#[derive(PartialEq)]
enum Peek {
    StartPeeking,
    IsPeeking,
    NotPeeking,
}

#[derive(Clone)]
pub struct AuxIter<'a, T> {
    item: T,
    data: &'a [u8],
    size: usize,
//    _boo: PhantomData<T>,
}

impl BuiltDisplayList {
    /// Reconstruct a list from the buffers it was sent as. The inverse of
    /// `into_data`, and the only path that decodes the interner delta.
    pub fn from_data(
        payload: DisplayListPayload,
        descriptor: BuiltDisplayListDescriptor,
    ) -> Self {
        let delta = if payload.interner_delta.is_empty() {
            DlDelta::default()
        } else {
            bincode::deserialize(&payload.interner_delta)
                .expect("corrupt display list interner delta")
        };

        BuiltDisplayList {
            payload,
            descriptor,
            delta,
        }
    }

    /// Take the list apart into the buffers that cross a process boundary.
    ///
    /// The interner delta is encoded here rather than in `end`, so that a
    /// consumer in the same process (wrench, and the parent-side pipelines) is
    /// handed `delta` directly and pays nothing for a round trip it does not
    /// need. A delta that asks for nothing is still encoded: it carries the
    /// build number, and builds have to stay contiguous for the receiver to
    /// tell an idle build from a lost one. Dropping it would make the next
    /// non-empty delta look out of sequence.
    pub fn into_data(mut self) -> (DisplayListPayload, BuiltDisplayListDescriptor) {
        self.payload.interner_delta = bincode::serialize(&self.delta)
            .expect("failed to encode display list interner delta");

        (self.payload, self.descriptor)
    }

    /// This build's interner delta. See the field.
    pub fn delta(&self) -> &DlDelta {
        &self.delta
    }

    pub fn items_data(&self) -> &[u8] {
        &self.payload.items_data
    }

    pub fn descriptor(&self) -> &BuiltDisplayListDescriptor {
        &self.descriptor
    }

    pub fn set_send_time_ns(&mut self, time: u64) {
        self.descriptor.send_start_time = time;
    }

    pub fn times(&self) -> (u64, u64, u64) {
        (
            self.descriptor.builder_start_time,
            self.descriptor.builder_finish_time,
            self.descriptor.send_start_time,
        )
    }

    pub fn gecko_display_list_stats(&self) -> (f64, bool) {
        match self.descriptor.gecko_display_list_type {
            GeckoDisplayListType::Full(duration) => (duration, true),
            GeckoDisplayListType::Partial(duration) => (duration, false),
            _ => (0.0, false)
        }
    }

    pub fn total_clip_nodes(&self) -> usize {
        self.descriptor.total_clip_nodes
    }

    pub fn total_spatial_nodes(&self) -> usize {
        self.descriptor.total_spatial_nodes
    }

    /// See `BuiltDisplayListDescriptor::off_grid_coords`.
    pub fn off_grid_coords(&self) -> u32 {
        self.descriptor.off_grid_coords
    }

    pub fn iter(&self) -> BuiltDisplayListIter {
        BuiltDisplayListIter::new(self.items_data())
    }

    /// Like `iter`, but `context` is reported if the items fail to parse.
    pub fn iter_with_context(&self, context: DlParseContext) -> BuiltDisplayListIter {
        let mut iter = BuiltDisplayListIter::new(self.items_data());
        iter.parse_context = context;
        iter
    }

    pub fn size_in_bytes(&self) -> usize {
        self.payload.size_in_bytes()
    }

    pub fn iter_spatial_tree<F>(&self, f: F) where F: FnMut(&di::SpatialTreeItem) {
        iter_spatial_tree(&self.payload.spatial_tree, f)
    }

    #[cfg(feature = "serialize")]
    pub fn create_debug_display_items(
        mut iterator: BuiltDisplayListIter,
    ) -> Vec<di::DebugDisplayItem> {
        use di::DisplayItem as Real;
        use di::DebugDisplayItem as Debug;
        let mut debug_items = Vec::new();

        while let Some(item) = iterator.next_raw() {
            let serial_di = match *item.item() {
                Real::ClipChain(v) => Debug::ClipChain(
                    v,
                    item.iter.cur_clip_chain_items.iter().collect()
                ),
                Real::Text(v) => Debug::Text(v),
                Real::SetFilterOps => Debug::SetFilterOps(
                    item.iter.cur_filters.iter().collect()
                ),
                Real::SetFilterData => {
                    debug_assert!(!item.iter.cur_filter_data.is_empty(),
                        "next_raw should have populated cur_filter_data");
                    let temp_filter_data = &item.iter.cur_filter_data[item.iter.cur_filter_data.len()-1];

                    let func_types: Vec<di::ComponentTransferFuncType> =
                        temp_filter_data.func_types.iter().collect();
                    debug_assert!(func_types.len() == 4,
                        "someone changed the number of filter funcs without updating this code");
                    Debug::SetFilterData(di::FilterData {
                        func_r_type: func_types[0],
                        r_values: temp_filter_data.r_values.iter().collect(),
                        func_g_type: func_types[1],
                        g_values: temp_filter_data.g_values.iter().collect(),
                        func_b_type: func_types[2],
                        b_values: temp_filter_data.b_values.iter().collect(),
                        func_a_type: func_types[3],
                        a_values: temp_filter_data.a_values.iter().collect(),
                    })
                },
                Real::RectClip(v) => Debug::RectClip(v),
                Real::RoundedRectClip(v) => Debug::RoundedRectClip(v),
                Real::BorderClip(v) => Debug::BorderClip(v),
                Real::ImageMaskClip(v) => Debug::ImageMaskClip(v),
                Real::PathClip(v) => Debug::PathClip(v),
                Real::Rectangle(v) => Debug::Rectangle(v),
                Real::HitTest(v) => Debug::HitTest(v),
                Real::Line(v) => Debug::Line(v),
                Real::Image(v) => Debug::Image(v),
                Real::YuvImage(v) => Debug::YuvImage(v),
                Real::Border(v) => Debug::Border(v),
                Real::BoxShadow(v) => Debug::BoxShadow(v),
                Real::Gradient(v) => Debug::Gradient(v),
                Real::RadialGradient(v) => Debug::RadialGradient(v),
                Real::ConicGradient(v) => Debug::ConicGradient(v),
                Real::Iframe(v) => Debug::Iframe(v),
                Real::PushStackingContext(v) => Debug::PushStackingContext(v),
                Real::BackdropFilter(v) => Debug::BackdropFilter(v),

                Real::PopStackingContext => Debug::PopStackingContext,
                Real::DebugMarker(val) => Debug::DebugMarker(val),
            };
            debug_items.push(serial_di);
        }

        debug_items
    }
}

impl<'a> BuiltDisplayListIter<'a> {
    pub fn new(
        data: &'a [u8],
    ) -> Self {
        Self {
            data,
            data_start: data.as_ptr() as usize,
            data_len: data.len(),
            parse_context: DlParseContext::default(),
            cur_item: di::DisplayItem::PopStackingContext,
            cur_filters: ItemRange::default(),
            cur_filter_data: Vec::new(),
            cur_clip_chain_items: ItemRange::default(),
            peeking: Peek::NotPeeking,
            debug_stats: DebugStats {
                last_addr: data.as_ptr() as usize,
                stats: HashMap::default(),
            },
        }
    }

    pub fn sub_iter(&self) -> Self {
        let mut iter = BuiltDisplayListIter::new(self.data);
        iter.data_start = self.data_start;
        iter.data_len = self.data_len;
        iter.parse_context = self.parse_context;
        iter
    }

    pub fn current_item(&self) -> &di::DisplayItem {
        &self.cur_item
    }

    pub fn next<'b>(&'b mut self) -> Option<DisplayItemRef<'a, 'b>> {
        use crate::DisplayItem::*;

        match self.peeking {
            Peek::IsPeeking => {
                self.peeking = Peek::NotPeeking;
                return Some(self.as_ref());
            }
            Peek::StartPeeking => {
                self.peeking = Peek::IsPeeking;
            }
            Peek::NotPeeking => { /* do nothing */ }
        }

        // Don't let these bleed into another item
        self.cur_clip_chain_items = ItemRange::default();
        self.cur_filters = ItemRange::default();
        self.cur_filter_data.clear();

        loop {
            self.next_raw()?;
            match self.cur_item {
                SetFilterOps |
                SetFilterData => {
                    // These are marker items for populating other display items, don't yield them.
                    continue;
                }
                _ => {
                    break;
                }
            }
        }

        Some(self.as_ref())
    }

    /// Gets the next display item, even if it's a dummy. Also doesn't handle peeking
    /// and may leave irrelevant ranges live (so a Clip may have GradientStops if
    /// for some reason you ask).
    pub fn next_raw<'b>(&'b mut self) -> Option<DisplayItemRef<'a, 'b>> {
        use crate::DisplayItem::*;

        // A "red zone" of DisplayItem::max_size() bytes has been added to the
        // end of the serialized display list. If this amount, or less, is
        // remaining then we've reached the end of the display list.
        if self.data.len() <= di::DisplayItem::max_size() {
            return None;
        }

        self.data = peek_from_slice(self.data, &mut self.cur_item);
        self.log_item_stats();

        match self.cur_item {
            SetFilterOps => {
                self.cur_filters = self.skip_slice("set_filter_ops.ops");
                self.debug_stats.log_slice("set_filter_ops.ops", &self.cur_filters);
            }
            SetFilterData => {
                let data = TempFilterData {
                    func_types: self.skip_slice("set_filter_data.func_types"),
                    r_values: self.skip_slice("set_filter_data.r_values"),
                    g_values: self.skip_slice("set_filter_data.g_values"),
                    b_values: self.skip_slice("set_filter_data.b_values"),
                    a_values: self.skip_slice("set_filter_data.a_values"),
                };
                self.cur_filter_data.push(data);

                self.debug_stats.log_slice("set_filter_data.func_types", &data.func_types);
                self.debug_stats.log_slice("set_filter_data.r_values", &data.r_values);
                self.debug_stats.log_slice("set_filter_data.g_values", &data.g_values);
                self.debug_stats.log_slice("set_filter_data.b_values", &data.b_values);
                self.debug_stats.log_slice("set_filter_data.a_values", &data.a_values);
            }
            ClipChain(_) => {
                self.cur_clip_chain_items = self.skip_slice("clip_chain.clip_ids");
                self.debug_stats.log_slice("clip_chain.clip_ids", &self.cur_clip_chain_items);
            }
            _ => { /* do nothing */ }
        }

        Some(self.as_ref())
    }

    /// Steps over a length-prefixed slice and returns the byte-range it occupied.
    fn skip_slice<T: peek_poke::Peek>(&mut self, slice_name: &'static str) -> ItemRange<'a, T> {
        let mut skip_offset = 0usize;
        self.data = peek_from_slice(self.data, &mut skip_offset);
        if skip_offset > self.data.len() {
            self.slice_overrun(slice_name, skip_offset);
        }
        let (skip, rest) = self.data.split_at(skip_offset);

        // Adjust data pointer to skip read values
        self.data = rest;

        ItemRange {
            bytes: skip,
            _boo: PhantomData,
        }
    }

    #[cold]
    #[inline(never)]
    fn slice_overrun(&self, slice_name: &'static str, slice_len: usize) -> ! {
        panic!(
            "WRDL: {} slice of {:#x} bytes overruns the {:#x} bytes left at offset {:#x} of {:#x}, {:?}",
            slice_name,
            slice_len,
            self.data.len(),
            self.data.as_ptr() as usize - self.data_start,
            self.data_len,
            self.parse_context,
        );
    }

    pub fn as_ref<'b>(&'b self) -> DisplayItemRef<'a, 'b> {
        DisplayItemRef {
            iter: self,
        }
    }

    pub fn skip_current_stacking_context(&mut self) {
        let mut depth = 0;
        while let Some(item) = self.next() {
            match *item.item() {
                di::DisplayItem::PushStackingContext(..) => depth += 1,
                di::DisplayItem::PopStackingContext if depth == 0 => return,
                di::DisplayItem::PopStackingContext => depth -= 1,
                _ => {}
            }
        }
    }

    pub fn current_stacking_context_empty(&mut self) -> bool {
        match self.peek() {
            Some(item) => *item.item() == di::DisplayItem::PopStackingContext,
            None => true,
        }
    }

    pub fn peek<'b>(&'b mut self) -> Option<DisplayItemRef<'a, 'b>> {
        if self.peeking == Peek::NotPeeking {
            self.peeking = Peek::StartPeeking;
            self.next()
        } else {
            Some(self.as_ref())
        }
    }

    /// Get the debug stats for what this iterator has deserialized.
    /// Should always be empty in release builds.
    pub fn debug_stats(&mut self) -> Vec<(&'static str, ItemStats)> {
        let mut result = self.debug_stats.stats.drain().collect::<Vec<_>>();
        result.sort_by_key(|stats| stats.0);
        result
    }

    /// Adds the debug stats from another to our own, assuming we are a sub-iter of the other
    /// (so we can ignore where they were in the traversal).
    pub fn merge_debug_stats_from(&mut self, other: &mut Self) {
        for (key, other_entry) in other.debug_stats.stats.iter() {
            let entry = self.debug_stats.stats.entry(key).or_default();

            entry.total_count += other_entry.total_count;
            entry.num_bytes += other_entry.num_bytes;
        }
    }

    /// Logs stats for the last deserialized display item
    #[cfg(feature = "display_list_stats")]
    fn log_item_stats(&mut self) {
        self.debug_stats.log_item(self.data, &self.cur_item);
    }

    #[cfg(not(feature = "display_list_stats"))]
    fn log_item_stats(&mut self) { /* no-op */ }
}

impl<'a, T> AuxIter<'a, T> {
    pub fn new(item: T, mut data: &'a [u8]) -> Self {
        let mut size = 0usize;
        if !data.is_empty() {
            data = peek_from_slice(data, &mut size);
        };

        AuxIter {
            item,
            data,
            size,
//            _boo: PhantomData,
        }
    }
}

impl<'a, T: Copy + peek_poke::Peek> Iterator for AuxIter<'a, T> {
    type Item = T;

    fn next(&mut self) -> Option<Self::Item> {
        if self.size == 0 {
            None
        } else {
            self.size -= 1;
            self.data = peek_from_slice(self.data, &mut self.item);
            Some(self.item)
        }
    }

    fn size_hint(&self) -> (usize, Option<usize>) {
        (self.size, Some(self.size))
    }
}

impl<'a, T: Copy + peek_poke::Peek> ::std::iter::ExactSizeIterator for AuxIter<'a, T> {}

/// A text run as `push_text` was handed it, glyphs already relative to the
/// run's bounds origin.
struct CapturedTextRun {
    font_key: FontInstanceKey,
    glyph_options: Option<GlyphOptions>,
    glyphs: Vec<GlyphInstanceAu>,
}

#[derive(Clone, Debug)]
pub struct SaveState {
    dl_items_len: usize,
    spatial_tree_len: usize,
    next_clip_index: usize,
    next_spatial_index: usize,
    next_clip_chain_id: u64,
    shadow_capture_len: usize,
    shadow_capture_keys_len: usize,
    pending_shadows_len: usize,
    raster_space_stack_len: usize,
}

/// DisplayListSection determines the target buffer for the display items.
pub enum DisplayListSection {
    /// The main/default buffer: contains item data.
    Data,
}

/// Normalizing an item by its accumulated external scroll offset has to be exact,
/// or the coordinates WebRender interns drift with the scroll position even though
/// nothing moved. Doing it as `p + S` in f32 is not exact: Gecko's coordinate is
/// `p_au / appUnitsPerDevPixel`, which is generally not a binary fraction, so both
/// the conversion and the addition round.
///
/// Quantizing to a finer grid does not fix this, because quantization is not
/// additive - `Q(x + S) - Q(S) != Q(x)` - so it merely trades one scroll-dependent
/// residue for another (measured: quantizing the offsets alone nearly doubled the
/// drift). The addition has to happen in the domain the subtraction happened in.
/// Gecko computed `p_au = x_au - S_au` in *integer* app units, so re-adding `S_au`
/// as an integer recovers `x_au` exactly.
///
/// Hence `AuOffset`: accumulated offsets are carried as whole app units and added
/// to app-unit coordinates, never as f32 layout pixels. See bug 2059570.
///
/// Held as i64 rather than nscoord's i32: a single sticky frame's unconstrained
/// sticky range edge is `nscoord_MIN / 2` app units, and nesting sticky frames
/// accumulates that with one sign, so four levels exceed i32 (bug 2072044).
/// Accumulated offsets that large are far past `MAX_EXACT_AU` and so carry no
/// exactness to preserve; they only have to not overflow.
#[derive(Copy, Clone, Debug, Default, PartialEq, Eq)]
struct AuOffset {
    x: i64,
    y: i64,
}

impl AuOffset {
    const ZERO: Self = AuOffset { x: 0, y: 0 };

    fn is_zero(&self) -> bool {
        self.x == 0 && self.y == 0
    }
}

impl std::ops::Add for AuOffset {
    type Output = Self;
    fn add(self, o: Self) -> Self {
        AuOffset { x: self.x + o.x, y: self.y + o.y }
    }
}

impl std::ops::Sub for AuOffset {
    type Output = Self;
    fn sub(self, o: Self) -> Self {
        AuOffset { x: self.x - o.x, y: self.y - o.y }
    }
}

/// Beyond this many app units an f32 can no longer hold a whole app unit, so the
/// exact path is meaningless. Sentinel geometry (`LayoutRect::max_rect`) is far
/// past it and carries no position to preserve.
const MAX_EXACT_AU: f64 = (1i64 << 24) as f64;

/// Grid state for one display list: app units per device pixel, as
/// `nsPresContext::AppUnitsPerDevPixel`. Not a constant 60 - Gecko emits
/// LayoutDevicePixels, and the divisor is `max(1, lround(60 / dpr))` further
/// divided by full zoom, so 60 at dpr 1.0, 48 at 1.25, 45 at 1.3333, 30 at dpr 2.
/// It also differs *within* one WebRender document, since full zoom applies to
/// content but not chrome, which is why it is per display list rather than global.
#[derive(Copy, Clone, Debug)]
pub struct AuGrid {
    per_px: f32,
    per_px_f64: f64,
}

impl AuGrid {
    pub fn new(au_per_dev_px: f32) -> Self {
        assert!(au_per_dev_px > 0.0, "app units per device pixel must be positive");
        AuGrid { per_px: au_per_dev_px, per_px_f64: au_per_dev_px as f64 }
    }

    /// Convert a coordinate to whole app units. Rounding is exact recovery for
    /// coordinates Gecko authored, which are already whole app units on this grid;
    /// `off_grid` counts any that are not.
    fn to_au(&self, v: f32, off_grid: &mut u32) -> f64 {
        let scaled = v as f64 * self.per_px_f64;
        let rounded = scaled.round();
        if (scaled - rounded).abs() > 1.0e-3 {
            *off_grid += 1;
        }
        rounded
    }

    fn from_au(&self, au: f64) -> f32 {
        if au.abs() <= MAX_EXACT_AU {
            // Match Gecko's own NSAppUnitsToFloatPixels, which divides in f32, so
            // the result is bit-identical to the coordinate we were handed.
            au as f32 / self.per_px
        } else {
            (au / self.per_px_f64) as f32
        }
    }

    /// Shift one coordinate by a whole number of app units. An axis with no
    /// offset is returned untouched: the round trip rounds a coordinate that is
    /// not a whole app unit onto the grid, so running an unshifted axis through
    /// it would make the stored value depend on whether the *other* axis was
    /// scrolled. That difference is far below the quantized raster corners the
    /// tile cache compares, but interning keys compare bit-exactly, so it would
    /// invalidate every tile on every scroll offset (bug 2059620). A coordinate
    /// that is off-grid on an axis that *is* shifted is still rounded, and
    /// `off_grid_coords` counts it; embedders that intern the rect must keep
    /// that counter at zero.
    fn add(&self, v: f32, off_au: i64, off_grid: &mut u32) -> f32 {
        if off_au == 0 {
            return v;
        }
        self.from_au(self.to_au(v, off_grid) + off_au as f64)
    }

    fn point(&self, p: LayoutPoint, off: AuOffset, off_grid: &mut u32) -> LayoutPoint {
        LayoutPoint::new(self.add(p.x, off.x, off_grid), self.add(p.y, off.y, off_grid))
    }

    fn rect(&self, r: LayoutRect, off: AuOffset, off_grid: &mut u32) -> LayoutRect {
        LayoutRect {
            min: self.point(r.min, off, off_grid),
            max: self.point(r.max, off, off_grid),
        }
    }

    /// Convert a vector Gecko supplied (a scroll offset) to whole app units.
    fn vec_to_au(&self, v: LayoutVector2D, off_grid: &mut u32) -> AuOffset {
        AuOffset {
            x: self.to_au(v.x, off_grid) as i64,
            y: self.to_au(v.y, off_grid) as i64,
        }
    }
}

pub struct DisplayListBuilder {
    payload: DisplayListPayload,
    pub pipeline_id: PipelineId,

    next_clip_index: usize,
    next_spatial_index: usize,
    next_clip_chain_id: u64,
    builder_start_time: u64,

    save_state: Option<SaveState>,

    serialized_content_buffer: Option<String>,
    state: BuildState,

    /// Accumulated external scroll offset per spatial node, used to normalize
    /// item coordinates at push time so WebRender interns scroll-invariant
    /// positions. Scroll frames add their `external_scroll_offset`, sticky
    /// frames subtract their `previously_applied_offset`, reference frames
    /// reset to zero. The offset fields are still sent so WebRender can keep
    /// applying them at frame time (APZ reconciliation, sticky math).
    spatial_offsets: FastHashMap<di::SpatialId, AuOffset>,
    /// Single-entry cache for `spatial_offsets`. Items are typically emitted
    /// grouped by spatial node, so consecutive lookups hit this and skip
    /// hashing (mirrors the scene builder's `ScrollOffsetMapper`).
    last_scroll_offset: Option<(di::SpatialId, AuOffset)>,
    /// App units per device pixel for the display list being built, set by
    /// `begin`. Normalization is exact only on the grid the coordinates were
    /// authored on, so this is per display list: it changes with device scale and
    /// full zoom, and differs between chrome and content in one document.
    au_grid: AuGrid,
    /// Coordinates seen that were not whole app units on `au_grid`. Reported as a
    /// profiler counter; a non-zero value means some producer is emitting
    /// coordinates off the grid it declared, so normalization is not exact for
    /// them.
    off_grid_coords: u32,
    /// Reused buffer for a text run's quantized, bounds-relative glyphs. It is
    /// lent to each `TextRunKey` for the interner lookup, so a run that is
    /// already interned costs no allocation.
    glyph_scratch: Vec<GlyphInstanceAu>,
    /// While a shadow scope is open (between `push_shadow` and
    /// `pop_all_shadows`), the items pushed within it are captured here instead
    /// of being written straight to `payload.items_data`, so `pop_all_shadows`
    /// can desugar them. The buffer is cleared and reused across shadow scopes
    /// rather than reallocated. A scope is open exactly when `pending_shadows`
    /// is non-empty.
    shadow_capture: Vec<u8>,
    /// What each interned primitive in `shadow_capture` was built from, in
    /// capture order. Its item carries only the handle, so the desugar interns
    /// each shadow copy from here.
    shadow_capture_keys: Vec<CapturedPrim>,
    /// The shadows declared by `push_shadow` in the current scope, in order.
    /// Held as typed descriptors (not captured markers) and consumed by
    /// `pop_all_shadows`, which desugars them into blur stacking contexts.
    pending_shadows: Vec<PendingShadow>,
    /// Raster space in effect, one entry per open stacking context plus a
    /// `Screen` base. Resolving here rather than in the scene builder means one
    /// stack instead of two that have to agree.
    raster_space_stack: Vec<di::RasterSpace>,
    /// See `set_right_eye_offset`.
    right_eye_offset: VectorKey,
    /// Everything the `push_*` functions intern. Deliberately *not* cleared
    /// by `reset`: retaining it across builds is what lets an unchanged item
    /// keep its handle and stay off the wire entirely. See
    /// [`crate::interning`].
    interners: interning::DlInterners,
}

/// A shadow declared by `push_shadow`, awaiting desugaring at `pop_all_shadows`.
#[derive(Clone)]
struct PendingShadow {
    space_and_clip: di::SpaceAndClipInfo,
    shadow: di::Shadow,
    should_inflate: bool,
}

/// A primitive captured in a shadow scope, as its key was built: the item
/// carries only the handle, so this is what a copy in the shadow's colour is
/// interned from.
struct CapturedPrim {
    common: di::CommonItemProperties,
    bounds: LayoutRect,
    key: CapturedKey,
}

/// The kind-specific part of a captured primitive's key, minus the colour,
/// which the copy takes from the shadow.
enum CapturedKey {
    Rectangle { transformed_aa_edges: EdgeMask },
    Line(LineDecoration),
    Image(Image),
    /// Radii already clamped to the border box.
    NormalBorder { border: di::NormalBorder, widths: LayoutSideOffsets },
    Text(CapturedTextRun),
}

#[repr(C)]
struct DisplayListCapacity {
    items_size: usize,
    spatial_tree_size: usize,
}

impl DisplayListCapacity {
    fn empty() -> Self {
        DisplayListCapacity {
            items_size: 0,
            spatial_tree_size: 0,
        }
    }
}

/// Anti-aliased primitives resolve their axis-aligned edges in the shader too.
fn aligned_aa_edges(flags: di::PrimitiveFlags) -> EdgeMask {
    if flags.contains(di::PrimitiveFlags::ANTIALISED) {
        EdgeMask::all()
    } else {
        EdgeMask::empty()
    }
}

/// The common key data of a primitive whose item has `common` and whose
/// primitive rect is `prim_rect`.
fn prim_key_common(
    common: &di::CommonItemProperties,
    prim_rect: LayoutRect,
    transformed_aa_edges: EdgeMask,
) -> PrimKeyCommonData {
    PrimKeyCommonData {
        flags: common.flags,
        aligned_aa_edges: aligned_aa_edges(common.flags),
        transformed_aa_edges,
        prim_rect: prim_rect.into(),
        local_clip_rect: common.clip_rect.into(),
    }
}

impl DisplayListBuilder {
    pub fn new(pipeline_id: PipelineId) -> Self {
        DisplayListBuilder {
            payload: DisplayListPayload::new(DisplayListCapacity::empty()),
            pipeline_id,

            next_clip_index: FIRST_CLIP_NODE_INDEX,
            next_spatial_index: FIRST_SPATIAL_NODE_INDEX,
            next_clip_chain_id: 0,
            builder_start_time: 0,
            save_state: None,
            serialized_content_buffer: None,
            state: BuildState::Idle,
            spatial_offsets: FastHashMap::default(),
            last_scroll_offset: None,
            // Replaced by `begin`; 60 is the dpr 1.0 value.
            au_grid: AuGrid::new(60.0),
            off_grid_coords: 0,
            glyph_scratch: Vec::new(),
            shadow_capture: Vec::new(),
            shadow_capture_keys: Vec::new(),
            pending_shadows: Vec::new(),
            raster_space_stack: vec![di::RasterSpace::Screen],
            right_eye_offset: VectorKey { x: 0.0, y: 0.0 },
            interners: interning::DlInterners::default(),
        }
    }

    fn reset(&mut self) {
        self.payload.clear();

        self.next_clip_index = FIRST_CLIP_NODE_INDEX;
        self.next_spatial_index = FIRST_SPATIAL_NODE_INDEX;
        self.next_clip_chain_id = 0;

        self.save_state = None;
        self.serialized_content_buffer = None;
        self.spatial_offsets.clear();
        self.last_scroll_offset = None;
        self.off_grid_coords = 0;
        self.shadow_capture.clear();
        self.shadow_capture_keys.clear();
        self.pending_shadows.clear();

        self.raster_space_stack.clear();
        self.raster_space_stack.push(di::RasterSpace::Screen);
        self.right_eye_offset = VectorKey { x: 0.0, y: 0.0 };

        // `interners` is intentionally left alone - see its declaration.
    }

    /// Saves the current display list state, so it may be `restore()`'d.
    ///
    /// # Conditions:
    ///
    /// * Doesn't support popping clips that were pushed before the save.
    /// * Doesn't support nested saves.
    /// * Must call `clear_save()` if the restore becomes unnecessary.
    pub fn save(&mut self) {
        assert!(self.save_state.is_none(), "DisplayListBuilder doesn't support nested saves");

        self.save_state = Some(SaveState {
            dl_items_len: self.payload.items_data.len(),
            spatial_tree_len: self.payload.spatial_tree.len(),
            next_clip_index: self.next_clip_index,
            next_spatial_index: self.next_spatial_index,
            next_clip_chain_id: self.next_clip_chain_id,
            shadow_capture_len: self.shadow_capture.len(),
            shadow_capture_keys_len: self.shadow_capture_keys.len(),
            pending_shadows_len: self.pending_shadows.len(),
            raster_space_stack_len: self.raster_space_stack.len(),
        });
    }

    /// Restores the state of the builder to when `save()` was last called.
    pub fn restore(&mut self) {
        let state = self.save_state.take().expect("No save to restore DisplayListBuilder from");

        self.payload.items_data.truncate(state.dl_items_len);
        // Spatial nodes (reference frames, scroll and sticky frames) defined
        // since the save live in their own buffer and their ids are about to be
        // reused, so they have to go as well.
        self.payload.spatial_tree.truncate(state.spatial_tree_len);
        self.next_clip_index = state.next_clip_index;
        self.next_spatial_index = state.next_spatial_index;
        self.next_clip_chain_id = state.next_clip_chain_id;

        // Roll back any shadow scope opened since the save. Both buffers are
        // append-only within a scope, so truncating to their save-time lengths
        // discards exactly the speculative shadow state (the pre-desugar
        // machinery kept this state in `items_data`, which the truncate above
        // already handled).
        self.shadow_capture.truncate(state.shadow_capture_len);
        self.shadow_capture_keys.truncate(state.shadow_capture_keys_len);
        self.pending_shadows.truncate(state.pending_shadows_len);

        // Stacking contexts opened since the save go away with their items.
        self.raster_space_stack.truncate(state.raster_space_stack_len);

        // Drop offsets recorded for spatial nodes defined after the save point;
        // those ids will be reused, so the single-entry cache could be stale.
        let next_spatial_index = state.next_spatial_index;
        self.spatial_offsets.retain(|id, _| id.0 < next_spatial_index);
        self.last_scroll_offset = None;
    }

    /// Discards the builder's save (indicating the attempted operation was successful).
    pub fn clear_save(&mut self) {
        self.save_state.take().expect("No save to clear in DisplayListBuilder");
    }

    /// Emits a debug representation of display items in the list, for debugging
    /// purposes. If the range's start parameter is specified, only display
    /// items starting at that index (inclusive) will be printed. If the range's
    /// end parameter is specified, only display items before that index
    /// (exclusive) will be printed. Calling this function with end <= start is
    /// allowed but is just a waste of CPU cycles. The function emits the
    /// debug representation of the selected display items, one per line, with
    /// the given indent, to the provided sink object. The return value is
    /// the total number of items in the display list, which allows the
    /// caller to subsequently invoke this function to only dump the newly-added
    /// items.
    pub fn emit_display_list<W>(
        &mut self,
        indent: usize,
        range: Range<Option<usize>>,
        mut sink: W,
    ) -> usize
    where
        W: Write
    {
        let mut temp = BuiltDisplayList::default();
        ensure_red_zone::<di::DisplayItem>(&mut self.payload.items_data);
        mem::swap(&mut temp.payload, &mut self.payload);

        let mut index: usize = 0;
        {
            let mut iter = temp.iter();
            while let Some(item) = iter.next_raw() {
                if index >= range.start.unwrap_or(0) && range.end.map_or(true, |e| index < e) {
                    writeln!(sink, "{}{:?}", "  ".repeat(indent), item.item()).unwrap();
                }
                index += 1;
            }
        }

        self.payload = temp.payload;
        strip_red_zone::<di::DisplayItem>(&mut self.payload.items_data);
        index
    }

    /// Print the display items in the list to stdout.
    pub fn dump_serialized_display_list(&mut self) {
        self.serialized_content_buffer = Some(String::new());
    }

    fn add_to_display_list_dump<T: std::fmt::Debug>(&mut self, item: T) {
        if let Some(ref mut content) = self.serialized_content_buffer {
            use std::fmt::Write;
            writeln!(content, "{:?}", item).expect("DL dump write failed.");
        }
    }

    /// Returns the default section that DisplayListBuilder will write to,
    /// if no section is specified explicitly.
    fn default_section(&self) -> DisplayListSection {
        DisplayListSection::Data
    }

    fn buffer_from_section(
        &mut self,
        section: DisplayListSection
    ) -> &mut Vec<u8> {
        match section {
            // While a shadow scope is open (a shadow has been pushed but not yet
            // popped), divert item and aux-array writes into the capture buffer
            // so `pop_all_shadows` can desugar them. The capture uses relative
            // sizes/counts (see `push_iter_impl`), so it stays valid when
            // appended back into `items_data`.
            DisplayListSection::Data => if self.pending_shadows.is_empty() {
                &mut self.payload.items_data
            } else {
                &mut self.shadow_capture
            },
        }
    }

    #[inline]
    pub fn push_item_to_section(
        &mut self,
        item: &di::DisplayItem,
        section: DisplayListSection,
    ) {
        debug_assert_eq!(self.state, BuildState::Build);
        poke_into_vec(item, self.buffer_from_section(section));
        self.add_to_display_list_dump(item);
    }

    /// Add an item to the display list.
    ///
    /// NOTE: It is usually preferable to use the specialized methods to push
    /// display items. Pushing unexpected or invalid items here may
    /// result in WebRender panicking or behaving in unexpected ways.
    #[inline]
    pub fn push_item(&mut self, item: &di::DisplayItem) {
        self.push_item_to_section(item, self.default_section());
    }

    #[inline]
    pub fn push_spatial_tree_item(&mut self, item: &di::SpatialTreeItem) {
        debug_assert_eq!(self.state, BuildState::Build);
        poke_into_vec(item, &mut self.payload.spatial_tree);
    }

    fn push_iter_impl<I>(data: &mut Vec<u8>, iter_source: I)
    where
        I: IntoIterator,
        I::IntoIter: ExactSizeIterator,
        I::Item: Poke,
    {
        let iter = iter_source.into_iter();
        let len = iter.len();
        // Format:
        // payload_byte_size: usize, item_count: usize, [I; item_count]

        // Track the the location of where to write byte size with offsets
        // instead of pointers because data may be moved in memory during
        // `serialize_iter_fast`.
        let byte_size_offset = data.len();

        // We write a dummy value so there's room for later
        poke_into_vec(&0usize, data);
        poke_into_vec(&len, data);
        let count = poke_extend_vec(iter, data);
        debug_assert_eq!(len, count, "iterator.len() returned two different values");

        // Add red zone
        ensure_red_zone::<I::Item>(data);

        // Now write the actual byte_size
        let final_offset = data.len();
        debug_assert!(final_offset >= (byte_size_offset + mem::size_of::<usize>()),
            "space was never allocated for this array's byte_size");
        let byte_size = final_offset - byte_size_offset - mem::size_of::<usize>();
        poke_inplace_slice(&byte_size, &mut data[byte_size_offset..]);
    }

    /// Push items from an iterator to the display list.
    ///
    /// NOTE: Pushing unexpected or invalid items to the display list
    /// may result in panic and confusion.
    pub fn push_iter<I>(&mut self, iter: I)
    where
        I: IntoIterator,
        I::IntoIter: ExactSizeIterator,
        I::Item: Poke,
    {
        assert_eq!(self.state, BuildState::Build);

        let buffer = self.buffer_from_section(self.default_section());
        Self::push_iter_impl(buffer, iter);
    }

    pub fn push_rect(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        color: ColorF,
    ) {
        self.push_rect_with_animation(common, bounds, PropertyBinding::Value(color));
    }

    pub fn push_rect_with_animation(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        color: PropertyBinding<ColorF>,
    ) {
        let (common, offset) = self.normalize_common(common);
        let bounds = self.shift_rect(bounds, offset);
        self.push_rect_prim(&common, bounds, color, EdgeMask::all());
    }

    /// Record a rectangle whose `common` and `bounds` are already normalised.
    /// Every rectangle item goes through here, so this is the one place the
    /// visibility test lives and the one place a rectangle is interned.
    fn push_rect_prim(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        color: PropertyBinding<ColorF>,
        transformed_aa_edges: EdgeMask,
    ) {
        // A fully transparent rectangle draws nothing, so it is neither
        // interned nor recorded. Two exceptions still record it, with no
        // handle: inside a shadow scope so `pop_all_shadows` can copy it in
        // the shadow's colour (the original re-emission drops it again by that
        // missing handle), and a checkerboard background so the scene builder
        // can mark a tile cache barrier off the flag.
        let visible = rect_is_visible(&color);
        if !visible
            && self.pending_shadows.is_empty()
            && !common.flags.contains(di::PrimitiveFlags::CHECKERBOARD_BACKGROUND)
        {
            return;
        }

        let rect = if visible {
            self.intern_rect(color, bounds, common, transformed_aa_edges)
        } else {
            interning::Handle::INVALID
        };

        self.capture_prim(common, bounds, CapturedKey::Rectangle { transformed_aa_edges });

        self.push_item(&di::DisplayItem::Rectangle(di::RectangleDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            rect,
        }));
    }

    /// Inside a shadow scope, record what a primitive's key was built from, so
    /// `pop_all_shadows` can intern its copies. Call before pushing the item.
    fn capture_prim(&mut self, common: &di::CommonItemProperties, bounds: LayoutRect, key: CapturedKey) {
        if !self.pending_shadows.is_empty() {
            self.shadow_capture_keys.push(CapturedPrim { common: *common, bounds, key });
        }
    }

    /// The key holds what the scene builder used to derive from the item:
    /// the aligned mask comes from the item's flags, and the transformed mask
    /// is the item's own.
    fn intern_rect(
        &mut self,
        color: PropertyBinding<ColorF>,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
        transformed_aa_edges: EdgeMask,
    ) -> interning::Handle<RectangleKey> {
        let key = RectangleKey::new(
            prim_key_common(common, bounds, transformed_aa_edges),
            RectanglePrim { color: color.into() },
        );

        self.interners.intern(&key)
    }

    pub fn push_hit_test(
        &mut self,
        rect: LayoutRect,
        clip_chain_id: di::ClipChainId,
        spatial_id: di::SpatialId,
        flags: di::PrimitiveFlags,
        tag: di::ItemTag,
    ) {
        self.check_clip_chain_id(clip_chain_id);
        let item = di::DisplayItem::HitTest(di::HitTestDisplayItem {
            rect: self.normalize_rect(rect, spatial_id),
            clip_chain_id,
            spatial_id,
            flags,
            tag,
        });
        self.push_item(&item);
    }

    pub fn push_line(
        &mut self,
        common: &di::CommonItemProperties,
        area: &LayoutRect,
        wavy_line_thickness: f32,
        orientation: di::LineOrientation,
        color: &ColorF,
        style: di::LineStyle,
    ) {
        // Same shadow-scope exception as `push_text`: an invisible line is
        // still captured, with no handle, so its copy can carry the shadow's
        // colour; the original re-emission drops it.
        let visible = color_is_visible(*color);
        if !visible && self.pending_shadows.is_empty() {
            return;
        }

        let (common, offset) = self.normalize_common(common);
        let area = self.shift_rect(*area, offset);

        let decoration = LineDecoration {
            style,
            orientation,
            wavy_line_thickness: Au::from_f32_px(wavy_line_thickness),
            color: (*color).into(),
        };
        let line = if visible {
            self.intern_line(&decoration, area, &common)
        } else {
            interning::Handle::INVALID
        };

        self.capture_prim(&common, area, CapturedKey::Line(decoration));

        self.push_item(&di::DisplayItem::Line(di::LineDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            line,
        }));
    }

    fn intern_line(
        &mut self,
        kind: &LineDecoration,
        area: LayoutRect,
        common: &di::CommonItemProperties,
    ) -> interning::Handle<LineDecorationKey> {
        let key = LineDecorationKey::new(
            prim_key_common(common, area, EdgeMask::all()),
            kind.clone(),
        );

        self.interners.intern(&key)
    }

    pub fn push_image(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        image_rendering: di::ImageRendering,
        alpha_type: di::AlphaType,
        key: ImageKey,
        color: ColorF,
    ) {
        self.push_image_prim(
            common,
            bounds,
            StretchSizeKey::fills_prim(),
            LayoutSize::zero(),
            image_rendering,
            alpha_type,
            key,
            color,
        );
    }

    pub fn push_repeating_image(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        stretch_size: LayoutSize,
        tile_spacing: LayoutSize,
        image_rendering: di::ImageRendering,
        alpha_type: di::AlphaType,
        key: ImageKey,
        color: ColorF,
    ) {
        self.push_image_prim(
            common,
            bounds,
            image_stretch_size(&bounds, stretch_size),
            tile_spacing,
            image_rendering,
            alpha_type,
            key,
            color,
        );
    }

    /// The one item both image pushes produce. An axis one tile plus its
    /// spacing already covers collapses to that tile here, since the key is
    /// built against the rect the primitive gets, and the visible part of the
    /// image is taken against that rect.
    fn push_image_prim(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        stretch_size: StretchSizeKey,
        mut tile_spacing: LayoutSize,
        image_rendering: di::ImageRendering,
        alpha_type: di::AlphaType,
        key: ImageKey,
        color: ColorF,
    ) {
        let (mut common, offset) = self.normalize_common(common);
        common.flags |= self.right_eye_offset_flags();
        let mut bounds = self.shift_rect(bounds, offset);
        // Resolved against the unsnapped rect, as the scene builder did.
        let stretch = stretch_size.resolve(&bounds);
        simplify_repeated_primitive(&stretch, &mut tile_spacing, &mut bounds);

        // Only part of the image may be visible, as with a CSS sprite sheet
        // positioned by a negative background-position. Restrict sampling to
        // that part, so that filtering cannot pull in the neighbouring cells.
        //
        // The visible part is what the item's clip rect leaves of its bounds, so
        // it is already implied by the item and does not need sending. Recorded
        // as a fraction of the image because the size the image is rasterized at
        // is not known until frame build.
        //
        // Only for an image that covers its rect once. When the pattern repeats,
        // each repetition samples the whole image, so a single fraction is
        // meaningless.
        let repeats = stretch.width < bounds.width()
            || stretch.height < bounds.height()
            || tile_spacing != LayoutSize::zero();
        // The image is mapped onto the stretch size anchored at the prim rect's
        // origin, which is not the prim rect: Gecko trims the rect of a
        // repeating background to the fill area while leaving the origin on the
        // first tile, so it can be narrower than one repetition (bug 2068996).
        // Take the fraction of this rect, the same rect `prepare_image_quads`
        // resolves the fraction back against.
        let image_rect = LayoutRect::from_origin_and_size(bounds.min, stretch);
        let visible = common.clip_rect.intersection_unchecked(&bounds);
        let sub_rect = if repeats
            || visible.is_empty()
            || image_rect.width() <= 0.0
            || image_rect.height() <= 0.0
            || visible.contains_box(&bounds)
        {
            None
        } else {
            let fraction = |v: f32, min: f32, extent: f32| ((v - min) / extent).clamp(0.0, 1.0);
            Some(SubRectKey {
                min: PointKey {
                    x: fraction(visible.min.x, image_rect.min.x, image_rect.width()),
                    y: fraction(visible.min.y, image_rect.min.y, image_rect.height()),
                },
                max: PointKey {
                    x: fraction(visible.max.x, image_rect.min.x, image_rect.width()),
                    y: fraction(visible.max.y, image_rect.min.y, image_rect.height()),
                },
            })
        };

        let kind = Image {
            key,
            stretch_size,
            tile_spacing: tile_spacing.into(),
            color: color.into(),
            image_rendering,
            alpha_type,
            sub_rect,
            right_eye_offset: self.right_eye_offset,
        };
        let image = self.intern_image(&kind, bounds, &common);

        // The sub-rect is a fraction of the bounds, so a copy that moves both
        // by the shadow offset keeps it.
        self.capture_prim(&common, bounds, CapturedKey::Image(kind));

        self.push_item(&di::DisplayItem::Image(di::ImageDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            image,
        }));
    }

    fn intern_image(
        &mut self,
        kind: &Image,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
    ) -> interning::Handle<ImagePrimKey> {
        let key = ImagePrimKey::new(
            prim_key_common(common, bounds, EdgeMask::all()),
            kind.clone(),
        );

        self.interners.intern(&key)
    }

    /// Sets, for the images pushed from now on, where the view of the right eye
    /// of a stereoscopic pair is relative to the view of the left eye, as a
    /// fraction of the image size. Zero, the default, for regular images.
    ///
    /// The item's clip is expected to show the view of the left eye. When
    /// rendering the right eye, an image drawn as a compositor surface is
    /// sampled shifted by this offset instead, so such images prefer being
    /// promoted to one. Otherwise both eyes see the view of the left eye.
    pub fn set_right_eye_offset(&mut self, x: f32, y: f32) {
        self.right_eye_offset = VectorKey { x, y };
    }

    fn right_eye_offset_flags(&self) -> di::PrimitiveFlags {
        if self.right_eye_offset.x != 0.0 || self.right_eye_offset.y != 0.0 {
            di::PrimitiveFlags::PREFER_COMPOSITOR_SURFACE
        } else {
            di::PrimitiveFlags::empty()
        }
    }

    /// Push a yuv image. All planar data in yuv image should use the same buffer type.
    pub fn push_yuv_image(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        yuv_data: di::YuvData,
        color_depth: ColorDepth,
        color_space: di::YuvColorSpace,
        color_range: di::ColorRange,
        image_rendering: di::ImageRendering,
    ) {
        let (mut common, offset) = self.normalize_common(common);
        common.flags |= self.right_eye_offset_flags();
        let bounds = self.shift_rect(bounds, offset);

        // The plane list padded to three and the format are both functions of
        // the yuv data, so the key is built here directly.
        let key = YuvImagePrimKey::new(
            prim_key_common(&common, bounds, EdgeMask::all()),
            YuvImage {
                color_depth,
                yuv_key: yuv_data.planes(),
                format: yuv_data.get_format(),
                color_space,
                color_range,
                image_rendering,
                right_eye_offset: self.right_eye_offset,
            },
        );

        let yuv_image = self.interners.intern(&key);
        self.push_item(&di::DisplayItem::YuvImage(di::YuvImageDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            yuv_image,
        }));
    }

    pub fn push_text(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        glyphs: &[GlyphInstance],
        font_key: FontInstanceKey,
        color: ColorF,
        glyph_options: Option<GlyphOptions>,
    ) {
        // Fully transparent text draws nothing. The exception is a shadow
        // scope: an invisible original can still cast a visible shadow (CSS
        // `color: transparent` with a `text-shadow`), so the item is still
        // captured for `pop_all_shadows` to copy; the original re-emission
        // there drops it.
        let visible = color_is_visible(color);
        if !visible && self.pending_shadows.is_empty() {
            return;
        }

        let (common, offset) = self.normalize_common(common);
        let run_bounds = self.shift_rect(bounds, offset);

        // Store glyph pen positions relative to the (pre-normalization) bounds
        // origin. This difference is scroll-invariant - both the glyph points
        // and the bounds come from the same local space - so it subsumes the
        // external scroll offset removal that `normalize_common` applies to
        // other coordinates, and it lets a shadow copy be produced by
        // translating just the bounds (the glyphs follow the prim origin at
        // build time).
        let bounds_origin = bounds.min.to_vector();

        // Take the scratch buffer out so we can hold it while also borrowing
        // `self` mutably; put it back afterwards to retain its capacity across
        // text runs.
        let mut scratch = mem::take(&mut self.glyph_scratch);
        for split_glyphs in glyphs.chunks(MAX_TEXT_RUN_LENGTH) {
            scratch.clear();
            scratch.extend(split_glyphs.iter().map(|g| GlyphInstanceAu {
                index: g.index,
                point: (g.point - bounds_origin).to_au(),
            }));

            // One interned run per chunk, since each chunk becomes its own
            // primitive with its own glyph list.
            let text_run = if visible {
                self.intern_text_run(
                    &mut scratch,
                    run_bounds,
                    &common,
                    font_key,
                    color,
                    glyph_options,
                    di::GlyphShadowMode::None,
                )
            } else {
                interning::Handle::INVALID
            };

            if !self.pending_shadows.is_empty() {
                let text = CapturedTextRun { font_key, glyph_options, glyphs: scratch.clone() };
                self.capture_prim(&common, run_bounds, CapturedKey::Text(text));
            }

            self.push_item(&di::DisplayItem::Text(di::TextDisplayItem {
                spatial_id: common.spatial_id,
                clip_chain_id: common.clip_chain_id,
                text_run,
            }));
        }
        self.glyph_scratch = scratch;
    }

    /// Intern one run of glyphs and return the handle to record on its display
    /// item. `glyphs` are already relative to the run's bounds origin and
    /// quantized; the buffer is moved into the key for the lookup and handed
    /// back afterwards, so its capacity is kept.
    fn intern_text_run(
        &mut self,
        glyphs: &mut Vec<GlyphInstanceAu>,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
        font_key: FontInstanceKey,
        color: ColorF,
        glyph_options: Option<GlyphOptions>,
        shadow: di::GlyphShadowMode,
    ) -> interning::Handle<TextRunKey> {
        // A blurred shadow is rasterized in local space whatever the enclosing
        // stacking contexts asked for; everything else takes the resolved
        // raster space.
        let requested_raster_space = match shadow {
            di::GlyphShadowMode::Blurred => di::RasterSpace::Local(1.0),
            di::GlyphShadowMode::None | di::GlyphShadowMode::Unblurred => {
                *self.raster_space_stack.last().unwrap()
            }
        };

        let key = TextRunKey {
            common: prim_key_common(common, bounds, EdgeMask::all()),
            font_key,
            color: color.into(),
            glyph_options,
            glyphs: mem::take(glyphs),
            shadow,
            requested_raster_space,
        };

        let handle = self.interners.intern(&key);
        *glyphs = key.glyphs;
        handle
    }

    /// Normalize `stops` and describe the gradient they make.
    ///
    /// Returns the normalized stops alongside the gradient, for the matching
    /// `push_*` to take: the stops describe the gradient, so they travel with
    /// it rather than being left in the builder. Nothing is recorded here.
    ///
    /// This used to push the stops into the item stream itself, which is why
    /// gradients had to be pushed in the order they were created - and, since a
    /// stops marker overwrote the last one, really had to be created and pushed
    /// strictly one at a time. Handing them back removes that hazard; the stops
    /// now reach the receiver inside the interned gradient.
    pub fn create_gradient(
        &mut self,
        start_point: LayoutVector2D,
        end_point: LayoutVector2D,
        stops: Vec<di::GradientStop>,
        extend_mode: di::ExtendMode,
        alpha_mode: di::AlphaMode,
    ) -> (di::Gradient, Vec<di::GradientStop>) {
        let mut builder = GradientBuilder::with_stops(stops);
        let gradient = builder.gradient(start_point, end_point, extend_mode, alpha_mode);
        (gradient, builder.into_stops())
    }

    /// See [`create_gradient`](#method.create_gradient).
    pub fn create_radial_gradient(
        &mut self,
        center: LayoutVector2D,
        radius: LayoutSize,
        stops: Vec<di::GradientStop>,
        extend_mode: di::ExtendMode,
        alpha_mode: di::AlphaMode,
    ) -> (di::RadialGradient, Vec<di::GradientStop>) {
        let mut builder = GradientBuilder::with_stops(stops);
        let gradient = builder.radial_gradient(center, radius, extend_mode, alpha_mode);
        (gradient, builder.into_stops())
    }

    /// See [`create_gradient`](#method.create_gradient).
    pub fn create_conic_gradient(
        &mut self,
        center: LayoutVector2D,
        angle: f32,
        stops: Vec<di::GradientStop>,
        extend_mode: di::ExtendMode,
        alpha_mode: di::AlphaMode,
    ) -> (di::ConicGradient, Vec<di::GradientStop>) {
        let mut builder = GradientBuilder::with_stops(stops);
        let gradient = builder.conic_gradient(center, angle, extend_mode, alpha_mode);
        (gradient, builder.into_stops())
    }

    pub fn push_border(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        widths: LayoutSideOffsets,
        details: di::BorderDetails,
        // Stops for a `NinePatchBorderSource` gradient; empty otherwise.
        gradient_stops: &[di::GradientStop],
    ) {
        let (common, offset) = self.normalize_common(common);
        let bounds = self.shift_rect(bounds, offset);

        let details = match details {
            di::BorderDetails::Normal(border) => {
                let (border, handle) = self.intern_normal_border(border, widths, bounds, &common);
                self.capture_prim(&common, bounds, CapturedKey::NormalBorder { border, widths });
                di::BorderKind::Normal(handle)
            }
            // A gradient source is interned as the gradient it is, and an image
            // source as an image border; both keys hold the nine-patch
            // descriptor.
            di::BorderDetails::NinePatch(border) => {
                let nine_patch = NinePatchDescriptor {
                    width: border.width,
                    height: border.height,
                    slice: border.slice,
                    fill: border.fill,
                    repeat_horizontal: border.repeat_horizontal,
                    repeat_vertical: border.repeat_vertical,
                    widths: widths.into(),
                };
                let descriptor = || Some(Box::new(nine_patch.clone()));
                // The nine-patch stretches one gradient over the border box, so
                // the tile is the whole nine-patch and there is no spacing. A
                // border gradient skips the standalone optimisation pass, as it
                // did on the scene builder.
                let stretch = LayoutSize::new(border.height as f32, border.width as f32);
                let key_common = prim_key_common(&common, bounds, EdgeMask::all());
                match border.source {
                    di::NinePatchBorderSource::Image(key, rendering) => {
                        let key = ImageBorderKey::new(
                            key_common,
                            ImageBorder {
                                key,
                                rendering,
                                tile: None,
                                nine_patch: nine_patch.clone(),
                            },
                        );
                        di::BorderKind::NinePatchImage(self.interners.intern(&key))
                    }
                    di::NinePatchBorderSource::Gradient(gradient) => {
                        let Some(prim) = linear_gradient_prim(
                            bounds,
                            gradient.start,
                            gradient.end,
                            to_stop_keys(gradient_stops),
                            gradient.extend_mode,
                            gradient.alpha_mode,
                            stretch,
                            LayoutSize::zero(),
                            descriptor(),
                        ) else {
                            return;
                        };
                        let key = LinearGradientKey::new(key_common, prim);
                        di::BorderKind::NinePatchLinearGradient(self.interners.intern(&key))
                    }
                    di::NinePatchBorderSource::RadialGradient(gradient) => {
                        let prim = radial_gradient_prim(
                            bounds,
                            gradient.center,
                            gradient.start_offset * gradient.radius.width,
                            gradient.end_offset * gradient.radius.width,
                            gradient.radius.width / gradient.radius.height,
                            to_stop_keys(gradient_stops),
                            gradient.extend_mode,
                            gradient.alpha_mode,
                            stretch,
                            LayoutSize::zero(),
                            descriptor(),
                        );
                        let key = RadialGradientKey::new(key_common, prim);
                        di::BorderKind::NinePatchRadialGradient(self.interners.intern(&key))
                    }
                    di::NinePatchBorderSource::ConicGradient(gradient) => {
                        let prim = conic_gradient_prim(
                            bounds,
                            gradient.center,
                            gradient.angle,
                            gradient.start_offset,
                            gradient.end_offset,
                            to_stop_keys(gradient_stops),
                            gradient.extend_mode,
                            gradient.alpha_mode,
                            stretch,
                            LayoutSize::zero(),
                            descriptor(),
                        );
                        let key = ConicGradientKey::new(key_common, prim);
                        di::BorderKind::NinePatchConicGradient(self.interners.intern(&key))
                    }
                }
            }
        };

        self.push_item(&di::DisplayItem::Border(di::BorderDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            details,
        }));
    }

    /// Intern one normal border and return it as interned, with the handle to
    /// record on its item. Shared by `push_border` and the shadow desugar,
    /// which interns a recoloured copy.
    fn intern_normal_border(
        &mut self,
        mut border: di::NormalBorder,
        widths: LayoutSideOffsets,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
    ) -> (di::NormalBorder, interning::Handle<NormalBorderKey>) {
        // css-backgrounds-3 5.5: radii that do not fit the border box are
        // scaled back by a uniform ratio. Applied before the key is built, so
        // two borders that render identically after clamping share an entry.
        crate::key_types::ensure_no_corner_overlap(&mut border.radius, bounds.size());
        let key = NormalBorderKey::new(
            prim_key_common(common, bounds, EdgeMask::all()),
            NormalBorderPrim {
                border: border.into(),
                widths: widths.to_au(),
            },
        );
        (border, self.interners.intern(&key))
    }

    pub fn push_box_shadow(
        &mut self,
        common: &di::CommonItemProperties,
        box_bounds: LayoutRect,
        offset: LayoutVector2D,
        color: ColorF,
        blur_radius: f32,
        spread_radius: f32,
        border_radius: di::BorderRadius,
        shadow_radius: di::BorderRadius,
        clip_mode: di::BoxShadowClipMode,
    ) {
        // Zero-blur box-shadows desugar into a plain rectangle shaped by a
        // ClipOut/Clip rounded-rect pair, so the scene builder sees only
        // ordinary items instead of expanding a BoxShadow via extra clips.
        // Box-shadows with a real blur still use the quad/blur-cache path.
        if blur_radius == 0.0 {
            self.push_zero_blur_box_shadow(
                common,
                box_bounds,
                offset,
                color,
                spread_radius,
                border_radius,
                shadow_radius,
                clip_mode,
            );
            return;
        }

        if color.a == 0.0 {
            return;
        }

        // Inset shadows get smaller as spread radius increases.
        let spread_amount = match clip_mode {
            di::BoxShadowClipMode::Outset => spread_radius,
            di::BoxShadowClipMode::Inset => -spread_radius,
        };

        // Ensure the blur radius is somewhat sensible.
        let blur_radius = f32::min(blur_radius, di::MAX_BLUR_RADIUS);

        let (mut common, eso_offset) = self.normalize_common(common);

        // An outset shadow is drawn with default primitive flags rather than
        // the item's.
        if clip_mode == di::BoxShadowClipMode::Outset {
            common.flags = di::PrimitiveFlags::default();
        }

        let element_rect = self.shift_rect(box_bounds, eso_offset);

        // Where the shadow sits in the element's local space.
        let shadow_rect = element_rect
            .translate(offset)
            .inflate(spread_amount, spread_amount);

        // Room for the blurred region around it. Element clipping is handled
        // analytically in the shader.
        let blur_offset = (di::BLUR_SAMPLE_SCALE * blur_radius).ceil();

        let bounds = match clip_mode {
            di::BoxShadowClipMode::Outset => {
                // Certain spread-radii make the shadow invalid.
                if shadow_rect.is_empty() {
                    return;
                }
                shadow_rect.inflate(blur_offset, blur_offset)
            }
            di::BoxShadowClipMode::Inset => {
                // If the inner shadow rect contains the element rect, no pixels
                // will be shadowed.
                if border_radius.is_zero()
                    && shadow_rect
                        .inflate(-blur_radius, -blur_radius)
                        .contains_box(&element_rect)
                {
                    return;
                }
                element_rect
            }
        };

        // Every field is relative to the shadow's own rect, so the key does
        // not churn as the element moves; only `prim_rect` in the common data
        // does, and that is what the store's template carries.
        let key = BoxShadowKey::new(
            prim_key_common(&common, bounds, EdgeMask::all()),
            BoxShadow {
                color: color.into(),
                blur_radius: Au::from_f32_px(blur_radius),
                clip_mode,
                shadow_radius: shadow_radius.into(),
                element_radius: border_radius.into(),
                box_offset: offset.into(),
                spread_amount: Au::from_f32_px(spread_amount),
            },
        );

        let item = di::DisplayItem::BoxShadow(di::BoxShadowDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            box_shadow: self.interners.intern(&key),
        });

        self.push_item(&item);
    }

    /// Desugar a zero-blur box-shadow into a filled rectangle bounded by a
    /// rounded-rect `Clip` and (for the fake-border ring) carved out by an inner
    /// rounded-rect `ClipOut`. This replaces the scene builder's zero-blur fast
    /// path. Rects are left in the caller's layout space; each `define_*`/
    /// `push_rect` call applies the same scroll-offset normalization for
    /// `spatial_id`, so they stay aligned. An inset shadow's ClipOut carries the
    /// spread as its snap outset to keep the ring width even under motion
    /// (bug 2052033); an outset shadow's does not -- see that arm.
    fn push_zero_blur_box_shadow(
        &mut self,
        common: &di::CommonItemProperties,
        box_bounds: LayoutRect,
        offset: LayoutVector2D,
        color: ColorF,
        spread_radius: f32,
        border_radius: di::BorderRadius,
        shadow_radius: di::BorderRadius,
        clip_mode: di::BoxShadowClipMode,
    ) {
        use di::{BoxShadowClipMode, ClipMode, ComplexClipRegion};

        if color.a == 0.0 {
            return;
        }

        // Inset shadows get smaller as spread radius increases.
        let spread_amount = match clip_mode {
            BoxShadowClipMode::Outset => spread_radius,
            BoxShadowClipMode::Inset => -spread_radius,
        };

        // Trivial reject of box-shadows that are not visible.
        if offset == LayoutVector2D::zero() && spread_amount == 0.0 {
            return;
        }

        let shadow_rect = box_bounds
            .translate(offset)
            .inflate(spread_amount, spread_amount);
        let spatial_id = common.spatial_id;

        // A box-shadow's shape is a plain rounded rect, so its radii take the
        // css-backgrounds-3 5.5 overlap reduction. Spread shrinks the rect by
        // twice what it takes off the radii, so a negative spread routinely
        // leaves radii that no longer fit and must be scaled back.
        //
        // Do it here, at the producer. The rounded-rect clips these desugar to
        // are otherwise indistinguishable from the ones `background-clip`
        // produces, and those must *not* be reduced: they trace the inner
        // border edge, which css-backgrounds-3 4.4 defines as concentric with
        // the outer edge (bug 1830603). Chrome draws the same distinction.
        let normalized = |rect: &LayoutRect, radii: di::BorderRadius| {
            let mut radii = radii;
            crate::key_types::ensure_no_corner_overlap(&mut radii, rect.size());
            radii
        };
        let border_radius = normalized(&box_bounds, border_radius);
        let shadow_radius = normalized(&shadow_rect, shadow_radius);

        let shadow_inset = LayoutSideOffsets::new_all_same(-spread_amount);

        let mut clips: Vec<di::ClipId> = Vec::with_capacity(2);
        let (final_prim_rect, clip_radius, clip_inset) = match clip_mode {
            BoxShadowClipMode::Outset => {
                if shadow_rect.is_empty() {
                    return;
                }

                // Snap outset 0: unlike the inset arm below, this ClipOut is
                // already `box_bounds`, so there is no source rect to recover
                // and it must snap exactly like the element does. Anchoring it
                // (snap(box_bounds.inflate(spread)) inset by the spread) shifts
                // the edge off the element's own snapped position by up to a
                // pixel whenever `spread * device_scale` is fractional, leaving
                // a partial-coverage seam against anything the element paints
                // in the same colour -- a border or background abutting the
                // shadow (bug 2070481).
                clips.push(self.define_clip_rounded_rect_impl(
                    spatial_id,
                    ComplexClipRegion {
                        rect: box_bounds,
                        radii: border_radius,
                        inset: LayoutSideOffsets::zero(),
                        mode: ClipMode::ClipOut,
                    },
                    0.0,
                    false,
                ));

                (shadow_rect, shadow_radius, shadow_inset)
            }
            BoxShadowClipMode::Inset => {
                if !shadow_rect.is_empty() {
                    clips.push(self.define_clip_rounded_rect_impl(
                        spatial_id,
                        ComplexClipRegion {
                            rect: shadow_rect,
                            radii: shadow_radius,
                            inset: shadow_inset,
                            mode: ClipMode::ClipOut,
                        },
                        spread_radius,
                        false,
                    ));
                }

                (box_bounds, border_radius, LayoutSideOffsets::zero())
            }
        };

        // Outer Clip matches the rectangle and snaps normally (outset 0).
        clips.push(self.define_clip_rounded_rect_impl(
            spatial_id,
            ComplexClipRegion {
                rect: final_prim_rect,
                radii: clip_radius,
                inset: clip_inset,
                mode: ClipMode::Clip,
            },
            0.0,
            false,
        ));

        // Chain the shaping clips on top of the item's own clip chain.
        let parent = (common.clip_chain_id != di::ClipChainId::INVALID)
            .then_some(common.clip_chain_id);
        let clip_chain_id = self.define_clip_chain(parent, clips);

        let rect_common = di::CommonItemProperties {
            clip_rect: common.clip_rect,
            clip_chain_id,
            spatial_id,
            flags: common.flags,
        };
        self.push_rect_with_animation(
            &rect_common,
            final_prim_rect,
            PropertyBinding::Value(color),
        );
    }

    /// Pushes a linear gradient to be displayed.
    ///
    /// The gradient itself is described in the
    /// `gradient` parameter. It is drawn on
    /// a "tile" with the dimensions from `tile_size`.
    /// These tiles are now repeated to the right and
    /// to the bottom infinitely. If `tile_spacing`
    /// is not zero spacers with the given dimensions
    /// are inserted between the tiles as seams.
    ///
    /// The origin of the tiles is given in `layout.rect.origin`.
    /// If the gradient should only be displayed once limit
    /// the `layout.rect.size` to a single tile.
    /// The gradient is only visible within the local clip.
    pub fn push_gradient(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        gradient: di::Gradient,
        tile_size: LayoutSize,
        tile_spacing: LayoutSize,
        stops: &[di::GradientStop],
    ) {
        if !gradient.is_valid() {
            return;
        }

        let (common, offset) = self.normalize_common(common);
        let bounds = self.shift_rect(bounds, offset);

        let Some(handle) = self.intern_linear_gradient(
            bounds,
            &common,
            &gradient,
            tile_size,
            tile_spacing,
            stops,
        ) else {
            return;
        };

        self.push_item(&di::DisplayItem::Gradient(di::GradientDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            gradient: handle,
        }));
    }

    /// Run a standalone linear gradient through the geometry pipeline and
    /// intern the result. Returns the optimized rect to record the item with,
    /// or `None` if the gradient cannot contribute to the scene. The fast-path
    /// two-stop segment decomposition is not done here: it happens at prepare
    /// time, so segments tile against the snapped prim rect (see
    /// `decompose_axis_aligned_gradient`).
    fn intern_linear_gradient(
        &mut self,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
        gradient: &di::Gradient,
        tile_size: LayoutSize,
        tile_spacing: LayoutSize,
        stops: &[di::GradientStop],
    ) -> Option<interning::Handle<LinearGradientKey>> {
        let mut tile_size = resolve_tile_size(&bounds, tile_size);

        let mut prim_rect = bounds;
        let mut start = gradient.start;
        let mut end = gradient.end;
        optimize_linear_gradient(
            &mut prim_rect,
            &mut tile_size,
            tile_spacing,
            &common.clip_rect,
            &mut start,
            &mut end,
        );

        // A tile that rounds up to nothing covers no pixel.
        if tile_size.ceil().is_empty() {
            return None;
        }

        let prim = linear_gradient_prim(
            prim_rect,
            start,
            end,
            to_stop_keys(stops),
            gradient.extend_mode,
            gradient.alpha_mode,
            tile_size,
            tile_spacing,
            None,
        )?;

        let key = LinearGradientKey::new(
            prim_key_common(common, prim_rect, EdgeMask::all()),
            prim,
        );
        Some(self.interners.intern(&key))
    }

    /// Pushes a radial gradient to be displayed.
    ///
    /// See [`push_gradient`](#method.push_gradient) for explanation.
    pub fn push_radial_gradient(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        gradient: di::RadialGradient,
        tile_size: LayoutSize,
        tile_spacing: LayoutSize,
        stops: &[di::GradientStop],
    ) {
        if !gradient.is_valid() {
            return;
        }

        let (common, offset) = self.normalize_common(common);
        let bounds = self.shift_rect(bounds, offset);

        let Some(handle) = self.intern_radial_gradient(
            bounds,
            &common,
            &gradient,
            tile_size,
            tile_spacing,
            stops,
        ) else {
            return;
        };

        self.push_item(&di::DisplayItem::RadialGradient(di::RadialGradientDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            gradient: handle,
        }));
    }

    /// See `intern_linear_gradient`.
    ///
    /// A clamped radial gradient whose ellipse leaves wide constant-colour
    /// margins is shrunk to the interesting part, and the margins are pushed as
    /// solid rects. Each carries its own AA edge mask so its interior edges do
    /// not seam against the gradient, which is what
    /// `RectangleDisplayItem::transformed_aa_edges` is for.
    fn intern_radial_gradient(
        &mut self,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
        gradient: &di::RadialGradient,
        tile_size: LayoutSize,
        tile_spacing: LayoutSize,
        stops: &[di::GradientStop],
    ) -> Option<interning::Handle<RadialGradientKey>> {
        let mut tile_size = resolve_tile_size(&bounds, tile_size);
        let stop_keys = to_stop_keys(stops);

        let mut prim_rect = bounds;
        let mut center = gradient.center;
        let mut tile_spacing = tile_spacing;
        let mut aa_mask = EdgeMask::all();
        let mut margins: Vec<(LayoutRect, ColorU, EdgeMask)> = Vec::new();

        optimize_radial_gradient(
            &mut prim_rect,
            &mut tile_size,
            &mut center,
            &mut tile_spacing,
            &mut aa_mask,
            &common.clip_rect,
            gradient.radius,
            gradient.end_offset,
            gradient.extend_mode,
            &stop_keys,
            &mut |solid_rect, color, mask| margins.push((*solid_rect, color, mask)),
        );

        // Pushed before the gradient, and whether or not the gradient itself
        // survives the empty-tile reject below: a gradient that optimizes away
        // entirely is all margin. A transparent margin is dropped like any
        // other transparent rectangle.
        for (rect, color, mask) in margins {
            self.push_rect_prim(common, rect, PropertyBinding::Value(color.into()), mask);
        }

        // `radial_gradient_prim` runs this too but discards the rect it
        // produces, so the mutation has to happen out here.
        simplify_repeated_primitive(&tile_size, &mut tile_spacing, &mut prim_rect);

        // A tile that rounds up to nothing covers no pixel.
        if tile_size.ceil().is_empty() {
            return None;
        }

        let prim = radial_gradient_prim(
            prim_rect,
            center,
            gradient.start_offset * gradient.radius.width,
            gradient.end_offset * gradient.radius.width,
            gradient.radius.width / gradient.radius.height,
            stop_keys,
            gradient.extend_mode,
            gradient.alpha_mode,
            tile_size,
            tile_spacing,
            None,
        );

        // The mask is narrowed where a margin now covers an edge.
        let key = RadialGradientKey::new(prim_key_common(common, prim_rect, aa_mask), prim);
        Some(self.interners.intern(&key))
    }

    /// Pushes a conic gradient to be displayed.
    ///
    /// See [`push_gradient`](#method.push_gradient) for explanation.
    pub fn push_conic_gradient(
        &mut self,
        common: &di::CommonItemProperties,
        bounds: LayoutRect,
        gradient: di::ConicGradient,
        tile_size: LayoutSize,
        tile_spacing: LayoutSize,
        stops: &[di::GradientStop],
    ) {
        if !gradient.is_valid() {
            return;
        }

        let (common, offset) = self.normalize_common(common);
        let bounds = self.shift_rect(bounds, offset);

        let Some(handle) = self.intern_conic_gradient(
            bounds,
            &common,
            &gradient,
            tile_size,
            tile_spacing,
            stops,
        ) else {
            return;
        };

        self.push_item(&di::DisplayItem::ConicGradient(di::ConicGradientDisplayItem {
            spatial_id: common.spatial_id,
            clip_chain_id: common.clip_chain_id,
            gradient: handle,
        }));
    }

    /// See `intern_linear_gradient`.
    fn intern_conic_gradient(
        &mut self,
        bounds: LayoutRect,
        common: &di::CommonItemProperties,
        gradient: &di::ConicGradient,
        tile_size: LayoutSize,
        tile_spacing: LayoutSize,
        stops: &[di::GradientStop],
    ) -> Option<interning::Handle<ConicGradientKey>> {
        let tile_size = resolve_tile_size(&bounds, tile_size);

        let mut prim_rect = bounds;
        let clip_offset =
            apply_gradient_local_clip(&mut prim_rect, &tile_size, &tile_spacing, &common.clip_rect);

        // A tile that rounds up to nothing covers no pixel.
        if tile_size.ceil().is_empty() {
            return None;
        }

        let prim = conic_gradient_prim(
            prim_rect,
            gradient.center + clip_offset,
            gradient.angle,
            gradient.start_offset,
            gradient.end_offset,
            to_stop_keys(stops),
            gradient.extend_mode,
            gradient.alpha_mode,
            tile_size,
            tile_spacing,
            None,
        );

        let key = ConicGradientKey::new(
            prim_key_common(common, prim_rect, EdgeMask::all()),
            prim,
        );
        Some(self.interners.intern(&key))
    }

    pub fn define_reference_frame(
        &mut self,
        origin: LayoutPoint,
        parent_spatial_id: di::SpatialId,
        transform_style: di::TransformStyle,
        transform: PropertyBinding<LayoutTransform>,
        kind: di::ReferenceFrameKind,
    ) -> di::SpatialId {
        let parent_offset = self.accumulated_scroll_offset(parent_spatial_id);
        let id = self.generate_spatial_index();

        let descriptor = di::SpatialTreeItem::ReferenceFrame(di::ReferenceFrameDescriptor {
            parent_spatial_id,
            origin: self.shift_point(origin, parent_offset),
            reference_frame: di::ReferenceFrame {
                transform_style,
                transform: di::ReferenceTransformBinding::Static {
                    binding: transform,
                },
                kind,
                id,
            },
        });
        self.push_spatial_tree_item(&descriptor);
        // External scroll offset does not propagate across reference frames.
        self.record_scroll_offset(id, AuOffset::ZERO);

        id
    }

    pub fn define_computed_frame(
        &mut self,
        origin: LayoutPoint,
        parent_spatial_id: di::SpatialId,
        scale_from: Option<LayoutSize>,
        vertical_flip: bool,
        rotation: di::Rotation,
    ) -> di::SpatialId {
        let parent_offset = self.accumulated_scroll_offset(parent_spatial_id);
        let id = self.generate_spatial_index();

        let descriptor = di::SpatialTreeItem::ReferenceFrame(di::ReferenceFrameDescriptor {
            parent_spatial_id,
            origin: self.shift_point(origin, parent_offset),
            reference_frame: di::ReferenceFrame {
                transform_style: di::TransformStyle::Flat,
                transform: di::ReferenceTransformBinding::Computed {
                    scale_from,
                    vertical_flip,
                    rotation,
                },
                kind: di::ReferenceFrameKind::Transform {
                    is_2d_scale_translation: false,
                    should_snap: false,
                    paired_with_perspective: false,
                },
                id,
            },
        });
        self.push_spatial_tree_item(&descriptor);
        // External scroll offset does not propagate across reference frames.
        self.record_scroll_offset(id, AuOffset::ZERO);

        id
    }

    pub fn push_stacking_context(
        &mut self,
        spatial_id: di::SpatialId,
        prim_flags: di::PrimitiveFlags,
        clip_chain_id: Option<di::ClipChainId>,
        transform_style: di::TransformStyle,
        mix_blend_mode: di::MixBlendMode,
        filters: &[di::FilterOp],
        filter_datas: &[di::FilterData],
        raster_space: di::RasterSpace,
        flags: di::StackingContextFlags,
        snapshot: Option<di::SnapshotInfo>
    ) {
        if let Some(clip_chain_id) = clip_chain_id {
            self.check_clip_chain_id(clip_chain_id);
        }
        self.push_stacking_context_impl(
            spatial_id,
            prim_flags,
            clip_chain_id,
            transform_style,
            mix_blend_mode,
            filters,
            filter_datas,
            raster_space,
            flags,
            snapshot,
            LayoutVector2D::zero(),
        );
    }

    fn push_stacking_context_impl(
        &mut self,
        spatial_id: di::SpatialId,
        prim_flags: di::PrimitiveFlags,
        clip_chain_id: Option<di::ClipChainId>,
        transform_style: di::TransformStyle,
        mix_blend_mode: di::MixBlendMode,
        filters: &[di::FilterOp],
        filter_datas: &[di::FilterData],
        raster_space: di::RasterSpace,
        flags: di::StackingContextFlags,
        snapshot: Option<di::SnapshotInfo>,
        shadow_offset: LayoutVector2D,
    ) {
        self.push_filters(filters, filter_datas, spatial_id);

        // Resolve this context's raster space against its parent: a `Screen`
        // request inherits the parent, a `Local` request overrides a `Screen`
        // parent, and nested locals take the coarser of the two scales. The
        // resolved value is what goes in the item, so the scene builder does not
        // repeat the walk - see `StackingContext::raster_space`.
        let resolved_raster_space = match (self.raster_space_stack.last(), raster_space) {
            (None, _) => raster_space,
            (Some(parent), di::RasterSpace::Screen) => *parent,
            (Some(di::RasterSpace::Screen), space) => space,
            (Some(di::RasterSpace::Local(parent_scale)), di::RasterSpace::Local(scale)) => {
                di::RasterSpace::Local(parent_scale.max(scale))
            }
        };
        self.raster_space_stack.push(resolved_raster_space);

        let item = di::DisplayItem::PushStackingContext(di::PushStackingContextDisplayItem {
            spatial_id,
            snapshot,
            prim_flags,
            stacking_context: di::StackingContext {
                transform_style,
                mix_blend_mode,
                clip_chain_id,
                raster_space: resolved_raster_space,
                flags,
                shadow_offset,
            },
        });

        self.push_item(&item);
    }

    /// Helper for examples/ code.
    pub fn push_simple_stacking_context(
        &mut self,
        spatial_id: di::SpatialId,
        prim_flags: di::PrimitiveFlags,
    ) {
        self.push_simple_stacking_context_with_filters(
            spatial_id,
            prim_flags,
            &[],
            &[],
        );
    }

    /// Helper for examples/ code.
    pub fn push_simple_stacking_context_with_filters(
        &mut self,
        spatial_id: di::SpatialId,
        prim_flags: di::PrimitiveFlags,
        filters: &[di::FilterOp],
        filter_datas: &[di::FilterData],
    ) {
        self.push_stacking_context(
            spatial_id,
            prim_flags,
            None,
            di::TransformStyle::Flat,
            di::MixBlendMode::Normal,
            filters,
            filter_datas,
            di::RasterSpace::Screen,
            di::StackingContextFlags::empty(),
            None,
        );
    }

    pub fn pop_stacking_context(&mut self) {
        self.raster_space_stack.pop().expect("popped more stacking contexts than were pushed");
        self.push_item(&di::DisplayItem::PopStackingContext);
    }

    pub fn push_backdrop_filter(
        &mut self,
        common: &di::CommonItemProperties,
        filters: &[di::FilterOp],
        filter_datas: &[di::FilterData],
    ) {
        // The subregions are normalized against `common.spatial_id`, the same
        // node as the item geometry below. A backdrop filter's picture composites
        // in backdrop-root space instead, but that is a difference of *spatial
        // node*, which frame building maps through the spatial tree
        // (`SurfaceInfo::svgfe_source_map`) - not a reason to author subregion
        // and geometry in different coordinate spaces (bug 1975275).
        self.push_filters(filters, filter_datas, common.spatial_id);

        let (common, _offset) = self.normalize_common(common);
        let item = di::DisplayItem::BackdropFilter(di::BackdropFilterDisplayItem {
            common,
        });
        self.push_item(&item);
    }

    /// Write the filter ops and filter data consumed by the stacking context or
    /// backdrop filter pushed immediately after this.
    ///
    /// SVGFE filter-graph subregions are the only absolutely-positioned filter
    /// geometry, so they are normalized by the accumulated external scroll offset
    /// for `spatial_id`, exactly like the primitives the graph operates on. This
    /// is the only way to push filters, so the normalization cannot be bypassed:
    /// authoring a subregion in a different space from the geometry it applies to
    /// was bug 1975275.
    fn push_filters(
        &mut self,
        filters: &[di::FilterOp],
        filter_datas: &[di::FilterData],
        spatial_id: di::SpatialId,
    ) {
        let offset = self.accumulated_scroll_offset(spatial_id);
        let normalized = if offset.is_zero() {
            // Common case: nothing to shift, so don't clone the filter list.
            None
        } else {
            let grid = self.au_grid;
            let off_grid = &mut self.off_grid_coords;
            let mut filters = filters.to_vec();
            for filter in &mut filters {
                if let Some(node) = filter.svgfe_node_mut() {
                    node.subregion = grid.rect(node.subregion, offset, off_grid);
                }
            }
            Some(filters)
        };
        let filters = normalized.as_deref().unwrap_or(filters);

        if !filters.is_empty() {
            self.push_item(&di::DisplayItem::SetFilterOps);
            self.push_iter(filters);
        }

        for filter_data in filter_datas {
            let func_types = [
                filter_data.func_r_type, filter_data.func_g_type,
                filter_data.func_b_type, filter_data.func_a_type];
            self.push_item(&di::DisplayItem::SetFilterData);
            self.push_iter(func_types);
            self.push_iter(&filter_data.r_values);
            self.push_iter(&filter_data.g_values);
            self.push_iter(&filter_data.b_values);
            self.push_iter(&filter_data.a_values);
        }
    }

    pub fn push_debug(&mut self, val: u32) {
        self.push_item(&di::DisplayItem::DebugMarker(val));
    }

    fn generate_clip_index(&mut self) -> di::ClipId {
        self.next_clip_index += 1;
        di::ClipId(self.next_clip_index - 1, self.pipeline_id)
    }

    fn generate_spatial_index(&mut self) -> di::SpatialId {
        self.next_spatial_index += 1;
        di::SpatialId::new(self.next_spatial_index - 1, self.pipeline_id)
    }

    /// Panic when an item references a clip chain of this pipeline that has
    /// not been defined yet (bug 2055982).
    #[cfg(feature = "gecko_nightly")]
    fn check_clip_chain_id(&self, id: di::ClipChainId) {
        if id != di::ClipChainId::INVALID &&
           id.1 == self.pipeline_id &&
           id.0 >= self.next_clip_chain_id {
            panic!(
                "webrender: item references undefined clip-chain {:?} (next_clip_chain_id={})",
                id,
                self.next_clip_chain_id,
            );
        }
    }

    #[cfg(not(feature = "gecko_nightly"))]
    #[inline(always)]
    fn check_clip_chain_id(&self, _id: di::ClipChainId) {}

    fn generate_clip_chain_id(&mut self) -> di::ClipChainId {
        self.next_clip_chain_id += 1;
        di::ClipChainId(self.next_clip_chain_id - 1, self.pipeline_id)
    }

    /// Accumulated external scroll offset for `spatial_id` (zero for the
    /// implicit pipeline roots and any untracked node). A single-entry cache
    /// short-circuits the common case of consecutive items sharing a spatial
    /// node, avoiding a hash per item.
    fn accumulated_scroll_offset(&mut self, spatial_id: di::SpatialId) -> AuOffset {
        if let Some((cached_id, cached_offset)) = self.last_scroll_offset {
            if cached_id == spatial_id {
                return cached_offset;
            }
        }
        let offset = self.spatial_offsets
            .get(&spatial_id)
            .copied()
            .unwrap_or(AuOffset::ZERO);
        self.last_scroll_offset = Some((spatial_id, offset));
        offset
    }

    /// The accumulated external scroll offset for `spatial_id`, in this list's
    /// pixels: what `normalize_rect` adds to an item to move it from the
    /// pre-scrolled coordinates it was authored in to the scroll-invariant ones
    /// it is snapped in. Lets an embedder that predicts that snapping use the
    /// same accumulation rather than re-derive it.
    pub fn accumulated_scroll_offset_px(
        &mut self,
        spatial_id: di::SpatialId,
    ) -> LayoutVector2D {
        let offset = self.accumulated_scroll_offset(spatial_id);
        let grid = self.au_grid;
        LayoutVector2D::new(grid.from_au(offset.x as f64), grid.from_au(offset.y as f64))
    }

    /// Record the accumulated external scroll offset for a freshly-defined
    /// spatial node.
    fn record_scroll_offset(&mut self, spatial_id: di::SpatialId, offset: AuOffset) {
        self.spatial_offsets.insert(spatial_id, offset);
    }

    /// Translate a rect from Gecko's pre-scrolled (painted) coordinates into
    /// the normalized, scroll-invariant space WebRender interns in, by adding
    /// the accumulated external scroll offset for `spatial_id`.
    fn normalize_rect(&mut self, rect: LayoutRect, spatial_id: di::SpatialId) -> LayoutRect {
        let offset = self.accumulated_scroll_offset(spatial_id);
        self.shift_rect(rect, offset)
    }

    /// Apply an accumulated app-unit offset to a rect on this list's grid.
    fn shift_rect(&mut self, rect: LayoutRect, offset: AuOffset) -> LayoutRect {
        if offset.is_zero() {
            return rect;
        }
        let grid = self.au_grid;
        grid.rect(rect, offset, &mut self.off_grid_coords)
    }

    fn shift_point(&mut self, point: LayoutPoint, offset: AuOffset) -> LayoutPoint {
        if offset.is_zero() {
            return point;
        }
        let grid = self.au_grid;
        grid.point(point, offset, &mut self.off_grid_coords)
    }

    /// As `normalize_rect`, but for the common-properties chokepoint: returns a
    /// copy with `clip_rect` normalized, plus the offset to apply to the item's
    /// own geometry (bounds, glyphs, ...).
    fn normalize_common(
        &mut self,
        common: &di::CommonItemProperties,
    ) -> (di::CommonItemProperties, AuOffset) {
        self.check_clip_chain_id(common.clip_chain_id);
        let offset = self.accumulated_scroll_offset(common.spatial_id);
        let mut common = *common;
        common.clip_rect = self.shift_rect(common.clip_rect, offset);
        (common, offset)
    }

    pub fn define_scroll_frame(
        &mut self,
        parent_space: di::SpatialId,
        external_id: di::ExternalScrollId,
        content_rect: LayoutRect,
        frame_rect: LayoutRect,
        external_scroll_offset: LayoutVector2D,
        scroll_offset_generation: APZScrollGeneration,
        has_scroll_linked_effect: HasScrollLinkedEffect,
    ) -> di::SpatialId {
        let parent_offset = self.accumulated_scroll_offset(parent_space);
        let scroll_frame_id = self.generate_spatial_index();
        // Accumulated in app units so the sum down the spatial tree is integral
        // and exact. The offset itself is still sent to WebRender verbatim: it is
        // re-applied at frame time against the *transform*, not against these
        // coordinates, so it must not be altered here (rounding it is what
        // apz.rounded_external_scroll_offset did, and it desynchronised the two
        // halves of the round trip).
        let eso_au = {
            let grid = self.au_grid;
            grid.vec_to_au(external_scroll_offset, &mut self.off_grid_coords)
        };

        // `content_rect`'s origin is discarded by the scene builder (only its
        // size is used), so it needs no normalization.
        let descriptor = di::SpatialTreeItem::ScrollFrame(di::ScrollFrameDescriptor {
            content_rect,
            frame_rect: self.normalize_rect(frame_rect, parent_space),
            parent_space,
            scroll_frame_id,
            external_id,
            external_scroll_offset,
            scroll_offset_generation,
            has_scroll_linked_effect,
        });

        self.push_spatial_tree_item(&descriptor);
        self.record_scroll_offset(scroll_frame_id, parent_offset + eso_au);

        scroll_frame_id
    }

    pub fn define_clip_chain<I>(
        &mut self,
        parent: Option<di::ClipChainId>,
        clips: I,
    ) -> di::ClipChainId
    where
        I: IntoIterator<Item = di::ClipId>,
        I::IntoIter: ExactSizeIterator + Clone,
    {
        if let Some(parent) = parent {
            self.check_clip_chain_id(parent);
        }
        let id = self.generate_clip_chain_id();
        self.push_item(&di::DisplayItem::ClipChain(di::ClipChainItem { id, parent }));
        self.push_iter(clips);
        id
    }

    pub fn define_clip_image_mask(
        &mut self,
        spatial_id: di::SpatialId,
        image_mask: di::ImageMask,
        points: &[LayoutPoint],
        fill_rule: di::FillRule,
    ) -> di::ClipId {
        let id = self.generate_clip_index();
        let rect = self.normalize_rect(image_mask.rect, spatial_id);

        // Three points is the minimum for a polygon; fewer means a plain mask.
        // The points are relative to the mask rect's origin, not in the
        // spatial node's space (see `polygon_contains_point`), so they carry
        // no external scroll offset and are interned as given.
        let polygon = if points.len() >= 3 {
            Some(self.interners.intern(&PolygonKey::new(points, fill_rule)))
        } else {
            None
        };
        let clip = self.interners.intern(&ClipItemKey {
            kind: ClipItemKeyKind::image_mask(&image_mask, polygon),
        });

        self.push_item(&di::DisplayItem::ImageMaskClip(di::ImageMaskClipDisplayItem {
            id,
            spatial_id,
            rect,
            clip,
        }));
        id
    }

    pub fn define_clip_path(
        &mut self,
        spatial_id: di::SpatialId,
        path: &Path,
        rect: LayoutRect,
        fill_rule: di::FillRule,
    ) -> di::ClipId {
        let id = self.generate_clip_index();
        let rect = self.normalize_rect(rect, spatial_id);
        let path = self.interners.intern(path);
        let clip = self.interners.intern(&ClipItemKey {
            kind: ClipItemKeyKind::Path(path, fill_rule, rect.min.to_au()),
        });

        self.push_item(&di::DisplayItem::PathClip(di::PathClipDisplayItem {
            id,
            spatial_id,
            rect,
            clip,
        }));
        id
    }

    pub fn define_clip_rect(
        &mut self,
        spatial_id: di::SpatialId,
        clip_rect: LayoutRect,
    ) -> di::ClipId {
        self.define_clip_rect_impl(spatial_id, clip_rect, false)
    }

    /// As `define_clip_rect`, but the clip is not snapped to the device pixel
    /// grid (see `RectClipDisplayItem::anti_aliased`).
    pub fn define_anti_aliased_clip_rect(
        &mut self,
        spatial_id: di::SpatialId,
        clip_rect: LayoutRect,
    ) -> di::ClipId {
        self.define_clip_rect_impl(spatial_id, clip_rect, true)
    }

    fn define_clip_rect_impl(
        &mut self,
        spatial_id: di::SpatialId,
        clip_rect: LayoutRect,
        anti_aliased: bool,
    ) -> di::ClipId {
        let id = self.generate_clip_index();
        let clip_rect = self.normalize_rect(clip_rect, spatial_id);
        let clip = self.intern_rect_clip();

        self.push_item(&di::DisplayItem::RectClip(di::RectClipDisplayItem {
            id,
            spatial_id,
            clip_rect,
            clip,
            anti_aliased,
        }));
        id
    }

    /// Every rectangle clip in clip mode is the same shape, so this is one
    /// entry per builder however many clips it defines.
    fn intern_rect_clip(&mut self) -> interning::Handle<ClipItemKey> {
        self.interners.intern(&ClipItemKey {
            kind: ClipItemKeyKind::rectangle(di::ClipMode::Clip),
        })
    }

    pub fn define_clip_rounded_rect(
        &mut self,
        spatial_id: di::SpatialId,
        clip: di::ComplexClipRegion,
    ) -> di::ClipId {
        self.define_clip_rounded_rect_impl(spatial_id, clip, 0.0, false)
    }

    /// As `define_clip_rounded_rect`, but the clip is not snapped to the device
    /// pixel grid (see `RectClipDisplayItem::anti_aliased`).
    pub fn define_anti_aliased_clip_rounded_rect(
        &mut self,
        spatial_id: di::SpatialId,
        clip: di::ComplexClipRegion,
    ) -> di::ClipId {
        self.define_clip_rounded_rect_impl(spatial_id, clip, 0.0, true)
    }

    /// As `define_clip_rounded_rect`, but with a `snap_outset` for the internal
    /// zero-blur box-shadow desugar (see `RoundedRectClipDisplayItem`).
    fn define_clip_rounded_rect_impl(
        &mut self,
        spatial_id: di::SpatialId,
        clip: di::ComplexClipRegion,
        snap_outset: f32,
        anti_aliased: bool,
    ) -> di::ClipId {
        let id = self.generate_clip_index();
        let rect = self.normalize_rect(clip.rect, spatial_id);
        let clip = self.interners.intern(&ClipItemKey {
            kind: ClipItemKeyKind::rounded_rect(clip.radii, clip.inset, clip.mode),
        });

        self.push_item(&di::DisplayItem::RoundedRectClip(di::RoundedRectClipDisplayItem {
            id,
            spatial_id,
            rect,
            clip,
            snap_outset,
            anti_aliased,
        }));
        id
    }

    pub fn define_clip_border(
        &mut self,
        spatial_id: di::SpatialId,
        clip_rect: LayoutRect,
        border: di::NormalBorder,
        widths: LayoutSideOffsets,
    ) -> di::ClipId {
        let id = self.generate_clip_index();
        let clip_rect = self.normalize_rect(clip_rect, spatial_id);
        let clip = self.interners.intern(&ClipItemKey {
            kind: ClipItemKeyKind::Border(BorderClipKey::new(&border, widths)),
        });
        self.push_item(&di::DisplayItem::BorderClip(di::BorderClipDisplayItem {
            id,
            spatial_id,
            clip_rect,
            clip,
        }));
        id
    }

    pub fn define_sticky_frame(
        &mut self,
        parent_spatial_id: di::SpatialId,
        frame_rect: LayoutRect,
        margins: SideOffsets2D<Option<f32>, LayoutPixel>,
        vertical_offset_bounds: di::StickyOffsetBounds,
        horizontal_offset_bounds: di::StickyOffsetBounds,
        previously_applied_offset: LayoutVector2D,
        // TODO: The caller only ever passes an identity transform.
        // Could we pass just an (optional) animation id instead?
        transform: Option<PropertyBinding<LayoutTransform>>
    ) -> di::SpatialId {
        // Fold the sticky frame's already-applied offset into the accumulated
        // offset so the frame rect (and all descendants) are normalized to the
        // item's natural, unstuck position. WebRender then computes the full
        // sticky offset at frame time and no longer needs the applied offset.
        let parent_offset = self.accumulated_scroll_offset(parent_spatial_id);
        // Only used for normalization; not sent to WebRender at all any more.
        let pao_au = {
            let grid = self.au_grid;
            grid.vec_to_au(previously_applied_offset, &mut self.off_grid_coords)
        };
        let node_offset = parent_offset - pao_au;
        let id = self.generate_spatial_index();

        let descriptor = di::SpatialTreeItem::StickyFrame(di::StickyFrameDescriptor {
            parent_spatial_id,
            id,
            bounds: self.shift_rect(frame_rect, node_offset),
            margins,
            vertical_offset_bounds,
            horizontal_offset_bounds,
            transform,
        });

        self.push_spatial_tree_item(&descriptor);
        self.record_scroll_offset(id, node_offset);
        id
    }

    pub fn push_iframe(
        &mut self,
        bounds: LayoutRect,
        clip_rect: LayoutRect,
        space_and_clip: &di::SpaceAndClipInfo,
        pipeline_id: PipelineId,
        ignore_missing_pipeline: bool
    ) {
        self.check_clip_chain_id(space_and_clip.clip_chain_id);
        let offset = self.accumulated_scroll_offset(space_and_clip.spatial_id);
        let clip = self.intern_rect_clip();
        let item = di::DisplayItem::Iframe(di::IframeDisplayItem {
            bounds: self.shift_rect(bounds, offset),
            clip_rect: self.shift_rect(clip_rect, offset),
            clip,
            space_and_clip: *space_and_clip,
            pipeline_id,
            ignore_missing_pipeline,
        });
        self.push_item(&item);
    }

    pub fn push_shadow(
        &mut self,
        space_and_clip: &di::SpaceAndClipInfo,
        shadow: di::Shadow,
        should_inflate: bool,
    ) {
        self.check_clip_chain_id(space_and_clip.clip_chain_id);
        // Record the shadow as a typed descriptor. The first `push_shadow`
        // opens the scope (makes `pending_shadows` non-empty), so the shadowed
        // content that follows is captured until `pop_all_shadows`, which
        // desugars the shadows into blur stacking contexts. `should_inflate` is
        // carried through to the emitted blur.
        self.pending_shadows.push(PendingShadow {
            space_and_clip: *space_and_clip,
            shadow,
            should_inflate,
        });
    }

    pub fn pop_all_shadows(&mut self) {
        assert!(!self.pending_shadows.is_empty(), "pop_all_shadows without a matching push_shadow");
        self.desugar_shadow_scope();
    }

    /// Desugar the captured shadow scope into standard display items: a blur
    /// stacking context per shadow holding offset/recolored copies of the
    /// shadowable content, followed by the original content unchanged. This
    /// replaces the scene builder's shadow expansion. Subpixel AA is disabled
    /// automatically because a blur is a `Filter` picture, which forces
    /// `SubpixelMode::Deny`, so the stacking context keeps `RasterSpace::Screen`
    /// like the scene builder's shadow picture did.
    fn desugar_shadow_scope(&mut self) {
        // A drawable item plus, for a primitive that casts a shadow, what its
        // key was built from, which its item does not carry.
        struct DrawEntry {
            item: di::DisplayItem,
            key: Option<CapturedPrim>,
        }
        enum Parsed {
            // A clip / clip-chain definition. Re-emitted verbatim (preserving
            // its id, which `define_*` would not) *before* the shadows, so both
            // the shadow copies and the originals can reference clips that were
            // defined inside the scope.
            Definition {
                item: di::DisplayItem,
                clip_ids: Vec<di::ClipId>,
            },
            Draw(DrawEntry),
        }

        // Take the shadows and the captured content out so `self` is free for
        // re-emission. Emptying `pending_shadows` also closes the scope, so the
        // re-emitted items below go to `items_data` rather than being captured
        // again. The capture buffer is restored (cleared) afterwards for reuse.
        let shadows = mem::take(&mut self.pending_shadows);
        let mut captured = mem::take(&mut self.shadow_capture);
        ensure_red_zone::<di::DisplayItem>(&mut captured);
        let mut captured_keys = mem::take(&mut self.shadow_capture_keys).into_iter();

        let mut parsed: Vec<Parsed> = Vec::new();
        {
            let mut iter = BuiltDisplayListIter::new(&captured);
            while let Some(item) = iter.next() {
                parsed.push(match item.item() {
                    def @ (di::DisplayItem::RectClip(..)
                    | di::DisplayItem::RoundedRectClip(..)
                    | di::DisplayItem::BorderClip(..)
                    | di::DisplayItem::ImageMaskClip(..)
                    | di::DisplayItem::PathClip(..)
                    | di::DisplayItem::ClipChain(..)) => Parsed::Definition {
                        item: *def,
                        clip_ids: item.clip_chain_items().iter().collect(),
                    },
                    draw => Parsed::Draw(DrawEntry {
                        item: *draw,
                        // One entry per captured primitive that casts a shadow,
                        // in capture order.
                        key: match draw {
                            di::DisplayItem::Rectangle(..)
                            | di::DisplayItem::Line(..)
                            | di::DisplayItem::Image(..)
                            | di::DisplayItem::Text(..) => Some(
                                captured_keys.next().expect("primitive item without its captured key"),
                            ),
                            di::DisplayItem::Border(info)
                                if matches!(info.details, di::BorderKind::Normal(..)) =>
                            {
                                Some(captured_keys.next().expect("normal border item without its captured key"))
                            }
                            _ => None,
                        },
                    }),
                });
            }
        }

        // 1. Clip / clip-chain definitions, verbatim and in order, before the
        //    shadows so their ids resolve for both copies and originals.
        for p in &parsed {
            if let Parsed::Definition { item, clip_ids } = p {
                self.push_item(item);
                if matches!(item, di::DisplayItem::ClipChain(..)) {
                    self.push_iter(clip_ids);
                }
            }
        }

        // 2. A blur stacking context per shadow, holding offset/recolored copies
        //    of the drawable content.
        for shadow in &shadows {
            let s = &shadow.shadow;
            let std_deviation = s.blur_radius * 0.5;
            let blur = [di::FilterOp::Blur(std_deviation, std_deviation, shadow.should_inflate)];
            let blurred = s.blur_radius > 0.0;
            let filters: &[di::FilterOp] = if blurred { &blur } else { &[] };
            let shadow_mode = if blurred {
                di::GlyphShadowMode::Blurred
            } else {
                di::GlyphShadowMode::Unblurred
            };

            // Clip the blur stacking context (i.e. the picture), not the offset
            // copies inside it. This mirrors the old scene-builder shadow
            // expansion, where the shadow's clip applied to the composited blur
            // picture while the shadowed primitives were rasterized unclipped.
            // For a blurred shadow this is what produces a hard clip edge:
            // clipping the copies *before* the blur would let the blur soften
            // the clip boundary (a coverage seam / bleed), whereas clipping the
            // picture cuts the already-blurred (locally uniform) result.
            let sc_clip = shadow.space_and_clip.clip_chain_id;
            let sc_clip = (sc_clip != di::ClipChainId::INVALID).then_some(sc_clip);

            // The scene builder snaps the copies relative to the original
            // content using `shadow_offset` (bug 2076646).
            self.push_stacking_context_impl(
                shadow.space_and_clip.spatial_id,
                di::PrimitiveFlags::default(),
                sc_clip,
                di::TransformStyle::Flat,
                di::MixBlendMode::Normal,
                filters,
                &[],
                di::RasterSpace::Screen,
                di::StackingContextFlags::empty(),
                None,
                s.offset,
            );

            // A transparent shadow colour makes every text, rectangle and
            // line copy invisible; images and borders take it as a tint and
            // still draw.
            let copies_visible = color_is_visible(s.color);

            for p in &parsed {
                if let Parsed::Draw(entry) = p {
                    if !copies_visible
                        && matches!(
                            entry.item,
                            di::DisplayItem::Text(..)
                                | di::DisplayItem::Rectangle(..)
                                | di::DisplayItem::Line(..)
                        )
                    {
                        continue;
                    }
                    // Every other kind is dropped from the shadow, as the scene
                    // builder's old `CreateShadow` impls did.
                    if let Some(ref captured) = entry.key {
                        let copy = self.intern_shadow_copy(captured, s.offset, s.color, shadow_mode);
                        self.push_item(&copy);
                    }
                }
            }

            self.pop_stacking_context();
        }

        // 3. The original (unshadowed) content, drawn on top of the shadows.
        //    An invisible original was captured only so it could cast a shadow;
        //    a rectangle's says so by carrying no handle.
        for p in &parsed {
            if let Parsed::Draw(entry) = p {
                let visible = match entry.item {
                    di::DisplayItem::Text(ref info) => info.text_run != interning::Handle::INVALID,
                    di::DisplayItem::Rectangle(ref info) => info.rect != interning::Handle::INVALID,
                    di::DisplayItem::Line(ref info) => info.line != interning::Handle::INVALID,
                    _ => true,
                };
                if !visible {
                    continue;
                }

                self.push_item(&entry.item);
            }
        }

        debug_assert!(captured_keys.next().is_none(), "captured key without its item");
        captured.clear();
        self.shadow_capture = captured;
        // `pending_shadows` was emptied by the take above and is left empty,
        // which closes the shadow scope.
    }

    /// Intern the shadow copy of a captured primitive: geometry translated by
    /// `offset`, clip chain dropped and colour replaced by `color`. The clip
    /// chain goes because the shadow's clip is applied to the enclosing blur
    /// picture, so the copy inside must be unclipped, as the old scene builder
    /// rasterized shadowed primitives unclipped and clipped the composited
    /// picture. A text copy also takes the shadow mode, and its glyphs, being
    /// relative to the bounds origin, follow the translated bounds.
    fn intern_shadow_copy(
        &mut self,
        captured: &CapturedPrim,
        offset: LayoutVector2D,
        color: ColorF,
        shadow_mode: di::GlyphShadowMode,
    ) -> di::DisplayItem {
        let common = shadow_copy_common(captured.common, offset);
        let bounds = captured.bounds.translate(offset);
        match captured.key {
            CapturedKey::Rectangle { transformed_aa_edges } => {
                let rect = self.intern_rect(
                    PropertyBinding::Value(color),
                    bounds,
                    &common,
                    transformed_aa_edges,
                );
                di::DisplayItem::Rectangle(di::RectangleDisplayItem {
                    spatial_id: common.spatial_id,
                    clip_chain_id: common.clip_chain_id,
                    rect,
                })
            }
            CapturedKey::Image(ref image) => {
                let image = self.intern_image(
                    &Image { color: color.into(), ..image.clone() },
                    bounds,
                    &common,
                );
                di::DisplayItem::Image(di::ImageDisplayItem {
                    spatial_id: common.spatial_id,
                    clip_chain_id: common.clip_chain_id,
                    image,
                })
            }
            CapturedKey::NormalBorder { border, widths } => {
                let (_, handle) = self.intern_normal_border(
                    border.with_color(color),
                    widths,
                    bounds,
                    &common,
                );
                di::DisplayItem::Border(di::BorderDisplayItem {
                    spatial_id: common.spatial_id,
                    clip_chain_id: common.clip_chain_id,
                    details: di::BorderKind::Normal(handle),
                })
            }
            CapturedKey::Text(ref text) => {
                let mut glyphs = mem::take(&mut self.glyph_scratch);
                glyphs.clear();
                glyphs.extend_from_slice(&text.glyphs);
                let text_run = self.intern_text_run(
                    &mut glyphs,
                    bounds,
                    &common,
                    text.font_key,
                    color,
                    text.glyph_options,
                    shadow_mode,
                );
                self.glyph_scratch = glyphs;
                di::DisplayItem::Text(di::TextDisplayItem {
                    spatial_id: common.spatial_id,
                    clip_chain_id: common.clip_chain_id,
                    text_run,
                })
            }
            CapturedKey::Line(ref decoration) => {
                let line = self.intern_line(
                    &LineDecoration { color: color.into(), ..decoration.clone() },
                    bounds,
                    &common,
                );
                di::DisplayItem::Line(di::LineDisplayItem {
                    spatial_id: common.spatial_id,
                    clip_chain_id: common.clip_chain_id,
                    line,
                })
            }
        }
    }

    /// Start a display list. `au_per_dev_px` is the caller's app-units-per-device
    /// pixel (Gecko: `nsPresContext::AppUnitsPerDevPixel`), the grid its
    /// coordinates are authored on; scroll offset normalization is done in whole
    /// app units on that grid so it is exact. Taken here rather than at
    /// construction because the builder is reused across paints while the grid
    /// changes with device scale and full zoom.
    pub fn begin(&mut self, au_per_dev_px: f32) {
        assert_eq!(self.state, BuildState::Idle);
        self.state = BuildState::Build;
        self.builder_start_time = zeitstempel::now();
        self.reset();
        self.au_grid = AuGrid::new(au_per_dev_px);
        self.interners.begin_build();
    }

    pub fn end(&mut self) -> (PipelineId, BuiltDisplayList) {
        assert_eq!(self.state, BuildState::Build);
        assert!(self.save_state.is_none(), "Finalized DisplayListBuilder with a pending save");

        if let Some(content) = self.serialized_content_buffer.take() {
            println!("-- WebRender display list for {:?} --\n{}",
                self.pipeline_id, content);
        }

        // Add `DisplayItem::max_size` zone of zeroes to the end of display list
        // so there is at least this amount available in the display list during
        // serialization.
        ensure_red_zone::<di::DisplayItem>(&mut self.payload.items_data);
        ensure_red_zone::<di::SpatialTreeItem>(&mut self.payload.spatial_tree);

        // While the first display list after tab-switch can be large, the
        // following ones are always smaller thanks to interning. We attempt
        // to reserve the same capacity again, although it may fail. Memory
        // pressure events will cause us to release our buffers if we ask for
        // too much. See bug 1531819 for related OOM issues.
        let next_capacity = DisplayListCapacity {
            items_size: self.payload.items_data.len(),
            spatial_tree_size: self.payload.spatial_tree.len(),
        };
        let payload = mem::replace(
            &mut self.payload,
            DisplayListPayload::new(next_capacity),
        );
        let end_time = zeitstempel::now();

        // Close the build on every interner: collect stale entries and take the
        // delta the receiver needs. Must happen exactly once per build.
        let delta = self.interners.end_build();

        self.state = BuildState::Idle;

        (
            self.pipeline_id,
            BuiltDisplayList {
                descriptor: BuiltDisplayListDescriptor {
                    gecko_display_list_type: GeckoDisplayListType::None,
                    builder_start_time: self.builder_start_time,
                    builder_finish_time: end_time,
                    send_start_time: end_time,
                    total_clip_nodes: self.next_clip_index,
                    total_spatial_nodes: self.next_spatial_index,
                    off_grid_coords: self.off_grid_coords,
                },
                payload,
                delta,
            },
        )
    }
}

#[cfg(test)]
mod parse_failure_tests {
    use super::*;

    #[test]
    #[should_panic(expected = "overruns")]
    fn a_corrupt_slice_length_reports_where_it_failed() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);
        builder.define_clip_chain(None, [di::ClipId::root(PipelineId::dummy())]);
        let (_, mut dl) = builder.end();

        let data = &dl.payload.items_data;
        let mut offset = 0;
        let mut item = di::DisplayItem::PopStackingContext;
        loop {
            let rest = peek_from_slice(&data[offset..], &mut item);
            if let di::DisplayItem::ClipChain(_) = item {
                offset = data.len() - rest.len();
                break;
            }
            let mut iter = BuiltDisplayListIter::new(&data[offset..]);
            iter.next_raw().expect("no clip chain in the display list");
            offset = data.len() - iter.data.len();
        }

        let bogus_len: usize = 0x100_0000_0040;
        dl.payload.items_data[offset..offset + mem::size_of::<usize>()]
            .copy_from_slice(&bogus_len.to_ne_bytes());

        let mut iter = dl.iter_with_context(DlParseContext {
            pipeline_id: Some(PipelineId::dummy()),
            built_before: true,
        });
        while iter.next().is_some() {}
    }
}

#[cfg(test)]
mod rectangle_interning_tests {
    use super::*;

    const BOUNDS: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 0.0),
        max: LayoutPoint::new(100.0, 50.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    fn rect_items(dl: &BuiltDisplayList) -> Vec<di::RectangleDisplayItem> {
        let mut items = Vec::new();
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if let di::DisplayItem::Rectangle(info) = item.item() {
                items.push(*info);
            }
        }
        items
    }

    fn push_shadow(builder: &mut DisplayListBuilder, color: ColorF) {
        let space_and_clip = di::SpaceAndClipInfo {
            spatial_id: di::SpatialId::root_scroll_node(PipelineId::dummy()),
            clip_chain_id: di::ClipChainId::INVALID,
        };
        builder.push_shadow(
            &space_and_clip,
            di::Shadow {
                offset: LayoutVector2D::new(4.0, 4.0),
                color,
                blur_radius: 0.0,
            },
            true,
        );
    }

    #[test]
    fn identical_rects_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        builder.push_rect(&common(), BOUNDS, ColorF::BLACK);
        builder.push_rect(&common(), BOUNDS, ColorF::BLACK);
        builder.push_rect(&common(), BOUNDS, ColorF::WHITE);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().rectangles.adds.len(), 2, "colour is part of the key");
        let items = rect_items(&dl);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].rect, items[1].rect);
        assert_ne!(items[0].rect, items[2].rect);
    }

    #[test]
    fn a_retained_builder_sends_no_adds_for_unchanged_rects() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);
        builder.push_rect(&common(), BOUNDS, ColorF::BLACK);
        let (_, first) = builder.end();

        builder.begin(60.0);
        builder.push_rect(&common(), BOUNDS, ColorF::BLACK);
        let (_, second) = builder.end();

        assert_eq!(first.delta().rectangles.adds.len(), 1);
        assert!(second.delta().rectangles.is_empty(), "the second build re-sent the entry");
        assert_eq!(rect_items(&first)[0].rect, rect_items(&second)[0].rect);
    }

    #[test]
    fn a_transparent_rect_is_dropped_at_record_time() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        builder.push_rect(&common(), BOUNDS, ColorF::TRANSPARENT);

        let (_, dl) = builder.end();
        assert!(dl.delta().rectangles.is_empty());
        assert!(rect_items(&dl).is_empty());
    }

    #[test]
    fn a_transparent_checkerboard_is_recorded_without_a_handle() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let mut c = common();
        c.flags |= di::PrimitiveFlags::CHECKERBOARD_BACKGROUND;
        builder.push_rect(&c, BOUNDS, ColorF::TRANSPARENT);

        // The scene builder still needs the item for its tile cache barrier,
        // but there is nothing to draw and so nothing to intern.
        let (_, dl) = builder.end();
        assert!(dl.delta().rectangles.is_empty());
        let items = rect_items(&dl);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].rect, interning::Handle::INVALID);
    }

    #[test]
    fn an_animated_colour_is_always_visible() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Transparent now, but bound to a property that may animate it in.
        let binding = PropertyBinding::Binding(
            crate::PropertyBindingKey::new(7),
            ColorF::TRANSPARENT,
        );
        builder.push_rect_with_animation(&common(), BOUNDS, binding);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().rectangles.adds.len(), 1);
        assert_eq!(rect_items(&dl).len(), 1);
    }

    #[test]
    fn a_transparent_rect_still_casts_a_shadow() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let red = ColorF::new(1.0, 0.0, 0.0, 1.0);
        push_shadow(&mut builder, red);
        builder.push_rect(&common(), BOUNDS, ColorF::TRANSPARENT);
        builder.pop_all_shadows();

        // Only the shadow copy survives: the original was captured for the
        // copy's sake, carries no handle, and is not re-emitted.
        let (_, dl) = builder.end();
        let adds = &dl.delta().rectangles.adds;
        assert_eq!(adds.len(), 1);
        assert_eq!(adds[0].key.kind.color, PropertyBinding::Value(red.into()));
        let items = rect_items(&dl);
        assert_eq!(items.len(), 1);
        assert_ne!(items[0].rect, interning::Handle::INVALID);
    }

    #[test]
    fn a_shadowed_rect_interns_its_copy_separately() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_shadow(&mut builder, ColorF::new(1.0, 0.0, 0.0, 1.0));
        builder.push_rect(&common(), BOUNDS, ColorF::BLACK);
        builder.pop_all_shadows();

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().rectangles.adds.len(), 2);
        let items = rect_items(&dl);
        assert_eq!(items.len(), 2);
        assert_ne!(items[0].rect, items[1].rect);
    }

    #[test]
    fn the_aa_edge_mask_is_part_of_the_key() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let c = common();
        builder.push_rect_prim(&c, BOUNDS, PropertyBinding::Value(ColorF::BLACK), EdgeMask::all());
        builder.push_rect_prim(&c, BOUNDS, PropertyBinding::Value(ColorF::BLACK), EdgeMask::LEFT);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().rectangles.adds.len(), 2);
    }
}

#[cfg(test)]
mod box_shadow_interning_tests {
    use super::*;

    const ELEMENT: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 0.0),
        max: LayoutPoint::new(100.0, 100.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    /// A plain blurred outset shadow, varying only what the caller passes.
    fn push_shadow(
        builder: &mut DisplayListBuilder,
        bounds: LayoutRect,
        color: ColorF,
        blur_radius: f32,
    ) {
        builder.push_box_shadow(
            &common(),
            bounds,
            LayoutVector2D::new(2.0, 3.0),
            color,
            blur_radius,
            0.0,
            di::BorderRadius::zero(),
            di::BorderRadius::zero(),
            di::BoxShadowClipMode::Outset,
        );
    }

    fn shadow_items(dl: &BuiltDisplayList) -> Vec<di::BoxShadowDisplayItem> {
        let mut items = Vec::new();
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if let di::DisplayItem::BoxShadow(info) = item.item() {
                items.push(*info);
            }
        }
        items
    }

    #[test]
    fn identical_shadows_in_one_list_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // The repeat of a shadow is the common case on a real page: a card grid
        // gives every card the same colour, blur, spread and radii.
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 4.0);
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 4.0);
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 4.0);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().box_shadows.adds.len(), 1);
        let items = shadow_items(&dl);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].box_shadow, items[2].box_shadow);
    }

    #[test]
    fn a_moved_shadow_is_a_different_entry() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());

        builder.begin(60.0);
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 4.0);
        let (_, first) = builder.end();
        assert_eq!(first.delta().box_shadows.adds.len(), 1);

        // The prim rect is in the key, as it was in the scene builder's, so a
        // shadow that moves in local space is a new entry and the old one is
        // retained for a while before the GC removes it.
        builder.begin(60.0);
        push_shadow(&mut builder, ELEMENT.translate(LayoutVector2D::new(0.0, 40.0)), ColorF::BLACK, 4.0);
        let (_, second) = builder.end();
        assert_eq!(second.delta().box_shadows.adds.len(), 1);
        assert!(second.delta().box_shadows.removes.is_empty());

        // Unchanged, it is reused and the steady-state delta is empty.
        builder.begin(60.0);
        push_shadow(&mut builder, ELEMENT.translate(LayoutVector2D::new(0.0, 40.0)), ColorF::BLACK, 4.0);
        let (_, third) = builder.end();
        assert!(third.delta().box_shadows.is_empty());
    }

    #[test]
    fn blur_is_part_of_the_key() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 4.0);
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 8.0);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().box_shadows.adds.len(), 2);
    }

    #[test]
    fn an_over_max_blur_is_clamped_into_one_entry() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Clamping happens before the key is built, so two absurd radii are one
        // shadow rather than two entries that render identically.
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, di::MAX_BLUR_RADIUS + 1.0);
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, di::MAX_BLUR_RADIUS + 500.0);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().box_shadows.adds.len(), 1);
    }

    #[test]
    fn a_transparent_shadow_is_not_interned() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_shadow(&mut builder, ELEMENT, ColorF::TRANSPARENT, 4.0);

        let (_, dl) = builder.end();
        assert!(dl.delta().box_shadows.is_empty(), "invisible shadow was interned");
        assert!(shadow_items(&dl).is_empty());
    }

    #[test]
    fn a_rejected_shadow_is_not_interned() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Spread collapses the shadow rect to nothing, so there is no primitive
        // and nothing to intern for it.
        builder.push_box_shadow(
            &common(),
            ELEMENT,
            LayoutVector2D::zero(),
            ColorF::BLACK,
            4.0,
            -100.0,
            di::BorderRadius::zero(),
            di::BorderRadius::zero(),
            di::BoxShadowClipMode::Outset,
        );

        let (_, dl) = builder.end();
        assert!(dl.delta().box_shadows.is_empty(), "empty shadow was interned");
        assert!(shadow_items(&dl).is_empty());
    }

    #[test]
    fn a_zero_blur_shadow_never_reaches_the_interner() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Desugared into a rect plus shaping clips, so it is not a box shadow
        // by the time anything could intern one.
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 0.0);

        let (_, dl) = builder.end();
        assert!(dl.delta().box_shadows.is_empty());
        assert!(shadow_items(&dl).is_empty());
        assert_eq!(dl.delta().rectangles.adds.len(), 1, "the desugared rect is interned instead");
    }

    #[test]
    fn the_two_clip_modes_do_not_share_an_entry() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        for clip_mode in [di::BoxShadowClipMode::Outset, di::BoxShadowClipMode::Inset] {
            builder.push_box_shadow(
                &common(),
                ELEMENT,
                LayoutVector2D::new(2.0, 3.0),
                ColorF::BLACK,
                4.0,
                1.0,
                di::BorderRadius::zero(),
                di::BorderRadius::zero(),
                clip_mode,
            );
        }

        // Not just the mode: the spread's sign and the flags differ with it.
        let (_, dl) = builder.end();
        assert_eq!(dl.delta().box_shadows.adds.len(), 2);
    }

    #[test]
    fn one_build_covers_every_interner() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());

        // A build that interns one type still advances the other, so a receiver
        // reading one build number per display list sees a contiguous stream
        // whichever type it is checking.
        builder.begin(60.0);
        push_shadow(&mut builder, ELEMENT, ColorF::BLACK, 4.0);
        let (_, first) = builder.end();

        builder.begin(60.0);
        let (_, second) = builder.end();

        assert_eq!(first.delta().builder, second.delta().builder);
        assert_eq!(first.delta().build.0 + 1, second.delta().build.0);
        assert!(first.delta().rectangles.is_empty());
    }
}

#[cfg(test)]
mod line_decoration_interning_tests {
    use super::*;

    const AREA: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 90.0),
        max: LayoutPoint::new(200.0, 92.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    fn push(builder: &mut DisplayListBuilder, color: ColorF, style: di::LineStyle) {
        builder.push_line(
            &common(),
            &AREA,
            1.0,
            di::LineOrientation::Horizontal,
            &color,
            style,
        );
    }

    fn line_items(dl: &BuiltDisplayList) -> Vec<di::LineDisplayItem> {
        let mut items = Vec::new();
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if let di::DisplayItem::Line(info) = item.item() {
                items.push(*info);
            }
        }
        items
    }

    #[test]
    fn identical_lines_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push(&mut builder, ColorF::BLACK, di::LineStyle::Solid);
        push(&mut builder, ColorF::BLACK, di::LineStyle::Solid);
        push(&mut builder, ColorF::BLACK, di::LineStyle::Dotted);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().line_decorations.adds.len(), 2, "style is part of the key");
        let items = line_items(&dl);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].line, items[1].line);
        assert_ne!(items[0].line, items[2].line);
    }

    #[test]
    fn a_transparent_line_is_dropped_at_record_time() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push(&mut builder, ColorF::TRANSPARENT, di::LineStyle::Solid);

        let (_, dl) = builder.end();
        assert!(dl.delta().line_decorations.is_empty());
        assert!(line_items(&dl).is_empty());
    }

    #[test]
    fn a_transparent_line_still_casts_a_shadow() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let red = ColorF::new(1.0, 0.0, 0.0, 1.0);
        builder.push_shadow(
            &di::SpaceAndClipInfo {
                spatial_id: di::SpatialId::root_scroll_node(PipelineId::dummy()),
                clip_chain_id: di::ClipChainId::INVALID,
            },
            di::Shadow {
                offset: LayoutVector2D::new(0.0, 2.0),
                color: red,
                blur_radius: 0.0,
            },
            true,
        );
        push(&mut builder, ColorF::TRANSPARENT, di::LineStyle::Wavy);
        builder.pop_all_shadows();

        // Only the copy survives, in the shadow's colour and with the
        // original's style; the handle-less original is not re-emitted.
        let (_, dl) = builder.end();
        let adds = &dl.delta().line_decorations.adds;
        assert_eq!(adds.len(), 1);
        assert_eq!(adds[0].key.kind.color, red.into());
        assert_eq!(adds[0].key.kind.style, di::LineStyle::Wavy);
        // The item carries no geometry, so the copy's comes from the captured
        // key, moved by the shadow offset.
        let offset = LayoutVector2D::new(0.0, 2.0);
        assert_eq!(adds[0].key.common.prim_rect, AREA.translate(offset).into());
        assert_eq!(adds[0].key.common.local_clip_rect, common().clip_rect.translate(offset).into());
        let items = line_items(&dl);
        assert_eq!(items.len(), 1);
        assert_ne!(items[0].line, interning::Handle::INVALID);
    }

    #[test]
    fn a_shadowed_line_interns_its_copy_separately() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        builder.push_shadow(
            &di::SpaceAndClipInfo {
                spatial_id: di::SpatialId::root_scroll_node(PipelineId::dummy()),
                clip_chain_id: di::ClipChainId::INVALID,
            },
            di::Shadow {
                offset: LayoutVector2D::new(0.0, 2.0),
                color: ColorF::new(1.0, 0.0, 0.0, 1.0),
                blur_radius: 0.0,
            },
            true,
        );
        push(&mut builder, ColorF::BLACK, di::LineStyle::Dashed);
        builder.pop_all_shadows();

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().line_decorations.adds.len(), 2);
        let items = line_items(&dl);
        assert_eq!(items.len(), 2);
        assert_ne!(items[0].line, items[1].line);
    }
}

#[cfg(test)]
mod image_interning_tests {
    use super::*;
    use crate::IdNamespace;

    const BOUNDS: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 0.0),
        max: LayoutPoint::new(100.0, 100.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    fn image_key() -> ImageKey {
        ImageKey::new(IdNamespace(1), 7)
    }

    fn push(builder: &mut DisplayListBuilder, bounds: LayoutRect, color: ColorF) {
        builder.push_image(
            &common(),
            bounds,
            di::ImageRendering::Auto,
            di::AlphaType::PremultipliedAlpha,
            image_key(),
            color,
        );
    }

    fn push_repeating(
        builder: &mut DisplayListBuilder,
        bounds: LayoutRect,
        stretch_size: LayoutSize,
        tile_spacing: LayoutSize,
    ) {
        builder.push_repeating_image(
            &common(),
            bounds,
            stretch_size,
            tile_spacing,
            di::ImageRendering::Auto,
            di::AlphaType::PremultipliedAlpha,
            image_key(),
            ColorF::WHITE,
        );
    }

    fn image_items(dl: &BuiltDisplayList) -> Vec<di::ImageDisplayItem> {
        let mut items = Vec::new();
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if let di::DisplayItem::Image(info) = item.item() {
                items.push(*info);
            }
        }
        items
    }

    /// The bounds now live in the key, so read them from this build's add.
    fn item_bounds(dl: &BuiltDisplayList) -> LayoutRect {
        assert_eq!(image_items(dl).len(), 1, "expected exactly one image item");
        let adds = &dl.delta().images.adds;
        assert_eq!(adds.len(), 1, "expected the image's entry in this build's delta");
        adds[0].key.common.prim_rect.into()
    }

    #[test]
    fn identical_images_in_one_list_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push(&mut builder, BOUNDS, ColorF::WHITE);
        push(&mut builder, BOUNDS, ColorF::WHITE);
        push(&mut builder, BOUNDS, ColorF::BLACK);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().images.adds.len(), 2, "colour is part of the key");
        assert!(dl.delta().images.removes.is_empty());
        let items = image_items(&dl);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].image, items[1].image);
        assert_ne!(items[0].image, items[2].image);
    }

    #[test]
    fn right_eye_offset_is_interned_and_prefers_a_compositor_surface() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        builder.set_right_eye_offset(0.5, 0.0);
        push(&mut builder, BOUNDS, ColorF::WHITE);
        builder.set_right_eye_offset(0.0, 0.0);
        push(&mut builder, BOUNDS, ColorF::WHITE);

        let (_, dl) = builder.end();
        let adds = &dl.delta().images.adds;
        assert_eq!(adds.len(), 2, "the right eye offset is part of the key");
        let prefers_surface = |key: &ImagePrimKey| {
            key.common.flags.contains(di::PrimitiveFlags::PREFER_COMPOSITOR_SURFACE)
        };
        let stereo = adds.iter().find(|add| add.key.kind.right_eye_offset.x == 0.5).unwrap();
        assert!(prefers_surface(&stereo.key));
        let mono = adds.iter().find(|add| add.key.kind.right_eye_offset.x == 0.0).unwrap();
        assert!(!prefers_surface(&mono.key));
    }

    #[test]
    fn an_unchanged_image_keeps_its_entry() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());

        builder.begin(60.0);
        push(&mut builder, BOUNDS, ColorF::WHITE);
        let (_, first) = builder.end();
        assert_eq!(first.delta().images.adds.len(), 1);

        builder.begin(60.0);
        push(&mut builder, BOUNDS, ColorF::WHITE);
        let (_, second) = builder.end();
        assert!(second.delta().images.is_empty());
    }

    #[test]
    fn a_stretched_image_fills_the_prim_whatever_its_size() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push(&mut builder, BOUNDS, ColorF::WHITE);
        // A repeating image whose tile is the bounds is the same thing, down to
        // the normalised (zero) stored size.
        push_repeating(&mut builder, BOUNDS, BOUNDS.size(), LayoutSize::zero());

        let (_, dl) = builder.end();
        let adds = &dl.delta().images.adds;
        assert_eq!(adds.len(), 1);
        assert_eq!(adds[0].key.kind.stretch_size, StretchSizeKey::fills_prim());
    }

    #[test]
    fn a_tile_matching_one_axis_fills_only_that_axis() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_repeating(
            &mut builder,
            BOUNDS,
            LayoutSize::new(40.0, 100.0),
            LayoutSize::zero(),
        );

        let (_, dl) = builder.end();
        let stretch = &dl.delta().images.adds[0].key.kind.stretch_size;
        assert!(!stretch.fills_width);
        assert!(stretch.fills_height);
        let stored: LayoutSize = stretch.size.into();
        assert_eq!(stored, LayoutSize::new(40.0, 0.0));
        assert_eq!(item_bounds(&dl), BOUNDS);
    }

    #[test]
    fn an_axis_one_tile_covers_collapses_to_that_tile() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Horizontally, tile plus spacing exceeds the bounds, so only one tile
        // is ever visible: the bounds shrink to it and the spacing goes.
        // Vertically the tile repeats and the spacing stays.
        push_repeating(
            &mut builder,
            BOUNDS,
            LayoutSize::new(60.0, 30.0),
            LayoutSize::new(50.0, 5.0),
        );

        let (_, dl) = builder.end();
        let key = &dl.delta().images.adds[0].key;
        let spacing: LayoutSize = key.kind.tile_spacing.into();
        assert_eq!(spacing, LayoutSize::new(0.0, 5.0));
        let expected = LayoutRect::from_size(LayoutSize::new(60.0, 100.0));
        assert_eq!(item_bounds(&dl), expected);
        assert_eq!(LayoutRect::from(key.common.prim_rect), expected);
    }

    #[test]
    fn a_shadowed_image_interns_its_copy_separately() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let space_and_clip = di::SpaceAndClipInfo {
            spatial_id: di::SpatialId::root_scroll_node(PipelineId::dummy()),
            clip_chain_id: di::ClipChainId::INVALID,
        };
        let red = ColorF::new(1.0, 0.0, 0.0, 1.0);
        builder.push_shadow(
            &space_and_clip,
            di::Shadow {
                offset: LayoutVector2D::new(4.0, 4.0),
                color: red,
                blur_radius: 0.0,
            },
            true,
        );
        push(&mut builder, BOUNDS, ColorF::WHITE);
        builder.pop_all_shadows();

        // The copy differs from the original in colour and position, both of
        // which are in the key, so the desugar has to re-intern it.
        let (_, dl) = builder.end();
        let adds = &dl.delta().images.adds;
        assert_eq!(adds.len(), 2);
        let colors: Vec<ColorU> = adds.iter().map(|add| add.key.kind.color).collect();
        assert!(colors.contains(&red.into()));
        assert!(colors.contains(&ColorF::WHITE.into()));
        let items = image_items(&dl);
        assert_eq!(items.len(), 2);
        assert!(items.iter().all(|item| item.image != interning::Handle::INVALID));
    }

    #[test]
    fn a_restored_save_forgets_captured_images() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let space_and_clip = di::SpaceAndClipInfo {
            spatial_id: di::SpatialId::root_scroll_node(PipelineId::dummy()),
            clip_chain_id: di::ClipChainId::INVALID,
        };
        let shadow = di::Shadow {
            offset: LayoutVector2D::new(4.0, 4.0),
            color: ColorF::BLACK,
            blur_radius: 0.0,
        };

        // A scope opened and abandoned between save and restore must not leave
        // a captured value behind to be paired with the next scope's items.
        builder.save();
        builder.push_shadow(&space_and_clip, shadow, true);
        push(&mut builder, BOUNDS, ColorF::WHITE);
        builder.restore();

        builder.push_shadow(&space_and_clip, shadow, true);
        push(&mut builder, BOUNDS, ColorF::BLACK);
        builder.pop_all_shadows();

        let (_, dl) = builder.end();
        assert_eq!(image_items(&dl).len(), 2);
    }
}

#[cfg(test)]
mod yuv_image_interning_tests {
    use super::*;
    use crate::IdNamespace;

    const BOUNDS: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 0.0),
        max: LayoutPoint::new(640.0, 360.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    fn plane(id: u32) -> ImageKey {
        ImageKey::new(IdNamespace(1), id)
    }

    fn push(builder: &mut DisplayListBuilder, yuv_data: di::YuvData) {
        builder.push_yuv_image(
            &common(),
            BOUNDS,
            yuv_data,
            ColorDepth::Color8,
            di::YuvColorSpace::Rec709,
            di::ColorRange::Limited,
            di::ImageRendering::Auto,
        );
    }

    #[test]
    fn identical_yuv_images_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push(&mut builder, di::YuvData::NV12(plane(1), plane(2)));
        push(&mut builder, di::YuvData::NV12(plane(1), plane(2)));
        // Same planes, different layout: a different entry.
        push(&mut builder, di::YuvData::PlanarYCbCr(plane(1), plane(2), plane(3)));

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().yuv_images.adds.len(), 2);
    }

    #[test]
    fn the_planes_and_format_are_derived_at_push_time() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push(&mut builder, di::YuvData::NV12(plane(1), plane(2)));

        let (_, dl) = builder.end();
        let kind = &dl.delta().yuv_images.adds[0].key.kind;
        assert_eq!(kind.format, di::YuvFormat::NV12);
        assert_eq!(kind.yuv_key, [plane(1), plane(2), ImageKey::DUMMY]);
    }
}

/// The interning-key form of a gradient's stops.
fn to_stop_keys(stops: &[di::GradientStop]) -> Vec<GradientStopKey> {
    stops
        .iter()
        .map(|stop| GradientStopKey {
            offset: stop.offset,
            color: stop.color.into(),
        })
        .collect()
}

#[cfg(test)]
mod gradient_interning_tests {
    use super::*;

    const BOUNDS: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 0.0),
        max: LayoutPoint::new(200.0, 100.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    fn stops(a: ColorF, b: ColorF) -> [di::GradientStop; 2] {
        [
            di::GradientStop { offset: 0.0, color: a },
            di::GradientStop { offset: 1.0, color: b },
        ]
    }

    fn linear(builder: &mut DisplayListBuilder, bounds: LayoutRect, stops: &[di::GradientStop]) {
        let (gradient, stops) = builder.create_gradient(
            LayoutVector2D::new(0.0, 0.0),
            LayoutVector2D::new(0.0, 100.0),
            stops.to_vec(),
            di::ExtendMode::Clamp,
            di::AlphaMode::Premultiplied,
        );
        builder.push_gradient(&common(), bounds, gradient, bounds.size(), LayoutSize::zero(), &stops);
    }

    fn count<F: Fn(&di::DisplayItem) -> bool>(dl: &BuiltDisplayList, f: F) -> usize {
        let mut n = 0;
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if f(item.item()) {
                n += 1;
            }
        }
        n
    }

    #[test]
    fn identical_gradients_intern_once_and_carry_no_stops() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let black_white = stops(ColorF::BLACK, ColorF::WHITE);
        linear(&mut builder, BOUNDS, &black_white);
        linear(&mut builder, BOUNDS, &black_white);
        linear(&mut builder, BOUNDS, &stops(ColorF::WHITE, ColorF::BLACK));

        let (_, dl) = builder.end();
        let adds = &dl.delta().linear_gradients.adds;
        assert_eq!(adds.len(), 2, "the stops are part of the key");
        assert_eq!(adds[0].key.stops.len(), 2);
        assert_eq!(count(&dl, |item| matches!(item, di::DisplayItem::Gradient(..))), 3);
    }

    #[test]
    fn a_nine_patch_gradient_border_is_a_gradient_with_a_descriptor() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let black_white = stops(ColorF::BLACK, ColorF::WHITE);
        let (gradient, black_white) = builder.create_gradient(
            LayoutVector2D::new(0.0, 0.0),
            LayoutVector2D::new(0.0, 100.0),
            black_white.to_vec(),
            di::ExtendMode::Clamp,
            di::AlphaMode::Premultiplied,
        );
        let widths = LayoutSideOffsets::new_all_same(10.0);
        builder.push_border(
            &common(),
            BOUNDS,
            widths,
            di::BorderDetails::NinePatch(di::NinePatchBorder {
                source: di::NinePatchBorderSource::Gradient(gradient),
                width: 200,
                height: 100,
                slice: DeviceIntSideOffsets::new_all_same(10),
                fill: false,
                repeat_horizontal: di::RepeatMode::Stretch,
                repeat_vertical: di::RepeatMode::Stretch,
            }),
            &black_white,
        );

        let (_, dl) = builder.end();
        let adds = &dl.delta().linear_gradients.adds;
        assert_eq!(adds.len(), 1);
        let descriptor = adds[0].key.nine_patch.as_ref().expect("no nine-patch descriptor");
        assert_eq!(descriptor.widths, widths.into());
        let mut iter = dl.iter();
        let mut borders = 0;
        while let Some(item) = iter.next() {
            if let di::DisplayItem::Border(info) = item.item() {
                borders += 1;
                assert!(matches!(info.details, di::BorderKind::NinePatchLinearGradient(..)));
            }
        }
        assert_eq!(borders, 1);
    }

    #[test]
    fn a_clamped_radial_gradient_still_emits_its_margins() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // A small ellipse in a big rect: the constant-colour margins around it
        // (at least 128px wide, or the optimisation does not bother) become
        // solid rects, pushed whether or not the gradient itself survives.
        let bounds = LayoutRect::from_size(LayoutSize::new(1000.0, 600.0));
        let black_white = stops(ColorF::BLACK, ColorF::WHITE);
        let (gradient, black_white) = builder.create_radial_gradient(
            LayoutVector2D::new(500.0, 300.0),
            LayoutSize::new(50.0, 50.0),
            black_white.to_vec(),
            di::ExtendMode::Clamp,
            di::AlphaMode::Premultiplied,
        );
        builder.push_radial_gradient(
            &common(),
            bounds,
            gradient,
            bounds.size(),
            LayoutSize::zero(),
            &black_white,
        );

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().radial_gradients.adds.len(), 1);
        assert!(
            dl.delta().rectangles.adds.len() >= 2,
            "the margins were not interned as rectangles",
        );
        assert!(count(&dl, |item| matches!(item, di::DisplayItem::Rectangle(..))) >= 2);
    }
}

#[cfg(test)]
mod border_interning_tests {
    use super::*;
    use crate::IdNamespace;

    const BOX: LayoutRect = LayoutRect {
        min: LayoutPoint::new(0.0, 0.0),
        max: LayoutPoint::new(100.0, 100.0),
    };

    fn common() -> di::CommonItemProperties {
        let pipeline_id = PipelineId::dummy();
        di::CommonItemProperties {
            clip_rect: LayoutRect::from_size(LayoutSize::new(1000.0, 1000.0)),
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags: di::PrimitiveFlags::default(),
        }
    }

    fn border(color: ColorF, radius: f32) -> di::NormalBorder {
        let side = di::BorderSide { color, style: di::BorderStyle::Solid };
        di::NormalBorder {
            left: side,
            right: side,
            top: side,
            bottom: side,
            radius: di::BorderRadius::uniform(radius),
            inset: LayoutSideOffsets::zero(),
            do_aa: true,
        }
    }

    fn push(builder: &mut DisplayListBuilder, bounds: LayoutRect, border: di::NormalBorder) {
        builder.push_border(
            &common(),
            bounds,
            LayoutSideOffsets::new_all_same(2.0),
            di::BorderDetails::Normal(border),
            &[],
        );
    }

    fn push_image_border(builder: &mut DisplayListBuilder, widths: f32) {
        let border = di::NinePatchBorder {
            source: di::NinePatchBorderSource::Image(
                ImageKey::new(IdNamespace(1), 3),
                di::ImageRendering::Auto,
            ),
            width: 30,
            height: 30,
            slice: DeviceIntSideOffsets::new_all_same(10),
            fill: false,
            repeat_horizontal: di::RepeatMode::Stretch,
            repeat_vertical: di::RepeatMode::Stretch,
        };
        builder.push_border(
            &common(),
            BOX,
            LayoutSideOffsets::new_all_same(widths),
            di::BorderDetails::NinePatch(border),
            &[],
        );
    }

    fn border_kinds(dl: &BuiltDisplayList) -> Vec<di::BorderKind> {
        let mut kinds = Vec::new();
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if let di::DisplayItem::Border(info) = item.item() {
                kinds.push(info.details);
            }
        }
        kinds
    }

    #[test]
    fn identical_borders_in_one_list_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Every cell of a table, every input on a form: the same border on the
        // same box is the case this is for.
        push(&mut builder, BOX, border(ColorF::BLACK, 0.0));
        push(&mut builder, BOX, border(ColorF::BLACK, 0.0));
        push(&mut builder, BOX, border(ColorF::WHITE, 0.0));

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().normal_borders.adds.len(), 2, "colour is part of the key");
        let kinds = border_kinds(&dl);
        assert_eq!(kinds.len(), 3);
        assert_eq!(kinds[0], kinds[1]);
        assert_ne!(kinds[0], kinds[2]);
    }

    #[test]
    fn the_radius_clamp_is_applied_before_the_key() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Both radii exceed half the box, so both clamp to the same 50px and
        // render identically. Clamping before the key is what lets them share.
        push(&mut builder, BOX, border(ColorF::BLACK, 200.0));
        push(&mut builder, BOX, border(ColorF::BLACK, 400.0));

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().normal_borders.adds.len(), 1);
    }

    #[test]
    fn widths_are_part_of_the_key() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        for width in [2.0, 6.0] {
            builder.push_border(
                &common(),
                BOX,
                LayoutSideOffsets::new_all_same(width),
                di::BorderDetails::Normal(border(ColorF::BLACK, 0.0)),
                &[],
            );
        }

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().normal_borders.adds.len(), 2);
    }

    #[test]
    fn a_shadowed_border_interns_its_copy_separately() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let red = ColorF::new(1.0, 0.0, 0.0, 1.0);
        builder.push_shadow(
            &di::SpaceAndClipInfo {
                spatial_id: di::SpatialId::root_scroll_node(PipelineId::dummy()),
                clip_chain_id: di::ClipChainId::INVALID,
            },
            di::Shadow {
                offset: LayoutVector2D::new(4.0, 4.0),
                color: red,
                blur_radius: 0.0,
            },
            true,
        );
        push(&mut builder, BOX, border(ColorF::BLACK, 300.0));
        builder.pop_all_shadows();

        // The copy is the original recoloured, radii clamped the same way, so
        // it is a distinct entry and both items carry a handle.
        let (_, dl) = builder.end();
        let adds = &dl.delta().normal_borders.adds;
        assert_eq!(adds.len(), 2);
        let colors: Vec<ColorU> = adds.iter().map(|add| add.key.kind.border.top.color).collect();
        assert!(colors.contains(&red.into()));
        assert!(colors.contains(&ColorF::BLACK.into()));
        assert!(adds.iter().all(|add| add.key.kind.border.radius.top_left.width.to_f32_px() <= 50.0));
        let kinds = border_kinds(&dl);
        assert_eq!(kinds.len(), 2);
        assert!(kinds.iter().all(|kind| {
            matches!(kind, di::BorderKind::Normal(handle) if *handle != interning::Handle::INVALID)
        }));
    }

    #[test]
    fn identical_image_borders_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_image_border(&mut builder, 10.0);
        push_image_border(&mut builder, 10.0);
        // The widths are part of the descriptor, and so of the key.
        push_image_border(&mut builder, 12.0);

        let (_, dl) = builder.end();
        let adds = &dl.delta().image_borders.adds;
        assert_eq!(adds.len(), 2);
        assert_eq!(adds[0].key.kind.nine_patch.width, 30);
        assert!(dl.delta().normal_borders.is_empty());
        let kinds = border_kinds(&dl);
        assert_eq!(kinds.len(), 3);
        assert!(matches!(kinds[0], di::BorderKind::NinePatchImage(handle) if handle.slot() == adds[0].slot));
    }
}

#[cfg(test)]
mod text_interning_tests {
    use super::*;
    use crate::IdNamespace;

    fn glyph(index: u32, x: f32) -> GlyphInstance {
        GlyphInstance { index, point: LayoutPoint::new(x, 10.0) }
    }

    fn push_run(builder: &mut DisplayListBuilder, glyphs: &[GlyphInstance], color: ColorF) {
        push_run_with_flags(builder, glyphs, color, di::PrimitiveFlags::default());
    }

    fn push_run_with_flags(
        builder: &mut DisplayListBuilder,
        glyphs: &[GlyphInstance],
        color: ColorF,
        flags: di::PrimitiveFlags,
    ) {
        let pipeline_id = PipelineId::dummy();
        let rect = LayoutRect::from_size(LayoutSize::new(100.0, 100.0));
        let common = di::CommonItemProperties {
            clip_rect: rect,
            clip_chain_id: di::ClipChainId::INVALID,
            spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
            flags,
        };

        builder.push_text(
            &common,
            rect,
            glyphs,
            FontInstanceKey::new(IdNamespace(1), 1),
            color,
            None,
        );
    }

    fn text_items(dl: &BuiltDisplayList) -> Vec<di::TextDisplayItem> {
        let mut items = Vec::new();
        let mut iter = dl.iter();
        while let Some(item) = iter.next() {
            if let di::DisplayItem::Text(info) = item.item() {
                items.push(*info);
            }
        }
        items
    }

    fn push_shadow(builder: &mut DisplayListBuilder, color: ColorF, blur_radius: f32) {
        let pipeline_id = PipelineId::dummy();
        builder.push_shadow(
            &di::SpaceAndClipInfo {
                spatial_id: di::SpatialId::root_scroll_node(pipeline_id),
                clip_chain_id: di::ClipChainId::INVALID,
            },
            di::Shadow {
                offset: LayoutVector2D::new(2.0, 2.0),
                color,
                blur_radius,
            },
            true,
        );
    }

    #[test]
    fn identical_runs_in_one_list_intern_once() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let glyphs = [glyph(1, 0.0), glyph(2, 8.0)];
        push_run(&mut builder, &glyphs, ColorF::BLACK);
        push_run(&mut builder, &glyphs, ColorF::BLACK);
        push_run(&mut builder, &glyphs, ColorF::WHITE);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().text_runs.adds.len(), 2, "colour is part of the key, repetition is not");
        assert!(dl.delta().text_runs.removes.is_empty());
        assert_eq!(dl.delta().text_runs.adds[0].key.glyphs.len(), 2);
        let items = text_items(&dl);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].text_run, items[1].text_run);
    }

    #[test]
    fn an_unchanged_run_is_not_re_sent_next_build() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        let glyphs = [glyph(1, 0.0)];

        builder.begin(60.0);
        push_run(&mut builder, &glyphs, ColorF::BLACK);
        let (_, first) = builder.end();
        assert_eq!(first.delta().text_runs.adds.len(), 1);

        // The same run in the next list: the builder is retained, so it stays
        // interned and nothing about it goes on the wire again.
        builder.begin(60.0);
        push_run(&mut builder, &glyphs, ColorF::BLACK);
        let (_, second) = builder.end();
        assert!(second.delta().text_runs.is_empty());
    }

    #[test]
    fn primitive_flags_are_part_of_the_key() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let glyphs = [glyph(1, 0.0)];
        push_run_with_flags(&mut builder, &glyphs, ColorF::BLACK, di::PrimitiveFlags::default());
        push_run_with_flags(&mut builder, &glyphs, ColorF::BLACK, di::PrimitiveFlags::empty());

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().text_runs.adds.len(), 2);
    }

    #[test]
    fn raster_space_is_part_of_the_key() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let glyphs = [glyph(1, 0.0)];
        push_run(&mut builder, &glyphs, ColorF::BLACK);

        // Same run again, but under a stacking context that changes the raster
        // space it will be rasterized in.
        builder.push_stacking_context(
            di::SpatialId::root_scroll_node(PipelineId::dummy()),
            di::PrimitiveFlags::default(),
            None,
            di::TransformStyle::Flat,
            di::MixBlendMode::Normal,
            &[],
            &[],
            di::RasterSpace::Local(2.0),
            di::StackingContextFlags::empty(),
            None,
        );
        push_run(&mut builder, &glyphs, ColorF::BLACK);
        builder.pop_stacking_context();

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().text_runs.adds.len(), 2);
    }

    #[test]
    fn a_run_dropped_from_the_list_is_collected() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        let glyphs = [glyph(1, 0.0)];

        builder.begin(60.0);
        push_run(&mut builder, &glyphs, ColorF::BLACK);
        let (_, dl) = builder.end();
        let slot = dl.delta().text_runs.adds[0].slot;

        // Build empty lists until the run falls out of the retain window.
        for _ in 0..interning::RETAIN_BUILDS - 1 {
            builder.begin(60.0);
            let (_, dl) = builder.end();
            assert!(dl.delta().text_runs.is_empty());
        }

        builder.begin(60.0);
        let (_, dl) = builder.end();
        assert_eq!(dl.delta().text_runs.removes, vec![slot]);
    }

    #[test]
    fn transparent_text_is_not_emitted() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_run(&mut builder, &[glyph(1, 0.0)], ColorF::TRANSPARENT);

        let (_, dl) = builder.end();
        assert!(text_items(&dl).is_empty(), "invisible text reaches the scene builder");
        assert!(dl.delta().text_runs.is_empty(), "invisible text was interned");
    }

    #[test]
    fn transparent_text_still_casts_a_shadow() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // `color: transparent` + `text-shadow`: the original draws nothing but
        // the shadow copy is opaque and must survive.
        push_shadow(&mut builder, ColorF::BLACK, 3.0);
        push_run(&mut builder, &[glyph(1, 0.0)], ColorF::TRANSPARENT);
        builder.pop_all_shadows();

        let (_, dl) = builder.end();
        let items = text_items(&dl);
        assert_eq!(items.len(), 1, "expected only the shadow copy");
        assert_ne!(items[0].text_run, interning::Handle::INVALID);

        // Colour and shadow mode reach the scene builder through the key, so
        // that is where they are checked.
        let adds = &dl.delta().text_runs.adds;
        assert_eq!(adds.len(), 1);
        assert_eq!(adds[0].key.color, ColorF::BLACK.into());
        assert_eq!(adds[0].key.shadow, di::GlyphShadowMode::Blurred);
        assert_eq!(adds[0].key.requested_raster_space, di::RasterSpace::Local(1.0));
    }

    #[test]
    fn a_transparent_shadow_casts_nothing() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        push_shadow(&mut builder, ColorF::TRANSPARENT, 3.0);
        push_run(&mut builder, &[glyph(1, 0.0)], ColorF::BLACK);
        builder.pop_all_shadows();

        let (_, dl) = builder.end();
        let items = text_items(&dl);
        assert_eq!(items.len(), 1, "expected only the original");

        let adds = &dl.delta().text_runs.adds;
        assert_eq!(adds.len(), 1);
        assert_eq!(adds[0].key.color, ColorF::BLACK.into());
        assert_eq!(adds[0].key.shadow, di::GlyphShadowMode::None);
    }

    #[test]
    fn a_long_run_is_split_and_interned_per_chunk() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // Each chunk becomes its own primitive, so each needs its own entry.
        let glyphs: Vec<GlyphInstance> = (0..MAX_TEXT_RUN_LENGTH as u32 + 1)
            .map(|i| glyph(i, i as f32))
            .collect();
        push_run(&mut builder, &glyphs, ColorF::BLACK);

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().text_runs.adds.len(), 2);
        assert_eq!(text_items(&dl).len(), 2);
    }
}

#[cfg(test)]
mod clip_interning_tests {
    use super::*;
    use crate::IdNamespace;

    const RECT: LayoutRect = LayoutRect {
        min: LayoutPoint::new(10.0, 10.0),
        max: LayoutPoint::new(110.0, 60.0),
    };

    fn spatial() -> di::SpatialId {
        di::SpatialId::root_scroll_node(PipelineId::dummy())
    }

    fn rounded(radius: f32) -> di::ComplexClipRegion {
        di::ComplexClipRegion {
            rect: RECT,
            radii: di::BorderRadius::uniform(radius),
            inset: LayoutSideOffsets::zero(),
            mode: di::ClipMode::Clip,
        }
    }

    fn mask() -> di::ImageMask {
        di::ImageMask { image: ImageKey::new(IdNamespace(1), 9), rect: RECT }
    }

    #[test]
    fn every_rect_clip_is_one_entry() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        // The rect is per instance, so all rectangle clips in clip mode - and
        // the iframe root clip, and a rounded clip with no radius - share it.
        builder.define_clip_rect(spatial(), RECT);
        builder.define_clip_rect(spatial(), RECT.translate(LayoutVector2D::new(500.0, 0.0)));
        builder.define_clip_rounded_rect(spatial(), rounded(0.0));
        builder.push_iframe(
            RECT,
            RECT,
            &di::SpaceAndClipInfo::root_scroll(PipelineId::dummy()),
            PipelineId(1, 1),
            false,
        );

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().clips.adds.len(), 1);
        assert_eq!(
            dl.delta().clips.adds[0].key.kind,
            ClipItemKeyKind::Rectangle(di::ClipMode::Clip),
        );
        assert!(dl.delta().polygons.is_empty());
    }

    #[test]
    fn rounded_clips_key_on_their_radii() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        builder.define_clip_rounded_rect(spatial(), rounded(4.0));
        builder.define_clip_rounded_rect(spatial(), rounded(4.0));
        builder.define_clip_rounded_rect(spatial(), rounded(8.0));

        let (_, dl) = builder.end();
        assert_eq!(dl.delta().clips.adds.len(), 2);
    }

    #[test]
    fn an_image_mask_with_points_interns_a_polygon() {
        let mut builder = DisplayListBuilder::new(PipelineId::dummy());
        builder.begin(60.0);

        let points = [
            LayoutPoint::new(0.0, 0.0),
            LayoutPoint::new(100.0, 0.0),
            LayoutPoint::new(50.0, 50.0),
        ];
        builder.define_clip_image_mask(spatial(), mask(), &points, di::FillRule::Nonzero);
        // Two points are not a polygon.
        builder.define_clip_image_mask(spatial(), mask(), &points[..2], di::FillRule::Nonzero);

        let (_, dl) = builder.end();
        let polygons = &dl.delta().polygons.adds;
        assert_eq!(polygons.len(), 1);
        assert_eq!(polygons[0].key.point_count, 3);
        let clips = &dl.delta().clips.adds;
        assert_eq!(clips.len(), 2, "with and without a polygon are different clips");
        let with_polygon = clips.iter().filter(|add| {
            matches!(add.key.kind, ClipItemKeyKind::ImageMask(_, Some(polygon)) if polygon.slot() == polygons[0].slot)
        }).count();
        assert_eq!(with_polygon, 1, "the clip names the polygon it was interned with");
    }
}

fn iter_spatial_tree<F>(spatial_tree: &[u8], mut f: F) where F: FnMut(&di::SpatialTreeItem) {
    let mut src = spatial_tree;
    let mut item = di::SpatialTreeItem::Invalid;

    while src.len() > di::SpatialTreeItem::max_size() {
        src = peek_from_slice(src, &mut item);
        f(&item);
    }
}
