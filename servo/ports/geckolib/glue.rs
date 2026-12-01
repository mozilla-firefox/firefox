/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

use super::error_reporter::ErrorReporter;
use super::stylesheet_loader::{AsyncStylesheetParser, StylesheetLoader};
use cssparser::ToCss as ParserToCss;
use cssparser::{
    BasicParseError, ParseError as CssParseError, Parser, ParserState, SourceLocation, Token,
    UnicodeRange,
};
use dom::{DocumentState, ElementState};
use malloc_size_of::MallocSizeOfOps;
use nsstring::{nsCString, nsString};
use selectors::context::{MatchingContext, MatchingMode, NeedsSelectorFlags};
use selectors::matching::{
    ElementSelectorFlags, MatchingForInvalidation, SelectorCaches, matches_selector_list,
};
use selectors::parser::PseudoElement as PseudoElementTrait;
use selectors::{Element, OpaqueElement};
use servo_arc::{Arc, ArcBorrow};
use smallvec::SmallVec;
use std::cell::UnsafeCell;
use std::collections::{BTreeSet, HashSet};
use std::fmt::Write;
use std::iter;
use std::os::raw::c_void;
use std::ptr;
use std::sync::LazyLock;
use std::sync::atomic::Ordering;
use style::color::mix::ColorInterpolationMethod;
use style::color::{AbsoluteColor, ColorComponents, ColorSpace};
use style::computed_value_flags::ComputedValueFlags;
use style::context::ThreadLocalStyleContext;
use style::context::{
    CascadeInputs, QuirksMode, SharedStyleContext, StyleContext, TreeCountingCaches,
};
use style::counter_style::{self, DescriptorId as CounterStyleDescriptorId};
use style::data::{self, ElementStyles};
use style::dom::ElementContext;
use style::dom::{AttributeTracker, ShowSubtreeData, TDocument, TElement, TNode, TShadowRoot};
use style::error_reporting::{ParseErrorReporter, SelectorWarningKind};
use style::font_face::{
    self, DescriptorId as FontFaceDescriptorId, FontFaceSourceFormat, FontFaceSourceListComponent,
    Source,
};
use style::gecko::arc_types::{
    LockedCounterStyleRule, LockedCssRules, LockedDeclarationBlock, LockedFontFaceRule,
    LockedImportRule, LockedKeyframe, LockedKeyframesRule, LockedMediaList,
    LockedNestedDeclarationsRule, LockedPageRule, LockedPositionTryRule, LockedStyleRule,
};
use style::gecko::data::{
    AuthorStyles, GeckoStyleSheet, PerDocumentStyleData, PerDocumentStyleDataImpl,
};
use style::gecko::restyle_damage::GeckoRestyleDamage;
use style::gecko::selector_parser::{NonTSPseudoClass, PseudoElement};
use style::gecko::snapshot_helpers::classes_changed;
use style::gecko::traversal::RecalcStyleOnly;
use style::gecko::wrapper::{
    GeckoElement, GeckoNode, slow_selector_flags_from_node_selector_flags,
};
use style::gecko_bindings::bindings::{
    self, AnchorPosOffsetResolutionParams, AnchorPosResolutionParams, CallerType,
    CompositeOperation, DeclarationBlockMutationClosure, Element as RawGeckoElement,
    Gecko_AddPropertyToSet, Gecko_ConstructFontFeatureValueSet, Gecko_ConstructFontPaletteValueSet,
    Gecko_HaveSeenPtr, GeckoFontMetrics, IterationCompositeOperation, Loader,
    LoaderReusableStyleSheets, MallocSizeOf as GeckoMallocSizeOf, NonCustomCSSPropertyId,
    OriginFlags, PropertyValuePair, PseudoStyleType, SeenPtrs, ServoElementSnapshotTable,
    ServoStyleSetSizes, ServoTraversalFlags, ShadowRoot as RawShadowRoot, SheetLoadData,
    SheetLoadDataHolder, StyleRuleInclusion, StyleSheet as DomStyleSheet, URLExtraData,
    gfx::FontPaletteValueSet, gfxFontFeatureValueSet, nsACString, nsAString, nsAtom, nsChangeHint,
    nsCompatibility, nsINode as RawGeckoNode, nsresult,
};
use style::gecko_bindings::structs;
use style::gecko_bindings::sugar::ownership::Strong;
use style::gecko_bindings::sugar::refptr::RefPtr;
use style::global_style_data::{
    GLOBAL_STYLE_DATA, GlobalStyleData, PlatformThreadHandle, STYLE_THREAD_POOL, StyleThreadPool,
};
use style::invalidation::element::element_wrapper::{ElementSnapshot, ElementWrapper, Snapshots};
use style::invalidation::element::invalidation_map::{InvalidationMap, TSStateForInvalidation};
use style::invalidation::element::invalidator::{InvalidationResult, SiblingTraversalMap};
use style::invalidation::element::relative_selector::{
    DomMutationOperation, RelativeSelectorDependencyCollector, RelativeSelectorInvalidator,
};
use style::invalidation::element::restyle_hints::RestyleHint;
use style::invalidation::element::state_and_attributes::{
    invalidated_sibling_subtree, propagate_dirty_bit_up_to,
};
use style::invalidation::stylesheets::RuleChangeKind;
use style::logical_geometry::{LogicalAxis, PhysicalAxis, PhysicalSide, WritingMode};
use style::media_queries::MediaList;
use style::parser::{Parse, ParserContext};
#[cfg(feature = "gecko_debug")]
use style::properties::LonghandIdSet;
use style::properties::{
    CSSWideKeyword, ComputedValues, CountedUnknownProperty, Importance, LonghandId,
    NonCustomPropertyId, OwnedPropertyDeclarationId, PropertyDeclarationBlock,
    PropertyDeclarationId, PropertyDeclarationIdSet, PropertyFlags, PropertyId, PropertyIdRef,
    ShorthandId, SourcePropertyDeclaration, StyleBuilder,
    animated_properties::{AnimationValue, AnimationValueMap},
    parse_one_declaration_into, parse_style_attribute,
};
use style::properties_and_values::registry::PropertyRegistration;
use style::rule_cache::RuleCacheConditions;
use style::rule_tree::{CascadeLevel, RuleCascadeFlags, StrongRuleNode};
use style::selector_parser::PseudoElementCascadeType;
use style::shared_lock::{
    Locked, SharedRwLock, SharedRwLockReadGuard, StylesheetGuards, ToCssWithGuard,
};
use style::string_cache::{Atom, WeakAtom};
use style::style_adjuster::StyleAdjuster;
use style::stylesheets::container_rule::{ContainerAttributeDependencyKind, ContainerSizeQuery};
use style::stylesheets::import_rule::{ImportLayer, ImportSheet};
use style::stylesheets::keyframes_rule::{Keyframe, KeyframeSelectors, KeyframesStepValue};
use style::stylesheets::scope_rule::{ImplicitScopeRoot, ScopeRootCandidate, ScopeSubjectMap};
use style::stylesheets::supports_rule::parse_condition_or_declaration;
use style::stylesheets::{
    AllowImportRules, AppearanceBaseRule, ContainerRule, CounterStyleRule, CssRule, CssRuleRef,
    CssRuleType, CssRuleTypes, CssRules, CustomMediaCondition, CustomMediaEvaluator,
    CustomMediaRule, DocumentRule, FontFaceRule, FontFeatureValuesRule, FontPaletteValuesRule,
    ImportRule, KeyframesRule, LayerBlockRule, LayerStatementRule, MarginRule, MediaRule,
    NamespaceRule, NavigationType, NestedDeclarationsRule, Origin, OriginSet, PagePseudoClassFlags,
    PageRule, PositionTryRule, PropertyRule, SanitizationData, SanitizationKind, ScopeRule,
    StartingStyleRule, StyleRule, StylesheetContents, StylesheetInDocument,
    StylesheetLoader as StyleStylesheetLoader, SupportsRule, UrlExtraData, ViewTransitionRule,
};
use style::stylist::{
    AuthorStylesEnabled, RegisterCustomPropertyResult, RuleInclusion, ScopeBoundsWithHashes,
    ScopeConditionId, ScopeConditionReference, Stylist, add_size_of_ua_cache,
    replace_parent_selector_with_implicit_scope, scope_root_candidates,
};
use style::thread_state;
use style::traversal::DomTraversal;
use style::traversal::resolve_style;
use style::traversal_flags::{self, TraversalFlags};
use style::typed_om::numeric_declaration::NumericDeclaration;
use style::typed_om::numeric_type::NumericType;
use style::typed_om::sum_value::SumValue;
use style::typed_om::{
    ImageValue, MathSum, NumericValue, ToTyped, TypedValue, TypedValueList, UnitValue,
};
use style::url;
use style::use_counters::{CustomUseCounter, UseCounters};
use style::values::animated::{Animate, Procedure, ToAnimatedZero};
use style::values::computed::easing::ComputedTimingFunction;
use style::values::computed::effects::Filter;
use style::values::computed::font::{
    FamilyName, FontFamily, FontFamilyList, FontStyle, FontWeight, FontWidth, GenericFontFamily,
};
use style::values::computed::length_percentage::{
    AllowAnchorPosResolutionInCalcPercentage, Unpacked,
};
use style::values::computed::position::{AnchorFunction, PositionArea};
use style::values::computed::{self, ContentVisibility, Context, ToComputedValue};
use style::values::distance::{ComputeSquaredDistance, SquaredDistance};
use style::values::generics::Optional;
use style::values::generics::color::ColorMixKind;
use style::values::generics::easing::BeforeFlag;
use style::values::generics::font::{FeatureTagValue, VariationValue};
use style::values::generics::length::GenericAnchorSizeFunction;
use style::values::resolved;
use style::values::resolved::ToResolvedValue;
use style::values::specified::align::AlignFlags;
use style::values::specified::calc::{CalcNodeParseInPlaceOperations, PercentageContext};
use style::values::specified::intersection_observer::IntersectionObserverMargin;
use style::values::specified::position::PositionTryFallbacksItem;
use style::values::specified::source_size_list::SourceSizeList;
use style::values::specified::svg_path::PathCommand;
use style::values::specified::text::TextTransformCase;
use style::values::specified::{LengthUnit, NoCalcLength, NoCalcNumber, TextTransform};
use style::values::{AtomIdent, CustomIdent, KeyframesName, specified};
use style::{custom_properties, driver};
use style_traits::{CssWriter, ParseError, ParsingMode, SpecifiedValueInfo, ToCss};
use thin_vec::ThinVec as nsTArray;
use to_shmem::SharedMemoryBuilder;

trait ClosureHelper {
    fn invoke(&self, property_id: Option<NonCustomPropertyId>);
}

const NO_MUTATION_CLOSURE: DeclarationBlockMutationClosure = DeclarationBlockMutationClosure {
    data: std::ptr::null_mut(),
    function: None,
};

impl ClosureHelper for DeclarationBlockMutationClosure {
    #[inline]
    fn invoke(&self, property_id: Option<NonCustomPropertyId>) {
        if let Some(function) = self.function.as_ref() {
            let gecko_prop_id = match property_id {
                Some(p) => p.to_noncustomcsspropertyid(),
                None => NonCustomCSSPropertyId::eCSSPropertyExtra_variable,
            };
            unsafe { function(self.data, gecko_prop_id) }
        }
    }
}

/*
 * For Gecko->Servo function calls, we need to redeclare the same signature that was declared in
 * the C header in Gecko. In order to catch accidental mismatches, we run rust-bindgen against
 * those signatures as well, giving us a second declaration of all the Servo_* functions in this
 * crate. If there's a mismatch, LLVM will assert and abort, which is a rather awful thing to
 * depend on but good enough for our purposes.
 */

// A dummy url data for where we don't pass url data in.
static mut DUMMY_URL_DATA: *mut URLExtraData = 0 as *mut _;
static mut DUMMY_CHROME_URL_DATA: *mut URLExtraData = 0 as *mut _;

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Initialize(
    dummy_url_data: *mut URLExtraData,
    dummy_chrome_url_data: *mut URLExtraData,
) {
    use style::gecko_bindings::sugar::origin_flags;

    // Pretend that we're a Servo Layout thread, to make some assertions happy.
    thread_state::initialize(thread_state::ThreadState::LAYOUT);

    debug_assert!(is_main_thread());
    LazyLock::force(&STYLE_THREAD_POOL);

    // Perform some debug-only runtime assertions.
    origin_flags::assert_flags_match();
    traversal_flags::assert_traversal_flags_match();

    unsafe {
        DUMMY_URL_DATA = dummy_url_data;
        DUMMY_CHROME_URL_DATA = dummy_chrome_url_data;
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Shutdown() {
    drop_deferred_data();
    unsafe {
        DUMMY_URL_DATA = ptr::null_mut();
        DUMMY_CHROME_URL_DATA = ptr::null_mut();
    }
    Stylist::shutdown();
    url::gecko::shutdown();
}

#[inline(always)]
unsafe fn dummy_url_data() -> &'static UrlExtraData {
    unsafe { UrlExtraData::from_ptr_ref(std::ptr::addr_of!(DUMMY_URL_DATA).as_ref().unwrap()) }
}

#[inline(always)]
unsafe fn dummy_chrome_url_data() -> &'static UrlExtraData {
    unsafe {
        UrlExtraData::from_ptr_ref(std::ptr::addr_of!(DUMMY_CHROME_URL_DATA).as_ref().unwrap())
    }
}

#[allow(dead_code)]
fn is_main_thread() -> bool {
    unsafe { bindings::Gecko_IsMainThread() }
}

#[allow(dead_code)]
fn is_dom_worker_thread() -> bool {
    unsafe { bindings::Gecko_IsDOMWorkerThread() }
}

thread_local! {
    /// Thread-local style data for DOM workers
    static DOM_WORKER_RWLOCK: SharedRwLock = SharedRwLock::new();
}

#[allow(dead_code)]
fn is_in_servo_traversal() -> bool {
    unsafe { bindings::Gecko_IsInServoTraversal() }
}

fn create_shared_context<'a>(
    global_style_data: &GlobalStyleData,
    guard: &'a SharedRwLockReadGuard,
    stylist: &'a Stylist,
    traversal_flags: TraversalFlags,
    snapshot_map: &'a ServoElementSnapshotTable,
) -> SharedStyleContext<'a> {
    SharedStyleContext {
        stylist: &stylist,
        visited_styles_enabled: stylist.device().visited_styles_enabled(),
        options: global_style_data.options.clone(),
        guards: StylesheetGuards::same(guard),
        current_time_for_animations: 0.0, // Unused for Gecko, at least for now.
        traversal_flags,
        snapshot_map,
    }
}

fn traverse_subtree(
    element: GeckoElement,
    global_style_data: &GlobalStyleData,
    per_doc_data: &PerDocumentStyleDataImpl,
    guard: &SharedRwLockReadGuard,
    traversal_flags: TraversalFlags,
    snapshots: &ServoElementSnapshotTable,
) {
    let shared_style_context = create_shared_context(
        &global_style_data,
        &guard,
        &per_doc_data.stylist,
        traversal_flags,
        snapshots,
    );

    let token = RecalcStyleOnly::pre_traverse(element, &shared_style_context);

    if !token.should_traverse() {
        return;
    }

    debug!("Traversing subtree from {:?}", element);

    let thread_pool_holder = &*STYLE_THREAD_POOL;
    let pool;
    let thread_pool = if traversal_flags.contains(TraversalFlags::ParallelTraversal) {
        pool = thread_pool_holder.pool();
        pool.as_ref()
    } else {
        None
    };

    let traversal = RecalcStyleOnly::new(shared_style_context);
    driver::traverse_dom(&traversal, token, thread_pool);
}

/// Traverses the subtree rooted at `root` for restyling.
///
/// Returns whether the root was restyled. Whether anything else was restyled or
/// not can be inferred from the dirty bits in the rest of the tree.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_TraverseSubtree(
    root: &RawGeckoElement,
    raw_data: &PerDocumentStyleData,
    snapshots: *const ServoElementSnapshotTable,
    raw_flags: ServoTraversalFlags,
) -> bool {
    let traversal_flags = TraversalFlags::from_bits_retain(raw_flags);
    debug_assert!(!snapshots.is_null());

    let element = GeckoElement(root);

    debug!("Servo_TraverseSubtree (flags={:?})", traversal_flags);
    debug!("{:?}", ShowSubtreeData(element.as_node()));

    if cfg!(debug_assertions) {
        if let Some(parent) = element.traversal_parent() {
            let data = parent
                .borrow_data()
                .expect("Styling element with unstyled parent");
            assert!(
                !data.styles.is_display_none(),
                "Styling element with display: none parent"
            );
        }
    }

    let per_doc_data = raw_data.borrow();
    debug_assert!(!per_doc_data.stylist.stylesheets_have_changed());

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();

    let was_initial_style = !element.has_data();

    traverse_subtree(
        element,
        &global_style_data,
        &per_doc_data,
        &guard,
        traversal_flags,
        unsafe { &*snapshots },
    );

    debug!(
        "Servo_TraverseSubtree complete (dd={}, lfcd={}, lfc={}, data={:?})",
        element.has_dirty_descendants(),
        element.descendants_need_frames(),
        element.needs_frame(),
        element.borrow_data().unwrap()
    );

    if was_initial_style {
        debug_assert!(!element.borrow_data().unwrap().contains_restyle_data());
        false
    } else {
        let element_was_restyled = element.borrow_data().unwrap().contains_restyle_data();
        element_was_restyled
    }
}

/// Checks whether the rule tree has crossed its threshold for unused nodes, and
/// if so, frees them.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_MaybeGCRuleTree(raw_data: &PerDocumentStyleData) {
    debug_assert!(is_main_thread());
    let per_doc_data = raw_data.borrow_mut();
    unsafe {
        per_doc_data.stylist.rule_tree().root().maybe_gc();
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValues_Interpolate(
    from: &AnimationValue,
    to: &AnimationValue,
    progress: f64,
) -> Strong<AnimationValue> {
    if let Ok(value) = from.animate(to, Procedure::Interpolate { progress }) {
        Arc::new(value).into()
    } else {
        Strong::null()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValues_IsInterpolable(
    from: &AnimationValue,
    to: &AnimationValue,
) -> bool {
    from.interpolable_with(to)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValues_Add(
    a: &AnimationValue,
    b: &AnimationValue,
) -> Strong<AnimationValue> {
    if let Ok(value) = a.animate(b, Procedure::Add) {
        Arc::new(value).into()
    } else {
        Strong::null()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValues_Accumulate(
    a: &AnimationValue,
    b: &AnimationValue,
    count: u64,
) -> Strong<AnimationValue> {
    if let Ok(value) = a.animate(b, Procedure::Accumulate { count }) {
        Arc::new(value).into()
    } else {
        Strong::null()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValues_GetZeroValue(
    value_to_match: &AnimationValue,
) -> Strong<AnimationValue> {
    if let Ok(zero_value) = value_to_match.to_animated_zero() {
        Arc::new(zero_value).into()
    } else {
        Strong::null()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValues_ComputeDistance(
    from: &AnimationValue,
    to: &AnimationValue,
) -> f64 {
    // If compute_squared_distance() failed, this function will return negative value
    // in order to check whether we support the specified paced animation values.
    from.compute_squared_distance(to).map_or(-1.0, |d| d.sqrt())
}

/// Compute one of the endpoints for the interpolation interval, compositing it with the
/// underlying value if needed.
/// An None returned value means, "Just use endpoint_value as-is."
/// It is the responsibility of the caller to ensure that |underlying_value| is provided
/// when it will be used.
fn composite_endpoint(
    endpoint_value: Option<&AnimationValue>,
    composite: CompositeOperation,
    underlying_value: Option<&AnimationValue>,
) -> Option<AnimationValue> {
    match endpoint_value {
        Some(endpoint_value) => match composite {
            CompositeOperation::Add => underlying_value
                .expect("We should have an underlying_value")
                .animate(endpoint_value, Procedure::Add)
                .ok(),
            CompositeOperation::Accumulate => underlying_value
                .expect("We should have an underlying value")
                .animate(endpoint_value, Procedure::Accumulate { count: 1 })
                .ok(),
            _ => None,
        },
        None => underlying_value.map(|v| v.clone()),
    }
}

/// Accumulate one of the endpoints of the animation interval.
/// A returned value of None means, "Just use endpoint_value as-is."
fn accumulate_endpoint(
    endpoint_value: Option<&AnimationValue>,
    composited_value: Option<AnimationValue>,
    last_value: &AnimationValue,
    current_iteration: u64,
) -> Option<AnimationValue> {
    debug_assert!(
        endpoint_value.is_some() || composited_value.is_some(),
        "Should have a suitable value to use"
    );

    let count = current_iteration;
    match composited_value {
        Some(endpoint) => last_value
            .animate(&endpoint, Procedure::Accumulate { count })
            .ok()
            .or(Some(endpoint)),
        None => last_value
            .animate(endpoint_value.unwrap(), Procedure::Accumulate { count })
            .ok(),
    }
}

/// Compose the animation segment. We composite it with the underlying_value and last_value if
/// needed.
/// The caller is responsible for providing an underlying value and last value
/// in all situations where there are needed.
fn compose_animation_segment(
    segment: &structs::AnimationPropertySegment,
    underlying_value: Option<&AnimationValue>,
    last_value: Option<&AnimationValue>,
    iteration_composite: IterationCompositeOperation,
    current_iteration: u64,
    total_progress: f64,
    segment_progress: f64,
) -> AnimationValue {
    // Extract keyframe values.
    let keyframe_from_value = unsafe { segment.mFromValue.mServo.mRawPtr.as_ref() };
    let keyframe_to_value = unsafe { segment.mToValue.mServo.mRawPtr.as_ref() };
    let mut composited_from_value = composite_endpoint(
        keyframe_from_value,
        segment.mFromComposite,
        underlying_value,
    );
    let mut composited_to_value =
        composite_endpoint(keyframe_to_value, segment.mToComposite, underlying_value);

    debug_assert!(
        keyframe_from_value.is_some() || composited_from_value.is_some(),
        "Should have a suitable from value to use"
    );
    debug_assert!(
        keyframe_to_value.is_some() || composited_to_value.is_some(),
        "Should have a suitable to value to use"
    );

    // Apply iteration composite behavior.
    if iteration_composite == IterationCompositeOperation::Accumulate && current_iteration > 0 {
        let last_value = last_value
            .unwrap_or_else(|| underlying_value.expect("Should have a valid underlying value"));

        composited_from_value = accumulate_endpoint(
            keyframe_from_value,
            composited_from_value,
            last_value,
            current_iteration,
        );
        composited_to_value = accumulate_endpoint(
            keyframe_to_value,
            composited_to_value,
            last_value,
            current_iteration,
        );
    }

    // Use the composited value if there is one, otherwise, use the original keyframe value.
    let from = composited_from_value
        .as_ref()
        .unwrap_or_else(|| keyframe_from_value.unwrap());
    let to = composited_to_value
        .as_ref()
        .unwrap_or_else(|| keyframe_to_value.unwrap());

    if segment.mToKey == segment.mFromKey {
        return if total_progress < 0. {
            from.clone()
        } else {
            to.clone()
        };
    }

    match from.animate(
        to,
        Procedure::Interpolate {
            progress: segment_progress,
        },
    ) {
        Ok(value) => value,
        _ => {
            if segment_progress < 0.5 {
                from.clone()
            } else {
                to.clone()
            }
        },
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComposeAnimationSegment(
    segment: &structs::AnimationPropertySegment,
    underlying_value: Option<&AnimationValue>,
    last_value: Option<&AnimationValue>,
    iteration_composite: IterationCompositeOperation,
    progress: f64,
    current_iteration: u64,
) -> Strong<AnimationValue> {
    let result = compose_animation_segment(
        segment,
        underlying_value,
        last_value,
        iteration_composite,
        current_iteration,
        progress,
        progress,
    );
    Arc::new(result).into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationCompose(
    value_map: &mut AnimationValueMap,
    base_values: &structs::RawServoAnimationValueTable,
    css_property: &structs::CSSPropertyId,
    segment: &structs::AnimationPropertySegment,
    last_segment: &structs::AnimationPropertySegment,
    computed_timing: &structs::ComputedTiming,
    iteration_composite: IterationCompositeOperation,
) {
    let property = match OwnedPropertyDeclarationId::from_gecko_css_property_id(css_property) {
        Some(property) if property.as_borrowed().is_animatable() => property,
        _ => return,
    };

    // We will need an underlying value if either of the endpoints is null...
    let need_underlying_value = segment.mFromValue.mServo.mRawPtr.is_null() ||
                                segment.mToValue.mServo.mRawPtr.is_null() ||
                                // ... or if they have a non-replace composite mode ...
                                segment.mFromComposite != CompositeOperation::Replace ||
                                segment.mToComposite != CompositeOperation::Replace ||
                                // ... or if we accumulate onto the last value and it is null.
                                (iteration_composite == IterationCompositeOperation::Accumulate &&
                                 computed_timing.mCurrentIteration > 0 &&
                                 last_segment.mToValue.mServo.mRawPtr.is_null());

    // If either of the segment endpoints are null, get the underlying value to
    // use from the current value in the values map (set by a lower-priority
    // effect), or, if there is no current value, look up the cached base value
    // for this property.
    let underlying_value = if need_underlying_value {
        let previous_composed_value = value_map.get(&property).map(|v| &*v);
        previous_composed_value.or_else(|| unsafe {
            bindings::Gecko_AnimationGetBaseStyle(base_values, css_property).as_ref()
        })
    } else {
        None
    };

    if need_underlying_value && underlying_value.is_none() {
        warn!("Underlying value should be valid when we expect to use it");
        return;
    }

    let last_value = unsafe { last_segment.mToValue.mServo.mRawPtr.as_ref() };
    let progress = unsafe { bindings::Gecko_GetProgressFromComputedTiming(computed_timing) };
    let position = if segment.mToKey == segment.mFromKey {
        // Note: compose_animation_segment doesn't use this value
        // if segment.mFromKey == segment.mToKey, so assigning |progress| directly is fine.
        progress
    } else {
        unsafe {
            bindings::Gecko_GetPositionInSegment(segment, progress, computed_timing.mBeforeFlag)
        }
    };

    let result = compose_animation_segment(
        segment,
        underlying_value,
        last_value,
        iteration_composite,
        computed_timing.mCurrentIteration,
        progress,
        position,
    );
    value_map.insert(property, result);
}

macro_rules! get_property_id_from_noncustomcsspropertyid {
    ($property_id: ident, $ret: expr) => {{
        match PropertyId::from_noncustomcsspropertyid($property_id) {
            Some(property_id) => property_id,
            None => {
                return $ret;
            },
        }
    }};
}

macro_rules! get_property_id_from_csspropertyid {
    ($property_id: ident, $ret: expr) => {{
        match PropertyId::from_gecko_css_property_id($property_id) {
            Some(property_id) => property_id,
            None => {
                return $ret;
            },
        }
    }};
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_Serialize(
    value: &AnimationValue,
    property: &structs::CSSPropertyId,
    raw_data: &PerDocumentStyleData,
    buffer: &mut nsACString,
) {
    let uncomputed_value = value.uncompute();
    let data = raw_data.borrow();
    let rv = PropertyDeclarationBlock::with_one(uncomputed_value, Importance::Normal)
        .single_value_to_css(
            &get_property_id_from_csspropertyid!(property, ()),
            buffer,
            None,
            &data.stylist,
        );
    debug_assert!(rv.is_ok());
}

/// Debug: MOZ_DBG for AnimationValue.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_Dump(value: &AnimationValue, result: &mut nsACString) {
    write!(result, "{:?}", value).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_GetColor(
    value: &AnimationValue,
    fg: &AbsoluteColor,
    result: &mut AbsoluteColor,
) {
    *result = match *value {
        AnimationValue::BackgroundColor(ref color) => color.resolve_to_absolute(fg),
        _ => panic!("Other color properties are not supported yet"),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_IsCurrentColor(value: &AnimationValue) -> bool {
    match *value {
        AnimationValue::BackgroundColor(ref color) => color.is_currentcolor(),
        _ => {
            debug_assert!(false, "Other color properties are not supported yet");
            false
        },
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_GetOpacity(value: &AnimationValue) -> f32 {
    if let AnimationValue::Opacity(opacity) = *value {
        opacity
    } else {
        panic!("The AnimationValue should be Opacity");
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_Opacity(opacity: f32) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::Opacity(opacity)).into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_Color(
    color_property: NonCustomCSSPropertyId,
    color: structs::nscolor,
) -> Strong<AnimationValue> {
    use style::values::animated::color::Color;

    let property = LonghandId::from_noncustomcsspropertyid(color_property)
        .expect("We don't have shorthand property animation value");

    let animated = AbsoluteColor::from_nscolor(color);

    match property {
        LonghandId::BackgroundColor => {
            Arc::new(AnimationValue::BackgroundColor(Color::Absolute(animated))).into()
        },
        _ => panic!("Should be background-color property"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetScale(
    value: &AnimationValue,
) -> *const computed::Scale {
    match *value {
        AnimationValue::Scale(ref value) => value,
        _ => unreachable!("Expected scale"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetTranslate(
    value: &AnimationValue,
) -> *const computed::Translate {
    match *value {
        AnimationValue::Translate(ref value) => value,
        _ => unreachable!("Expected translate"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetRotate(
    value: &AnimationValue,
) -> *const computed::Rotate {
    match *value {
        AnimationValue::Rotate(ref value) => value,
        _ => unreachable!("Expected rotate"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetTransform(
    value: &AnimationValue,
) -> *const computed::Transform {
    match *value {
        AnimationValue::Transform(ref value) => value,
        _ => unreachable!("Unsupported transform animation value"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetOffsetPath(
    value: &AnimationValue,
    output: &mut computed::motion::OffsetPath,
) {
    use style::values::animated::ToAnimatedValue;
    match *value {
        AnimationValue::OffsetPath(ref value) => {
            *output = ToAnimatedValue::from_animated_value(value.clone())
        },
        _ => unreachable!("Expected offset-path"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetOffsetDistance(
    value: &AnimationValue,
) -> *const computed::LengthPercentage {
    match *value {
        AnimationValue::OffsetDistance(ref value) => value,
        _ => unreachable!("Expected offset-distance"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetOffsetRotate(
    value: &AnimationValue,
) -> *const computed::motion::OffsetRotate {
    match *value {
        AnimationValue::OffsetRotate(ref value) => value,
        _ => unreachable!("Expected offset-rotate"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetOffsetAnchor(
    value: &AnimationValue,
) -> *const computed::position::PositionOrAuto {
    match *value {
        AnimationValue::OffsetAnchor(ref value) => value,
        _ => unreachable!("Expected offset-anchor"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_GetOffsetPosition(
    value: &AnimationValue,
) -> *const computed::motion::OffsetPosition {
    match *value {
        AnimationValue::OffsetPosition(ref value) => value,
        _ => unreachable!("Expected offset-position"),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_IsOffsetPathUrl(value: &AnimationValue) -> bool {
    use style::values::generics::motion::{GenericOffsetPath, GenericOffsetPathFunction};
    if let AnimationValue::OffsetPath(op) = value {
        if let GenericOffsetPath::OffsetPath { path, coord_box: _ } = op {
            return matches!(**path, GenericOffsetPathFunction::Url(_));
        }
    }
    false
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_Rotate(
    r: &computed::Rotate,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::Rotate(r.clone())).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_Translate(
    t: &computed::Translate,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::Translate(t.clone())).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_Scale(s: &computed::Scale) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::Scale(s.clone())).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_Transform(
    transform: &computed::Transform,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::Transform(transform.clone())).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_OffsetPath(
    p: &computed::OffsetPath,
) -> Strong<AnimationValue> {
    unsafe { Arc::new(AnimationValue::OffsetPath(std::mem::transmute(p.clone()))).into() }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_OffsetDistance(
    d: &computed::LengthPercentage,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::OffsetDistance(d.clone())).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_OffsetRotate(
    r: &computed::motion::OffsetRotate,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::OffsetRotate(*r)).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_OffsetAnchor(
    p: &computed::position::PositionOrAuto,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::OffsetAnchor(p.clone())).into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValue_OffsetPosition(
    p: &computed::motion::OffsetPosition,
) -> Strong<AnimationValue> {
    Arc::new(AnimationValue::OffsetPosition(p.clone())).into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_DeepEqual(
    this: &AnimationValue,
    other: &AnimationValue,
) -> bool {
    this == other
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_Uncompute(
    value: &AnimationValue,
) -> Strong<LockedDeclarationBlock> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    Arc::new(
        global_style_data
            .shared_lock
            .wrap(PropertyDeclarationBlock::with_one(
                value.uncompute(),
                Importance::Normal,
            )),
    )
    .into()
}

ipdl_utils::define_ffi_serializer!(
    computed::LengthPercentage,
    Servo_LengthPercentage_Serialize,
    Servo_LengthPercentage_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::transform::Rotate,
    Servo_StyleRotate_Serialize,
    Servo_StyleRotate_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::transform::Scale,
    Servo_StyleScale_Serialize,
    Servo_StyleScale_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::transform::Translate,
    Servo_StyleTranslate_Serialize,
    Servo_StyleTranslate_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::transform::Transform,
    Servo_StyleTransform_Serialize,
    Servo_StyleTransform_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::motion::OffsetPath,
    Servo_StyleOffsetPath_Serialize,
    Servo_StyleOffsetPath_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::motion::OffsetRotate,
    Servo_StyleOffsetRotate_Serialize,
    Servo_StyleOffsetRotate_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::position::PositionOrAuto,
    Servo_StylePositionOrAuto_Serialize,
    Servo_StylePositionOrAuto_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    computed::motion::OffsetPosition,
    Servo_StyleOffsetPosition_Serialize,
    Servo_StyleOffsetPosition_Deserialize
);

ipdl_utils::define_ffi_serializer!(
    ComputedTimingFunction,
    Servo_StyleComputedTimingFunction_Serialize,
    Servo_StyleComputedTimingFunction_Deserialize
);

// Return the ComputedValues by a base ComputedValues and the rules.
fn resolve_rules_for_element_with_context<'a>(
    element: GeckoElement<'a>,
    mut context: StyleContext<GeckoElement<'a>>,
    rules: StrongRuleNode,
    original_computed_values: &ComputedValues,
) -> Arc<ComputedValues> {
    use style::style_resolver::{PseudoElementResolution, StyleResolverForElement};

    // This currently ignores visited styles, which seems acceptable, as
    // existing browsers don't appear to animate visited styles.
    let inputs = CascadeInputs {
        rules: Some(rules),
        visited_rules: None,
        flags: original_computed_values.flags.for_cascade_inputs(),
        included_cascade_flags: RuleCascadeFlags::empty(),
    };

    // Actually `PseudoElementResolution` doesn't matter.
    let mut resolver = StyleResolverForElement::new(
        element,
        &mut context,
        RuleInclusion::All,
        PseudoElementResolution::IfApplicable,
    );
    resolver
        .cascade_style_and_visited_with_default_parents(inputs)
        .0
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValueMap_Create() -> *mut AnimationValueMap {
    Box::into_raw(Box::default())
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AnimationValueMap_Drop(value_map: *mut AnimationValueMap) {
    unsafe {
        let _ = Box::from_raw(value_map);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValueMap_GetValue(
    value_map: &AnimationValueMap,
    property_id: &structs::CSSPropertyId,
) -> Strong<AnimationValue> {
    let property = match OwnedPropertyDeclarationId::from_gecko_css_property_id(property_id) {
        Some(property) => property,
        None => return Strong::null(),
    };
    value_map
        .get(&property)
        .map_or(Strong::null(), |value| Arc::new(value.clone()).into())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_GetBaseComputedValuesForElement(
    raw_style_set: &PerDocumentStyleData,
    element: &RawGeckoElement,
    computed_values: &ComputedValues,
    snapshots: *const ServoElementSnapshotTable,
) -> Strong<ComputedValues> {
    debug_assert!(!snapshots.is_null());
    let computed_values = unsafe { ArcBorrow::from_ref(computed_values) };

    let rules = match computed_values.rules {
        None => return computed_values.clone_arc().into(),
        Some(ref rules) => rules,
    };

    let doc_data = raw_style_set.borrow();
    let Some(without_animations_rules) = doc_data.stylist.rule_tree().remove_animation_rules(rules)
    else {
        return computed_values.clone_arc().into();
    };

    let element = GeckoElement(element);

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let shared = create_shared_context(
        &global_style_data,
        &guard,
        &doc_data.stylist,
        TraversalFlags::empty(),
        unsafe { &*snapshots },
    );
    let mut tlc = ThreadLocalStyleContext::new();
    tlc.current_dom_depth = element.as_node().depth();
    let context = StyleContext {
        shared: &shared,
        thread_local: &mut tlc,
    };

    resolve_rules_for_element_with_context(
        element,
        context,
        without_animations_rules,
        &computed_values,
    )
    .into()
}

#[repr(C)]
#[derive(Default)]
pub struct ShouldTransitionResult {
    should_animate: bool,
    old_transition_value_matches: bool,
}

#[inline]
fn is_transitionable(prop: PropertyDeclarationId, behavior: computed::TransitionBehavior) -> bool {
    if !prop.is_animatable() {
        return false;
    }
    match behavior {
        computed::TransitionBehavior::Normal => !prop.is_discrete_animatable(),
        // If transition-behavior is allow-discrete, transitionable is the same as animatable.
        computed::TransitionBehavior::AllowDiscrete => true,
    }
}

// Note: |new| is the after-change style; however, |old| is the computed values as of the previous
// style change event, and it includes the running transitions and animations.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_ShouldTransition(
    old: &ComputedValues,
    new: &ComputedValues,
    prop: &structs::CSSPropertyId,
    behavior: computed::TransitionBehavior,
    old_transition_end_value: Option<&AnimationValue>,
    current_start_value: Option<&AnimationValue>,
    current_end_value: Option<&AnimationValue>,
    progress: Option<&f64>,
    start: &mut structs::RefPtr<AnimationValue>,
    end: &mut structs::RefPtr<AnimationValue>,
) -> ShouldTransitionResult {
    let Some(prop) = OwnedPropertyDeclarationId::from_gecko_css_property_id(prop) else {
        return Default::default();
    };
    let prop = prop.as_borrowed();
    if !is_transitionable(prop, behavior) {
        return Default::default();
    }

    if old_transition_end_value.is_none() && !AnimationValue::is_different_for(prop, old, new) {
        // Skip computing AnimationValues when there's no running transition and the property value
        // hasn't changed.
        return Default::default();
    }

    let Some(new_value) = AnimationValue::from_computed_values(prop, new) else {
        return Default::default();
    };

    // If the element has a running transition for the property, there is a matching
    // transition-property value, and the end value of the running transition is not equal to the
    // value of the property in the after-change style.
    if let Some(old_transition_end_value) = old_transition_end_value {
        if *old_transition_end_value == new_value {
            return ShouldTransitionResult {
                should_animate: false,
                old_transition_value_matches: true,
            };
        }
    }

    let Some(old_value) = AnimationValue::from_computed_values(prop, old) else {
        return Default::default();
    };

    // For main thread animations, it's fine to use |old_value| because it represents the value in
    // before-change style [1] if not transitions and animations, or the current value [2] if it
    // has a running transition.
    //
    // If this property is replacing a running or pending transition, we might want to compute a
    // more accurate current value, to make sure the check of `current_or_old_value == new_value`
    // below makes sense. |old_value| might be stale, even being the initial value of the
    // transition (if we've throttled the animation on the main thread, due to it being off-screen,
    // or a compositor animation). This prevents us from creating a reversing transition
    // incorrectly.
    //
    // [1] https://drafts.csswg.org/css-transitions-1/#before-change-style
    // [2] https://drafts.csswg.org/css-transitions-1/#current-value
    let current_value = match (current_start_value, current_end_value, progress) {
        (Some(from), Some(to), Some(p)) => {
            // Compute the current value for the compositor animations.
            from.animate(to, Procedure::Interpolate { progress: *p })
                .ok()
        },
        _ => None,
    };

    // Per spec (https://drafts.csswg.org/css-transitions-1/#starting):
    // 1. If the element does not have a running transition for the property, we have to check if
    //    the before-change style is different from the after-change style for that property, and
    //    if the values for the property are transitionable.
    // ...
    // 4. If the element has a running transition for the property, there is a matching
    //    transition-property value, and the end value is not equal to the value of the property
    //    in the after-change style. Also, if the **current value** of the property in the
    //    running transition is equal to the value of the property in the after-change style, or
    //    if these two values are not transitionable. In this case, we don't create new transition
    //    and we will cancel the running transition.
    let current_or_old_value = current_value.unwrap_or(old_value);
    if current_or_old_value == new_value
        || matches!(behavior, computed::TransitionBehavior::Normal if !current_or_old_value.interpolable_with(&new_value))
    {
        return Default::default();
    }

    start.set_arc(Arc::new(current_or_old_value));
    end.set_arc(Arc::new(new_value));

    ShouldTransitionResult {
        should_animate: true,
        old_transition_value_matches: false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_TransitionValueMatches(
    style: &ComputedValues,
    prop: &structs::CSSPropertyId,
    transition_value: &AnimationValue,
) -> bool {
    let Some(prop) = OwnedPropertyDeclarationId::from_gecko_css_property_id(prop) else {
        return false;
    };
    // Note: the running transitions should be transitionable, so it is always allow-discrete.
    let prop = prop.as_borrowed();
    if !is_transitionable(prop, computed::TransitionBehavior::AllowDiscrete) {
        return false;
    }
    let Some(value) = AnimationValue::from_computed_values(prop, style) else {
        return false;
    };
    value == *transition_value
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_ExtractAnimationValue(
    computed_values: &ComputedValues,
    property_id: &structs::CSSPropertyId,
) -> Strong<AnimationValue> {
    let property = match OwnedPropertyDeclarationId::from_gecko_css_property_id(property_id) {
        Some(property) => property,
        None => return Strong::null(),
    };
    match AnimationValue::from_computed_values(property.as_borrowed(), &computed_values) {
        Some(v) => Arc::new(v).into(),
        None => Strong::null(),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveLogicalProperty(
    property_id: NonCustomCSSPropertyId,
    style: &ComputedValues,
) -> NonCustomCSSPropertyId {
    let longhand = LonghandId::from_noncustomcsspropertyid(property_id)
        .expect("We shouldn't need to care about shorthands");

    longhand
        .to_physical(style.writing_mode)
        .to_noncustomcsspropertyid()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_LookupEnabledForAllContent(
    prop: &nsACString,
) -> NonCustomCSSPropertyId {
    match PropertyId::parse_enabled_for_all_content(unsafe { prop.as_str_unchecked() }) {
        Ok(p) => p.to_noncustomcsspropertyid_resolving_aliases(),
        Err(..) => NonCustomCSSPropertyId::eCSSProperty_UNKNOWN,
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_GetName(
    prop: NonCustomCSSPropertyId,
    out_length: *mut u32,
) -> *const u8 {
    let (ptr, len) = match NonCustomPropertyId::from_noncustomcsspropertyid(prop) {
        Some(p) => {
            let name = p.name();
            (name.as_bytes().as_ptr(), name.len())
        },
        None => (ptr::null(), 0),
    };

    unsafe {
        *out_length = len as u32;
    }
    ptr
}

macro_rules! parse_enabled_property_name {
    ($prop_name:ident, $found:ident, $default:expr) => {{
        let prop_name = $prop_name.as_str_unchecked();
        match PropertyId::parse_enabled_for_all_content(prop_name) {
            Ok(p) => {
                *$found = true;
                p
            },
            Err(..) => {
                *$found = false;
                return $default;
            },
        }
    }};
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_IsShorthand(
    prop_name: &nsACString,
    found: *mut bool,
) -> bool {
    let prop_id = unsafe { parse_enabled_property_name!(prop_name, found, false) };
    prop_id.is_shorthand()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_IsInherited(
    per_doc_data: &PerDocumentStyleData,
    prop_name: &nsACString,
) -> bool {
    let prop_name = unsafe { prop_name.as_str_unchecked() };
    let prop_id = match PropertyId::parse_enabled_for_all_content(prop_name) {
        Ok(id) => id,
        Err(_) => return false,
    };
    let longhand_id = match prop_id {
        PropertyId::Custom(property_name) => {
            let stylist = &per_doc_data.borrow().stylist;
            return stylist
                .get_custom_property_registration(&property_name)
                .inherits();
        },
        PropertyId::NonCustom(id) => match id.longhand_or_shorthand() {
            Ok(lh) => lh,
            Err(sh) => sh.longhands().next().unwrap(),
        },
    };
    longhand_id.inherited()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_SupportsType(
    prop_name: &nsACString,
    ty: u8,
    found: *mut bool,
) -> bool {
    let prop_id = unsafe { parse_enabled_property_name!(prop_name, found, false) };
    prop_id.supports_type(ty)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_GetCSSValuesForProperty(
    prop_name: &nsACString,
    found: *mut bool,
    result: &mut nsTArray<nsString>,
) {
    let prop_id = unsafe { parse_enabled_property_name!(prop_name, found, ()) };
    // Use B-tree set for unique and sorted result.
    let mut values = BTreeSet::<&'static str>::new();
    prop_id.collect_property_completion_keywords(&mut |list| values.extend(list.iter()));

    if values.contains("transparent") {
        // This is a special value devtools use to avoid inserting the
        // long list of color keywords. We need to prepend it to values.
        result.push("COLOR".into());
    }

    for value in values {
        result.push(value.into());
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Property_GetCSSWideKeywords(result: &mut nsTArray<nsString>) {
    CSSWideKeyword::collect_completion_keywords(&mut |list| {
        result.extend(list.iter().map(|k| nsString::from(&**k)))
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Property_IsAnimatable(prop: &structs::CSSPropertyId) -> bool {
    PropertyId::from_gecko_css_property_id(prop).map_or(false, |p| p.is_animatable())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Property_ResolveAlias(
    property: NonCustomCSSPropertyId,
) -> NonCustomCSSPropertyId {
    match NonCustomPropertyId::from_noncustomcsspropertyid(property) {
        Some(id) => id.unaliased().to_noncustomcsspropertyid(),
        None => property,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Property_IsDiscreteAnimatable(property: NonCustomCSSPropertyId) -> bool {
    match LonghandId::from_noncustomcsspropertyid(property) {
        Some(longhand) => longhand.is_discrete_animatable(),
        None => return false,
    }
}

static mut DEFERRED_ELEMENT_DATA: UnsafeCell<Vec<Box<data::ElementDataWrapper>>> =
    UnsafeCell::new(Vec::new());

/// Upper bound on the amount of element data waiting to be dropped. Past it,
/// element data is dropped synchronously.
const MAX_DEFERRED_ELEMENT_DATA: usize = 20000;

#[inline]
fn schedule_deferred_data_drop() -> bool {
    unsafe {
        bindings::Gecko_ScheduleIdle(Some(drop_deferred_data), 1000 /* ms */)
    }
}

/// Clears the element's style data, potentially deferred until drop_deferred_data() runs.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_ClearData(element: &RawGeckoElement) {
    debug_assert!(is_main_thread());
    let Some(data) = (unsafe { GeckoElement(element).take_data() }) else {
        return;
    };

    // As narrow of a static borrow as a it can get.
    // Ideally we'd use something like [1] but that's not stable yet.
    //
    // [1]: https://doc.rust-lang.org/edition-guide/rust-2024/static-mut-references.html#unsafecell-with-sync
    #[allow(static_mut_refs)]
    {
        let deferred = unsafe { DEFERRED_ELEMENT_DATA.get_mut() };
        if deferred.is_empty() && !schedule_deferred_data_drop() {
            return;
        }
        if deferred.len() < MAX_DEFERRED_ELEMENT_DATA {
            deferred.push(data);
            return;
        }
    }

    drop_deferred_data();
}

/// Drops the element data detached by Servo_Element_ClearData.
extern "C" fn drop_deferred_data() {
    debug_assert!(is_main_thread());
    // Similarly, as narrow of a borrow as it can get.
    #[allow(static_mut_refs)]
    let old = unsafe { std::mem::take(DEFERRED_ELEMENT_DATA.get_mut()) };

    let mut roots_to_gc = HashSet::new();
    for data in old {
        let root = data.borrow().styles.primary().rules().root();
        roots_to_gc.insert(root);
        drop(data);
    }
    for root in roots_to_gc {
        unsafe {
            root.maybe_gc();
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_SizeOfExcludingThisAndCVs(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    seen_ptrs: *mut SeenPtrs,
    element: &RawGeckoElement,
) -> usize {
    let element = GeckoElement(element);
    let borrow = element.borrow_data();
    if let Some(data) = borrow {
        let have_seen_ptr = move |ptr| unsafe { Gecko_HaveSeenPtr(seen_ptrs, ptr) };
        let mut ops = MallocSizeOfOps::new(
            malloc_size_of.unwrap(),
            Some(malloc_enclosing_size_of.unwrap()),
            Some(Box::new(have_seen_ptr)),
        );
        (*data).size_of_excluding_cvs(&mut ops)
    } else {
        0
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_GetMaybeOutOfDateStyle(
    element: &RawGeckoElement,
) -> *const ComputedValues {
    let element = GeckoElement(element);
    let data = match element.borrow_data() {
        Some(d) => d,
        None => return ptr::null(),
    };
    &**data.styles.primary() as *const _
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_GetMaybeOutOfDatePseudoStyle(
    element: &RawGeckoElement,
    index: usize,
) -> *const ComputedValues {
    let element = GeckoElement(element);
    let data = match element.borrow_data() {
        Some(d) => d,
        None => return ptr::null(),
    };
    match data.styles.pseudos.as_array()[index].as_ref() {
        Some(style) => &**style as *const _,
        None => ptr::null(),
    }
}

// Some functions are so hot and main-thread-only that we have to bypass the AtomicRefCell.
//
// It would be nice to also assert that we're not in the servo traversal, but this function is
// called at various intermediate checkpoints when managing the traversal on the Gecko side.
#[cfg(debug_assertions)]
unsafe fn borrow_assert_main_thread<T>(
    cell: &atomic_refcell::AtomicRefCell<T>,
) -> atomic_refcell::AtomicRef<'_, T> {
    debug_assert!(is_main_thread());
    cell.borrow()
}

#[cfg(not(debug_assertions))]
unsafe fn borrow_assert_main_thread<T>(cell: &atomic_refcell::AtomicRefCell<T>) -> &T {
    unsafe { &*cell.as_ptr() }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_IsDisplayNone(element: &RawGeckoElement) -> bool {
    let element = GeckoElement(element);
    let data = element
        .borrow_data()
        .expect("Invoking Servo_Element_IsDisplayNone on unstyled element");
    data.styles.is_display_none()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_IsDisplayContents(element: &RawGeckoElement) -> bool {
    let element = GeckoElement(element);
    let data = element
        .borrow_data()
        .expect("Invoking Servo_Element_IsDisplayContents on unstyled element");
    data.styles.primary().get_box().get_display().is_contents()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_IsPrimaryStyleReusedViaRuleNode(element: &RawGeckoElement) -> bool {
    let element = GeckoElement(element);
    let data = element
        .borrow_data()
        .expect("Invoking Servo_Element_IsPrimaryStyleReusedViaRuleNode on unstyled element");
    data.flags
        .contains(data::ElementDataFlags::PRIMARY_STYLE_REUSED_VIA_RULE_NODE)
}

fn check_element_and_eager_pseudos(
    element: &RawGeckoElement,
    check_styles_fn: impl Fn(&ComputedValues) -> bool,
) -> bool {
    let element = GeckoElement(element);
    let Some(data) = element.borrow_data() else {
        return false;
    };

    if check_styles_fn(data.styles.primary()) {
        return true;
    }

    // Some eager pseudos (::first-letter, ::first-line) lack Gecko element nodes,
    // so check them through the originating element here.
    for pseudo_styles in data.styles.pseudos.as_array() {
        let Some(styles) = pseudo_styles else {
            continue;
        };
        if check_styles_fn(styles) {
            return true;
        }
    }

    false
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_ReferencesAttribute(
    element: &RawGeckoElement,
    attr: *const nsAtom,
) -> bool {
    check_element_and_eager_pseudos(element, |styles| {
        if let Some(ref attrs) = styles.attribute_references {
            if unsafe { Atom::with(attr, |attr| attrs.contains_key(AtomIdent::cast(attr))) } {
                return true;
            }
        }
        false
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Element_UsesTreeCountingFunction(element: &RawGeckoElement) -> bool {
    check_element_and_eager_pseudos(element, |styles| {
        styles
            .flags
            .intersects(ComputedValueFlags::tree_counting_function_flags())
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_Empty(origin: Origin) -> Strong<StylesheetContents> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let shared_lock = &global_style_data.shared_lock;
    StylesheetContents::from_str(
        "",
        unsafe { dummy_url_data() }.clone(),
        origin,
        shared_lock,
        /* loader = */ None,
        None,
        QuirksMode::NoQuirks,
        AllowImportRules::Yes,
        /* sanitization_data = */ None,
    )
    .into()
}

/// Note: The load_data corresponds to this sheet, and is passed as the parent
/// load data for child sheet loads. It may be null for certain cases where we
/// know we won't have child loads.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSheet_FromUTF8Bytes(
    loader: *mut Loader,
    stylesheet: *mut DomStyleSheet,
    load_data: *mut SheetLoadData,
    bytes: &nsACString,
    origin: Origin,
    extra_data: *mut URLExtraData,
    quirks_mode: nsCompatibility,
    reusable_sheets: *mut LoaderReusableStyleSheets,
    allow_import_rules: AllowImportRules,
    sanitization_kind: SanitizationKind,
    sanitized_output: Option<&mut nsAString>,
) -> Strong<StylesheetContents> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let input = unsafe { bytes.as_str_unchecked() };

    let reporter = ErrorReporter::new(stylesheet, loader, extra_data);
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&extra_data) };
    let loader = if loader.is_null() {
        None
    } else {
        debug_assert!(
            sanitized_output.is_none(),
            "Shouldn't trigger @import loads for sanitization",
        );
        Some(StylesheetLoader::new(
            loader,
            stylesheet,
            load_data,
            reusable_sheets,
        ))
    };

    // FIXME(emilio): loader.as_ref() doesn't typecheck for some reason?
    let loader: Option<&dyn StyleStylesheetLoader> = match loader {
        None => None,
        Some(ref s) => Some(s),
    };

    let mut sanitization_data = SanitizationData::new(sanitization_kind);

    let contents = StylesheetContents::from_str(
        input,
        url_data.clone(),
        origin,
        &global_style_data.shared_lock,
        loader,
        reporter.as_ref().map(|r| r as &dyn ParseErrorReporter),
        quirks_mode.into(),
        allow_import_rules,
        sanitization_data.as_mut(),
    );

    if let Some(data) = sanitization_data {
        sanitized_output
            .unwrap()
            .assign_utf8(data.take().as_bytes());
    }

    contents.into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSheet_FromUTF8BytesAsync(
    load_data: *mut SheetLoadDataHolder,
    extra_data: *mut URLExtraData,
    bytes: &nsACString,
    origin: Origin,
    quirks_mode: nsCompatibility,
    allow_import_rules: AllowImportRules,
) {
    let load_data = unsafe { RefPtr::new(load_data) };
    let extra_data = UrlExtraData::new(extra_data);

    let mut sheet_bytes = nsCString::new();
    sheet_bytes.assign(bytes);

    let async_parser = AsyncStylesheetParser::new(
        load_data,
        extra_data,
        sheet_bytes,
        origin,
        quirks_mode.into(),
        allow_import_rules,
    );

    if let Some(thread_pool) = STYLE_THREAD_POOL.pool().as_ref() {
        thread_pool.spawn(|| {
            gecko_profiler_label!(Layout, CSSParsing);
            async_parser.parse();
        });
    } else {
        async_parser.parse();
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ShutdownThreadPool() {
    debug_assert!(is_main_thread() && !is_in_servo_traversal());
    StyleThreadPool::shutdown();
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ThreadPool_GetThreadHandles(
    handles: &mut nsTArray<PlatformThreadHandle>,
) {
    StyleThreadPool::get_thread_handles(handles);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSheet_FromSharedData(
    extra_data: *mut URLExtraData,
    shared_rules: &LockedCssRules,
) -> Strong<StylesheetContents> {
    StylesheetContents::from_shared_data(
        unsafe { Arc::from_raw_addrefed(shared_rules) },
        Origin::UserAgent,
        UrlExtraData::new(extra_data),
        QuirksMode::NoQuirks,
    )
    .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_AppendStyleSheet(
    raw_data: &PerDocumentStyleData,
    sheet: *const DomStyleSheet,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let mut data = raw_data.borrow_mut();
    let data = &mut *data;
    let guard = global_style_data.shared_lock.read();
    let sheet = unsafe { GeckoStyleSheet::new(sheet) };
    data.stylist.append_stylesheet(sheet, &guard);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AuthorStyles_Create() -> *mut AuthorStyles {
    Box::into_raw(Box::new(AuthorStyles::new()))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AuthorStyles_Drop(styles: *mut AuthorStyles) {
    unsafe {
        let _ = Box::from_raw(styles);
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AuthorStyles_AppendStyleSheet(
    styles: &mut AuthorStyles,
    sheet: *const DomStyleSheet,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let sheet = unsafe { GeckoStyleSheet::new(sheet) };
    styles.stylesheets.append_stylesheet(sheet, &guard);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AuthorStyles_InsertStyleSheetBefore(
    styles: &mut AuthorStyles,
    sheet: *const DomStyleSheet,
    before_sheet: *const DomStyleSheet,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    styles.stylesheets.insert_stylesheet_before(
        unsafe { GeckoStyleSheet::new(sheet) },
        unsafe { GeckoStyleSheet::new(before_sheet) },
        &guard,
    );
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AuthorStyles_RemoveStyleSheet(
    styles: &mut AuthorStyles,
    sheet: *const DomStyleSheet,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    styles.stylesheets.remove_stylesheet(
        None,
        styles.data.custom_media_map(),
        unsafe { GeckoStyleSheet::new(sheet) },
        &guard,
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AuthorStyles_ForceDirty(styles: &mut AuthorStyles) {
    styles.stylesheets.force_dirty();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AuthorStyles_IsDirty(styles: &AuthorStyles) -> bool {
    styles.stylesheets.dirty()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SizeOfIncludingThis(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    declarations: &LockedDeclarationBlock,
) -> usize {
    use malloc_size_of::MallocSizeOf;
    use malloc_size_of::MallocUnconditionalShallowSizeOf;

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();

    let mut ops = MallocSizeOfOps::new(
        malloc_size_of.unwrap(),
        Some(malloc_enclosing_size_of.unwrap()),
        None,
    );

    unsafe { ArcBorrow::from_ref(declarations) }.with_arc(|declarations| {
        let mut n = 0;
        n += declarations.unconditional_shallow_size_of(&mut ops);
        n += declarations.read_with(&guard).size_of(&mut ops);
        n
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_AuthorStyles_SizeOfIncludingThis(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    styles: &AuthorStyles,
) -> usize {
    // We cannot `use` MallocSizeOf at the top level, otherwise the compiler
    // would complain in `Servo_StyleSheet_SizeOfIncludingThis` for `size_of`
    // there.
    use malloc_size_of::MallocSizeOf;
    let malloc_size_of = malloc_size_of.unwrap();
    let malloc_size_of_this =
        unsafe { malloc_size_of(styles as *const AuthorStyles as *const c_void) };

    let mut ops = MallocSizeOfOps::new(
        malloc_size_of,
        Some(malloc_enclosing_size_of.unwrap()),
        None,
    );
    malloc_size_of_this + styles.size_of(&mut ops)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_MediumFeaturesChanged(
    document_set: &PerDocumentStyleData,
    non_document_styles: &mut nsTArray<&mut AuthorStyles>,
    may_affect_default_style: bool,
) -> structs::MediumFeaturesChangedResult {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();

    // NOTE(emilio): We don't actually need to flush the stylist here and ensure
    // it's up to date.
    //
    // In case it isn't we would trigger a rebuild + restyle as needed too.
    //
    // We need to ensure the default computed values are up to date though,
    // because those can influence the result of media query evaluation.
    let mut document_data = document_set.borrow_mut();

    if may_affect_default_style {
        document_data.stylist.device_mut().reset_computed_values();
    }
    let guards = StylesheetGuards::same(&guard);

    let origins_in_which_rules_changed = document_data
        .stylist
        .media_features_change_changed_style(&guards, document_data.stylist.device());

    let affects_document_rules = !origins_in_which_rules_changed.is_empty();
    if affects_document_rules {
        document_data
            .stylist
            .force_stylesheet_origins_dirty(origins_in_which_rules_changed);
    }

    let mut affects_non_document_rules = false;
    for author_styles in &mut **non_document_styles {
        let affected_style = author_styles.stylesheets.iter().any(|sheet| {
            !author_styles.data.media_feature_affected_matches(
                sheet,
                &guards.author,
                document_data.stylist.device(),
                document_data.stylist.quirks_mode(),
            )
        });
        if affected_style {
            affects_non_document_rules = true;
            author_styles.stylesheets.force_dirty();
        }
    }

    structs::MediumFeaturesChangedResult {
        mAffectsDocumentRules: affects_document_rules,
        mAffectsNonDocumentRules: affects_non_document_rules,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_InsertStyleSheetBefore(
    raw_data: &PerDocumentStyleData,
    sheet: *const DomStyleSheet,
    before_sheet: *const DomStyleSheet,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let mut data = raw_data.borrow_mut();
    let data = &mut *data;
    let guard = global_style_data.shared_lock.read();
    let sheet = unsafe { GeckoStyleSheet::new(sheet) };
    data.stylist.insert_stylesheet_before(
        sheet,
        unsafe { GeckoStyleSheet::new(before_sheet) },
        &guard,
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_RemoveStyleSheet(
    raw_data: &PerDocumentStyleData,
    sheet: *const DomStyleSheet,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let mut data = raw_data.borrow_mut();
    let data = &mut *data;
    let guard = global_style_data.shared_lock.read();
    let sheet = unsafe { GeckoStyleSheet::new(sheet) };
    data.stylist.remove_stylesheet(sheet, &guard);
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_GetSheetAt(
    raw_data: &PerDocumentStyleData,
    origin: Origin,
    index: usize,
) -> *const DomStyleSheet {
    let data = raw_data.borrow();
    data.stylist
        .sheet_at(origin, index)
        .map_or(ptr::null(), |s| s.raw())
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_GetSheetCount(
    raw_data: &PerDocumentStyleData,
    origin: Origin,
) -> usize {
    let data = raw_data.borrow();
    data.stylist.sheet_count(origin)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_FlushStyleSheets(
    raw_data: &PerDocumentStyleData,
    doc_element: Option<&RawGeckoElement>,
    snapshots: *const ServoElementSnapshotTable,
    non_document_styles: &mut nsTArray<&mut AuthorStyles>,
) {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let mut data = raw_data.borrow_mut();
    let doc_element = doc_element.map(GeckoElement);

    let mut invalidations = data.flush_stylesheets(&guard);
    if !non_document_styles.is_empty() {
        for author_styles in non_document_styles {
            let shadow_invalidations = author_styles.flush(&mut data.stylist, &guard);
            // TODO(emilio): For now we drop the style invalidations on the floor, relying on
            // explicit invalidation from C++.
            // TODO(emilio): Consider doing scoped cascade data invalidation, specially once we
            // have tree-scoped names.
            invalidations
                .cascade_data_difference
                .merge_with(shadow_invalidations.cascade_data_difference);
        }
        data.stylist.remove_unique_author_data_cache_entries();
    }

    // TODO(emilio): consider merging the existing stylesheet invalidation machinery into the
    // `CascadeDataDifference`.
    let Some(doc_element) = doc_element else {
        return;
    };
    if invalidations.process_style(doc_element, unsafe { snapshots.as_ref() }) {
        // The style invalidation machinery propagates the bits up, but we still need to tell the
        // Gecko restyle root machinery about it.
        unsafe {
            bindings::Gecko_NoteDirtySubtreeForInvalidation(doc_element.0);
        }
    }
    let changed_position_try_names = &invalidations
        .cascade_data_difference
        .changed_position_try_names;
    if !changed_position_try_names.is_empty() {
        style::invalidation::stylesheets::invalidate_position_try(
            doc_element,
            &changed_position_try_names,
            &mut |e, _data| unsafe {
                bindings::Gecko_InvalidatePositionTry(e.0);
            },
            &mut |_| {},
        );
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_NoteStyleSheetsChanged(
    raw_data: &PerDocumentStyleData,
    changed_origins: OriginFlags,
) {
    let mut data = raw_data.borrow_mut();
    data.stylist
        .force_stylesheet_origins_dirty(OriginSet::from(changed_origins));
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_SetAuthorStyleDisabled(
    raw_data: &PerDocumentStyleData,
    author_style_disabled: bool,
) {
    let mut data = raw_data.borrow_mut();
    let enabled = if author_style_disabled {
        AuthorStylesEnabled::No
    } else {
        AuthorStylesEnabled::Yes
    };
    data.stylist.set_author_styles_enabled(enabled);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_UsesFontMetrics(raw_data: &PerDocumentStyleData) -> bool {
    let doc_data = raw_data;
    doc_data.borrow().stylist.device().used_font_metrics()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_UsesRootFontMetrics(raw_data: &PerDocumentStyleData) -> bool {
    let doc_data = raw_data;
    doc_data.borrow().stylist.device().used_root_font_metrics()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_HasRules(raw_contents: &StylesheetContents) -> bool {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    !raw_contents.rules.read_with(&guard).0.is_empty()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_UseCounters(raw_contents: &StylesheetContents) -> &UseCounters {
    &raw_contents.use_counters
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_GetRules(sheet: &StylesheetContents) -> Strong<LockedCssRules> {
    sheet.rules.clone().into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_Clone(
    contents: &StylesheetContents,
    data: *mut URLExtraData,
) -> Strong<StylesheetContents> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&data) };
    contents
        .deep_clone(&global_style_data.shared_lock, Some(url_data), &guard)
        .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_SizeOfIncludingThis(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    sheet: &StylesheetContents,
) -> usize {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let mut ops = MallocSizeOfOps::new(
        malloc_size_of.unwrap(),
        Some(malloc_enclosing_size_of.unwrap()),
        None,
    );
    // TODO(emilio): We're not measuring the size of the Arc<StylesheetContents>
    // allocation itself here.
    sheet.size_of(&guard, &mut ops)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_GetOrigin(sheet: &StylesheetContents) -> Origin {
    sheet.origin
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_GetSourceMapURL(
    contents: &StylesheetContents,
    result: &mut nsACString,
) {
    if let Some(ref url) = contents.source_map_url {
        result.assign(url);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSheet_GetSourceURL(
    contents: &StylesheetContents,
    result: &mut nsACString,
) {
    if let Some(ref url) = contents.source_url {
        result.assign(url);
    }
}

fn with_maybe_worker_shared_lock<R>(func: impl FnOnce(&SharedRwLock) -> R) -> R {
    if is_dom_worker_thread() {
        DOM_WORKER_RWLOCK.with(func)
    } else {
        func(&GLOBAL_STYLE_DATA.shared_lock)
    }
}

fn read_locked_arc<T, R, F>(raw: &Locked<T>, func: F) -> R
where
    F: FnOnce(&T) -> R,
{
    debug_assert!(!is_dom_worker_thread());
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    func(raw.read_with(&guard))
}

fn read_locked_arc_worker<T, R, F>(raw: &Locked<T>, func: F) -> R
where
    F: FnOnce(&T) -> R,
{
    with_maybe_worker_shared_lock(|lock| {
        let guard = lock.read();
        func(raw.read_with(&guard))
    })
}

#[cfg(debug_assertions)]
unsafe fn read_locked_arc_unchecked<T, R, F>(raw: &Locked<T>, func: F) -> R
where
    F: FnOnce(&T) -> R,
{
    debug_assert!(is_main_thread() && !is_in_servo_traversal());
    read_locked_arc(raw, func)
}

#[cfg(not(debug_assertions))]
unsafe fn read_locked_arc_unchecked<T, R, F>(raw: &Locked<T>, func: F) -> R
where
    F: FnOnce(&T) -> R,
{
    debug_assert!(!is_dom_worker_thread());
    func(unsafe { raw.read_unchecked() })
}

fn write_locked_arc<T, R, F>(raw: &Locked<T>, func: F) -> R
where
    F: FnOnce(&mut T) -> R,
{
    debug_assert!(!is_dom_worker_thread());
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let mut guard = global_style_data.shared_lock.write();
    func(raw.write_with(&mut guard))
}

fn write_locked_arc_worker<T, R, F>(raw: &Locked<T>, func: F) -> R
where
    F: FnOnce(&mut T) -> R,
{
    with_maybe_worker_shared_lock(|lock| {
        let mut guard = lock.write();
        func(raw.write_with(&mut guard))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CssRules_GetRuleCount(rules: &LockedCssRules) -> usize {
    read_locked_arc(rules, |rules| rules.0.len())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CssRules_GetRuleTypeAt(
    rules: &LockedCssRules,
    index: usize,
) -> CssRuleType {
    read_locked_arc(rules, |rules| rules.0[index].rule_type())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CssRules_ListTypes(rules: &LockedCssRules, result: &mut nsTArray<usize>) {
    read_locked_arc(rules, |rules: &CssRules| {
        result.extend(rules.0.iter().map(|rule| rule.rule_type() as usize));
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CssRules_InsertRule(
    rules: &LockedCssRules,
    contents: &StylesheetContents,
    rule: &nsACString,
    index: u32,
    containing_rule_types: u32,
    parse_relative_rule_type: Option<&CssRuleType>,
    loader: *mut Loader,
    allow_import_rules: AllowImportRules,
    gecko_stylesheet: *mut DomStyleSheet,
    rule_type: &mut CssRuleType,
) -> nsresult {
    let loader = if loader.is_null() {
        None
    } else {
        Some(StylesheetLoader::new(
            loader,
            gecko_stylesheet,
            ptr::null_mut(),
            ptr::null_mut(),
        ))
    };
    let loader = loader
        .as_ref()
        .map(|loader| loader as &dyn StyleStylesheetLoader);
    let rule = unsafe { rule.as_str_unchecked() };

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let index = index as usize;
    let new_rule = {
        let guard = global_style_data.shared_lock.read();
        match rules.read_with(&guard).parse_rule_for_insert(
            &global_style_data.shared_lock,
            rule,
            contents,
            index,
            CssRuleTypes::from_bits(containing_rule_types),
            parse_relative_rule_type.cloned(),
            loader,
            allow_import_rules,
        ) {
            Ok(r) => r,
            Err(e) => return e.into(),
        }
    };

    let mut write_guard = global_style_data.shared_lock.write();
    *rule_type = new_rule.rule_type();
    rules.write_with(&mut write_guard).0.insert(index, new_rule);
    nsresult::NS_OK
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CssRules_DeleteRule(rules: &LockedCssRules, index: u32) -> nsresult {
    write_locked_arc(rules, |rules: &mut CssRules| {
        match rules.remove_rule(index as usize) {
            Ok(_) => nsresult::NS_OK,
            Err(err) => err.into(),
        }
    })
}

trait MaybeLocked<Target> {
    fn maybe_locked_read<'a>(&'a self, guard: &'a SharedRwLockReadGuard) -> &'a Target;
}

impl<T> MaybeLocked<T> for T {
    fn maybe_locked_read<'a>(&'a self, _: &'a SharedRwLockReadGuard) -> &'a T {
        self
    }
}

impl<T> MaybeLocked<T> for Locked<T> {
    fn maybe_locked_read<'a>(&'a self, guard: &'a SharedRwLockReadGuard) -> &'a T {
        self.read_with(guard)
    }
}

macro_rules! impl_basic_rule_funcs_without_getter {
    {
        ($rule_type:ty, $maybe_locked_rule_type:ty),
        debug: $debug:ident,
        to_css: $to_css:ident,
    } => {
        #[cfg(debug_assertions)]
        #[unsafe(no_mangle)]
        pub extern "C" fn $debug(rule: &$maybe_locked_rule_type, result: &mut nsACString) {
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let guard = global_style_data.shared_lock.read();
            let rule: &$rule_type = rule.maybe_locked_read(&guard);
            write!(result, "{:?}", *rule).unwrap();
        }

        #[cfg(not(debug_assertions))]
        #[unsafe(no_mangle)]
        pub extern "C" fn $debug(_: &$maybe_locked_rule_type, _: &mut nsACString) {
            unreachable!()
        }

        #[unsafe(no_mangle)]
        pub extern "C" fn $to_css(rule: &$maybe_locked_rule_type, result: &mut nsACString) {
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let guard = global_style_data.shared_lock.read();
            let rule: &$rule_type = rule.maybe_locked_read(&guard);
            rule.to_css(&guard, result).unwrap();
        }
    }
}

macro_rules! impl_basic_rule_funcs {
    { ($name:ident, $rule_type:ty, $maybe_locked_rule_type:ty),
        getter: $getter:ident,
        debug: $debug:ident,
        to_css: $to_css:ident,
        changed: $changed:ident,
    } => {
        #[unsafe(no_mangle)]
        pub extern "C" fn $getter(
            rules: &LockedCssRules,
            index: u32,
            line: &mut u32,
            column: &mut u32,
        ) -> Strong<$maybe_locked_rule_type> {
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let guard = global_style_data.shared_lock.read();
            let rules = rules.read_with(&guard);
            let index = index as usize;

            if index >= rules.0.len() {
                return Strong::null();
            }

            match rules.0[index] {
                CssRule::$name(ref arc) => {
                    let rule: &$rule_type = (&**arc).maybe_locked_read(&guard);
                    let location = rule.source_location;
                    *line = location.line as u32;
                    *column = location.column as u32;
                    arc.clone().into()
                },
                _ => {
                    Strong::null()
                }
            }
        }

        #[unsafe(no_mangle)]
        pub extern "C" fn $changed(
            styleset: &PerDocumentStyleData,
            rule: &$maybe_locked_rule_type,
            sheet: &DomStyleSheet,
            change_kind: RuleChangeKind,
            ancestors: &nsTArray<CssRuleRef>,
        ) {
            let mut data = styleset.borrow_mut();
            let data = &mut *data;
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let guard = global_style_data.shared_lock.read();
            // TODO(emilio): Would be nice not to deal with refcount bumps here,
            // but it's probably not a huge deal.
            let rule = unsafe { CssRule::$name(Arc::from_raw_addrefed(rule)) };
            let sheet = unsafe { GeckoStyleSheet::new(sheet) };
            data.stylist.rule_changed(&sheet, &rule, &guard, change_kind, ancestors.as_slice());
        }

        impl_basic_rule_funcs_without_getter! {
            ($rule_type, $maybe_locked_rule_type),
            debug: $debug,
            to_css: $to_css,
        }
    }
}

macro_rules! impl_group_rule_funcs {
    { ($name:ident, $rule_type:ty, $maybe_locked_rule_type:ty),
      get_rules: $get_rules:ident,
      $($basic:tt)+
    } => {
        impl_basic_rule_funcs! { ($name, $rule_type, $maybe_locked_rule_type), $($basic)+ }

        #[unsafe(no_mangle)]
        pub extern "C" fn $get_rules(rule: &$maybe_locked_rule_type) -> Strong<LockedCssRules> {
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let guard = global_style_data.shared_lock.read();
            let rule: &$rule_type = rule.maybe_locked_read(&guard);
            rule.rules.clone().into()
        }
    }
}

impl_basic_rule_funcs! { (Style, StyleRule, Locked<StyleRule>),
    getter: Servo_CssRules_GetStyleRuleAt,
    debug: Servo_StyleRule_Debug,
    to_css: Servo_StyleRule_GetCssText,
    changed: Servo_StyleSet_StyleRuleChanged,
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_EnsureRules(
    rule: &LockedStyleRule,
    read_only: bool,
) -> Strong<LockedCssRules> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let lock = &global_style_data.shared_lock;
    if read_only {
        let guard = lock.read();
        if let Some(ref rules) = rule.read_with(&guard).rules {
            return rules.clone().into();
        }
        return CssRules::new(vec![], lock).into();
    }
    let mut guard = lock.write();
    rule.write_with(&mut guard)
        .rules
        .get_or_insert_with(|| CssRules::new(vec![], lock))
        .clone()
        .into()
}

impl_basic_rule_funcs! { (Import, ImportRule, Locked<ImportRule>),
    getter: Servo_CssRules_GetImportRuleAt,
    debug: Servo_ImportRule_Debug,
    to_css: Servo_ImportRule_GetCssText,
    changed: Servo_StyleSet_ImportRuleChanged,
}

impl_basic_rule_funcs_without_getter! { (Keyframe, Locked<Keyframe>),
    debug: Servo_Keyframe_Debug,
    to_css: Servo_Keyframe_GetCssText,
}

impl_basic_rule_funcs! { (Keyframes, KeyframesRule, Locked<KeyframesRule>),
    getter: Servo_CssRules_GetKeyframesRuleAt,
    debug: Servo_KeyframesRule_Debug,
    to_css: Servo_KeyframesRule_GetCssText,
    changed: Servo_StyleSet_KeyframesRuleChanged,
}

impl_group_rule_funcs! { (Media, MediaRule, MediaRule),
    get_rules: Servo_MediaRule_GetRules,
    getter: Servo_CssRules_GetMediaRuleAt,
    debug: Servo_MediaRule_Debug,
    to_css: Servo_MediaRule_GetCssText,
    changed: Servo_StyleSet_MediaRuleChanged,
}

impl_basic_rule_funcs! { (Margin, MarginRule, MarginRule),
    getter: Servo_CssRules_GetMarginRuleAt,
    debug: Servo_MarginRule_Debug,
    to_css: Servo_MarginRule_GetCssText,
    changed: Servo_StyleSet_MarginRuleChanged,
}

impl_basic_rule_funcs! { (CustomMedia, CustomMediaRule, CustomMediaRule),
    getter: Servo_CssRules_GetCustomMediaRuleAt,
    debug: Servo_CustomMediaRule_Debug,
    to_css: Servo_CustomMediaRule_GetCssText,
    changed: Servo_StyleSet_CustomMediaRuleChanged,
}

impl_basic_rule_funcs! { (Namespace, NamespaceRule, NamespaceRule),
    getter: Servo_CssRules_GetNamespaceRuleAt,
    debug: Servo_NamespaceRule_Debug,
    to_css: Servo_NamespaceRule_GetCssText,
    changed: Servo_StyleSet_NamespaceRuleChanged,
}

impl_group_rule_funcs! { (Page, PageRule, Locked<PageRule>),
    get_rules: Servo_PageRule_GetRules,
    getter: Servo_CssRules_GetPageRuleAt,
    debug: Servo_PageRule_Debug,
    to_css: Servo_PageRule_GetCssText,
    changed: Servo_StyleSet_PageRuleChanged,
}

impl_basic_rule_funcs! { (Property, PropertyRule, PropertyRule),
    getter: Servo_CssRules_GetPropertyRuleAt,
    debug: Servo_PropertyRule_Debug,
    to_css: Servo_PropertyRule_GetCssText,
    changed: Servo_StyleSet_PropertyRuleChanged,
}

impl_group_rule_funcs! { (Supports, SupportsRule, SupportsRule),
    get_rules: Servo_SupportsRule_GetRules,
    getter: Servo_CssRules_GetSupportsRuleAt,
    debug: Servo_SupportsRule_Debug,
    to_css: Servo_SupportsRule_GetCssText,
    changed: Servo_StyleSet_SupportsRuleChanged,
}

impl_group_rule_funcs! { (Container, ContainerRule, ContainerRule),
    get_rules: Servo_ContainerRule_GetRules,
    getter: Servo_CssRules_GetContainerRuleAt,
    debug: Servo_ContainerRule_Debug,
    to_css: Servo_ContainerRule_GetCssText,
    changed: Servo_StyleSet_ContainerRuleChanged,
}

impl_group_rule_funcs! { (LayerBlock, LayerBlockRule, LayerBlockRule),
    get_rules: Servo_LayerBlockRule_GetRules,
    getter: Servo_CssRules_GetLayerBlockRuleAt,
    debug: Servo_LayerBlockRule_Debug,
    to_css: Servo_LayerBlockRule_GetCssText,
    changed: Servo_StyleSet_LayerBlockRuleChanged,
}

impl_basic_rule_funcs! { (LayerStatement, LayerStatementRule, LayerStatementRule),
    getter: Servo_CssRules_GetLayerStatementRuleAt,
    debug: Servo_LayerStatementRule_Debug,
    to_css: Servo_LayerStatementRule_GetCssText,
    changed: Servo_StyleSet_LayerStatementRuleChanged,
}

impl_group_rule_funcs! { (Document, DocumentRule, DocumentRule),
    get_rules: Servo_DocumentRule_GetRules,
    getter: Servo_CssRules_GetDocumentRuleAt,
    debug: Servo_DocumentRule_Debug,
    to_css: Servo_DocumentRule_GetCssText,
    changed: Servo_StyleSet_DocumentRuleChanged,
}

impl_basic_rule_funcs! { (FontFeatureValues, FontFeatureValuesRule, FontFeatureValuesRule),
    getter: Servo_CssRules_GetFontFeatureValuesRuleAt,
    debug: Servo_FontFeatureValuesRule_Debug,
    to_css: Servo_FontFeatureValuesRule_GetCssText,
    changed: Servo_StyleSet_FontFeatureValuesRuleChanged,
}

impl_basic_rule_funcs! { (FontPaletteValues, FontPaletteValuesRule, FontPaletteValuesRule),
    getter: Servo_CssRules_GetFontPaletteValuesRuleAt,
    debug: Servo_FontPaletteValuesRule_Debug,
    to_css: Servo_FontPaletteValuesRule_GetCssText,
    changed: Servo_StyleSet_FontPaletteValuesRuleChanged,
}

impl_basic_rule_funcs! { (FontFace, FontFaceRule, Locked<FontFaceRule>),
    getter: Servo_CssRules_GetFontFaceRuleAt,
    debug: Servo_FontFaceRule_Debug,
    to_css: Servo_FontFaceRule_GetCssText,
    changed: Servo_StyleSet_FontFaceRuleChanged,
}

impl_basic_rule_funcs! { (CounterStyle, CounterStyleRule, Locked<CounterStyleRule>),
    getter: Servo_CssRules_GetCounterStyleRuleAt,
    debug: Servo_CounterStyleRule_Debug,
    to_css: Servo_CounterStyleRule_GetCssText,
    changed: Servo_StyleSet_CounterStyleRuleChanged,
}

impl_group_rule_funcs! { (Scope, ScopeRule, ScopeRule),
    get_rules: Servo_ScopeRule_GetRules,
    getter: Servo_CssRules_GetScopeRuleAt,
    debug: Servo_ScopeRule_Debug,
    to_css: Servo_ScopeRule_GetCssText,
    changed: Servo_StyleSet_ScopeRuleChanged,
}

impl_group_rule_funcs! { (StartingStyle, StartingStyleRule, StartingStyleRule),
    get_rules: Servo_StartingStyleRule_GetRules,
    getter: Servo_CssRules_GetStartingStyleRuleAt,
    debug: Servo_StartingStyleRule_Debug,
    to_css: Servo_StartingStyleRule_GetCssText,
    changed: Servo_StyleSet_StartingStyleRuleChanged,
}

impl_group_rule_funcs! { (AppearanceBase, AppearanceBaseRule, AppearanceBaseRule),
    get_rules: Servo_AppearanceBaseRule_GetRules,
    getter: Servo_CssRules_GetAppearanceBaseRuleAt,
    debug: Servo_AppearanceBaseRule_Debug,
    to_css: Servo_AppearanceBaseRule_GetCssText,
    changed: Servo_StyleSet_AppearanceBaseRuleChanged,
}

impl_basic_rule_funcs! { (PositionTry, PositionTryRule, Locked<PositionTryRule>),
    getter: Servo_CssRules_GetPositionTryRuleAt,
    debug: Servo_PositionTryRule_Debug,
    to_css: Servo_PositionTryRule_GetCssText,
    changed: Servo_StyleSet_PositionTryRuleChanged,
}

impl_basic_rule_funcs! { (NestedDeclarations, NestedDeclarationsRule, Locked<NestedDeclarationsRule>),
    getter: Servo_CssRules_GetNestedDeclarationsRuleAt,
    debug: Servo_NestedDeclarationsRule_Debug,
    to_css: Servo_NestedDeclarationsRule_GetCssText,
    changed: Servo_StyleSet_NestedDeclarationsRuleChanged,
}

impl_basic_rule_funcs! { (ViewTransition, ViewTransitionRule, ViewTransitionRule),
    getter: Servo_CssRules_GetViewTransitionRuleAt,
    debug: Servo_ViewTransitionRule_Debug,
    to_css: Servo_ViewTransitionRule_GetCssText,
    changed: Servo_StyleSet_ViewTransitionRuleChanged,
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NestedDeclarationsRule_GetStyle(
    rule: &LockedNestedDeclarationsRule,
) -> Strong<LockedDeclarationBlock> {
    read_locked_arc(rule, |rule: &NestedDeclarationsRule| {
        rule.block.clone().into()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NestedDeclarationsRule_SetStyle(
    rule: &LockedNestedDeclarationsRule,
    declarations: &LockedDeclarationBlock,
) {
    write_locked_arc(rule, |rule: &mut NestedDeclarationsRule| {
        rule.block = unsafe { Arc::from_raw_addrefed(declarations) };
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_IsImmutable(
    declarations: &LockedDeclarationBlock,
) -> bool {
    // SAFETY: See StyleSource::mark_in_rule_tree. This boolean is conceptually not part of the
    // locked data, and it's a relaxed atomic, so it's sound to read.
    unsafe {
        declarations
            .read_unchecked()
            .immutable
            .load(Ordering::Relaxed)
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetImmutable(declarations: &LockedDeclarationBlock) {
    use std::sync::atomic::Ordering;
    // SAFETY: See StyleSource::mark_in_rule_tree. This boolean is conceptually not part of the
    // locked data, and it's a relaxed atomic, so it's sound to read.
    unsafe {
        declarations
            .read_unchecked()
            .immutable
            .store(true, Ordering::Relaxed);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_GetStyle(
    rule: &LockedStyleRule,
) -> Strong<LockedDeclarationBlock> {
    read_locked_arc(rule, |rule: &StyleRule| rule.block.clone().into())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_SetStyle(
    rule: &LockedStyleRule,
    declarations: &LockedDeclarationBlock,
) {
    write_locked_arc(rule, |rule: &mut StyleRule| {
        rule.block = unsafe { Arc::from_raw_addrefed(declarations) };
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_GetSelectorText(rule: &LockedStyleRule, result: &mut nsACString) {
    read_locked_arc(rule, |rule| rule.selectors.to_css(result).unwrap());
}

fn desugared_selector_list(rules: &[&LockedStyleRule]) -> SelectorList {
    let mut selectors: Option<SelectorList> = None;
    for rule in rules.iter().rev() {
        selectors = Some(read_locked_arc(rule, |rule| match selectors {
            Some(ref s) => rule.selectors.replace_parent_selector(s),
            None => rule.selectors.clone(),
        }));
    }
    selectors.expect("Empty rule chain?")
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_GetSelectorList(
    rules: &nsTArray<&LockedStyleRule>,
) -> *mut SelectorList {
    Box::into_raw(Box::new(desugared_selector_list(rules)))
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_GetSelectorDataAtIndex(
    rules: &nsTArray<&LockedStyleRule>,
    index: u32,
    text: Option<&mut nsACString>,
    specificity: Option<&mut u64>,
) {
    let selectors = desugared_selector_list(rules);
    let Some(selector) = selectors.slice().get(index as usize) else {
        return;
    };
    if let Some(text) = text {
        selector.to_css(text).unwrap();
    }
    if let Some(specificity) = specificity {
        *specificity = selector.specificity() as u64;
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_GetSelectorCount(rule: &LockedStyleRule) -> u32 {
    read_locked_arc(rule, |rule| rule.selectors.len() as u32)
}

struct DesugaredScopeData {
    conditions: SmallVec<[ScopeConditionReference; 2]>,
    subject_map: ScopeSubjectMap,
}

fn desugared_selector_list_with_scope(
    quirks_mode: QuirksMode,
    rules: &[&LockedStyleRule],
    scope_data: &nsTArray<ScopeRuleData>,
) -> (SelectorList, Option<DesugaredScopeData>) {
    if scope_data.is_empty() {
        return (desugared_selector_list(rules), None);
    }

    fn desugared_scope_rule(
        quirks_mode: QuirksMode,
        id: u16,
        scope_data: &ScopeRuleData,
        selectors: &[&LockedStyleRule],
        subject_map: &mut ScopeSubjectMap,
    ) -> ScopeConditionReference {
        debug_assert!(id > 0, "ID corresponds to none?");
        let (start, end) = unsafe {
            let rule = scope_data
                .scope_rule
                .as_ref()
                .expect("Ill-formed scope data?");
            (
                if selectors.is_empty() {
                    rule.bounds.start.clone()
                } else {
                    let desugared = desugared_selector_list(selectors);
                    rule.bounds
                        .start
                        .as_ref()
                        .map(|s| s.replace_parent_selector(&desugared))
                },
                rule.bounds
                    .end
                    .as_ref()
                    .map(|s| replace_parent_selector_with_implicit_scope(s)),
            )
        };
        // Building the subject map is likey worth it, because we traverse up as much as possible to gather all possible candidates.
        start
            .as_ref()
            .map(|s| subject_map.add_bound_start(s, quirks_mode));
        ScopeConditionReference::new(
            ScopeConditionId::new(id - 1),
            // Don't bother with hashing - we don't compute ancestor hashes anyway.
            Some(ScopeBoundsWithHashes::new_no_hash(start, end)),
            unsafe { GeckoStyleSheet::new(scope_data.sheet).implicit_scope_root() }
                .unwrap_or(ImplicitScopeRoot::DocumentElement),
            false,
        )
    }

    let innermost_scope_valid_til = scope_data[0].valid_til;
    // Take style rules up to the innermost scope rule, and desugar it.
    let desugared_style = desugared_selector_list(if innermost_scope_valid_til > rules.len() - 1 {
        &rules[0..]
    } else {
        &rules[0..=innermost_scope_valid_til]
    });

    // Now, desugar the scope rule(s) with any intervening nested style rule(s).
    let mut conditions = SmallVec::with_capacity(scope_data.len());
    let mut subject_map = ScopeSubjectMap::default();
    conditions.push(ScopeConditionReference::none());
    let mut end_at = rules.len() - 1;
    for data in scope_data.iter().rev() {
        conditions.push(desugared_scope_rule(
            quirks_mode,
            conditions.len() as u16,
            data,
            &rules[data.valid_til + 1..=end_at],
            &mut subject_map,
        ));
        end_at = data.valid_til;
    }

    (
        desugared_style,
        Some(DesugaredScopeData {
            conditions,
            subject_map,
        }),
    )
}

/// Additional scope rule data for matching a style rule.
#[repr(C)]
pub struct ScopeRuleData {
    /// Scope rule applicable at this nesting level.
    pub scope_rule: *const ScopeRule,
    /// Stylesheet this scope rule comes from.
    pub sheet: *const DomStyleSheet,
    /// Index to the last style rule in an array this scope applies to.
    pub valid_til: usize,
}

fn selector_matches_element<F, R>(
    rules: &nsTArray<&LockedStyleRule>,
    scope_rules: &nsTArray<ScopeRuleData>,
    element: GeckoElement,
    index: u32,
    host: Option<&RawGeckoElement>,
    pseudo_type: PseudoStyleType,
    pseudo_id: *const nsAtom,
    relevant_link_visited: bool,
    on_match: F,
) -> Option<R>
where
    F: FnOnce(Option<&ScopeRootCandidate>) -> R,
{
    use selectors::matching::{
        MatchingContext, MatchingMode, NeedsSelectorFlags, VisitedHandlingMode, matches_selector,
    };

    let quirks_mode = element.as_node().owner_doc().quirks_mode();
    let (selectors, scopes) = desugared_selector_list_with_scope(quirks_mode, rules, scope_rules);
    let Some(selector) = selectors.slice().get(index as usize) else {
        return None;
    };
    let mut matching_mode = MatchingMode::Normal;
    let pseudo_id = if pseudo_id.is_null() {
        None
    } else {
        Some(AtomIdent::new(unsafe {
            Atom::from_raw(pseudo_id as *mut nsAtom)
        }))
    };
    match PseudoElement::from_pseudo_type(pseudo_type, pseudo_id) {
        Some(pseudo) => {
            // We need to make sure that the requested pseudo element type
            // matches the selector pseudo element type before proceeding.
            let selector_pseudo = selector.pseudo_element()?;
            // The element here is used to get the active view transition (for
            // view-transition-class), so passing the originating element is fine here.
            if !pseudo.matches(selector_pseudo, &element) {
                return None;
            }
            matching_mode = MatchingMode::ForStatelessPseudoElement;
        },
        None => {
            // Do not attempt to match if a pseudo element is requested and
            // this is not a pseudo element selector, or vice versa.
            if selector.has_pseudo_element() {
                return None;
            }
        },
    };

    let host = host.map(GeckoElement);
    let mut selector_caches = SelectorCaches::default();
    let visited_mode = if relevant_link_visited {
        VisitedHandlingMode::RelevantLinkVisited
    } else {
        VisitedHandlingMode::AllLinksUnvisited
    };
    let mut ctx = MatchingContext::new_for_visited(
        matching_mode,
        /* bloom_filter = */ None,
        &mut selector_caches,
        visited_mode,
        quirks_mode,
        NeedsSelectorFlags::No,
        MatchingForInvalidation::No,
    );
    ctx.with_shadow_host(host, |ctx| match scopes.as_ref() {
        None => matches_selector(selector, 0, None, element, ctx).then(|| on_match(None)),
        Some(s) => {
            let id = ScopeConditionId::new((s.conditions.len() - 1) as u16);
            let candidates = scope_root_candidates(
                &s.conditions,
                id,
                &element,
                &s.subject_map,
                ctx,
            );
            let scope_root = candidates.candidates.iter().find_map(|candidate| {
                ctx.nest_for_scope(Some(candidate.root), |ctx| {
                    matches_selector(selector, 0, None, element, ctx).then(|| candidate)
                })
            });
            scope_root.map(|root| on_match(Some(root)))
        },
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_SelectorMatchesElement(
    rules: &nsTArray<&LockedStyleRule>,
    scope_rules: &nsTArray<ScopeRuleData>,
    element: &RawGeckoElement,
    index: u32,
    host: Option<&RawGeckoElement>,
    pseudo_type: PseudoStyleType,
    pseudo_id: *const nsAtom,
    relevant_link_visited: bool,
) -> bool {
    selector_matches_element(
        rules,
        scope_rules,
        GeckoElement(element),
        index,
        host,
        pseudo_type,
        pseudo_id,
        relevant_link_visited,
        |_| true,
    )
    .unwrap_or(false)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_GetScopeRootFor(
    rules: &nsTArray<&LockedStyleRule>,
    scope_rules: &nsTArray<ScopeRuleData>,
    element: &RawGeckoElement,
    index: u32,
    host: Option<&RawGeckoElement>,
    pseudo_type: PseudoStyleType,
    pseudo_id: *const nsAtom,
    relevant_link_visited: bool,
) -> *const RawGeckoElement {
    let element = GeckoElement(element);
    selector_matches_element(
        rules,
        scope_rules,
        element,
        index,
        host,
        pseudo_type,
        pseudo_id,
        relevant_link_visited,
        |candidate| {
            candidate
                .map(|c| c.get_scope_root_element(element))
                .flatten()
        },
    )
    .flatten()
    .map_or(ptr::null(), |e| e.0)
}

pub type SelectorList = selectors::SelectorList<style::gecko::selector_parser::SelectorImpl>;

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleRule_SetSelectorText(
    contents: &StylesheetContents,
    rule: &LockedStyleRule,
    text: &nsACString,
    parse_relative_rule_type: Option<&CssRuleType>,
) -> bool {
    let value_str = unsafe { text.as_str_unchecked() };

    write_locked_arc(rule, |rule: &mut StyleRule| {
        use selectors::parser::ParseRelative;
        use style::selector_parser::SelectorParser;

        let namespaces = &contents.namespaces;
        let url_data = &contents.url_data;
        let parser = SelectorParser {
            stylesheet_origin: contents.origin,
            namespaces: &namespaces,
            url_data: &url_data,
            for_supports_rule: false,
        };

        let parse_relative = match parse_relative_rule_type {
            Some(CssRuleType::Style) => ParseRelative::ForNesting,
            Some(CssRuleType::Scope) => ParseRelative::ForScope,
            _ => ParseRelative::No,
        };
        match SelectorList::parse(&parser, &mut Parser::new(&value_str), parse_relative) {
            Ok(selectors) => {
                rule.selectors = selectors;
                true
            },
            Err(_) => false,
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_Closest(
    element: &RawGeckoElement,
    selectors: &SelectorList,
) -> *const RawGeckoElement {
    use style::dom_apis;

    let element = GeckoElement(element);
    let quirks_mode = element.as_node().owner_doc().quirks_mode();
    dom_apis::element_closest(element, &selectors, quirks_mode).map_or(ptr::null(), |e| e.0)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_Matches(
    element: &RawGeckoElement,
    selectors: &SelectorList,
) -> bool {
    use style::dom_apis;

    let element = GeckoElement(element);
    let quirks_mode = element.as_node().owner_doc().quirks_mode();
    dom_apis::element_matches(&element, &selectors, quirks_mode)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_QueryFirst(
    node: &RawGeckoNode,
    selectors: &SelectorList,
    may_use_invalidation: bool,
) -> *const RawGeckoElement {
    use style::dom_apis::{self, MayUseInvalidation, QueryFirst};

    let node = GeckoNode(node);
    let mut result = None;

    let may_use_invalidation = if may_use_invalidation {
        MayUseInvalidation::Yes
    } else {
        MayUseInvalidation::No
    };

    dom_apis::query_selector::<GeckoElement, QueryFirst>(
        node,
        &selectors,
        &mut result,
        may_use_invalidation,
    );

    result.map_or(ptr::null(), |e| e.0)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_QueryAll(
    node: &RawGeckoNode,
    selectors: &SelectorList,
    content_list: *mut structs::SimpleContentList,
    may_use_invalidation: bool,
) {
    use style::dom_apis::{self, MayUseInvalidation, QueryAll};

    let node = GeckoNode(node);
    let mut result = SmallVec::new();

    let may_use_invalidation = if may_use_invalidation {
        MayUseInvalidation::Yes
    } else {
        MayUseInvalidation::No
    };

    dom_apis::query_selector::<GeckoElement, QueryAll>(
        node,
        &selectors,
        &mut result,
        may_use_invalidation,
    );

    if !result.is_empty() {
        // NOTE(emilio): This relies on a slice of GeckoElement having the same
        // memory representation than a slice of element pointers.
        unsafe {
            bindings::Gecko_ContentList_AppendAll(
                content_list,
                result.as_ptr() as *mut *const _,
                result.len(),
            )
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_QueryAllWithScope(
    node: &RawGeckoNode,
    rules: &nsTArray<&LockedStyleRule>,
    scope_rules: &nsTArray<ScopeRuleData>,
    content_list: *mut structs::SimpleContentList,
) {
    let root = GeckoNode(node);
    let quirks_mode = root.owner_doc().quirks_mode();
    let (selectors, scopes) = desugared_selector_list_with_scope(quirks_mode, rules, scope_rules);
    // This replicates the slow path of `querySelectorAll`.
    // TODO(dshin): A tighter integration could be nicer - but it'd be for a very specific
    // (DevTools-only) use case, since normal `querySelectorAll` JS calls can't use @scope.
    let mut selector_caches = SelectorCaches::default();
    let mut ctx = MatchingContext::new(
        MatchingMode::Normal,
        /* bloom_filter = */ None,
        &mut selector_caches,
        quirks_mode,
        NeedsSelectorFlags::No,
        MatchingForInvalidation::No,
    );
    let root_element = root.as_element();
    ctx.current_host = match root_element {
        Some(root) => root.containing_shadow_host().map(|host| host.opaque()),
        None => root.as_shadow_root().map(|root| root.host().opaque()),
    };
    let mut result: SmallVec<[GeckoElement; 128]> = Default::default();
    for node in root.dom_descendants() {
        let Some(element) = node.as_element() else {
            continue;
        };
        let matches = match scopes.as_ref() {
            None => matches_selector_list(&selectors, element, &mut ctx),
            Some(s) => {
                let id = ScopeConditionId::new((s.conditions.len() - 1) as u16);
                let candidates = scope_root_candidates(
                    &s.conditions,
                    id,
                    &element,
                    &s.subject_map,
                    &mut ctx,
                );
                candidates.candidates.iter().any(|candidate| {
                    ctx.nest_for_scope(Some(candidate.root), |ctx| {
                        matches_selector_list(&selectors, element, ctx)
                    })
                })
            },
        };
        if matches {
            result.push(element);
        }
    }

    if !result.is_empty() {
        // NOTE(emilio): This relies on a slice of GeckoElement having the same
        // memory representation than a slice of element pointers.
        unsafe {
            bindings::Gecko_ContentList_AppendAll(
                content_list,
                result.as_ptr() as *mut *const _,
                result.len(),
            )
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ImportRule_GetHref(rule: &LockedImportRule, result: &mut nsAString) {
    read_locked_arc(rule, |rule: &ImportRule| {
        write!(result, "{}", rule.url.as_str()).unwrap();
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ImportRule_GetLayerName(rule: &LockedImportRule, result: &mut nsACString) {
    // https://w3c.github.io/csswg-drafts/cssom/#dom-cssimportrule-layername
    read_locked_arc(rule, |rule: &ImportRule| match rule.layer {
        ImportLayer::Named(ref name) => name.to_css(&mut CssWriter::new(result)).unwrap(), // "return the layer name declared in the at-rule itself"
        ImportLayer::Anonymous => {}, // "or an empty string if the layer is anonymous"
        ImportLayer::None => result.set_is_void(true), // "or null if the at-rule does not declare a layer"
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ImportRule_GetSupportsText(
    rule: &LockedImportRule,
    result: &mut nsACString,
) {
    read_locked_arc(rule, |rule: &ImportRule| match rule.supports {
        Some(ref supports) => supports
            .condition
            .to_css(&mut CssWriter::new(result))
            .unwrap(),
        None => result.set_is_void(true),
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ImportRule_GetSheet(rule: &LockedImportRule) -> *const DomStyleSheet {
    read_locked_arc(rule, |rule: &ImportRule| {
        rule.stylesheet
            .as_sheet()
            .map_or(ptr::null(), |s| s.raw() as *const DomStyleSheet)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ImportRule_SetSheet(
    rule: &LockedImportRule,
    sheet: *mut DomStyleSheet,
) {
    write_locked_arc(rule, |rule: &mut ImportRule| {
        rule.stylesheet = ImportSheet::new(unsafe { GeckoStyleSheet::new(sheet) });
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Keyframe_GetKeyText(keyframe: &LockedKeyframe, result: &mut nsACString) {
    read_locked_arc(keyframe, |keyframe: &Keyframe| {
        keyframe
            .selector
            .to_css(&mut CssWriter::new(result))
            .unwrap()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Keyframe_SetKeyText(keyframe: &LockedKeyframe, text: &nsACString) -> bool {
    let text = unsafe { text.as_str_unchecked() };
    if let Ok(selector) = Parser::new(&text).parse_entirely(KeyframeSelectors::parse) {
        write_locked_arc(keyframe, |keyframe: &mut Keyframe| {
            keyframe.selector = selector;
        });
        true
    } else {
        false
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Keyframe_GetStyle(
    keyframe: &LockedKeyframe,
) -> Strong<LockedDeclarationBlock> {
    read_locked_arc(keyframe, |keyframe: &Keyframe| {
        keyframe.block.clone().into()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_Keyframe_SetStyle(
    keyframe: &LockedKeyframe,
    declarations: &LockedDeclarationBlock,
) {
    write_locked_arc(keyframe, |keyframe: &mut Keyframe| {
        keyframe.block = unsafe { Arc::from_raw_addrefed(declarations) };
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_KeyframesRule_GetName(rule: &LockedKeyframesRule) -> *mut nsAtom {
    read_locked_arc(rule, |rule: &KeyframesRule| rule.name.as_atom().as_ptr())
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_KeyframesRule_SetName(
    rule: &LockedKeyframesRule,
    name: *mut nsAtom,
) {
    write_locked_arc(rule, |rule: &mut KeyframesRule| {
        rule.name = KeyframesName::from_atom(unsafe { Atom::from_addrefed(name) });
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_KeyframesRule_GetCount(rule: &LockedKeyframesRule) -> u32 {
    read_locked_arc(rule, |rule: &KeyframesRule| rule.keyframes.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_KeyframesRule_GetKeyframeAt(
    rule: &LockedKeyframesRule,
    index: u32,
    line: &mut u32,
    column: &mut u32,
) -> Strong<LockedKeyframe> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let key = rule.read_with(&guard).keyframes[index as usize].clone();
    let location = key.read_with(&guard).source_location;
    *line = location.line as u32;
    *column = location.column as u32;
    key.into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_KeyframesRule_FindRule(
    rule: &LockedKeyframesRule,
    key: &nsACString,
) -> u32 {
    let key = unsafe { key.as_str_unchecked() };
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    rule.read_with(&guard)
        .find_rule(&guard, key)
        .map(|index| index as u32)
        .unwrap_or(u32::MAX)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_KeyframesRule_AppendRule(
    rule: &LockedKeyframesRule,
    contents: &StylesheetContents,
    css: &nsACString,
) -> bool {
    let css = unsafe { css.as_str_unchecked() };
    let global_style_data = &*GLOBAL_STYLE_DATA;

    match Keyframe::parse(css, &contents, &global_style_data.shared_lock) {
        Ok(keyframe) => {
            write_locked_arc(rule, |rule: &mut KeyframesRule| {
                rule.keyframes.push(keyframe);
            });
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_KeyframesRule_DeleteRule(rule: &LockedKeyframesRule, index: u32) {
    write_locked_arc(rule, |rule: &mut KeyframesRule| {
        rule.keyframes.remove(index as usize);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaRule_GetMedia(rule: &MediaRule) -> Strong<LockedMediaList> {
    rule.media_queries.clone().into()
}

/// If the condition is null, the true/false gets communicated via the out-param
#[unsafe(no_mangle)]
pub extern "C" fn Servo_CustomMediaRule_GetCondition(
    rule: &CustomMediaRule,
    value: Option<&mut bool>,
) -> Strong<LockedMediaList> {
    let fixed_value = match rule.condition {
        CustomMediaCondition::True => true,
        CustomMediaCondition::False => false,
        CustomMediaCondition::MediaList(ref list) => return list.clone().into(),
    };
    if let Some(value) = value {
        *value = fixed_value;
    }
    Strong::null()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NamespaceRule_GetPrefix(rule: &NamespaceRule) -> *mut nsAtom {
    rule.prefix
        .as_ref()
        .map_or(atom!("").as_ptr(), |a| a.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NamespaceRule_GetURI(rule: &NamespaceRule) -> *mut nsAtom {
    rule.url.0.as_ptr()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MarginRule_GetStyle(rule: &MarginRule) -> Strong<LockedDeclarationBlock> {
    rule.block.clone().into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MarginRule_GetName(rule: &MarginRule, out: &mut nsACString) {
    out.assign(rule.name());
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CustomMediaRule_GetName(rule: &CustomMediaRule) -> *mut nsAtom {
    rule.name.0.as_ptr()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PageRule_GetStyle(rule: &LockedPageRule) -> Strong<LockedDeclarationBlock> {
    read_locked_arc(rule, |rule: &PageRule| rule.block.clone().into())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PageRule_SetStyle(
    rule: &LockedPageRule,
    declarations: &LockedDeclarationBlock,
) {
    write_locked_arc(rule, |rule: &mut PageRule| {
        rule.block = unsafe { Arc::from_raw_addrefed(declarations) };
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PageRule_GetSelectorText(rule: &LockedPageRule, result: &mut nsACString) {
    read_locked_arc(rule, |rule: &PageRule| {
        rule.selectors.to_css(&mut CssWriter::new(result)).unwrap();
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PageRule_SetSelectorText(
    contents: &StylesheetContents,
    rule: &LockedPageRule,
    text: &nsACString,
) -> bool {
    let value_str = unsafe { text.as_str_unchecked() };

    write_locked_arc(rule, |rule: &mut PageRule| {
        use style::stylesheets::PageSelectors;

        let mut parser = Parser::new(&value_str);

        // Ensure that a blank input results in empty page selectors
        if parser.is_exhausted() {
            rule.selectors = PageSelectors::default();
            return true;
        }

        let url_data = &contents.url_data;
        let context = ParserContext::new(
            Origin::Author,
            &url_data,
            None,
            ParsingMode::DEFAULT,
            QuirksMode::NoQuirks,
            /* namespaces = */ Default::default(),
            None,
            None,
            /* attr_taint */ Default::default(),
        );

        match parser.parse_entirely(|i| PageSelectors::parse(&context, i)) {
            Ok(selectors) => {
                rule.selectors = selectors;
                true
            },
            Err(_) => false,
        }
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PropertyRule_GetName(rule: &PropertyRule, result: &mut nsACString) {
    write!(result, "--{}", rule.name.0).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PropertyRule_GetSyntax(rule: &PropertyRule, result: &mut nsACString) {
    if let Some(syntax) = rule
        .descriptors
        .syntax
        .as_ref()
        .and_then(|s| s.specified_string())
    {
        result.assign(syntax);
    } else {
        debug_assert!(false, "Rule without specified syntax?");
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PropertyRule_GetInherits(rule: &PropertyRule) -> bool {
    rule.descriptors.inherits()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PropertyRule_GetInitialValue(
    rule: &PropertyRule,
    result: &mut nsACString,
) -> bool {
    rule.descriptors
        .initial_value
        .to_css(&mut CssWriter::new(result))
        .unwrap();
    rule.descriptors.initial_value.is_some()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SupportsRule_GetConditionText(
    rule: &SupportsRule,
    result: &mut nsACString,
) {
    rule.condition.to_css(&mut CssWriter::new(result)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ContainerRule_GetConditionText(
    rule: &ContainerRule,
    result: &mut nsACString,
) {
    rule.conditions.to_css(&mut CssWriter::new(result)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ContainerRule_GetConditionsLength(rule: &ContainerRule) -> usize {
    rule.conditions.0.len()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ContainerRule_GetContainerName(
    rule: &ContainerRule,
    i: usize,
    result: &mut nsACString,
) {
    if let Some(condition) = rule.conditions.0.get(i) {
        let name = condition.name();
        if !name.is_none() {
            name.to_css(&mut CssWriter::new(result)).unwrap();
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ContainerRule_GetContainerQuery(
    rule: &ContainerRule,
    i: usize,
    result: &mut nsACString,
) {
    if let Some(condition) = rule.conditions.0.get(i) {
        if let Some(condition) = condition.query() {
            condition.to_css(&mut CssWriter::new(result)).unwrap();
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ContainerRule_QueryContainerFor(
    rule: &ContainerRule,
    element: &RawGeckoElement,
    condition_index: usize,
) -> *const RawGeckoElement {
    if let Some(condition) = rule.conditions.0.get(condition_index) {
        if let Some(result) = condition.find_container(GeckoElement(element), None) {
            return result.element.0;
        }
    }
    ptr::null()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ContainerRule_QueryConditionMatchesElement(
    rule: &ContainerRule,
    element: &RawGeckoElement,
    condition_index: usize,
    per_doc_data: &PerDocumentStyleData,
) -> bool {
    let Some(condition) = rule.conditions.0.get(condition_index) else {
        return false;
    };

    let stylist = &per_doc_data.borrow().stylist;
    let quirks_mode = stylist.quirks_mode();
    let mut selector_caches = SelectorCaches::default();
    let mut context: MatchingContext<'_, style::selector_parser::SelectorImpl> =
        MatchingContext::new(
            MatchingMode::Normal,
            /* bloom_filter = */ None,
            &mut selector_caches,
            quirks_mode,
            NeedsSelectorFlags::No,
            MatchingForInvalidation::No,
        );

    condition
        .matches(
            stylist,
            GeckoElement(element),
            context.extra_data.originating_element_style,
            &mut context.extra_data.cascade_input_flags,
        )
        .to_bool(
            // Consider unknown as false so we're consistent with that's done in
            // CascadeData::container_condition_matches and won't indicate unsupported
            // functions/idents as supported (see https://drafts.csswg.org/mediaqueries/#typedef-general-enclosed)
            false,
        )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DocumentRule_GetConditionText(
    rule: &DocumentRule,
    result: &mut nsACString,
) {
    rule.condition.to_css(&mut CssWriter::new(result)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFeatureValuesRule_GetFontFamily(
    rule: &FontFeatureValuesRule,
    result: &mut nsACString,
) {
    rule.family_names
        .to_css(&mut CssWriter::new(result))
        .unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFeatureValuesRule_GetValueText(
    rule: &FontFeatureValuesRule,
    result: &mut nsACString,
) {
    rule.value_to_css(&mut CssWriter::new(result)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontPaletteValuesRule_GetName(
    rule: &FontPaletteValuesRule,
    result: &mut nsACString,
) {
    rule.name.to_css(&mut CssWriter::new(result)).unwrap()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontPaletteValuesRule_GetFontFamily(
    rule: &FontPaletteValuesRule,
    result: &mut nsACString,
) {
    if !rule.family_names.is_empty() {
        rule.family_names
            .to_css(&mut CssWriter::new(result))
            .unwrap()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontPaletteValuesRule_GetBasePalette(
    rule: &FontPaletteValuesRule,
    result: &mut nsACString,
) {
    rule.base_palette
        .to_css(&mut CssWriter::new(result))
        .unwrap()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontPaletteValuesRule_GetOverrideColors(
    rule: &FontPaletteValuesRule,
    result: &mut nsACString,
) {
    if !rule.override_colors.is_empty() {
        rule.override_colors
            .to_css(&mut CssWriter::new(result))
            .unwrap()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_CreateEmpty() -> Strong<LockedFontFaceRule> {
    // XXX This is not great. We should split FontFace descriptor data
    // from the rule, so that we don't need to create the rule like this
    // and the descriptor data itself can be hold in UniquePtr from the
    // Gecko side. See bug 1450904.
    with_maybe_worker_shared_lock(|lock| {
        Arc::new(lock.wrap(FontFaceRule::empty(SourceLocation { line: 0, column: 0 }))).into()
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_Clone(
    rule: &LockedFontFaceRule,
) -> Strong<LockedFontFaceRule> {
    let clone = read_locked_arc_worker(rule, |rule: &FontFaceRule| rule.clone());
    with_maybe_worker_shared_lock(|lock| Arc::new(lock.wrap(clone)).into())
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_Equals(
    a: &LockedFontFaceRule,
    b: &LockedFontFaceRule,
) -> bool {
    if a as *const _ == b as *const _ {
        return true;
    }
    read_locked_arc_worker(a, |a: &FontFaceRule| {
        read_locked_arc_worker(b, |b: &FontFaceRule| a == b)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetSourceLocation(
    rule: &LockedFontFaceRule,
    line: *mut u32,
    column: *mut u32,
) {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        let location = rule.source_location;
        unsafe {
            *line.as_mut().unwrap() = location.line as u32;
            *column.as_mut().unwrap() = location.column as u32;
        }
    });
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_Length(rule: &LockedFontFaceRule) -> u32 {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| rule.descriptors.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_IndexGetter(
    rule: &LockedFontFaceRule,
    index: u32,
    out: &mut FontFaceDescriptorId,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule.descriptors.at(index as usize) {
            Some(d) => {
                *out = d;
                true
            },
            None => false,
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetDeclCssText(
    rule: &LockedFontFaceRule,
    result: &mut nsACString,
) {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        rule.descriptors
            .to_css(&mut CssWriter::new(result))
            .unwrap();
    })
}

macro_rules! simple_font_descriptor_getter_impl {
    ($rule:ident, $out:ident, $field:ident, $compute:ident) => {
        read_locked_arc_worker($rule, |rule: &FontFaceRule| {
            match rule.descriptors.$field {
                None => return false,
                Some(ref f) => *$out = f.$compute(),
            }
            true
        })
    };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetFontWeight(
    rule: &LockedFontFaceRule,
    out: &mut font_face::ComputedFontWeightRange,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        let Some(v) = rule
            .descriptors
            .font_weight
            .as_ref()
            .and_then(|v| v.compute())
        else {
            return false;
        };
        *out = v;
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetFontWidth(
    rule: &LockedFontFaceRule,
    out: &mut font_face::ComputedFontWidthRange,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule
            .descriptors
            .font_width
            .as_ref()
            .and_then(|f| f.compute())
        {
            Some(v) => *out = v,
            None => return false,
        }
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetFontStyle(
    rule: &LockedFontFaceRule,
    out: &mut font_face::ComputedFontStyleRange,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule
            .descriptors
            .font_style
            .as_ref()
            .and_then(|f| f.compute())
        {
            Some(v) => *out = v,
            None => return false,
        }
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetFontDisplay(
    rule: &LockedFontFaceRule,
    out: &mut font_face::FontDisplay,
) -> bool {
    simple_font_descriptor_getter_impl!(rule, out, font_display, clone)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetFontLanguageOverride(
    rule: &LockedFontFaceRule,
    out: &mut computed::FontLanguageOverride,
) -> bool {
    simple_font_descriptor_getter_impl!(rule, out, font_language_override, clone)
}

// Returns a Percentage of -1.0 if the override descriptor is present but 'normal'
// rather than an actual percentage value.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetAscentOverride(
    rule: &LockedFontFaceRule,
    out: &mut computed::Percentage,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule
            .descriptors
            .ascent_override
            .as_ref()
            .and_then(|f| f.compute())
        {
            Some(v) => *out = v,
            None => return false,
        }
        true
    })
}

// Returns a Percentage of -1.0 if the override descriptor is present but 'normal'
// rather than an actual percentage value.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetDescentOverride(
    rule: &LockedFontFaceRule,
    out: &mut computed::Percentage,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule
            .descriptors
            .descent_override
            .as_ref()
            .and_then(|f| f.compute())
        {
            Some(v) => *out = v,
            None => return false,
        }
        true
    })
}

// Returns a Percentage of -1.0 if the override descriptor is present but 'normal'
// rather than an actual percentage value.
#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetLineGapOverride(
    rule: &LockedFontFaceRule,
    out: &mut computed::Percentage,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule
            .descriptors
            .line_gap_override
            .as_ref()
            .and_then(|f| f.compute())
        {
            Some(v) => *out = v,
            None => return false,
        }
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetSizeAdjust(
    rule: &LockedFontFaceRule,
    out: &mut computed::Percentage,
) -> bool {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        match rule
            .descriptors
            .size_adjust
            .as_ref()
            .and_then(|f| f.compute())
        {
            Some(v) => *out = v,
            None => return false,
        }
        true
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetFamilyName(
    rule: &LockedFontFaceRule,
) -> *mut nsAtom {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        // TODO(emilio): font-family is a mandatory descriptor, can't we unwrap
        // here, and remove the null-checks in Gecko?
        rule.descriptors
            .font_family
            .as_ref()
            .map_or(ptr::null_mut(), |f| f.name.as_ptr())
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetUnicodeRanges(
    rule: &LockedFontFaceRule,
    out_len: *mut usize,
) -> *const UnicodeRange {
    unsafe {
        *out_len = 0;
    }
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        let ranges = match rule.descriptors.unicode_range {
            Some(ref ranges) => ranges,
            None => return ptr::null(),
        };
        unsafe {
            *out_len = ranges.len();
        }
        ranges.as_ptr() as *const _
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetSources(
    rule: &LockedFontFaceRule,
    out: &mut nsTArray<FontFaceSourceListComponent>,
) {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        let sources = match rule.descriptors.src {
            Some(ref s) => s,
            None => return,
        };

        for source in sources.0.iter() {
            match *source {
                Source::Url(ref url) => {
                    out.push(FontFaceSourceListComponent::Url(&url.url));
                    if let Some(hint) = &url.format_hint {
                        match hint {
                            FontFaceSourceFormat::Keyword(kw) => {
                                out.push(FontFaceSourceListComponent::FormatHintKeyword(*kw))
                            },
                            FontFaceSourceFormat::String(s) => {
                                out.push(FontFaceSourceListComponent::FormatHintString {
                                    length: s.len(),
                                    utf8_bytes: s.as_ptr(),
                                })
                            },
                        }
                    }
                    if !url.tech_flags.is_empty() {
                        out.push(FontFaceSourceListComponent::TechFlags(url.tech_flags));
                    }
                },
                Source::Local(ref name) => {
                    out.push(FontFaceSourceListComponent::Local(name.name.as_ptr()));
                },
            }
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetVariationSettings(
    rule: &LockedFontFaceRule,
    variations: &mut nsTArray<VariationValue<f32>>,
) {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        let source_variations = match rule.descriptors.font_variation_settings {
            Some(ref v) => v,
            None => return,
        };

        variations.extend(source_variations.0.iter().map(|source| VariationValue {
            tag: source.tag,
            // The value is enforced to be resolvable at parse time
            // (see FontVariationSettings::parse_for_font_face_rule).
            value: source.value.resolve().unwrap(),
        }));
    });
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_GetFeatureSettings(
    rule: &LockedFontFaceRule,
    features: &mut nsTArray<FeatureTagValue<i32>>,
) {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        let source_features = match rule.descriptors.font_feature_settings {
            Some(ref v) => v,
            None => return,
        };

        features.extend(source_features.0.iter().map(|source| FeatureTagValue {
            tag: source.tag,
            // The value is enforced to be resolvable at parse time
            // (see FontFeatureSettings::parse_for_font_face_rule).
            value: source.value.resolve().unwrap(),
        }));
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_GetDescriptorCssText(
    rule: &LockedFontFaceRule,
    desc: FontFaceDescriptorId,
    result: &mut nsACString,
) {
    read_locked_arc_worker(rule, |rule: &FontFaceRule| {
        rule.descriptors.get(desc, result).unwrap();
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFaceRule_SetDescriptor(
    rule: &LockedFontFaceRule,
    desc: FontFaceDescriptorId,
    value: &nsACString,
    data: *mut URLExtraData,
    out_changed: &mut bool,
) -> bool {
    let value = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(&value);
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&data) };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::FontFace),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    write_locked_arc_worker(rule, |rule: &mut FontFaceRule| {
        match rule.descriptors.set(desc, &context, &mut parser) {
            Ok(changed) => {
                *out_changed = changed;
                true
            },
            Err(..) => false,
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_FontFaceRule_ResetDescriptor(
    rule: &LockedFontFaceRule,
    desc: FontFaceDescriptorId,
) {
    write_locked_arc_worker(rule, |rule: &mut FontFaceRule| {
        rule.descriptors.remove(desc);
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetName(
    rule: &LockedCounterStyleRule,
) -> *mut nsAtom {
    read_locked_arc(rule, |rule: &CounterStyleRule| rule.name().0.as_ptr())
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_SetName(
    rule: &LockedCounterStyleRule,
    value: &nsACString,
) -> bool {
    let mut parser = Parser::new(unsafe { value.as_str_unchecked() });
    match parser.parse_entirely(counter_style::parse_counter_style_name_definition) {
        Ok(name) => {
            write_locked_arc(rule, |rule: &mut CounterStyleRule| rule.set_name(name));
            true
        },
        Err(_) => false,
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetGeneration(
    rule: &LockedCounterStyleRule,
) -> u32 {
    read_locked_arc(rule, |rule: &CounterStyleRule| rule.generation())
}

fn symbol_to_string(s: &counter_style::Symbol) -> nsString {
    match *s {
        counter_style::Symbol::String(ref s) => nsString::from(&**s),
        counter_style::Symbol::Ident(ref i) => nsString::from(i.0.as_slice()),
    }
}

// TODO(emilio): Cbindgen could be used to simplify a bunch of code here.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetPad(
    rule: &LockedCounterStyleRule,
    width: &mut i32,
    symbol: &mut nsString,
) -> bool {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        let pad = match rule.descriptors().pad {
            Some(ref pad) => pad,
            None => return false,
        };
        // The value is enforced to be resolvable at parse time
        *width = pad.0.resolve().unwrap();
        *symbol = symbol_to_string(&pad.1);
        true
    })
}

fn get_symbol(s: Option<&counter_style::Symbol>, out: &mut nsString) -> bool {
    let s = match s {
        Some(s) => s,
        None => return false,
    };
    *out = symbol_to_string(s);
    true
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetPrefix(
    rule: &LockedCounterStyleRule,
    out: &mut nsString,
) -> bool {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        get_symbol(rule.descriptors().prefix.as_ref(), out)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetSuffix(
    rule: &LockedCounterStyleRule,
    out: &mut nsString,
) -> bool {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        get_symbol(rule.descriptors().suffix.as_ref(), out)
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetNegative(
    rule: &LockedCounterStyleRule,
    prefix: &mut nsString,
    suffix: &mut nsString,
) -> bool {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        let negative = match rule.descriptors().negative {
            Some(ref n) => n,
            None => return false,
        };
        *prefix = symbol_to_string(&negative.0);
        *suffix = match negative.1 {
            Some(ref s) => symbol_to_string(s),
            None => nsString::new(),
        };
        true
    })
}

#[repr(u8)]
pub enum IsOrdinalInRange {
    Auto,
    InRange,
    NotInRange,
    NoOrdinalSpecified,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_IsInRange(
    rule: &LockedCounterStyleRule,
    ordinal: i32,
) -> IsOrdinalInRange {
    use style::counter_style::CounterBound;
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        let range = match rule.descriptors().range {
            Some(ref r) => r,
            None => return IsOrdinalInRange::NoOrdinalSpecified,
        };

        if range.0.is_empty() {
            return IsOrdinalInRange::Auto;
        }

        let in_range = range.0.iter().any(|r| {
            if let CounterBound::Integer(start) = &r.start {
                // The value is enforced to be resolvable at parse time (see CounterRanges::parse)
                if start.resolve().unwrap() > ordinal {
                    return false;
                }
            }

            if let CounterBound::Integer(end) = &r.end {
                // The value is enforced to be resolvable at parse time (see CounterRanges::parse)
                if end.resolve().unwrap() < ordinal {
                    return false;
                }
            }

            true
        });

        if in_range {
            IsOrdinalInRange::InRange
        } else {
            IsOrdinalInRange::NotInRange
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetSymbols(
    rule: &LockedCounterStyleRule,
    count: &mut usize,
) -> *const counter_style::Symbol {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        let symbols = match rule.descriptors().symbols {
            Some(ref s) => &*s.0,
            None => &[],
        };
        *count = symbols.len();
        symbols.as_ptr()
    })
}

#[repr(C)]
pub struct AdditiveSymbol {
    pub weight: i32,
    pub symbol: nsString,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetAdditiveSymbols(
    rule: &LockedCounterStyleRule,
    symbols: &mut style::OwnedSlice<AdditiveSymbol>,
) {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        *symbols = match rule.descriptors().additive_symbols {
            Some(ref s) => {
                s.0.iter()
                    .map(|s| AdditiveSymbol {
                        // The value is enforced to be resolvable at parse time
                        weight: s.weight.resolve().unwrap(),
                        symbol: symbol_to_string(&s.symbol),
                    })
                    .collect()
            },
            None => style::OwnedSlice::default(),
        };
    })
}

#[repr(C, u8)]
pub enum CounterSpeakAs {
    None,
    Auto,
    Bullets,
    Numbers,
    Words,
    Ident(*mut nsAtom),
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetSpeakAs(
    rule: &LockedCounterStyleRule,
    out: &mut CounterSpeakAs,
) {
    use style::counter_style::SpeakAs;
    *out = read_locked_arc(rule, |rule: &CounterStyleRule| {
        let speak_as = match rule.descriptors().speak_as {
            Some(ref s) => s,
            None => return CounterSpeakAs::None,
        };
        match *speak_as {
            SpeakAs::Auto => CounterSpeakAs::Auto,
            SpeakAs::Bullets => CounterSpeakAs::Bullets,
            SpeakAs::Numbers => CounterSpeakAs::Numbers,
            SpeakAs::Words => CounterSpeakAs::Words,
            SpeakAs::Other(ref other) => CounterSpeakAs::Ident(other.0.as_ptr()),
        }
    });
}

#[repr(u8)]
pub enum CounterSystem {
    Cyclic = 0,
    Numeric,
    Alphabetic,
    Symbolic,
    Additive,
    Fixed,
    Extends,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetSystem(
    rule: &LockedCounterStyleRule,
) -> CounterSystem {
    use style::counter_style::System;
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        match *rule.resolved_system() {
            System::Cyclic => CounterSystem::Cyclic,
            System::Numeric => CounterSystem::Numeric,
            System::Alphabetic => CounterSystem::Alphabetic,
            System::Symbolic => CounterSystem::Symbolic,
            System::Additive => CounterSystem::Additive,
            System::Fixed { .. } => CounterSystem::Fixed,
            System::Extends(_) => CounterSystem::Extends,
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetExtended(
    rule: &LockedCounterStyleRule,
) -> *mut nsAtom {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        match *rule.resolved_system() {
            counter_style::System::Extends(ref name) => name.0.as_ptr(),
            _ => {
                debug_assert!(false, "Not extends system");
                ptr::null_mut()
            },
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetFixedFirstValue(
    rule: &LockedCounterStyleRule,
) -> i32 {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        match rule.resolved_system() {
            counter_style::System::Fixed { first_symbol_value } => first_symbol_value
                .as_ref()
                .and_then(|v| v.resolve())
                .unwrap_or(1),
            _ => {
                debug_assert!(false, "Not fixed system");
                0
            },
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CounterStyleRule_GetFallback(
    rule: &LockedCounterStyleRule,
) -> *mut nsAtom {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        rule.descriptors()
            .fallback
            .as_ref()
            .map_or(ptr::null_mut(), |i| i.0.0.as_ptr())
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn Servo_CounterStyleRule_GetDescriptorCssText(
    rule: &LockedCounterStyleRule,
    desc: CounterStyleDescriptorId,
    result: &mut nsACString,
) {
    read_locked_arc(rule, |rule: &CounterStyleRule| {
        rule.descriptors().get(desc, result).unwrap()
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CounterStyleRule_SetDescriptor(
    rule: &LockedCounterStyleRule,
    desc: CounterStyleDescriptorId,
    value: &nsACString,
) -> bool {
    let value = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(&value);
    let url_data = unsafe { dummy_url_data() };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::CounterStyle),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    write_locked_arc(rule, |rule: &mut CounterStyleRule| {
        match rule.set_descriptor(desc, &context, &mut parser) {
            Ok(changed) => changed,
            Err(..) => false,
        }
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_PositionTryRule_GetName(
    rule: &LockedPositionTryRule,
    result: &mut nsACString,
) {
    read_locked_arc(rule, |rule: &PositionTryRule| {
        rule.name.to_css(&mut CssWriter::new(result)).unwrap()
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PositionTryRule_GetStyle(
    rule: &LockedPositionTryRule,
) -> Strong<LockedDeclarationBlock> {
    read_locked_arc(rule, |rule: &PositionTryRule| rule.block.clone().into())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PositionTryRule_SetStyle(
    rule: &LockedPositionTryRule,
    declarations: &LockedDeclarationBlock,
) {
    write_locked_arc(rule, |rule: &mut PositionTryRule| {
        rule.block = unsafe { Arc::from_raw_addrefed(declarations) };
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ComputedValues_GetForPageContent(
    raw_data: &PerDocumentStyleData,
    parent_style: Option<&ComputedValues>,
    page_name: *const nsAtom,
    pseudos: PagePseudoClassFlags,
) -> Strong<ComputedValues> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let guards = StylesheetGuards::same(&guard);
    let data = raw_data.borrow_mut();
    let cascade_data = data.stylist.cascade_data();

    let mut extra_declarations = vec![];
    let iter = data.stylist.iter_extra_data_origins_rev();
    let name = if !page_name.is_null() {
        Some(unsafe { Atom::from_raw(page_name as *mut nsAtom) })
    } else {
        None
    };
    for (data, origin) in iter {
        data.pages.match_and_append_rules(
            &mut extra_declarations,
            origin,
            &guards,
            cascade_data,
            &name,
            pseudos,
        );
    }

    let rule_node = data.stylist.rule_node_for_precomputed_pseudo(
        &guards,
        &PseudoElement::MozPageContent,
        &extra_declarations,
    );

    data.stylist
        .precomputed_values_for_pseudo_with_rule_node::<GeckoElement>(
            &guards,
            &PseudoElement::MozPageContent,
            parent_style,
            rule_node,
        )
        .into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ComputedValues_GetForPositionTry(
    raw_data: &PerDocumentStyleData,
    style: &ComputedValues,
    scope: CascadeLevel,
    element: &RawGeckoElement,
    fallback_item: &PositionTryFallbacksItem,
) -> Strong<ComputedValues> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let guards = StylesheetGuards::same(&guard);
    let element = GeckoElement(element);
    let data = raw_data.borrow();
    data.stylist
        .resolve_position_try(style, &guards, scope, element, fallback_item)
        .into()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ComputedValues_GetForAnonymousBox(
    parent_style_or_null: Option<&ComputedValues>,
    pseudo: PseudoStyleType,
    raw_data: &PerDocumentStyleData,
) -> Strong<ComputedValues> {
    let pseudo = PseudoElement::from_pseudo_type(pseudo, None).unwrap();
    debug_assert!(pseudo.is_anon_box());
    debug_assert_ne!(pseudo, PseudoElement::MozPageContent);
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let guards = StylesheetGuards::same(&guard);
    let data = raw_data.borrow_mut();
    let rule_node = data
        .stylist
        .rule_node_for_precomputed_pseudo(&guards, &pseudo, &[]);

    data.stylist
        .precomputed_values_for_pseudo_with_rule_node::<GeckoElement>(
            &guards,
            &pseudo,
            parent_style_or_null.map(|x| &*x),
            rule_node,
        )
        .into()
}

fn get_functional_pseudo_parameter_atom(
    functional_pseudo_parameter: *mut nsAtom,
) -> Option<AtomIdent> {
    if functional_pseudo_parameter.is_null() {
        None
    } else {
        Some(AtomIdent::new(unsafe {
            Atom::from_raw(functional_pseudo_parameter)
        }))
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolvePseudoStyle(
    element: &RawGeckoElement,
    pseudo_type: PseudoStyleType,
    functional_pseudo_parameter: *mut nsAtom,
    is_probe: bool,
    inherited_style: Option<&ComputedValues>,
    raw_data: &PerDocumentStyleData,
) -> Strong<ComputedValues> {
    let element = GeckoElement(element);
    let doc_data = raw_data.borrow();

    debug!(
        "Servo_ResolvePseudoStyle: {:?} {:?}, is_probe: {}",
        element,
        PseudoElement::from_pseudo_type(
            pseudo_type,
            get_functional_pseudo_parameter_atom(functional_pseudo_parameter)
        ),
        is_probe
    );

    let data = element.borrow_data();

    let data = match data.as_ref() {
        Some(data) if data.has_styles() => data,
        _ => {
            // FIXME(bholley, emilio): Assert against this.
            //
            // Known offender is nsMathMLmoFrame::MarkIntrinsicISizesDirty,
            // which goes and does a bunch of work involving style resolution.
            //
            // Bug 1403865 tracks fixing it, and potentially adding an assert
            // here instead.
            warn!("Calling Servo_ResolvePseudoStyle on unstyled element");
            return if is_probe {
                Strong::null()
            } else {
                doc_data.default_computed_values().clone().into()
            };
        },
    };

    let pseudo_element = PseudoElement::from_pseudo_type(
        pseudo_type,
        get_functional_pseudo_parameter_atom(functional_pseudo_parameter),
    )
    .expect("ResolvePseudoStyle with a non-pseudo?");

    let matching_fn = |pseudo: &PseudoElement| pseudo_element.matches(pseudo, &element);

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let style = get_pseudo_style(
        &guard,
        element,
        &pseudo_element,
        RuleInclusion::All,
        &data.styles,
        inherited_style,
        &doc_data.stylist,
        is_probe,
        /* matching_func = */
        if pseudo_element.is_highlight() {
            Some(&matching_fn)
        } else {
            None
        },
    );

    match style {
        Some(s) => s.into(),
        None => {
            debug_assert!(is_probe);
            Strong::null()
        },
    }
}

fn debug_atom_array(atoms: &nsTArray<structs::RefPtr<nsAtom>>) -> String {
    let mut result = String::from("[");
    for atom in atoms.iter() {
        if atom.mRawPtr.is_null() {
            result += "(null), ";
        } else {
            let atom = unsafe { WeakAtom::new(atom.mRawPtr) };
            write!(result, "{}, ", atom).unwrap();
        }
    }
    result.push(']');
    result
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_ResolveXULTreePseudoStyle(
    element: &RawGeckoElement,
    pseudo_type: PseudoStyleType,
    inherited_style: &ComputedValues,
    input_word: &nsTArray<structs::RefPtr<nsAtom>>,
    raw_data: &PerDocumentStyleData,
) -> Strong<ComputedValues> {
    let element = GeckoElement(element);
    let data = element
        .borrow_data()
        .expect("Calling ResolveXULTreePseudoStyle on unstyled element?");

    let pseudo = PseudoElement::from_pseudo_type(pseudo_type, None)
        .expect("ResolveXULTreePseudoStyle with wrong pseudo?");
    let doc_data = raw_data.borrow();

    debug!(
        "ResolveXULTreePseudoStyle: {:?} {:?} {}",
        element,
        pseudo,
        debug_atom_array(input_word)
    );

    let matching_fn = |pseudo: &PseudoElement| {
        pseudo
            .tree_pseudo_args()
            .iter()
            .all(|atom| input_word.iter().any(|item| atom.as_ptr() == item.mRawPtr))
    };

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    get_pseudo_style(
        &guard,
        element,
        &pseudo,
        RuleInclusion::All,
        &data.styles,
        Some(inherited_style),
        &doc_data.stylist,
        /* is_probe = */ false,
        Some(&matching_fn),
    )
    .unwrap()
    .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SetExplicitStyle(element: &RawGeckoElement, style: &ComputedValues) {
    let element = GeckoElement(element);
    debug!("Servo_SetExplicitStyle: {:?}", element);
    // We only support this API for initial styling. There's no reason it couldn't
    // work for other things, we just haven't had a reason to do so.
    debug_assert!(!element.has_data());
    let mut data = unsafe { element.ensure_data() };
    data.styles.primary = Some(unsafe { Arc::from_raw_addrefed(style) });
}

fn get_pseudo_style(
    guard: &SharedRwLockReadGuard,
    element: GeckoElement,
    pseudo: &PseudoElement,
    rule_inclusion: RuleInclusion,
    styles: &ElementStyles,
    inherited_styles: Option<&ComputedValues>,
    stylist: &Stylist,
    is_probe: bool,
    matching_func: Option<&dyn Fn(&PseudoElement) -> bool>,
) -> Option<Arc<ComputedValues>> {
    let style = match pseudo.cascade_type() {
        PseudoElementCascadeType::Eager => {
            match *pseudo {
                PseudoElement::FirstLetter => {
                    styles.pseudos.get(&pseudo).map(|pseudo_styles| {
                        // inherited_styles can be None when doing lazy resolution
                        // (e.g. for computed style) or when probing.  In that case
                        // we just inherit from our element, which is what Gecko
                        // does in that situation.  What should actually happen in
                        // the computed style case is a bit unclear.
                        let inherited_styles = inherited_styles.unwrap_or(styles.primary());
                        let guards = StylesheetGuards::same(guard);
                        let inputs = CascadeInputs::new_from_style(pseudo_styles);
                        stylist.compute_pseudo_element_style_with_inputs(
                            inputs,
                            pseudo,
                            &guards,
                            Some(inherited_styles),
                            Some(element),
                        )
                    })
                },
                _ => {
                    // Unfortunately, we can't assert that inherited_styles, if
                    // present, is pointer-equal to styles.primary(), or even
                    // equal in any meaningful way.  The way it can fail is as
                    // follows.  Say we append an element with a ::before,
                    // ::after, or ::first-line to a parent with a ::first-line,
                    // such that the element ends up on the first line of the
                    // parent (e.g. it's an inline-block in the case it has a
                    // ::first-line, or any container in the ::before/::after
                    // cases).  Then gecko will update its frame's style to
                    // inherit from the parent's ::first-line.  The next time we
                    // try to get the ::before/::after/::first-line style for
                    // the kid, we'll likely pass in the frame's style as
                    // inherited_styles, but that's not pointer-identical to
                    // styles.primary(), because it got reparented.
                    //
                    // Now in practice this turns out to be OK, because all the
                    // cases in which there's a mismatch go ahead and reparent
                    // styles again as needed to make sure the ::first-line
                    // affects all the things it should affect.  But it makes it
                    // impossible to assert anything about the two styles
                    // matching here, unfortunately.
                    styles.pseudos.get(&pseudo).cloned()
                },
            }
        },
        PseudoElementCascadeType::Precomputed => unreachable!("No anonymous boxes"),
        PseudoElementCascadeType::Lazy => {
            debug_assert!(
                inherited_styles.is_none()
                    || ptr::eq(inherited_styles.unwrap(), &**styles.primary())
            );
            let originating_element_style = styles.primary();
            let guards = StylesheetGuards::same(guard);
            stylist.lazily_compute_pseudo_element_style(
                &guards,
                element,
                &pseudo,
                rule_inclusion,
                originating_element_style,
                is_probe,
                matching_func,
            )
        },
    };

    if is_probe {
        return style;
    }

    Some(style.unwrap_or_else(|| {
        StyleBuilder::for_inheritance(
            stylist.device(),
            Some(stylist),
            Some(styles.primary()),
            Some(pseudo),
        )
        .build()
    }))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ComputedValues_Inherit(
    raw_data: &PerDocumentStyleData,
    pseudo: PseudoStyleType,
    parent_style_context: Option<&ComputedValues>,
    target: structs::InheritTarget,
) -> Strong<ComputedValues> {
    let data = raw_data.borrow();

    let for_text = target == structs::InheritTarget::Text;
    let pseudo = PseudoElement::from_pseudo_type(pseudo, None).unwrap();
    debug_assert!(pseudo.is_anon_box());

    let mut style = StyleBuilder::for_inheritance(
        data.stylist.device(),
        Some(&data.stylist),
        parent_style_context,
        Some(&pseudo),
    );

    if for_text {
        StyleAdjuster::new(&mut style).adjust_for_text();
    }

    style.build().into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_NeedsAnimationTraversal(values: &ComputedValues) -> bool {
    let ui = values.get_ui();
    ui.specifies_animations()
        || ui.specifies_transitions()
        || ui.specifies_scroll_timelines()
        || ui.specifies_view_timelines()
        || ui.specifies_timeline_scope()
}

#[repr(u8)]
pub enum MatchingDeclarationBlockOrigin {
    UserAgent,
    User,
    Author,
    PresHints,
    PositionFallback,
    Animations,
    Transitions,
    SMIL,
}

#[repr(C)]
pub struct MatchingDeclarationBlock {
    block: *const LockedDeclarationBlock,
    origin: MatchingDeclarationBlockOrigin,
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_GetMatchingDeclarations(
    values: &ComputedValues,
    with_starting_style: bool,
    rules: &mut nsTArray<MatchingDeclarationBlock>,
) {
    use style::rule_tree::CascadeOrigin;
    let rule_node = match values.rules {
        Some(ref r) => r,
        None => return,
    };

    for node in rule_node.self_and_ancestors() {
        // For the rules with any important declaration, we insert them into
        // rule tree twice, one for normal level and another for important
        // level. So, we skip the important one to keep the specificity order of
        // rules.
        if node.importance().important() {
            continue;
        }

        let Some(source) = node.style_source() else {
            continue;
        };

        let prio = node.cascade_priority();
        if prio.flags().intersects(RuleCascadeFlags::STARTING_STYLE) && !with_starting_style {
            continue;
        }

        let origin = match prio.cascade_level().origin() {
            CascadeOrigin::UA => MatchingDeclarationBlockOrigin::UserAgent,
            CascadeOrigin::User => MatchingDeclarationBlockOrigin::User,
            CascadeOrigin::Author => MatchingDeclarationBlockOrigin::Author,
            CascadeOrigin::PositionFallback => MatchingDeclarationBlockOrigin::PositionFallback,
            CascadeOrigin::PresHints => MatchingDeclarationBlockOrigin::PresHints,
            CascadeOrigin::Animations => MatchingDeclarationBlockOrigin::Animations,
            CascadeOrigin::Transitions => MatchingDeclarationBlockOrigin::Transitions,
            CascadeOrigin::SMILOverride => MatchingDeclarationBlockOrigin::SMIL,
        };

        rules.push(MatchingDeclarationBlock {
            block: &**source.get(),
            origin,
        });
    }
}

/// println_stderr!() calls Gecko's printf_stderr(), which, unlike eprintln!(),
/// will funnel output to Android logcat.
#[cfg(feature = "gecko_debug")]
macro_rules! println_stderr {
    ($($e:expr),+) => {
        {
            let mut s = nsCString::new();
            write!(s, $($e),+).unwrap();
            s.write_char('\n').unwrap();
            unsafe { bindings::Gecko_PrintfStderr(&s); }
        }
    }
}

#[cfg(feature = "gecko_debug")]
fn dump_properties_and_rules(cv: &ComputedValues, properties: &LonghandIdSet) {
    println_stderr!("  Properties:");
    for p in properties.iter() {
        let mut v = nsCString::new();
        cv.computed_or_resolved_value(p, None, &mut v).unwrap();
        println_stderr!("    {:?}: {}", p, v);
    }
    dump_rules(cv);
}

#[cfg(feature = "gecko_debug")]
fn dump_rules(cv: &ComputedValues) {
    println_stderr!("  Rules({:?}):", cv.pseudo());
    let Some(ref rules) = cv.rules else { return };
    for rn in rules.self_and_ancestors() {
        if rn.importance().important() {
            continue;
        }
        if let Some(d) = rn.style_source() {
            println_stderr!("    {:?} - {:?}", d.get(), rn.cascade_priority());
        }
    }
}

#[cfg(feature = "gecko_debug")]
#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_EqualForCachedAnonymousContentStyle(
    a: &ComputedValues,
    b: &ComputedValues,
) -> bool {
    let mut differing_properties = a.differing_properties(b);

    // Ignore any difference in -x-lang, which we can't override in the rules in scrollbars.css,
    // but which makes no difference for the anonymous content subtrees we cache style for.
    differing_properties.remove(LonghandId::XLang);
    // Similarly, -x-lang can influence the font-family fallback we have for the initial
    // font-family so remove it as well.
    differing_properties.remove(LonghandId::FontFamily);
    // We reset font-size to an explicit pixel value, and thus it can get affected by our inherited
    // effective zoom. But we don't care about it for the same reason as above.
    differing_properties.remove(LonghandId::FontSize);

    // Ignore any difference in pref-controlled, inherited properties.  These properties may or may
    // not be set by the 'all' declaration in scrollbars.css, depending on whether the pref was
    // enabled at the time the UA sheets were parsed.
    //
    // If you add a new pref-controlled, inherited property, it must be defined with
    // `has_effect_on_gecko_scrollbars=False` to declare that different values of this property on
    // a <scrollbar> element or its descendant scrollbar part elements should have no effect on
    // their rendering and behavior.
    //
    // If you do need a pref-controlled, inherited property to have an effect on these elements,
    // then you will need to add some checks to the
    // nsIAnonymousContentCreator::CreateAnonymousContent implementations of ScrollContainerFrame
    // and nsScrollbarFrame to clear the AnonymousContentKey if a non-initial value is used.
    differing_properties.remove_all(&LonghandIdSet::has_no_effect_on_gecko_scrollbars());

    if !differing_properties.is_empty() {
        println_stderr!("Actual style:");
        dump_properties_and_rules(a, &differing_properties);
        println_stderr!("Expected style:");
        dump_properties_and_rules(b, &differing_properties);
    }

    differing_properties.is_empty()
}

#[cfg(feature = "gecko_debug")]
#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_DumpMatchedRules(s: &ComputedValues) {
    dump_rules(s);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_BlockifiedDisplay(
    style: &ComputedValues,
    is_root_element: bool,
) -> u16 {
    let display = *style.get_box().get_display();
    let blockified_display = display.equivalent_block_display(is_root_element);
    blockified_display.to_u16()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_Init(doc: &structs::Document) -> *mut PerDocumentStyleData {
    let data = Box::new(PerDocumentStyleData::new(doc));

    // Do this here rather than in Servo_Initialize since we need a document to
    // get the default computed values from.
    style::properties::generated::gecko::assert_initial_values_match(&data);

    Box::into_raw(data) as *mut PerDocumentStyleData
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_Drop(data: *mut PerDocumentStyleData) {
    let _ = unsafe { Box::from_raw(data) };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_RebuildCachedData(raw_data: &PerDocumentStyleData) {
    let mut data = raw_data.borrow_mut();
    data.stylist.device_mut().rebuild_cached_data();
    data.undisplayed_style_cache.clear();
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_CompatModeChanged(raw_data: &PerDocumentStyleData) {
    let mut data = raw_data.borrow_mut();
    let quirks_mode = data.stylist.device().document().mCompatMode;
    data.stylist.set_quirks_mode(quirks_mode.into());
}

fn parse_property_into(
    declarations: &mut SourcePropertyDeclaration,
    property_id: PropertyId,
    value: &nsACString,
    origin: Origin,
    url_data: &UrlExtraData,
    parsing_mode: ParsingMode,
    quirks_mode: QuirksMode,
    rule_type: CssRuleType,
    reporter: Option<&dyn ParseErrorReporter>,
) -> Result<(), ()> {
    let value = unsafe { value.as_str_unchecked() };

    if !property_id.allowed_in_rule(rule_type.into()) {
        return Err(());
    }

    parse_one_declaration_into(
        declarations,
        property_id,
        value,
        origin,
        url_data,
        reporter,
        parsing_mode,
        quirks_mode,
        rule_type,
    )
}

fn parse_property(
    property_id: PropertyId,
    value: &nsACString,
    url_extra_data: &UrlExtraData,
    parsing_mode: ParsingMode,
    quirks_mode: QuirksMode,
    rule_type: CssRuleType,
    reporter: Option<&dyn ParseErrorReporter>,
) -> Strong<LockedDeclarationBlock> {
    let mut declarations = SourcePropertyDeclaration::default();

    let result = parse_property_into(
        &mut declarations,
        property_id,
        value,
        Origin::Author,
        url_extra_data,
        parsing_mode,
        quirks_mode,
        rule_type,
        reporter,
    );

    match result {
        Ok(()) => {
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let mut block = PropertyDeclarationBlock::new();
            block.extend(declarations.drain(), Importance::Normal);
            Arc::new(global_style_data.shared_lock.wrap(block)).into()
        },
        Err(_) => Strong::null(),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseProperty(
    property: &structs::CSSPropertyId,
    value: &nsACString,
    data: *mut URLExtraData,
    parsing_mode: ParsingMode,
    quirks_mode: nsCompatibility,
    loader: *mut Loader,
    rule_type: CssRuleType,
) -> Strong<LockedDeclarationBlock> {
    let property_id = get_property_id_from_csspropertyid!(property, Strong::null());
    let reporter = ErrorReporter::new(ptr::null_mut(), loader, data);
    let data = unsafe { UrlExtraData::from_ptr_ref(&data) };

    parse_property(
        property_id,
        value,
        data,
        parsing_mode,
        quirks_mode.into(),
        rule_type,
        reporter.as_ref().map(|r| r as &dyn ParseErrorReporter),
    )
}

macro_rules! parse_for {
    (
        $input:ident,
        $parse_func:path
    ) => {{
        let s = unsafe { $input.as_str_unchecked() };
        let mut parser = Parser::new(&s);
        let context = ParserContext::new(
            Origin::Author,
            unsafe { dummy_url_data() },
            Some(CssRuleType::Style),
            ParsingMode::DEFAULT,
            QuirksMode::NoQuirks,
            /* namespaces = */ Default::default(),
            None,
            None,
            /* attr_taint */ Default::default(),
        );
        parser.parse_entirely(|p| $parse_func(&context, p))
    }};
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseLengthPercentageForAbsoluteLengths(
    lp: &nsACString,
    output: &mut computed::LengthPercentage,
) -> bool {
    let Ok(specified) = parse_for!(lp, specified::LengthPercentage::parse) else {
        return false;
    };

    match specified.compute_without_context() {
        Some(value) => {
            *output = value;
            true
        },
        _ => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseViewTimelineInset(
    inset: &nsACString,
    output: &mut computed::ViewTimelineInset,
) -> bool {
    use style::properties::longhands::view_timeline_inset;
    use style::values::specified::length::LengthPercentageOrAuto;

    let Ok(specified) = parse_for!(inset, view_timeline_inset::single_value::parse) else {
        return false;
    };

    let to_computed_value_without_context = |lp: &LengthPercentageOrAuto| {
        let LengthPercentageOrAuto::LengthPercentage(lp) = lp else {
            return Some(computed::LengthPercentageOrAuto::Auto);
        };
        lp.compute_without_context()
            .map(computed::LengthPercentageOrAuto::LengthPercentage)
    };
    let Some(start) = to_computed_value_without_context(&specified.start) else {
        return false;
    };
    let Some(end) = to_computed_value_without_context(&specified.end) else {
        return false;
    };
    output.start = start;
    output.end = end;
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseEasing(
    easing: &nsACString,
    output: &mut ComputedTimingFunction,
) -> bool {
    use style::properties::longhands::transition_timing_function;

    let Ok(specified) = parse_for!(easing, transition_timing_function::single_value::parse) else {
        return false;
    };

    *output = specified.to_computed_value_without_context();
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseKeyframeSelector(
    selector: &nsACString,
    name: &mut specified::animation::TimelineRangeName,
    percentage: &mut f64,
) -> bool {
    use style::stylesheets::keyframes_rule::KeyframeOffset;
    use style::values::specified::animation::TimelineRangeName;

    let Ok(specified) = parse_for!(selector, KeyframeOffset::parse) else {
        return false;
    };

    let (range_name, Some(value)) = (match specified {
        KeyframeOffset::Number(ref n) => (TimelineRangeName::None, n.resolve()),
        KeyframeOffset::Percentage(ref p) => {
            // This is the new feature to support calc() for keyframe offsets, so we use the pref
            // to protect it.
            if p.is_calc() && !static_prefs::pref!("layout.css.scroll-driven-animations.enabled") {
                return false;
            }
            (TimelineRangeName::None, p.resolve())
        },
        KeyframeOffset::KeyframeSelector(s) => (s.range_name, Some(s.percentage.0)),
    }) else {
        return false;
    };
    *name = range_name;
    // The caller will do the range check, so we just assign it.
    *percentage = value as f64;
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseTimelineRangeName(
    range_name: &nsACString,
    output: &mut specified::animation::TimelineRangeName,
) -> bool {
    let range_name = unsafe { range_name.as_str_unchecked() };
    let mut parser = Parser::new(&range_name);
    let Ok(specified) = parser.parse_entirely(specified::animation::TimelineRangeName::parse)
    else {
        return false;
    };
    *output = specified;
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SerializeEasing(easing: &ComputedTimingFunction, output: &mut nsACString) {
    easing.to_css(&mut CssWriter::new(output)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SerializeTimelineRangeName(
    range_name: specified::animation::TimelineRangeName,
    output: &mut nsACString,
) {
    range_name.to_css(&mut CssWriter::new(output)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetProperties_Overriding_Animation(
    element: &RawGeckoElement,
    list: &nsTArray<NonCustomCSSPropertyId>,
    set: &mut structs::nsCSSPropertyIDSet,
) {
    let element = GeckoElement(element);
    let element_data = match element.borrow_data() {
        Some(data) => data,
        None => return,
    };
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let guards = StylesheetGuards::same(&guard);
    let (overridden, custom) = element_data
        .styles
        .primary()
        .rules()
        .get_properties_overriding_animations(&guards);
    for p in list.iter() {
        match NonCustomPropertyId::from_noncustomcsspropertyid(*p) {
            Some(property) => {
                if let Some(id) = property.as_longhand() {
                    if overridden.contains(id) {
                        unsafe { Gecko_AddPropertyToSet(set, *p) };
                    }
                }
            },
            None => {
                if *p == NonCustomCSSPropertyId::eCSSPropertyExtra_variable && custom {
                    unsafe { Gecko_AddPropertyToSet(set, *p) };
                }
            },
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MatrixTransform_Operate(
    interpolate: bool,
    from: &structs::Matrix4x4Components,
    to: &structs::Matrix4x4Components,
    progress: f64,
    output: &mut structs::Matrix4x4Components,
) {
    use style::values::computed::transform::Matrix3D;

    let from = Matrix3D::from(from);
    let to = Matrix3D::from(to);
    let proc = if interpolate {
        Procedure::Interpolate { progress }
    } else {
        Procedure::Accumulate {
            count: progress as u64,
        }
    };
    let result = from.animate(&to, proc);
    if let Ok(result) = result {
        *output = result.into();
    } else if progress < 0.5 {
        *output = from.clone().into();
    } else {
        *output = to.clone().into();
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ParseStyleAttribute(
    data: &nsACString,
    raw_extra_data: *mut URLExtraData,
    quirks_mode: nsCompatibility,
    loader: *mut Loader,
    rule_type: CssRuleType,
) -> Strong<LockedDeclarationBlock> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let value = unsafe { data.as_str_unchecked() };
    let reporter = ErrorReporter::new(ptr::null_mut(), loader, raw_extra_data);
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&raw_extra_data) };
    Arc::new(global_style_data.shared_lock.wrap(parse_style_attribute(
        value,
        url_data,
        reporter.as_ref().map(|r| r as &dyn ParseErrorReporter),
        quirks_mode.into(),
        rule_type,
    )))
    .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PseudoStyleType_EnabledForAllContent(ty: PseudoStyleType) -> bool {
    PseudoElement::type_enabled_in_content(ty)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParsePseudoElement(
    data: &nsAString,
    url_data: *mut URLExtraData,
    ignore_enabled_state: bool,
    request: &mut structs::PseudoStyleRequest, /* output */
) -> bool {
    let string = data.to_string();
    let mut parser = Parser::new(&string);
    // This is unspecced, but we'd like to match other browsers' behavior, so we reject the
    // preceding whitespaces and trailing whitespaces.
    // FIXME: Bug 1845712. Figure out if it is necessary to reject preceding and trailing
    // whitespaces.
    if parser.try_parse(|i| i.expect_whitespace()).is_ok() {
        return false;
    }
    let Ok(pseudo) = PseudoElement::parse_ignore_enabled_state(&mut parser) else {
        return false;
    };
    // The trailing tokens are not allowed, including whitespaces.
    if parser.next_including_whitespace().is_ok() {
        return false;
    }
    let data = unsafe { UrlExtraData::from_ptr_ref(&url_data) };
    if !ignore_enabled_state
        && !pseudo.enabled_in_content(data, /* for_supports_rule = */ false)
    {
        return false;
    }
    let (pseudo_type, name) = pseudo.pseudo_type_and_argument();
    let name_ptr = name.map_or(std::ptr::null_mut(), |name| name.as_ptr());
    request.mType = pseudo_type;
    request.mIdentifier = unsafe { RefPtr::new(name_ptr).forget() };

    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_CreateEmpty() -> Strong<LockedDeclarationBlock> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    Arc::new(
        global_style_data
            .shared_lock
            .wrap(PropertyDeclarationBlock::new()),
    )
    .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_Clear(declarations: &LockedDeclarationBlock) {
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.clear();
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_Clone(
    declarations: &LockedDeclarationBlock,
) -> Strong<LockedDeclarationBlock> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    Arc::new(
        global_style_data
            .shared_lock
            .wrap(declarations.read_with(&guard).clone()),
    )
    .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_Equals(
    a: &LockedDeclarationBlock,
    b: &LockedDeclarationBlock,
) -> bool {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    a.read_with(&guard).declarations() == b.read_with(&guard).declarations()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_GetCssText(
    declarations: &LockedDeclarationBlock,
    result: &mut nsACString,
) {
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        decls.to_css(result).unwrap()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SerializeOneValue(
    decls: &LockedDeclarationBlock,
    property_id: &structs::CSSPropertyId,
    buffer: &mut nsACString,
    computed_values: Option<&ComputedValues>,
    data: &PerDocumentStyleData,
) {
    let property_id = get_property_id_from_csspropertyid!(property_id, ());

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let data = data.borrow();
    let rv = decls.read_with(&guard).single_value_to_css(
        &property_id,
        buffer,
        computed_values,
        &data.stylist,
    );
    debug_assert!(rv.is_ok());
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SerializeFontValueForCanvas(
    declarations: &LockedDeclarationBlock,
    buffer: &mut nsACString,
) {
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        let rv = decls.shorthand_to_css(ShorthandId::Font, buffer);
        debug_assert!(rv.is_ok());
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_Count(declarations: &LockedDeclarationBlock) -> u32 {
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        decls.declarations().len() as u32
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_GetAt(
    declarations: &LockedDeclarationBlock,
    index: u32,
    result: &mut structs::CSSPropertyId,
) -> bool {
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        if let Some(decl) = decls.declarations().get(index as usize) {
            *result = decl.id().to_gecko_css_property_id();

            // -webkit-line-clamp is stored as the line-clamp longhand and can be
            // pref-disabled while the legacy shorthand is enabled. For declaration
            // block iteration, report the shorthand name rather than the disabled
            // longhand. Computed style property-list iteration is generated
            // separately.
            // TODO(Bug 1540681): Remove when shipping line-clamp.
            if let PropertyDeclarationId::Longhand(longhand) = decl.id() {
                if !NonCustomPropertyId::from_longhand(longhand)
                    .to_property_id()
                    .enabled_for_all_content()
                {
                    for shorthand in longhand.shorthands() {
                        if shorthand.is_legacy_shorthand()
                            && shorthand.allows_disabled_subproperties()
                        {
                            result.mId = shorthand.to_noncustomcsspropertyid();
                            break;
                        }
                    }
                }
            }

            true
        } else {
            false
        }
    })
}

macro_rules! get_property_id_from_property {
    ($property: ident, $ret: expr_2021) => {{
        let property = unsafe { $property.as_str_unchecked() };
        match PropertyId::parse_enabled_for_all_content(property) {
            Ok(property_id) => property_id,
            Err(_) => return $ret,
        }
    }};
}

unsafe fn get_property_value(
    declarations: &LockedDeclarationBlock,
    property_id: PropertyId,
    value: &mut nsACString,
) {
    // This callsite is hot enough that the lock acquisition shows up in profiles.
    // Using an unchecked read here improves our performance by ~10% on the
    // microbenchmark in bug 1355599.
    unsafe {
        read_locked_arc_unchecked(declarations, |decls: &PropertyDeclarationBlock| {
            decls.property_value_to_css(&property_id, value).unwrap();
        })
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_GetPropertyValue(
    declarations: &LockedDeclarationBlock,
    property: &nsACString,
    value: &mut nsACString,
) {
    let property_id = get_property_id_from_property!(property, ());
    unsafe { get_property_value(declarations, property_id, value) }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_GetPropertyValueByNonCustomId(
    declarations: &LockedDeclarationBlock,
    property_id: NonCustomCSSPropertyId,
    value: &mut nsACString,
) {
    unsafe {
        get_property_value(
            declarations,
            get_property_id_from_noncustomcsspropertyid!(property_id, ()),
            value,
        )
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_GetPropertyValueById(
    declarations: &LockedDeclarationBlock,
    property_id: &structs::CSSPropertyId,
    value: &mut nsACString,
) {
    unsafe {
        get_property_value(
            declarations,
            get_property_id_from_csspropertyid!(property_id, ()),
            value,
        )
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_GetPropertyIsImportant(
    declarations: &LockedDeclarationBlock,
    property: &nsACString,
) -> bool {
    let property_id = get_property_id_from_property!(property, false);
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        decls.property_priority(&property_id).important()
    })
}

/// An unsupported property value used by Typed OM.
///
/// This corresponds to `CSSUnsupportedValue` in the Typed OM specification.
/// The value is represented by a `Strong<LockedDeclarationBlock>` so the full
/// declaration block can be transferred across the Rust <-> C++ boundary and
/// associated with a specific property.
#[repr(C)]
pub struct UnsupportedValue(pub Strong<LockedDeclarationBlock>);

impl From<Arc<Locked<PropertyDeclarationBlock>>> for UnsupportedValue {
    fn from(block: Arc<Locked<PropertyDeclarationBlock>>) -> Self {
        UnsupportedValue(block.into())
    }
}

/// A property-aware wrapper around reification results.
///
/// While `TypedValueList` is property-agnostic, this enum represents the
/// outcome of reifying a specific property from a `PropertyDeclarationBlock`.
/// It distinguishes between properties that are not present, properties whose
/// values cannot be represented as a `TypedValueList`, and properties that
/// were successfully reified.
///
/// In the unsupported case, the full declaration block is carried via
/// `UnsupportedValue`, which in turn holds the
/// `Strong<LockedDeclarationBlock>`.
#[repr(C)]
/// cbindgen:derive-tagged-enum-copy-constructor=false
/// cbindgen:derive-tagged-enum-copy-assignment=false
pub enum PropertyTypedValueList {
    /// The property is not present in the declaration block.
    None,

    /// The property exists but cannot be expressed as a `TypedValueList`.
    ///
    /// This occurs for shorthands and other unrepresentable cases. In this
    /// case, an `UnsupportedValue` is returned so a `CSSUnsupportedValue`
    /// object can be created and tied to the property.
    Unsupported(UnsupportedValue),

    /// The property was successfully reified into a `TypedValueList`.
    Typed(TypedValueList),
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_GetPropertyTypedValueList(
    declarations: &LockedDeclarationBlock,
    property_id: &structs::CSSPropertyId,
    result: &mut PropertyTypedValueList,
) -> bool {
    let property_id = get_property_id_from_csspropertyid!(property_id, false);

    *result = read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        let typed_value_list = decls.property_value_to_typed_value_list(&property_id);

        match typed_value_list {
            Err(()) => PropertyTypedValueList::None,

            Ok(None) => {
                let global_style_data = &*GLOBAL_STYLE_DATA;
                PropertyTypedValueList::Unsupported(
                    Arc::new(global_style_data.shared_lock.wrap(decls.clone())).into(),
                )
            },

            Ok(Some(typed_value_list)) => PropertyTypedValueList::Typed(typed_value_list),
        }
    });

    true
}

#[inline(always)]
fn set_property_to_declarations(
    non_custom_property_id: Option<NonCustomPropertyId>,
    block: &LockedDeclarationBlock,
    parsed_declarations: &mut SourcePropertyDeclaration,
    before_change_closure: DeclarationBlockMutationClosure,
    importance: Importance,
) -> bool {
    let mut updates = Default::default();
    let will_change = read_locked_arc(block, |decls: &PropertyDeclarationBlock| {
        decls.prepare_for_update(&parsed_declarations, importance, &mut updates)
    });
    if !will_change {
        return false;
    }

    before_change_closure.invoke(non_custom_property_id);
    write_locked_arc(block, |decls: &mut PropertyDeclarationBlock| {
        decls.update(parsed_declarations.drain(), importance, &mut updates)
    });
    true
}

fn set_property(
    declarations: &LockedDeclarationBlock,
    property_id: PropertyId,
    value: &nsACString,
    is_important: bool,
    data: &UrlExtraData,
    parsing_mode: ParsingMode,
    quirks_mode: QuirksMode,
    loader: *mut Loader,
    rule_type: CssRuleType,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    let mut source_declarations = SourcePropertyDeclaration::default();
    let reporter = ErrorReporter::new(ptr::null_mut(), loader, data.ptr());
    let non_custom_property_id = property_id.non_custom_id();
    let result = parse_property_into(
        &mut source_declarations,
        property_id,
        value,
        Origin::Author,
        data,
        parsing_mode,
        quirks_mode,
        rule_type,
        reporter.as_ref().map(|r| r as &dyn ParseErrorReporter),
    );

    if result.is_err() {
        return false;
    }

    let importance = if is_important {
        Importance::Important
    } else {
        Importance::Normal
    };

    set_property_to_declarations(
        non_custom_property_id,
        declarations,
        &mut source_declarations,
        before_change_closure,
        importance,
    )
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SanitizeForCanvas(
    declarations: &LockedDeclarationBlock,
) {
    use style::properties::PropertyDeclaration;
    use style::values::specified::{LineHeight, XTextScale, Zoom};
    // From canvas spec, force to set line-height property to 'normal' font property.
    // Also, for compat, disable text scaling and CSS zoom.
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(
            PropertyDeclaration::LineHeight(LineHeight::Normal),
            Importance::Normal,
        );
        decls.push(
            PropertyDeclaration::Zoom(Zoom::Document),
            Importance::Normal,
        );
        decls.push(
            PropertyDeclaration::XTextScale(XTextScale::None),
            Importance::Normal,
        );
    });
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SetProperty(
    declarations: &LockedDeclarationBlock,
    property: &nsACString,
    value: &nsACString,
    is_important: bool,
    data: *mut URLExtraData,
    parsing_mode: ParsingMode,
    quirks_mode: nsCompatibility,
    loader: *mut Loader,
    rule_type: CssRuleType,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    set_property(
        declarations,
        get_property_id_from_property!(property, false),
        value,
        is_important,
        unsafe { UrlExtraData::from_ptr_ref(&data) },
        parsing_mode,
        quirks_mode.into(),
        loader,
        rule_type,
        before_change_closure,
    )
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SetPropertyToAnimationValue(
    declarations: &LockedDeclarationBlock,
    animation_value: &AnimationValue,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    let non_custom_property_id = match animation_value.id() {
        PropertyDeclarationId::Longhand(id) => Some(id.into()),
        PropertyDeclarationId::Custom(_) => None,
    };
    let mut source_declarations = SourcePropertyDeclaration::with_one(animation_value.uncompute());

    set_property_to_declarations(
        non_custom_property_id,
        declarations,
        &mut source_declarations,
        before_change_closure,
        Importance::Normal,
    )
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SetPropertyById(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: &nsACString,
    is_important: bool,
    data: *mut URLExtraData,
    parsing_mode: ParsingMode,
    quirks_mode: nsCompatibility,
    loader: *mut Loader,
    rule_type: CssRuleType,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    set_property(
        declarations,
        get_property_id_from_noncustomcsspropertyid!(property, false),
        value,
        is_important,
        unsafe { UrlExtraData::from_ptr_ref(&data) },
        parsing_mode,
        quirks_mode.into(),
        loader,
        rule_type,
        before_change_closure,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetPropertyTypedValue(
    declarations: &LockedDeclarationBlock,
    property_id: &structs::CSSPropertyId,
    value: &nsACString,
    url_extra_data: *mut URLExtraData,
    before_change_closure: DeclarationBlockMutationClosure,
    changed: &mut bool,
) -> nsresult {
    let property_id =
        get_property_id_from_csspropertyid!(property_id, nsresult::NS_ERROR_INVALID_ARG);
    let non_custom_property_id = property_id.non_custom_id();

    let mut source_declarations = SourcePropertyDeclaration::default();

    let result = parse_property_into(
        &mut source_declarations,
        property_id,
        value,
        Origin::Author,
        unsafe { UrlExtraData::from_ptr_ref(&url_extra_data) },
        ParsingMode::DISALLOW_UNITLESS_ZERO_LENGTH,
        QuirksMode::NoQuirks,
        CssRuleType::Style,
        None,
    );

    match result {
        Ok(()) => {
            *changed = set_property_to_declarations(
                non_custom_property_id,
                declarations,
                &mut source_declarations,
                before_change_closure,
                Importance::Normal,
            );

            nsresult::NS_OK
        },
        Err(_) => nsresult::NS_ERROR_DOM_SYNTAX_ERR,
    }
}

fn remove_property(
    declarations: &LockedDeclarationBlock,
    property_id: PropertyId,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    let first_declaration = read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        decls.first_declaration_to_remove(&property_id)
    });

    let first_declaration = match first_declaration {
        Some(i) => i,
        None => return false,
    };

    before_change_closure.invoke(property_id.non_custom_id());
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.remove_property(&property_id, first_declaration)
    });

    true
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_RemoveProperty(
    declarations: &LockedDeclarationBlock,
    property: &nsACString,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    remove_property(
        declarations,
        get_property_id_from_property!(property, false),
        before_change_closure,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_RemovePropertyById(
    declarations: &LockedDeclarationBlock,
    property_id: &structs::CSSPropertyId,
    before_change_closure: DeclarationBlockMutationClosure,
) -> bool {
    let property_id = get_property_id_from_csspropertyid!(property_id, false);

    remove_property(declarations, property_id, before_change_closure)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_Parse(
    property_id: &structs::CSSPropertyId,
    value: &nsACString,
    url_extra_data: *mut URLExtraData,
) -> Strong<LockedDeclarationBlock> {
    let property_id = get_property_id_from_csspropertyid!(property_id, Strong::null());
    let url_extra_data = unsafe { UrlExtraData::from_ptr_ref(&url_extra_data) };

    parse_property(
        property_id,
        value,
        url_extra_data,
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        CssRuleType::Style,
        None,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericDeclaration_Parse(text: &nsACString) -> *mut NumericDeclaration {
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    let string = unsafe { text.as_str_unchecked() };
    let mut parser = Parser::new(&string);

    let declaration = match parser.parse_entirely(|p| NumericDeclaration::parse(&context, p)) {
        Ok(declaration) => declaration,
        Err(..) => return ptr::null_mut(),
    };

    Box::into_raw(Box::new(declaration))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_NumericDeclaration_Drop(declaration: *mut NumericDeclaration) {
    let _ = unsafe { Box::from_raw(declaration) };
}

/// A result of reifying a standalone numeric value into a `NumericValue`.
///
/// Numeric values are normally reified as part of property value reification.
/// This type is used for a special case where a numeric value is parsed and
/// reified without being associated with a specific property.
///
/// The `Unsupported` case is not expected in normal operation and indicates
/// that the numeric value could not be represented as a `NumericValue`.
#[repr(C)]
pub enum NumericValueResult {
    /// The numeric value could not be reified as a `NumericValue`.
    ///
    /// This may indicate that a `ToTyped` implementation for one of the
    /// underlying types is incomplete, or that reification produced a
    /// non-numeric `TypedValue`. In this case, the caller is expected to
    /// throw an error.
    Unsupported,

    /// The numeric value was successfully reified into a `NumericValue`.
    Numeric(NumericValue),
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericDeclaration_GetValue(
    declaration: &NumericDeclaration,
    result: &mut NumericValueResult,
) {
    *result = match declaration.to_typed_value() {
        Some(TypedValue::Numeric(numeric)) => NumericValueResult::Numeric(numeric),
        _ => NumericValueResult::Unsupported,
    };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericType_Create(unit: &nsACString, result: &mut NumericType) -> bool {
    let unit = unsafe { unit.as_str_unchecked() };

    match NumericType::try_from_unit(unit) {
        Ok(numeric_type) => {
            *result = numeric_type;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericType_Invert(numeric_type: &mut NumericType) {
    numeric_type.invert();
}

fn add_numeric_types<'a, I>(types: I, result: &mut NumericType) -> bool
where
    I: Iterator<Item = &'a NumericType>,
{
    match NumericType::add_types(types) {
        Ok(numeric_type) => {
            *result = numeric_type;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericType_AddTypes(
    numeric_types: &nsTArray<&NumericType>,
    result: &mut NumericType,
) -> bool {
    add_numeric_types(numeric_types.iter().copied(), result)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericType_AddTypesFromValues(
    numeric_types: &nsTArray<NumericType>,
    result: &mut NumericType,
) -> bool {
    add_numeric_types(numeric_types.iter(), result)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_NumericType_MultiplyTypes(
    numeric_types: &nsTArray<&NumericType>,
    result: &mut NumericType,
) -> bool {
    match NumericType::multiply_types(numeric_types.iter().copied()) {
        Ok(numeric_type) => {
            *result = numeric_type;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SumValue_Create(numeric_value: &NumericValue) -> *mut SumValue {
    let sum_value = match SumValue::try_from_numeric_value(numeric_value) {
        Ok(sum_value) => sum_value,
        Err(..) => return ptr::null_mut(),
    };

    Box::into_raw(Box::new(sum_value))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SumValue_Drop(sum_value: *mut SumValue) {
    let _ = unsafe { Box::from_raw(sum_value) };
}

/// Attempts to convert a sum value to a concrete unit.
///
/// Returns `Optional::Some` if the sum value can be converted to the
/// requested unit, or `Optional::None` if conversion is not possible.
///
/// Conversion may fail for valid reasons, such as:
/// - the sum value containing multiple items
/// - converting between incompatible units
#[unsafe(no_mangle)]
pub extern "C" fn Servo_SumValue_ToUnit(
    sum_value: &SumValue,
    unit: &nsACString,
    result: &mut Optional<UnitValue>,
) {
    let unit = unsafe { unit.as_str_unchecked() };

    *result = match sum_value.to_unit(unit) {
        Ok(unit_value) => Optional::Some(unit_value),
        Err(..) => Optional::None,
    };
}

/// Attempts to convert a sum value to concrete units.
///
/// Returns `Optional::Some` if the sum value can be converted to the
/// requested units, or `Optional::None` if conversion is not possible.
///
/// Conversion may fail for valid reasons, such as:
/// - converting between incompatible units
/// - requested units not accounting for all items in the sum value
#[unsafe(no_mangle)]
pub extern "C" fn Servo_SumValue_ToUnits(
    sum_value: &SumValue,
    units: &nsTArray<nsCString>,
    result: &mut Optional<MathSum>,
) {
    let units = units
        .iter()
        .map(|unit| unsafe { unit.as_str_unchecked() })
        .collect::<Vec<_>>();

    *result = match sum_value.to_units(&units) {
        Ok(math_sum) => Optional::Some(math_sum),
        Err(..) => Optional::None,
    };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ImageValue_ToCss(image_value: &ImageValue, value: &mut nsACString) {
    image_value.to_css(&mut CssWriter::new(value)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_Create() -> Strong<LockedMediaList> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    Arc::new(global_style_data.shared_lock.wrap(MediaList::empty())).into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_DeepClone(list: &LockedMediaList) -> Strong<LockedMediaList> {
    let global_style_data = &*GLOBAL_STYLE_DATA;
    read_locked_arc(list, |list: &MediaList| {
        Arc::new(global_style_data.shared_lock.wrap(list.clone())).into()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_Matches(
    list: &LockedMediaList,
    raw_data: &PerDocumentStyleData,
) -> bool {
    let per_doc_data = raw_data.borrow();
    read_locked_arc(list, |list: &MediaList| {
        list.evaluate(
            per_doc_data.stylist.device(),
            per_doc_data.stylist.quirks_mode(),
            &mut CustomMediaEvaluator::none(),
        )
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_HasCSSWideKeyword(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
) -> bool {
    let property_id = get_property_id_from_noncustomcsspropertyid!(property, false);
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        decls.has_css_wide_keyword(&property_id)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_HasUnparsedValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
) -> bool {
    let property_id = get_property_id_from_noncustomcsspropertyid!(property, false);
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        decls.has_unparsed_value(&property_id)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_GetText(list: &LockedMediaList, result: &mut nsACString) {
    read_locked_arc(list, |list: &MediaList| {
        list.to_css(&mut CssWriter::new(result)).unwrap();
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_MediaList_SetText(
    list: &LockedMediaList,
    text: &nsACString,
    caller_type: CallerType,
) {
    let text = unsafe { text.as_str_unchecked() };
    let mut parser = Parser::new(&text);
    let url_data = unsafe { dummy_url_data() };

    // TODO(emilio): If the need for `CallerType` appears in more places,
    // consider adding an explicit member in `ParserContext` instead of doing
    // this (or adding a dummy "chrome://" url data).
    //
    // For media query parsing it's effectively the same, so for now...
    let origin = match caller_type {
        CallerType::System => Origin::UserAgent,
        CallerType::NonSystem => Origin::Author,
    };

    let mut context = ParserContext::new(
        origin,
        url_data,
        Some(CssRuleType::Media),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        // TODO(emilio): Looks like error reporting could be useful here?
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    write_locked_arc(list, |list: &mut MediaList| {
        *list = MediaList::parse(&mut context, &mut parser);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_IsViewportDependent(list: &LockedMediaList) -> bool {
    read_locked_arc(list, |list: &MediaList| list.is_viewport_dependent())
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_GetLength(list: &LockedMediaList) -> u32 {
    read_locked_arc(list, |list: &MediaList| list.media_queries.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_GetMediumAt(
    list: &LockedMediaList,
    index: u32,
    result: &mut nsACString,
) -> bool {
    read_locked_arc(list, |list: &MediaList| {
        let media_query = match list.media_queries.get(index as usize) {
            Some(mq) => mq,
            None => return false,
        };
        media_query.to_css(&mut CssWriter::new(result)).unwrap();
        true
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_AppendMedium(list: &LockedMediaList, new_medium: &nsACString) {
    let new_medium = unsafe { new_medium.as_str_unchecked() };
    let url_data = unsafe { dummy_url_data() };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::Media),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    write_locked_arc(list, |list: &mut MediaList| {
        list.append_medium(&context, new_medium);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_DeleteMedium(
    list: &LockedMediaList,
    old_medium: &nsACString,
) -> bool {
    let old_medium = unsafe { old_medium.as_str_unchecked() };
    let url_data = unsafe { dummy_url_data() };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::Media),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    write_locked_arc(list, |list: &mut MediaList| {
        list.delete_medium(&context, old_medium)
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_MediaList_SizeOfIncludingThis(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    list: &LockedMediaList,
) -> usize {
    use malloc_size_of::MallocSizeOf;
    use malloc_size_of::MallocUnconditionalShallowSizeOf;

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();

    let mut ops = MallocSizeOfOps::new(
        malloc_size_of.unwrap(),
        Some(malloc_enclosing_size_of.unwrap()),
        None,
    );

    unsafe { ArcBorrow::from_ref(list) }.with_arc(|list| {
        let mut n = 0;
        n += list.unconditional_shallow_size_of(&mut ops);
        n += list.read_with(&guard).size_of(&mut ops);
        n
    })
}

macro_rules! get_longhand_from_id {
    ($id:expr_2021) => {
        match LonghandId::from_noncustomcsspropertyid($id) {
            Some(lh) => lh,
            _ => panic!("stylo: unknown presentation property with id"),
        }
    };
}

macro_rules! match_wrap_declared {
    ($longhand:ident, $($property:ident => $inner:expr_2021,)*) => (
        match $longhand {
            $(
                LonghandId::$property => PropertyDeclaration::$property($inner),
            )*
            _ => {
                panic!("stylo: Don't know how to handle presentation property");
            }
        }
    )
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_HasProperty(
    decls: &LockedDeclarationBlock,
    id: &structs::CSSPropertyId,
) -> bool {
    let id = get_property_id_from_csspropertyid!(id, false);
    read_locked_arc(decls, |decls| match id.as_shorthand() {
        Ok(s) => s
            .longhands()
            .all(|l| decls.contains(PropertyDeclarationId::Longhand(l))),
        Err(longhand_or_custom) => decls.contains(longhand_or_custom),
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_HasLonghandProperty(
    declarations: &LockedDeclarationBlock,
    property: &nsACString,
) -> bool {
    read_locked_arc(declarations, |decls: &PropertyDeclarationBlock| {
        let prop_name = unsafe { property.as_str_unchecked() };
        if let Ok(property_id) = PropertyId::parse_unchecked(prop_name, None) {
            if let Err(longhand_or_custom) = property_id.as_shorthand() {
                return decls.contains(longhand_or_custom);
            }
        }
        false
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SetIdentStringValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: *mut nsAtom,
) {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands::_x_lang::computed_value::T as Lang;

    let long = get_longhand_from_id!(property);
    let prop = match_wrap_declared! { long,
        XLang => Lang(unsafe { Atom::from_raw(value) }),
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
#[allow(unreachable_code)]
pub extern "C" fn Servo_DeclarationBlock_SetKeywordValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: i32,
) -> bool {
    use num_traits::FromPrimitive;
    use style::properties::PropertyDeclaration;
    use style::properties::longhands;
    use style::values::generics::box_::{BaselineShift, BaselineShiftKeyword};
    use style::values::generics::font::FontStyle;
    use style::values::specified::{
        AlignmentBaseline, BorderStyle, Clear, Display, Float, TextAlign, TextEmphasisPosition,
        TextTransform, table::CaptionSide,
    };

    fn get_from_computed<T>(value: u32) -> T
    where
        T: ToComputedValue,
        T::ComputedValue: FromPrimitive,
    {
        T::from_computed_value(&T::ComputedValue::from_u32(value).unwrap())
    }

    let long = get_longhand_from_id!(property);
    let value = value as u32;

    let prop = match_wrap_declared! { long,
        AlignmentBaseline => get_from_computed::<AlignmentBaseline>(value),
        BaselineShift => BaselineShift::Keyword(BaselineShiftKeyword::from_u32(value).unwrap()),
        Direction => get_from_computed::<longhands::direction::SpecifiedValue>(value),
        Display => get_from_computed::<Display>(value),
        Float => get_from_computed::<Float>(value),
        Clear => get_from_computed::<Clear>(value),
        TextAlign => get_from_computed::<TextAlign>(value),
        TextEmphasisPosition => TextEmphasisPosition::from_bits_retain(value as u8),
        FontSize => {
            // We rely on Gecko passing in font-size values (0...7) here.
            longhands::font_size::SpecifiedValue::from_html_size(value as u8)
        },
        FontStyle => {
            specified::FontStyle::Specified(if value == structs::NS_FONT_STYLE_ITALIC {
                FontStyle::Italic
            } else {
                debug_assert_eq!(value, structs::NS_FONT_STYLE_NORMAL);
                FontStyle::normal()
            })
        },
        FontWeight => longhands::font_weight::SpecifiedValue::from_gecko_keyword(value),
        ListStyleType => longhands::list_style_type::SpecifiedValue::from_gecko_keyword(value),
        MathStyle => get_from_computed::<longhands::math_style::SpecifiedValue>(value),
        MozMathVariant => get_from_computed::<longhands::_moz_math_variant::SpecifiedValue>(value),
        WhiteSpaceCollapse => get_from_computed::<longhands::white_space_collapse::SpecifiedValue>(value),
        TextWrapMode => get_from_computed::<longhands::text_wrap_mode::SpecifiedValue>(value),
        CaptionSide => get_from_computed::<CaptionSide>(value),
        BorderTopStyle => get_from_computed::<BorderStyle>(value),
        BorderRightStyle => get_from_computed::<BorderStyle>(value),
        BorderBottomStyle => get_from_computed::<BorderStyle>(value),
        BorderLeftStyle => get_from_computed::<BorderStyle>(value),
        TextTransform => {
            debug_assert_eq!(value, 0);
            TextTransform::NONE
        },
        WritingMode => get_from_computed::<longhands::writing_mode::SpecifiedValue>(value),
        ContentVisibility => get_from_computed::<ContentVisibility>(value),
        TextOrientation => get_from_computed::<longhands::text_orientation::SpecifiedValue>(value),
        MixBlendMode => get_from_computed::<longhands::mix_blend_mode::SpecifiedValue>(value),
    };
    let mut source_declarations = SourcePropertyDeclaration::with_one(prop);
    set_property_to_declarations(
        Some(long.into()),
        declarations,
        &mut source_declarations,
        NO_MUTATION_CLOSURE,
        Importance::Normal,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetIntValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: i32,
) {
    use style::properties::PropertyDeclaration;
    use style::values::specified::Integer;

    let long = get_longhand_from_id!(property);
    let prop = match_wrap_declared! { long,
        XSpan => Integer::new(value),
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetMathDepthValue(
    declarations: &LockedDeclarationBlock,
    value: i32,
    is_relative: bool,
) {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands::math_depth::SpecifiedValue as MathDepth;

    let integer_value = style::values::specified::Integer::new(value);
    let prop = PropertyDeclaration::MathDepth(if is_relative {
        MathDepth::Add(integer_value)
    } else {
        MathDepth::Absolute(integer_value)
    });
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetCounterResetListItem(
    declarations: &LockedDeclarationBlock,
    counter_value: i32,
    is_reversed: bool,
) {
    use style::properties::PropertyDeclaration;
    use style::values::generics::counters::{CounterPair, CounterReset};

    let prop = PropertyDeclaration::CounterReset(CounterReset::new(vec![CounterPair {
        name: CustomIdent(atom!("list-item")),
        value: style::values::specified::Integer::new(counter_value),
        is_reversed,
    }]));
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetCounterSetListItem(
    declarations: &LockedDeclarationBlock,
    counter_value: i32,
) {
    use style::properties::PropertyDeclaration;
    use style::values::generics::counters::{CounterPair, CounterSet};

    let prop = PropertyDeclaration::CounterSet(CounterSet::new(vec![CounterPair {
        name: CustomIdent(atom!("list-item")),
        value: style::values::specified::Integer::new(counter_value),
        is_reversed: false,
    }]));
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetPixelValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: f32,
) {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands::border_spacing::SpecifiedValue as BorderSpacing;
    use style::values::generics::NonNegative;
    use style::values::generics::length::{GenericMargin, Size};
    use style::values::specified::length::{
        LengthPercentage, NonNegativeLength, NonNegativeLengthPercentage,
    };
    use style::values::specified::{BorderCornerRadius, BorderSideWidth};

    let long = get_longhand_from_id!(property);
    let nocalc = NoCalcLength::from_px(value);
    let lp = LengthPercentage::Length(nocalc);
    let margin = GenericMargin::LengthPercentage(lp.clone());
    let prop = match_wrap_declared! { long,
        Height => Size::LengthPercentage(NonNegative(lp)),
        Width => Size::LengthPercentage(NonNegative(lp)),
        BorderTopWidth => BorderSideWidth::from_px(value),
        BorderRightWidth => BorderSideWidth::from_px(value),
        BorderBottomWidth => BorderSideWidth::from_px(value),
        BorderLeftWidth => BorderSideWidth::from_px(value),
        MarginTop => margin,
        MarginRight => margin,
        MarginBottom => margin,
        MarginLeft => margin,
        PaddingTop => NonNegative(lp),
        PaddingRight => NonNegative(lp),
        PaddingBottom => NonNegative(lp),
        PaddingLeft => NonNegative(lp),
        BorderSpacing => {
            let v = NonNegativeLength::from(nocalc);
            BorderSpacing::new(v.clone(), v)
        },
        BorderTopLeftRadius => {
            let length = NonNegativeLengthPercentage::from(nocalc);
            Box::new(BorderCornerRadius::new(length.clone(), length))
        },
        BorderTopRightRadius => {
            let length = NonNegativeLengthPercentage::from(nocalc);
            Box::new(BorderCornerRadius::new(length.clone(), length))
        },
        BorderBottomLeftRadius => {
            let length = NonNegativeLengthPercentage::from(nocalc);
            Box::new(BorderCornerRadius::new(length.clone(), length))
        },
        BorderBottomRightRadius => {
            let length = NonNegativeLengthPercentage::from(nocalc);
            Box::new(BorderCornerRadius::new(length.clone(), length))
        },
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetLengthValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: f32,
    unit: structs::nsCSSUnit,
) -> bool {
    use style::properties::PropertyDeclaration;
    use style::values::generics::NonNegative;
    use style::values::generics::length::{LengthPercentageOrAuto, Size};
    use style::values::specified::FontSize;
    use style::values::specified::length::LengthPercentage;

    let long = get_longhand_from_id!(property);
    let length_unit = match unit {
        structs::nsCSSUnit::eCSSUnit_EM => LengthUnit::Em,
        structs::nsCSSUnit::eCSSUnit_XHeight => LengthUnit::Ex,
        structs::nsCSSUnit::eCSSUnit_RootEM => LengthUnit::Rem,
        structs::nsCSSUnit::eCSSUnit_Char => LengthUnit::Ch,
        structs::nsCSSUnit::eCSSUnit_Ideographic => LengthUnit::Ic,
        structs::nsCSSUnit::eCSSUnit_CapHeight => LengthUnit::Cap,
        structs::nsCSSUnit::eCSSUnit_LineHeight => LengthUnit::Lh,
        structs::nsCSSUnit::eCSSUnit_RootLineHeight => LengthUnit::Rlh,
        structs::nsCSSUnit::eCSSUnit_Pixel => LengthUnit::Px,
        structs::nsCSSUnit::eCSSUnit_Inch => LengthUnit::In,
        structs::nsCSSUnit::eCSSUnit_Centimeter => LengthUnit::Cm,
        structs::nsCSSUnit::eCSSUnit_Millimeter => LengthUnit::Mm,
        structs::nsCSSUnit::eCSSUnit_Point => LengthUnit::Pt,
        structs::nsCSSUnit::eCSSUnit_Pica => LengthUnit::Pc,
        structs::nsCSSUnit::eCSSUnit_Quarter => LengthUnit::Q,
        structs::nsCSSUnit::eCSSUnit_VW => LengthUnit::Vw,
        structs::nsCSSUnit::eCSSUnit_VH => LengthUnit::Vh,
        structs::nsCSSUnit::eCSSUnit_VMin => LengthUnit::Vmin,
        structs::nsCSSUnit::eCSSUnit_VMax => LengthUnit::Vmax,
        _ => unreachable!("Unknown unit passed to SetLengthValue"),
    };
    let nocalc = NoCalcLength::new(length_unit, value);

    let mut source_declarations = SourcePropertyDeclaration::with_one(match_wrap_declared! { long,
        Width => Size::LengthPercentage(NonNegative(LengthPercentage::Length(nocalc))),
        Height => Size::LengthPercentage(NonNegative(LengthPercentage::Length(nocalc))),
        X =>  LengthPercentage::Length(nocalc),
        Y =>  LengthPercentage::Length(nocalc),
        Cx => LengthPercentage::Length(nocalc),
        Cy => LengthPercentage::Length(nocalc),
        R =>  NonNegative(LengthPercentage::Length(nocalc)),
        Rx => LengthPercentageOrAuto::LengthPercentage(NonNegative(LengthPercentage::Length(nocalc))),
        Ry => LengthPercentageOrAuto::LengthPercentage(NonNegative(LengthPercentage::Length(nocalc))),
        FontSize => FontSize::Length(LengthPercentage::Length(nocalc)),
    });
    set_property_to_declarations(
        Some(long.into()),
        declarations,
        &mut source_declarations,
        NO_MUTATION_CLOSURE,
        Importance::Normal,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetTransform(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    ops: &nsTArray<computed::TransformOperation>,
) -> bool {
    use style::properties::PropertyDeclaration;
    use style::values::generics::transform::GenericTransform;
    let long = get_longhand_from_id!(property);
    let v = GenericTransform(
        ops.iter()
            .map(ToComputedValue::from_computed_value)
            .collect(),
    );
    let prop = match_wrap_declared! { long,
        Transform => v,
    };
    let mut source_declarations = SourcePropertyDeclaration::with_one(prop);
    set_property_to_declarations(
        Some(long.into()),
        declarations,
        &mut source_declarations,
        NO_MUTATION_CLOSURE,
        Importance::Normal,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetBackdropFilter(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    filters: &style::OwnedSlice<Filter>,
) -> bool {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands::backdrop_filter::SpecifiedValue as BackdropFilters;
    let long = get_longhand_from_id!(property);
    let v = BackdropFilters(
        filters
            .iter()
            .map(ToComputedValue::from_computed_value)
            .collect(),
    );
    let prop = match_wrap_declared! { long,
        BackdropFilter => v,
    };
    let mut source_declarations = SourcePropertyDeclaration::with_one(prop);
    set_property_to_declarations(
        Some(long.into()),
        declarations,
        &mut source_declarations,
        NO_MUTATION_CLOSURE,
        Importance::Normal,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetColorScheme(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    color_scheme: &style::values::computed::ColorScheme,
) -> bool {
    use style::properties::PropertyDeclaration;
    use style::values::specified::ColorScheme;
    let long = get_longhand_from_id!(property);
    let prop = match_wrap_declared! { long,
        ColorScheme => ColorScheme::from_computed_value(color_scheme),
    };
    let mut source_declarations = SourcePropertyDeclaration::with_one(prop);
    set_property_to_declarations(
        Some(long.into()),
        declarations,
        &mut source_declarations,
        NO_MUTATION_CLOSURE,
        Importance::Normal,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetPathValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    path: &specified::SVGPathData,
) {
    use style::properties::PropertyDeclaration;
    use style::values::specified::DProperty;

    // 2. Set decoded path into style.
    let long = get_longhand_from_id!(property);
    let prop = match_wrap_declared! { long,
        D => if path.0.is_empty() { DProperty::None } else { DProperty::Path(path.clone()) },
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CreatePathDataFromCommands(
    path_commands: &mut nsTArray<PathCommand>,
    dest: &mut specified::SVGPathData,
) {
    let path = specified::SVGPathData(style_traits::arc_slice::ArcSlice::from_iter(
        path_commands.drain(..),
    ));
    *dest = path;
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SVGPathData_Add(
    dest: &mut specified::SVGPathData,
    to_add: &specified::SVGPathData,
    count: u32,
) -> bool {
    match to_add.animate(
        dest,
        Procedure::Accumulate {
            count: count as u64,
        },
    ) {
        Ok(r) => {
            *dest = r;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SVGPathData_Parse(
    input: &nsACString,
    dest: &mut specified::SVGPathData,
) -> bool {
    let (path, ret) = specified::SVGPathData::parse_bytes(input.as_ref());
    *dest = path;
    ret
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SVGPathData_NormalizeAndReduce(
    input: &specified::SVGPathData,
    dest: &mut specified::SVGPathData,
) {
    let path = input.normalize(true);
    *dest = path;
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SVGPathData_ToString(path: &specified::SVGPathData, dest: &mut nsACString) {
    path.to_css(&mut CssWriter::new(dest), /* quote = */ false)
        .unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SVGPathData_Interpolate(
    left: Option<&specified::SVGPathData>,
    right: &specified::SVGPathData,
    progress: f64,
    dest: &mut specified::SVGPathData,
) -> bool {
    let zero;
    let left = match left {
        Some(l) => l,
        None => {
            zero = match right.to_animated_zero() {
                Ok(z) => z,
                Err(..) => {
                    debug_assert!(false, "how?");
                    return false;
                },
            };
            &zero
        },
    };

    match left.animate(right, Procedure::Interpolate { progress }) {
        Ok(r) => {
            *dest = r;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetPercentValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: f32,
) {
    use style::properties::PropertyDeclaration;
    use style::values::generics::NonNegative;
    use style::values::generics::length::{GenericMargin, LengthPercentageOrAuto, Size};
    use style::values::specified::FontSize;
    use style::values::specified::length::LengthPercentage;
    use style::values::specified::percentage::NoCalcPercentage;

    let long = get_longhand_from_id!(property);
    let pc = NoCalcPercentage::new(value);
    let lp = LengthPercentage::Percentage(pc);
    let margin = GenericMargin::LengthPercentage(lp.clone());

    let prop = match_wrap_declared! { long,
        Height => Size::LengthPercentage(NonNegative(lp)),
        Width => Size::LengthPercentage(NonNegative(lp)),
        X =>  lp,
        Y =>  lp,
        Cx => lp,
        Cy => lp,
        R =>  NonNegative(lp),
        Rx => LengthPercentageOrAuto::LengthPercentage(NonNegative(lp)),
        Ry => LengthPercentageOrAuto::LengthPercentage(NonNegative(lp)),
        MarginTop => margin,
        MarginRight => margin,
        MarginBottom => margin,
        MarginLeft => margin,
        FontSize => FontSize::Length(LengthPercentage::Percentage(pc)),
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetAutoValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
) {
    use style::properties::PropertyDeclaration;
    use style::values::generics::length::{GenericMargin, Size};

    let long = get_longhand_from_id!(property);
    let auto = GenericMargin::Auto;

    let prop = match_wrap_declared! { long,
        Height => Size::auto(),
        Width => Size::auto(),
        MarginTop => auto,
        MarginRight => auto,
        MarginBottom => auto,
        MarginLeft => auto,
        AspectRatio => Box::new(specified::AspectRatio::auto()),
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetCurrentColor(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
) {
    use style::properties::PropertyDeclaration;
    use style::values::specified::Color;

    let long = get_longhand_from_id!(property);
    let cc = Color::currentcolor();

    let prop = match_wrap_declared! { long,
        BorderTopColor => cc,
        BorderRightColor => cc,
        BorderBottomColor => cc,
        BorderLeftColor => cc,
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetColorValue(
    declarations: &LockedDeclarationBlock,
    property: NonCustomCSSPropertyId,
    value: structs::nscolor,
) {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands;
    use style::values::specified::Color;

    let long = get_longhand_from_id!(property);
    let rgba = AbsoluteColor::from_nscolor(value);
    let color = Color::from_absolute_color(rgba);

    let prop = match_wrap_declared! { long,
        BorderTopColor => color,
        BorderRightColor => color,
        BorderBottomColor => color,
        BorderLeftColor => color,
        Color => longhands::color::SpecifiedValue(color),
        BackgroundColor => color,
    };
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(prop, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SetFontFamily(
    declarations: &LockedDeclarationBlock,
    value: &nsACString,
) {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands::font_family::SpecifiedValue as FontFamily;

    let string = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(&string);
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    let result = FontFamily::parse(&context, &mut parser);
    if let Ok(family) = result {
        if parser.is_exhausted() {
            let decl = PropertyDeclaration::FontFamily(family);
            write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
                decls.push(decl, Importance::Normal);
            })
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_DeclarationBlock_SetBackgroundImage(
    declarations: &LockedDeclarationBlock,
    value: &nsACString,
    raw_extra_data: *mut URLExtraData,
    initiator: url::UrlInitiator,
) {
    use style::properties::PropertyDeclaration;
    use style::properties::longhands::background_image::SpecifiedValue as BackgroundImage;
    use style::stylesheets::CorsMode;
    use style::values::generics::image::Image;
    use style::values::specified::url::SpecifiedUrl;

    let url_data = unsafe { UrlExtraData::from_ptr_ref(&raw_extra_data) };
    let string = unsafe { value.as_str_unchecked() };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    let url =
        SpecifiedUrl::new_from_untainted_string(string.into(), &context, CorsMode::None, initiator);
    let decl = PropertyDeclaration::BackgroundImage(BackgroundImage(vec![Image::Url(url)].into()));
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(decl, Importance::Normal);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetTextDecorationColorOverride(
    declarations: &LockedDeclarationBlock,
) {
    use style::properties::PropertyDeclaration;
    use style::values::specified::text::TextDecorationLine;

    let decoration = TextDecorationLine::COLOR_OVERRIDE;
    let decl = PropertyDeclaration::TextDecorationLine(decoration);
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(decl, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_DeclarationBlock_SetAspectRatio(
    declarations: &LockedDeclarationBlock,
    width: f32,
    height: f32,
) {
    use style::properties::PropertyDeclaration;
    use style::values::generics::position::AspectRatio;

    let decl =
        PropertyDeclaration::AspectRatio(Box::new(AspectRatio::from_mapped_ratio(width, height)));
    write_locked_arc(declarations, |decls: &mut PropertyDeclarationBlock| {
        decls.push(decl, Importance::Normal);
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CSSSupports2(property: &nsACString, value: &nsACString) -> bool {
    let id = get_property_id_from_property!(property, false);

    let mut declarations = SourcePropertyDeclaration::default();
    parse_property_into(
        &mut declarations,
        id,
        value,
        Origin::Author,
        unsafe { dummy_url_data() },
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        CssRuleType::Style,
        None,
    )
    .is_ok()
}

#[repr(u8)]
#[derive(Clone, Copy)]
pub enum CssSupportsUrlContext {
    Default,
    Chrome,
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct CssSupportsParams {
    pub origin: Origin,
    pub url_context: CssSupportsUrlContext,
    pub quirks: nsCompatibility,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CSSSupports(
    cond: &nsACString,
    params: &CssSupportsParams,
    raw_extra_data: *mut URLExtraData,
    rule_type: CssRuleType,
) -> bool {
    let condition = unsafe { cond.as_str_unchecked() };
    let mut input = Parser::new(&condition);
    let cond = match input.parse_entirely(parse_condition_or_declaration) {
        Ok(c) => c,
        Err(..) => return false,
    };

    let url_data = unsafe {
        match params.url_context {
            CssSupportsUrlContext::Default => {
                if !raw_extra_data.is_null() {
                    UrlExtraData::from_ptr_ref(&raw_extra_data)
                } else {
                    dummy_url_data()
                }
            },
            CssSupportsUrlContext::Chrome => dummy_chrome_url_data(),
        }
    };

    // NOTE(emilio): The supports API is not associated to any stylesheet,
    // so the fact that there is no namespace map here is fine.
    let mut context = ParserContext::new(
        params.origin,
        url_data,
        Some(rule_type),
        ParsingMode::DEFAULT,
        params.quirks.into(),
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    cond.eval(&mut context)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CSSSupportsForImport(after_rule: &nsACString) -> bool {
    let condition = unsafe { after_rule.as_str_unchecked() };
    let mut input = Parser::new(&condition);

    // NOTE(emilio): The supports API is not associated to any stylesheet,
    // so the fact that there is no namespace map here is fine.
    let mut context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    let (_layer, supports) = ImportRule::parse_layer_and_supports(&mut input, &mut context);

    supports.map_or(true, |s| s.enabled)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_NoteExplicitHints(
    element: &RawGeckoElement,
    restyle_hint: RestyleHint,
    change_hint: nsChangeHint,
) {
    unsafe { GeckoElement(element).note_explicit_hints(restyle_hint, change_hint) };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_TakeChangeHint(element: &RawGeckoElement, was_restyled: &mut bool) -> u32 {
    let element = GeckoElement(element);

    let damage = match element.mutate_data() {
        Some(mut data) => {
            *was_restyled = data.is_restyle();

            let damage = data.damage;
            data.clear_restyle_state();
            damage
        },
        None => {
            warn!("Trying to get change hint from unstyled element");
            *was_restyled = false;
            GeckoRestyleDamage::empty()
        },
    };

    debug!("Servo_TakeChangeHint: {:?}, damage={:?}", element, damage);
    // We'd like to return `nsChangeHint` here, but bindgen bitfield enums don't
    // work as return values with the Linux 32-bit ABI at the moment because
    // they wrap the value in a struct, so for now just unwrap it.
    damage.as_change_hint().0
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveStyle(element: &RawGeckoElement) -> Strong<ComputedValues> {
    let element = GeckoElement(element);
    debug!("Servo_ResolveStyle: {:?}", element);
    let data = element
        .borrow_data()
        .expect("Resolving style on unstyled element");

    debug_assert!(
        element.has_current_styles(&*data),
        "Resolving style on {:?} without current styles: {:?}",
        element,
        data
    );
    data.styles.primary().clone().into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveStyleLazily(
    element: &RawGeckoElement,
    pseudo_type: PseudoStyleType,
    functional_pseudo_parameter: *mut nsAtom,
    rule_inclusion: StyleRuleInclusion,
    snapshots: *const ServoElementSnapshotTable,
    cache_generation: u64,
    can_use_cache: bool,
    raw_data: &PerDocumentStyleData,
) -> Strong<ComputedValues> {
    debug_assert!(!snapshots.is_null());
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let element = GeckoElement(element);
    let mut data = raw_data.borrow_mut();
    let data = &mut *data;
    let rule_inclusion = RuleInclusion::from(rule_inclusion);
    let pseudo_element = PseudoElement::from_pseudo_type(
        pseudo_type,
        get_functional_pseudo_parameter_atom(functional_pseudo_parameter),
    );

    let matching_fn = |pseudo_selector: &PseudoElement| match pseudo_element {
        Some(ref p) => p.matches(pseudo_selector, &element),
        _ => false,
    };

    if cache_generation != data.undisplayed_style_cache_generation {
        data.undisplayed_style_cache.clear();
        data.undisplayed_style_cache_generation = cache_generation;
    }

    let stylist = &data.stylist;
    let finish = |styles: &ElementStyles, is_probe: bool| -> Option<Arc<ComputedValues>> {
        match pseudo_element {
            Some(ref pseudo) => {
                get_pseudo_style(
                    &guard,
                    element,
                    pseudo,
                    rule_inclusion,
                    styles,
                    /* inherited_styles = */ None,
                    &stylist,
                    is_probe,
                    if pseudo.is_highlight() || pseudo.is_named_view_transition() {
                        Some(&matching_fn)
                    } else {
                        None
                    },
                )
            },
            None => Some(styles.primary().clone()),
        }
    };

    let is_before_or_after = pseudo_element
        .as_ref()
        .map_or(false, |p| p.is_before_or_after());

    // In the common case we already have the style. Check that before setting
    // up all the computation machinery.
    //
    // Also, only probe in the ::before or ::after case, since their styles may
    // not be in the `ElementData`, given they may exist but not be applicable
    // to generate an actual pseudo-element (like, having a `content: none`).
    if rule_inclusion == RuleInclusion::All {
        let styles = element.borrow_data().and_then(|d| {
            if d.has_styles() {
                finish(&d.styles, is_before_or_after)
            } else {
                None
            }
        });
        if let Some(result) = styles {
            return result.into();
        }
        if pseudo_element.is_none() && can_use_cache {
            if let Some(style) = data.undisplayed_style_cache.get(&element.opaque()) {
                return style.clone().into();
            }
        }
    }

    // We don't have the style ready. Go ahead and compute it as necessary.
    let shared = create_shared_context(
        &global_style_data,
        &guard,
        &stylist,
        TraversalFlags::empty(),
        unsafe { &*snapshots },
    );
    let mut tlc = ThreadLocalStyleContext::new();
    let mut context = StyleContext {
        shared: &shared,
        thread_local: &mut tlc,
    };

    let styles = resolve_style(
        &mut context,
        element,
        rule_inclusion,
        pseudo_element.as_ref(),
        if can_use_cache {
            Some(&mut data.undisplayed_style_cache)
        } else {
            None
        },
    );

    finish(&styles, /* is_probe = */ false)
        .expect("We're not probing, so we should always get a style back")
        .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ReparentStyle(
    base_style: &ComputedValues,
    parent_style: &ComputedValues,
    layout_parent_style: &ComputedValues,
    element: Option<&RawGeckoElement>,
    raw_data: &PerDocumentStyleData,
) -> Strong<ComputedValues> {
    use style::properties::CascadeReparenting;

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let doc_data = raw_data.borrow();
    let inputs = CascadeInputs::new_from_style(base_style);
    let element = element.map(GeckoElement);
    // We need the pseudo-type to reparent stuff like anonymous boxes, but we don't store pseudo
    // identifiers in the style itself, so if there's no pseudo try the element as well.
    let pseudo = base_style
        .pseudo()
        .or_else(|| element.and_then(|e| e.implemented_pseudo_element()));

    doc_data
        .stylist
        .cascade_style_and_visited(
            element,
            pseudo.as_ref(),
            &inputs,
            &StylesheetGuards::same(&guard),
            Some(parent_style),
            Some(layout_parent_style),
            CascadeReparenting::FirstLine { base_style },
            /* try_tactic = */ &Default::default(),
            /* rule_cache = */ None,
            &mut RuleCacheConditions::default(),
            &mut TreeCountingCaches::default(),
        )
        .into()
}

#[cfg(feature = "gecko_debug")]
fn simulate_compute_values_failure(property: &PropertyValuePair) -> bool {
    let p = &property.mProperty;
    let id = get_property_id_from_csspropertyid!(p, false);
    id.as_shorthand().is_ok() && property.mSimulateComputeValuesFailure
}

#[cfg(not(feature = "gecko_debug"))]
fn simulate_compute_values_failure(_: &PropertyValuePair) -> bool {
    false
}

fn create_context_for_animation<'a>(
    per_doc_data: &'a PerDocumentStyleDataImpl,
    style: &'a ComputedValues,
    parent_style: Option<&'a ComputedValues>,
    for_smil_animation: bool,
    rule_cache_conditions: &'a mut RuleCacheConditions,
    container_size_query: ContainerSizeQuery<'a>,
    element_context: &'a dyn ElementContext,
    tree_counting_caches: &'a mut TreeCountingCaches,
) -> Context<'a> {
    Context::new_for_animation(
        StyleBuilder::for_derived_style(
            per_doc_data.stylist.device(),
            Some(&per_doc_data.stylist),
            style,
            parent_style,
        ),
        for_smil_animation,
        per_doc_data.stylist.quirks_mode(),
        rule_cache_conditions,
        container_size_query,
        element_context,
        tree_counting_caches,
    )
}

struct PropertyAndIndex {
    property: PropertyId,
    index: usize,
}

struct PrioritizedPropertyIter<'a> {
    properties: &'a [PropertyValuePair],
    sorted_property_indices: Box<[PropertyAndIndex]>,
    curr: usize,
}

impl<'a> PrioritizedPropertyIter<'a> {
    fn new(properties: &'a [PropertyValuePair]) -> Self {
        use style::values::animated::compare_property_priority;

        // If we fail to convert a NonCustomCSSPropertyId into a PropertyId we
        // shouldn't fail outright but instead by treating that property as the
        // 'all' property we make it sort last.
        let mut sorted_property_indices: Box<[PropertyAndIndex]> = properties
            .iter()
            .enumerate()
            .map(|(index, pair)| {
                let property = PropertyId::from_gecko_css_property_id(&pair.mProperty)
                    .unwrap_or(PropertyId::NonCustom(ShorthandId::All.into()));
                PropertyAndIndex { property, index }
            })
            .collect();
        sorted_property_indices.sort_by(|a, b| compare_property_priority(&a.property, &b.property));

        PrioritizedPropertyIter {
            properties,
            sorted_property_indices,
            curr: 0,
        }
    }

    fn reset(&mut self) {
        self.curr = 0;
    }
}

impl<'a> Iterator for PrioritizedPropertyIter<'a> {
    type Item = &'a PropertyValuePair;

    fn next(&mut self) -> Option<&'a PropertyValuePair> {
        if self.curr >= self.sorted_property_indices.len() {
            return None;
        }
        self.curr += 1;
        Some(&self.properties[self.sorted_property_indices[self.curr - 1].index])
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetComputedKeyframeValues(
    keyframes: &nsTArray<structs::Keyframe>,
    element: &RawGeckoElement,
    pseudo_type: PseudoStyleType,
    style: &ComputedValues,
    raw_data: &PerDocumentStyleData,
    computed_keyframes: &mut nsTArray<structs::ComputedKeyframeValues>,
) {
    use style::applicable_declarations::CascadePriority;
    use style::properties::{KeyframeCustomPropertiesBuilder, PropertyDeclaration};
    let data = raw_data.borrow();
    let element = GeckoElement(element);
    let pseudo = PseudoElement::from_pseudo_type(pseudo_type, None);
    let parent_element = if pseudo.is_none() {
        element.inheritance_parent()
    } else {
        Some(element)
    };
    let parent_data = parent_element.as_ref().and_then(|e| e.borrow_data());
    let parent_style = parent_data
        .as_ref()
        .map(|d| d.styles.primary())
        .map(|x| &**x);

    let container_size_query =
        ContainerSizeQuery::for_element(element, parent_style, pseudo.is_some());
    let mut conditions = Default::default();
    let mut tree_counting_caches = TreeCountingCaches::default();
    let mut context = create_context_for_animation(
        &data,
        &style,
        parent_style,
        /* for_smil_animation = */ false,
        &mut conditions,
        container_size_query,
        &element,
        &mut tree_counting_caches,
    );

    let restriction = pseudo.map_or(PropertyFlags::empty(), |p| p.property_restriction());

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let default_values = data.default_computed_values();
    let mut attribute_tracker = AttributeTracker::new(&element);

    for (index, keyframe) in keyframes.iter().enumerate() {
        let ref mut animation_values = computed_keyframes[index];

        let mut seen = PropertyDeclarationIdSet::default();
        let mut iter = PrioritizedPropertyIter::new(&keyframe.mPropertyValues);

        // FIXME (bug 1883255): This is pretty much a hack. Instead, the AnimatedValue should be
        // better integrated in the cascade.
        {
            let mut builder = KeyframeCustomPropertiesBuilder::new(
                &data.stylist,
                &mut context,
                style.custom_properties().clone(),
            );
            let priority = CascadePriority::same_tree_author_normal_at_root_layer();
            for property in &mut iter {
                let is_custom = match PropertyId::from_gecko_css_property_id(&property.mProperty) {
                    Some(PropertyId::Custom(..)) => true,
                    _ => false,
                };
                if !is_custom {
                    break; // Custom props are guaranteed to sort earlier.
                }
                if property.mServoDeclarationBlock.mRawPtr.is_null() {
                    continue;
                }
                let declarations = unsafe { &*property.mServoDeclarationBlock.mRawPtr };
                let guard = declarations.read_with(&guard);
                for decl in guard.normal_declaration_iter() {
                    if let PropertyDeclaration::Custom(ref declaration) = *decl {
                        builder.cascade(&mut context, declaration, priority);
                    }
                }
            }
            iter.reset();
            builder.build(&mut context, &mut attribute_tracker);
        };

        let mut property_index = 0;
        for property in iter {
            if simulate_compute_values_failure(property) {
                continue;
            }

            let mut maybe_append_animation_value =
                |property: PropertyDeclarationId, value: Option<AnimationValue>| {
                    debug_assert!(!property.is_logical());
                    debug_assert!(property.is_animatable());

                    if property == PropertyDeclarationId::Longhand(LonghandId::Display)
                        && !static_prefs::pref!("layout.css.display-animations.enabled")
                    {
                        return;
                    }

                    // Skip restricted properties
                    if !restriction.is_empty() && !property.flags().contains(restriction) {
                        return;
                    }

                    if seen.contains(property) {
                        return;
                    }
                    seen.insert(property);

                    animation_values.push(structs::PropertyStyleAnimationValuePair {
                        mProperty: property.to_gecko_css_property_id(),
                        mValue: structs::AnimationValue {
                            mServo: value.map_or(structs::RefPtr::null(), |v| {
                                structs::RefPtr::from_arc(Arc::new(v))
                            }),
                        },
                    });
                    property_index += 1;
                };

            if property.mServoDeclarationBlock.mRawPtr.is_null() {
                if let Some(prop) =
                    OwnedPropertyDeclarationId::from_gecko_css_property_id(&property.mProperty)
                {
                    maybe_append_animation_value(prop.as_borrowed(), None);
                }
                continue;
            }

            let declarations = unsafe { &*property.mServoDeclarationBlock.mRawPtr };
            let guard = declarations.read_with(&guard);
            let iter = guard.to_animation_value_iter(&mut context, style, &default_values);

            for value in iter {
                maybe_append_animation_value(value.id(), Some(value.clone()));
            }
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetAnimationValues(
    declarations: &LockedDeclarationBlock,
    element: &RawGeckoElement,
    style: &ComputedValues,
    raw_data: &PerDocumentStyleData,
    animation_values: &mut nsTArray<structs::RefPtr<AnimationValue>>,
) {
    let data = raw_data.borrow();
    let element = GeckoElement(element);
    let parent_element = element.inheritance_parent();
    let parent_data = parent_element.as_ref().and_then(|e| e.borrow_data());
    let parent_style = parent_data
        .as_ref()
        .map(|d| d.styles.primary())
        .map(|x| &**x);

    let container_size_query =
        ContainerSizeQuery::for_element(element, None, /* is_pseudo = */ false);
    let mut conditions = Default::default();
    let mut tree_counting_caches = TreeCountingCaches::default();
    let mut context = create_context_for_animation(
        &data,
        &style,
        parent_style,
        /* for_smil_animation = */ true,
        &mut conditions,
        container_size_query,
        &element,
        &mut tree_counting_caches,
    );

    let default_values = data.default_computed_values();
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();

    let guard = declarations.read_with(&guard);
    let iter = guard.to_animation_value_iter(&mut context, style, &default_values);
    animation_values.extend(iter.map(|v| structs::RefPtr::from_arc(Arc::new(v))));
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_GetPropertyId(
    value: &AnimationValue,
    property_id: &mut structs::CSSPropertyId,
) {
    *property_id = value.id().to_gecko_css_property_id();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AnimationValue_Compute(
    element: &RawGeckoElement,
    declarations: &LockedDeclarationBlock,
    style: &ComputedValues,
    raw_data: &PerDocumentStyleData,
) -> Strong<AnimationValue> {
    let data = raw_data.borrow();

    let element = GeckoElement(element);
    let parent_element = element.inheritance_parent();
    let parent_data = parent_element.as_ref().and_then(|e| e.borrow_data());
    let parent_style = parent_data
        .as_ref()
        .map(|d| d.styles.primary())
        .map(|x| &**x);

    let container_size_query =
        ContainerSizeQuery::for_element(element, None, /* is_pseudo = */ false);
    let mut conditions = Default::default();
    let mut tree_counting_caches = TreeCountingCaches::default();
    let mut context = create_context_for_animation(
        &data,
        style,
        parent_style,
        /* for_smil_animation = */ false,
        &mut conditions,
        container_size_query,
        &element,
        &mut tree_counting_caches,
    );

    let default_values = data.default_computed_values();
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    // We only compute the first element in declarations.
    match declarations
        .read_with(&guard)
        .declaration_importance_iter()
        .next()
    {
        Some((decl, imp)) if imp == Importance::Normal => {
            let animation = AnimationValue::from_declaration(
                decl,
                &mut context,
                style,
                default_values,
                &mut AttributeTracker::new(&element),
            );
            animation.map_or(Strong::null(), |value| Arc::new(value).into())
        },
        _ => Strong::null(),
    }
}

// Parses `value` as an `animation-range-start`/`animation-range-end` value.
//
// Used to apply the `rangeStart`/`rangeEnd` members of
// `KeyframeAnimationOptions`. Returns false if the value doesn't parse or
// needs element context (an error per the spec).
#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseAnimationRangeStart(
    value: &nsACString,
    output: &mut computed::AnimationRangeStart,
) -> bool {
    let Ok(specified) = parse_for!(value, specified::AnimationRangeStart::parse) else {
        return false;
    };
    let Some(lp) = specified.0.lp.compute_without_context() else {
        return false;
    };
    output.0 =
        style::values::generics::animation::GenericAnimationRangeValue::new(specified.0.name, lp);
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseAnimationRangeEnd(
    value: &nsACString,
    output: &mut computed::AnimationRangeEnd,
) -> bool {
    let Ok(specified) = parse_for!(value, specified::AnimationRangeEnd::parse) else {
        return false;
    };
    let Some(lp) = specified.0.lp.compute_without_context() else {
        return false;
    };
    output.0 =
        style::values::generics::animation::GenericAnimationRangeValue::new(specified.0.name, lp);
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AssertTreeIsClean(root: &RawGeckoElement) {
    if !cfg!(feature = "gecko_debug") {
        panic!("Calling Servo_AssertTreeIsClean in release build");
    }

    let root = GeckoElement(root);
    debug!("Servo_AssertTreeIsClean: ");
    debug!("{:?}", ShowSubtreeData(root.as_node()));

    fn assert_subtree_is_clean<'le>(el: GeckoElement<'le>) {
        debug_assert!(!el.has_dirty_descendants(), "{:?} has still dirty bit", el);
        for child in el.traversal_children() {
            if let Some(child) = child.as_element() {
                assert_subtree_is_clean(child);
            }
        }
    }

    assert_subtree_is_clean(root);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_IsWorkerThread() -> bool {
    thread_state::get().is_worker()
}

fn property_value_pair_for(id: &PropertyDeclarationId) -> structs::PropertyValuePair {
    structs::PropertyValuePair {
        mProperty: id.to_gecko_css_property_id(),
        mServoDeclarationBlock: structs::RefPtr::null(),
        #[cfg(feature = "gecko_debug")]
        mSimulateComputeValuesFailure: false,
    }
}

fn remove_duplicated_property_value_entry(
    keyframes: &mut nsTArray<structs::Keyframe>,
    grouped_keyframes_indexes: HashSet<usize>,
) {
    for idx in grouped_keyframes_indexes.into_iter() {
        debug_assert!(idx < keyframes.len());
        let k = &mut keyframes[idx];
        let mut set = HashSet::new();
        let mut values = nsTArray::new();
        // The property values are in the reverse order, so the first one overrides the later ones,
        // e.g.
        // cover 50% { opacity: 0.5 }
        // cover 50% { opacity: 1 }
        //
        // The merged keyframe should be "cover 50% { opacity: 1 }".
        for pair in k.mPropertyValues.drain(..) {
            let property =
                match OwnedPropertyDeclarationId::from_gecko_css_property_id(&pair.mProperty) {
                    Some(property) => property,
                    None => continue,
                };
            if !set.contains(&property) {
                set.insert(property);
                values.push(pair);
            }
        }
        k.mPropertyValues = values;
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_GetKeyframesForName(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    style: &ComputedValues,
    name: *mut nsAtom,
    inherited_timing_function: &ComputedTimingFunction,
    keyframes: &mut nsTArray<structs::Keyframe>,
) -> bool {
    use style::gecko_bindings::structs::CompositeOperationOrAuto;
    use style::properties::PropertyDeclaration;
    use style::stylesheets::keyframes_rule::KeyframesStep;
    use style::values::computed::AnimationComposition;

    debug_assert!(keyframes.len() == 0, "keyframes should be initially empty");

    let element = GeckoElement(element);
    let data = raw_data.borrow();
    let name = unsafe { Atom::from_raw(name) };

    let animation = match data.stylist.lookup_keyframes(&name, element) {
        Some(animation) => animation,
        None => return false,
    };

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();

    let mut properties_set_at_current_offset = PropertyDeclarationIdSet::default();
    let mut current_offset = -1.;

    let writing_mode = style.writing_mode;

    let get_timing_func_and_composition =
        |step: &KeyframesStep| -> (ComputedTimingFunction, CompositeOperationOrAuto) {
            // Override timing_function if the keyframe has an animation-timing-function.
            let timing_function = match step.get_animation_timing_function(&guard) {
                Some(val) => val.to_computed_value_without_context(),
                None => (*inherited_timing_function).clone(),
            };
            // Override composite operation if the keyframe has an animation-composition.
            // Otherwise, we use auto.
            let composition = step.get_animation_composition(&guard).map_or(
                CompositeOperationOrAuto::Auto,
                |c| match c {
                    AnimationComposition::Replace => CompositeOperationOrAuto::Replace,
                    AnimationComposition::Add => CompositeOperationOrAuto::Add,
                    AnimationComposition::Accumulate => CompositeOperationOrAuto::Accumulate,
                },
            );
            (timing_function, composition)
        };
    let is_not_animatable = |id: &PropertyDeclarationId| {
        // Skip non-animatable properties.
        !id.is_animatable()
            || (id == &PropertyDeclarationId::Longhand(LonghandId::Display)
                && !static_prefs::pref!("layout.css.display-animations.enabled"))
    };
    let make_declaration_pair = |declaration: &PropertyDeclaration| {
        let id = declaration.id().to_physical(writing_mode);
        let mut pair = property_value_pair_for(&id);
        pair.mServoDeclarationBlock
            .set_arc(Arc::new(global_style_data.shared_lock.wrap(
                PropertyDeclarationBlock::with_one(
                    declaration.to_physical(writing_mode),
                    Importance::Normal,
                ),
            )));
        pair
    };

    // Iterate over the keyframe rules backwards so we can drop overridden properties (since
    // declarations in later rules override those in earlier ones). We reverse the keyframes array
    // at the end.
    for step in animation.steps.iter().rev() {
        debug_assert!(step.start_offset.range_name.is_none());
        if step.start_offset.percentage.0 != current_offset {
            properties_set_at_current_offset.clear();
            current_offset = step.start_offset.percentage.0;
        }
        let (timing_function, composition) = get_timing_func_and_composition(step);
        // Look for an existing keyframe with the same offset, timing function, and composition, or
        // else add a new keyframe at the end of the keyframe array.
        let keyframe = unsafe {
            &mut *bindings::Gecko_GetOrCreateKeyframeForPercentageOffset(
                keyframes,
                step.start_offset.percentage.0 as f32,
                &timing_function,
                composition,
            )
        };

        match step.value {
            KeyframesStepValue::ComputedValues => unreachable!("No implicit keyframes"),
            KeyframesStepValue::Declarations { ref block } => {
                let guard = block.read_with(&guard);

                // Filter out non-animatable properties and properties with
                // !important.
                //
                // Also, iterate in reverse to respect the source order in case
                // there are logical and physical longhands in the same block.
                for declaration in guard.normal_declaration_iter().rev() {
                    let id = declaration.id().to_physical(writing_mode);
                    if is_not_animatable(&id) {
                        continue;
                    }

                    if properties_set_at_current_offset.contains(id) {
                        continue;
                    }

                    keyframe
                        .mPropertyValues
                        .push(make_declaration_pair(declaration));

                    properties_set_at_current_offset.insert(id);
                }
            },
        }
    }

    // The loop above appended the keyframes while walking the steps in reverse, so put them back
    // into ascending offset order.
    keyframes.reverse();

    // After appending the missing initial and final keyframes, we start to append the Keyframes
    // with timeline range names. We create the Keyframes in a temporary array because we need to
    // reverse it later.
    let mut keyframes_with_range_names = nsTArray::new();
    // The indexes of keyframes_with_range_names that correspond to the grouped keyframes.
    // e.g. If there are 4 keyframes:
    //   [0] cover 10% {width: 10px; height: 10px;}
    //   [1] cover 10% {width: 20px;}
    //   [2] cover 20% {...}
    //   [3] cover 10% {width: 30px;}
    //
    // [0] will store all declared properties of [1] and [3], to be de-duplicated later.
    // For example, before de-duplication, the generated grouped keyframes may look like:
    //   [0] cover 10% {width: 10px; height: 10px; width: 20px; width: 30px; }
    //   [1] cover 20% {...}
    // The hashset contains {[0]}.
    //
    // After the de-duplication, the generated grouped keyframes will look like:
    // [0] cover 10% {height: 10px; width: 30px; }
    // [1] cover 20% {...}
    // Only the last property value of `width` is kept.
    let mut grouped_keyframes_indexes = HashSet::new();
    for step in animation.steps_with_range_name.iter().rev() {
        debug_assert!(!step.start_offset.range_name.is_none());
        let (timing_function, composition) = get_timing_func_and_composition(step);
        let mut matched_idx = 0;
        let keyframe = unsafe {
            &mut *bindings::Gecko_GetOrCreateKeyframeForTimelineRangeOffset(
                &mut keyframes_with_range_names,
                step.start_offset.range_name,
                step.start_offset.percentage.0 as f32,
                &timing_function,
                composition,
                &mut matched_idx,
            )
        };
        // Check if we may have to de-duplicate this keyframe's mPropertyValues.
        if matched_idx != keyframes_with_range_names.len() {
            grouped_keyframes_indexes.insert(matched_idx);
        }

        match step.value {
            KeyframesStepValue::ComputedValues => unreachable!("No implicit keyframes"),
            KeyframesStepValue::Declarations { ref block } => {
                let guard = block.read_with(&guard);
                // Filter out non-animatable properties and properties with
                // !important.
                //
                // Also, iterate in reverse to respect the source order in case
                // there are logical and physical longhands in the same block.
                for declaration in guard.normal_declaration_iter().rev() {
                    let id = declaration.id().to_physical(writing_mode);
                    if is_not_animatable(&id) {
                        continue;
                    }
                    keyframe
                        .mPropertyValues
                        .push(make_declaration_pair(declaration));
                }
            },
        }
    }

    remove_duplicated_property_value_entry(
        &mut keyframes_with_range_names,
        grouped_keyframes_indexes,
    );
    // Reverse the keyframes order because we reversed them in the loop above.
    keyframes.extend(&mut keyframes_with_range_names.drain(..).rev());
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_GetFontFaceRules(
    raw_data: &PerDocumentStyleData,
    rules: &mut nsTArray<structs::nsFontFaceRuleContainer>,
) {
    let data = raw_data.borrow();
    debug_assert_eq!(rules.len(), 0);

    // Reversed iterator because Gecko expects rules to appear sorted
    // UserAgent first, Author last.
    let font_face_iter = data
        .stylist
        .iter_extra_data_origins_rev()
        .flat_map(|(d, o)| d.font_faces.iter().zip(iter::repeat(o)));

    rules.extend(font_face_iter.map(|(&(ref rule, _layer_id), origin)| {
        structs::nsFontFaceRuleContainer {
            mRule: structs::RefPtr::from_arc(rule.clone()),
            mOrigin: origin,
        }
    }))
}

// XXX Ideally this should return a Option<&LockedCounterStyleRule>,
// but we cannot, because the value from AtomicRefCell::borrow() can only
// live in this function, and thus anything derived from it cannot get the
// same lifetime as raw_data in parameter. See bug 1451543.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleSet_GetCounterStyleRule(
    raw_data: &PerDocumentStyleData,
    name: *mut nsAtom,
) -> *const LockedCounterStyleRule {
    let data = raw_data.borrow();
    unsafe {
        Atom::with(name, |name| {
            data.stylist
                .iter_extra_data_origins()
                .find_map(|(d, _)| d.counter_styles.get(name))
                .map_or(ptr::null(), |rule| &**rule as *const _)
        })
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_GetLastViewTransitionRule(
    raw_data: &PerDocumentStyleData,
) -> Strong<ViewTransitionRule> {
    let data = raw_data.borrow();
    data.stylist.last_view_transition_rule().cloned().into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_BuildFontFeatureValueSet(
    raw_data: &PerDocumentStyleData,
) -> *mut gfxFontFeatureValueSet {
    let data = raw_data.borrow();

    let has_rule = data
        .stylist
        .iter_extra_data_origins()
        .any(|(d, _)| !d.font_feature_values.is_empty());

    if !has_rule {
        return ptr::null_mut();
    }

    let font_feature_values_iter = data
        .stylist
        .iter_extra_data_origins_rev()
        .flat_map(|(d, _)| d.font_feature_values.iter());

    let set = unsafe { Gecko_ConstructFontFeatureValueSet() };
    for &(ref rule, _) in font_feature_values_iter {
        rule.set_at_rules(set);
    }
    set
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_BuildFontPaletteValueSet(
    raw_data: &PerDocumentStyleData,
) -> *mut FontPaletteValueSet {
    let data = raw_data.borrow();

    let has_rule = data
        .stylist
        .iter_extra_data_origins()
        .any(|(d, _)| !d.font_palette_values.is_empty());

    if !has_rule {
        return ptr::null_mut();
    }

    let font_palette_values_iter = data
        .stylist
        .iter_extra_data_origins_rev()
        .flat_map(|(d, _)| d.font_palette_values.iter());

    let set = unsafe { Gecko_ConstructFontPaletteValueSet() };
    for &(ref rule, _) in font_palette_values_iter {
        rule.to_gecko_palette_value_set(set);
    }
    set
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_ResolveForDeclarations(
    raw_data: &PerDocumentStyleData,
    parent_style_context: Option<&ComputedValues>,
    declarations: &LockedDeclarationBlock,
) -> Strong<ComputedValues> {
    let doc_data = raw_data.borrow();
    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let guards = StylesheetGuards::same(&guard);

    let parent_style = match parent_style_context {
        Some(parent) => &*parent,
        None => doc_data.default_computed_values(),
    };

    doc_data
        .stylist
        .compute_for_declarations::<GeckoElement>(&guards, parent_style, unsafe {
            Arc::from_raw_addrefed(declarations)
        })
        .into()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_AddSizeOfExcludingThis(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    sizes: *mut ServoStyleSetSizes,
    raw_data: &PerDocumentStyleData,
) {
    let data = raw_data.borrow_mut();
    let mut ops = MallocSizeOfOps::new(
        malloc_size_of.unwrap(),
        Some(malloc_enclosing_size_of.unwrap()),
        None,
    );
    let sizes = unsafe { sizes.as_mut() }.unwrap();
    data.add_size_of(&mut ops, sizes);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_UACache_AddSizeOf(
    malloc_size_of: GeckoMallocSizeOf,
    malloc_enclosing_size_of: GeckoMallocSizeOf,
    sizes: *mut ServoStyleSetSizes,
) {
    let mut ops = MallocSizeOfOps::new(
        malloc_size_of.unwrap(),
        Some(malloc_enclosing_size_of.unwrap()),
        None,
    );
    let sizes = unsafe { sizes.as_mut() }.unwrap();
    add_size_of_ua_cache(&mut ops, sizes);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MightHaveAttributeDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    local_name: *mut nsAtom,
) -> bool {
    let data = unsafe { borrow_assert_main_thread(raw_data) };
    let element = GeckoElement(element);

    unsafe {
        AtomIdent::with(local_name, |atom| {
            data.stylist.any_applicable_rule_data(element, |data| {
                data.might_have_attribute_dependency(atom)
            })
        })
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MightHaveAttributeDependencyInContainer(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    local_name: *mut nsAtom,
) -> ContainerAttributeDependencyKind {
    let data = unsafe { borrow_assert_main_thread(raw_data) };
    let element = GeckoElement(element);
    unsafe {
        AtomIdent::with(local_name, |local_name| {
            ContainerAttributeDependencyKind::element_container_dependency_kind(
                element,
                local_name,
                &data.stylist,
            )
        })
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MightHaveNthOfIDDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    old_id: *mut nsAtom,
    new_id: *mut nsAtom,
) -> bool {
    let data = raw_data.borrow();
    let element = GeckoElement(element);

    data.stylist.any_applicable_rule_data(element, |data| {
        [old_id, new_id]
            .iter()
            .filter(|id| !id.is_null())
            .any(|id| unsafe {
                AtomIdent::with(*id, |atom| data.might_have_nth_of_id_dependency(atom))
            })
            || data.might_have_nth_of_attribute_dependency(&AtomIdent(atom!("id")))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MightHaveNthOfClassDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    snapshots: &ServoElementSnapshotTable,
) -> bool {
    let data = raw_data.borrow();
    let element = GeckoElement(element);

    data.stylist.any_applicable_rule_data(element, |data| {
        classes_changed(&element, snapshots)
            .iter()
            .any(|atom| data.might_have_nth_of_class_dependency(atom))
            || data.might_have_nth_of_attribute_dependency(&AtomIdent(atom!("class")))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MightHaveNthOfAttributeDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    local_name: *mut nsAtom,
) -> bool {
    let data = raw_data.borrow();
    let element = GeckoElement(element);

    unsafe {
        AtomIdent::with(local_name, |atom| {
            data.stylist.any_applicable_rule_data(element, |data| {
                data.might_have_nth_of_attribute_dependency(atom)
            })
        })
    }
}

fn on_siblings_invalidated(element: GeckoElement) {
    let parent = element
        .as_node()
        .parent_element_or_host()
        .expect("How could we invalidate siblings without a common parent?");
    if element.has_data() {
        propagate_dirty_bit_up_to(parent, element);
    } else {
        unsafe { parent.set_dirty_descendants() };
    }
    unsafe { bindings::Gecko_NoteDirtySubtreeForInvalidation(parent.0) };
}

fn restyle_for_nth_of(element: GeckoElement, flags: ElementSelectorFlags) {
    debug_assert!(
        !flags.is_empty(),
        "Calling restyle for nth but no relevant flag is set."
    );
    fn invalidate_siblings_of(
        element: GeckoElement,
        get_sibling: fn(GeckoElement) -> Option<GeckoElement>,
    ) {
        let mut sibling = get_sibling(element);
        while let Some(sib) = sibling {
            if let Some(mut data) = sib.mutate_data() {
                data.hint.insert(RestyleHint::restyle_subtree());
            }
            invalidated_sibling_subtree(sib, element, false);
            sibling = get_sibling(sib);
        }
    }

    if flags.intersects(ElementSelectorFlags::HAS_SLOW_SELECTOR) {
        invalidate_siblings_of(element, |e| e.prev_sibling_element());
    }
    if flags.intersects(ElementSelectorFlags::HAS_SLOW_SELECTOR_LATER_SIBLINGS) {
        invalidate_siblings_of(element, |e| e.next_sibling_element());
    }
    on_siblings_invalidated(element);
}

fn process_invalidation_result(element: GeckoElement, result: &InvalidationResult) {
    if result.has_invalidated_siblings_or_sibling_descendants() {
        // FIXME: Doesn't this need the same treatment as the state and attrs invalidation?
        // But also doesn't the dirty bit propagation part of this get done by the processor?
        on_siblings_invalidated(element);
    } else if result.has_invalidated_descendants() {
        unsafe { bindings::Gecko_NoteDirtySubtreeForInvalidation(element.0) };
    } else if result.has_invalidated_self() {
        unsafe { bindings::Gecko_NoteDirtyElement(element.0) };
    }
}

fn process_relative_selector_invalidation_result(
    element: GeckoElement,
    result: &InvalidationResult,
) {
    process_invalidation_result(element, result);

    if result.has_invalidated_siblings_or_sibling_descendants()
        || result.has_invalidated_descendants()
        || !result.has_invalidated_self()
    {
        return;
    }
    let flags = element
        .parent_element()
        .map_or(ElementSelectorFlags::empty(), |e| e.slow_selector_flags());
    // We invalidated up to the anchor, and it has a flag for nth-of invalidation.
    if !flags.is_empty() {
        restyle_for_nth_of(element, flags);
    }
}

fn add_relative_selector_attribute_dependency<'a, 'b>(
    element: &GeckoElement<'a>,
    scope: &Option<OpaqueElement>,
    invalidation_map: &'a InvalidationMap,
    attribute: &AtomIdent,
    collector: &mut RelativeSelectorDependencyCollector<'a, 'b, GeckoElement<'a>>,
) {
    match invalidation_map
        .other_attribute_affecting_selectors
        .get(attribute)
    {
        Some(v) => {
            for dependency in v {
                collector.add_dependency(dependency, *element, *scope);
            }
        },
        None => (),
    };
}

fn inherit_relative_selector_search_direction(
    parent: Option<GeckoElement>,
    prev_sibling: Option<GeckoElement>,
) -> ElementSelectorFlags {
    let mut inherited = ElementSelectorFlags::empty();
    if let Some(parent) = parent {
        inherited |= parent
            .relative_selector_search_direction()
            .intersection(ElementSelectorFlags::RELATIVE_SELECTOR_SEARCH_DIRECTION_ANCESTOR);
    }
    if let Some(sibling) = prev_sibling {
        // Inherit both, for e.g. a sibling with `:has(~.sibling .descendant)`
        inherited |= sibling.relative_selector_search_direction().intersection(
            ElementSelectorFlags::RELATIVE_SELECTOR_SEARCH_DIRECTION_ANCESTOR_SIBLING,
        );
    }
    inherited
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorIDDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    old_id: *mut nsAtom,
    new_id: *mut nsAtom,
    snapshots: &ServoElementSnapshotTable,
) {
    let data = raw_data.borrow();
    let element = GeckoElement(element);

    let quirks_mode: QuirksMode = data.stylist.quirks_mode();
    let snapshots = Snapshots::new(snapshots);
    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: Some(&snapshots),
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
    };

    invalidator.invalidate_relative_selectors_for_this(
        &data.stylist,
        |element, scope, data, quirks_mode, collector| {
            let invalidation_map = data.relative_selector_invalidation_map();
            relative_selector_dependencies_for_id(
                old_id,
                new_id,
                element,
                scope,
                quirks_mode,
                &invalidation_map,
                collector,
            );
            add_relative_selector_attribute_dependency(
                element,
                &scope,
                invalidation_map,
                &AtomIdent(atom!("id")),
                collector,
            );
        },
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorClassDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    snapshots: &ServoElementSnapshotTable,
) {
    let data = raw_data.borrow();
    let element = GeckoElement(element);
    let quirks_mode: QuirksMode = data.stylist.quirks_mode();
    let snapshot_table = snapshots;
    let snapshots = Snapshots::new(snapshot_table);
    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: Some(&snapshots),
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
    };

    invalidator.invalidate_relative_selectors_for_this(
        &data.stylist,
        |element, scope, data, quirks_mode, mut collector| {
            let invalidation_map = data.relative_selector_invalidation_map();

            relative_selector_dependencies_for_class(
                &classes_changed(element, snapshot_table),
                &element,
                scope,
                quirks_mode,
                invalidation_map,
                collector,
            );
            add_relative_selector_attribute_dependency(
                element,
                &scope,
                invalidation_map,
                &AtomIdent(atom!("class")),
                &mut collector,
            );
        },
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorAttributeDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    local_name: *mut nsAtom,
    snapshots: &ServoElementSnapshotTable,
) {
    let data = raw_data.borrow();
    let element = GeckoElement(element);

    let quirks_mode: QuirksMode = data.stylist.quirks_mode();
    let snapshots = Snapshots::new(snapshots);
    unsafe {
        AtomIdent::with(local_name, |atom| {
            let invalidator = RelativeSelectorInvalidator {
                element,
                quirks_mode,
                snapshots: Some(&snapshots),
                invalidated: process_relative_selector_invalidation_result,
                sibling_traversal_map: SiblingTraversalMap::default(),
            };

            invalidator.invalidate_relative_selectors_for_this(
                &data.stylist,
                |element, scope, data, _quirks_mode, mut collector| {
                    add_relative_selector_attribute_dependency(
                        element,
                        &scope,
                        data.relative_selector_invalidation_map(),
                        atom,
                        &mut collector,
                    );
                },
            );
        })
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorStateDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    state: u64,
    snapshots: &ServoElementSnapshotTable,
) {
    let element = GeckoElement(element);

    let state = match ElementState::from_bits(state) {
        Some(state) => state,
        None => return,
    };
    let data = raw_data.borrow();
    let quirks_mode: QuirksMode = data.stylist.quirks_mode();

    let snapshots = Snapshots::new(snapshots);
    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: Some(&snapshots),
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
    };

    invalidator.invalidate_relative_selectors_for_this(
        &data.stylist,
        |element, scope, data, quirks_mode, collector| {
            let invalidation_map = data.relative_selector_invalidation_map();
            invalidation_map
                .state_affecting_selectors
                .lookup_with_additional(*element, quirks_mode, None, &[], state, |dependency| {
                    if !dependency.state.intersects(state) {
                        return true;
                    }
                    collector.add_dependency(&dependency.dep, *element, scope);
                    true
                });
        },
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorCustomStateDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    state: *mut nsAtom,
    snapshots: &ServoElementSnapshotTable,
) {
    let data = raw_data.borrow();
    let element = GeckoElement(element);

    let quirks_mode: QuirksMode = data.stylist.quirks_mode();
    let snapshots = Snapshots::new(snapshots);
    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: Some(&snapshots),
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
    };

    invalidator.invalidate_relative_selectors_for_this(
        &data.stylist,
        |element, scope, data, _quirks_mode, collector| {
            let invalidation_map = data.relative_selector_invalidation_map();
            relative_selector_dependencies_for_custom_state(
                state,
                *element,
                scope,
                &invalidation_map,
                collector,
            );
        },
    );
}

fn invalidate_relative_selector_prev_sibling_side_effect(
    prev_sibling: GeckoElement,
    quirks_mode: QuirksMode,
    sibling_traversal_map: SiblingTraversalMap<GeckoElement>,
    stylist: &Stylist,
) {
    let invalidator = RelativeSelectorInvalidator {
        element: prev_sibling,
        quirks_mode,
        snapshots: None,
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map,
    };
    invalidator.invalidate_relative_selectors_for_dom_mutation(
        false,
        &stylist,
        ElementSelectorFlags::empty(),
        DomMutationOperation::SideEffectPrevSibling,
    );
}

fn invalidate_relative_selector_next_sibling_side_effect(
    next_sibling: GeckoElement,
    quirks_mode: QuirksMode,
    sibling_traversal_map: SiblingTraversalMap<GeckoElement>,
    stylist: &Stylist,
) {
    let invalidator = RelativeSelectorInvalidator {
        element: next_sibling,
        quirks_mode,
        snapshots: None,
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map,
    };
    invalidator.invalidate_relative_selectors_for_dom_mutation(
        false,
        &stylist,
        ElementSelectorFlags::empty(),
        DomMutationOperation::SideEffectNextSibling,
    );
}

fn invalidate_relative_selector_ts_dependency(
    stylist: &Stylist,
    element: GeckoElement,
    state: TSStateForInvalidation,
) {
    let quirks_mode = stylist.quirks_mode();

    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: None,
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
    };

    invalidator.invalidate_relative_selectors_for_this(
        stylist,
        |element, scope, data, quirks_mode, collector| {
            let invalidation_map_attributes = data.relative_invalidation_map_attributes();
            invalidation_map_attributes
                .ts_state_to_selector
                .lookup_with_additional(
                    *element,
                    quirks_mode,
                    None,
                    &[],
                    ElementState::empty(),
                    |dependency| {
                        if !dependency.state.intersects(state) {
                            return true;
                        }
                        collector.add_dependency(&dependency.dep, *element, scope);
                        true
                    },
                );
        },
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorEmptyDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
) {
    invalidate_relative_selector_ts_dependency(
        &raw_data.borrow().stylist,
        GeckoElement(element),
        TSStateForInvalidation::EMPTY,
    );
}

/// Which edge side should the invalidation run for?
#[repr(u8)]
pub enum RelativeSelectorNthEdgeInvalidateFor {
    First,
    Last,
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorNthEdgeDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    invalidate_for: RelativeSelectorNthEdgeInvalidateFor,
) {
    invalidate_relative_selector_ts_dependency(
        &raw_data.borrow().stylist,
        GeckoElement(element),
        match invalidate_for {
            RelativeSelectorNthEdgeInvalidateFor::First => TSStateForInvalidation::NTH_EDGE_FIRST,
            RelativeSelectorNthEdgeInvalidateFor::Last => TSStateForInvalidation::NTH_EDGE_LAST,
        },
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorNthDependencyFromSibling(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    force: bool,
) {
    let mut element = Some(GeckoElement(element));
    let data = unsafe { borrow_assert_main_thread(raw_data) };

    // Short of doing the actual matching, any of the siblings can match the selector, so we
    // have to try invalidating against all of them.
    while let Some(sibling) = element {
        if force {
            unsafe { sibling.note_explicit_hints(RestyleHint::restyle_subtree(), nsChangeHint(0)) };
        }
        invalidate_relative_selector_ts_dependency(
            &data.stylist,
            sibling,
            TSStateForInvalidation::NTH,
        );
        element = sibling.next_sibling_element();
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorForInsertion(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
) {
    let element = GeckoElement(element);
    let data = raw_data.borrow();
    let quirks_mode: QuirksMode = data.stylist.quirks_mode();

    let inherited = inherit_relative_selector_search_direction(
        element.parent_element(),
        element.prev_sibling_element(),
    );
    // Technically, we're not handling breakouts, where the anchor is a (later-sibling) descendant.
    // e.g. For `.anchor:has(:is(.a .b) .c)`, `.a` may be an ancestor of `.anchor`.
    // For descendant case, we're ok since it's a descendant of an element yet to be styled.
    // For later-sibling descendant, `HAS_SLOW_SELECTOR_LATER_SIBLINGS` is set anyway.
    if inherited.is_empty() {
        return;
    }

    // Ok, we could've been inserted between two sibling elements that were connected
    // through next sibling. This can happen in two ways:
    // * `.a:has(+ .b)`
    // * `:has(.. .a + .b ..)`
    // Note that the previous sibling may be the anchor, and not part of the invalidation chain.
    // Either way, there must be siblings to both sides of the element being inserted
    // to consider it.
    match (
        element.prev_sibling_element(),
        element.next_sibling_element(),
    ) {
        (Some(prev_sibling), Some(next_sibling)) => 'sibling: {
            let prev_sibling_search_direction = prev_sibling.relative_selector_search_direction();
            if prev_sibling_search_direction.is_empty() {
                // Breakouts are handled as above, so just need to handle invalidations
                // of elements that are descendants or later siblings of the anchor.
                break 'sibling;
            }
            // If this element causes a side-effect invalidation, it must bridge the
            // gap in the sibling search path.
            // TODO(dshin): This could move closer to where we do the actual
            // sibling traversal.
            element.apply_selector_flags(
                ElementSelectorFlags::RELATIVE_SELECTOR_SEARCH_DIRECTION_SIBLING,
            );
            invalidate_relative_selector_prev_sibling_side_effect(
                prev_sibling,
                quirks_mode,
                SiblingTraversalMap::new(
                    prev_sibling,
                    prev_sibling.prev_sibling_element(),
                    element.next_sibling_element(),
                ), // Pretend this inserted element isn't here.
                &data.stylist,
            );
            invalidate_relative_selector_next_sibling_side_effect(
                next_sibling,
                quirks_mode,
                SiblingTraversalMap::new(
                    next_sibling,
                    Some(prev_sibling),
                    next_sibling.next_sibling_element(),
                ),
                &data.stylist,
            );
        },
        _ => (),
    };

    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: None,
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
    };

    invalidator.invalidate_relative_selectors_for_dom_mutation(
        true,
        &data.stylist,
        inherited,
        DomMutationOperation::Insert,
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorForAppend(
    raw_data: &PerDocumentStyleData,
    first_node: &RawGeckoNode,
) {
    let first_node = GeckoNode(first_node);
    let inherited = inherit_relative_selector_search_direction(
        first_node.parent_element(),
        first_node.prev_sibling_element(),
    );
    // See comment in `Servo_StyleSet_MaybeInvalidateRelativeSelectorForInsertion`.
    if inherited.is_empty() {
        return;
    }
    let first_element = if let Some(e) = first_node.as_element() {
        e
    } else if let Some(e) = first_node.next_sibling_element() {
        e
    } else {
        return;
    };
    let data = raw_data.borrow();
    let quirks_mode: QuirksMode = data.stylist.quirks_mode();

    let mut element = Some(first_element);
    while let Some(e) = element {
        let invalidator = RelativeSelectorInvalidator {
            element: e,
            quirks_mode,
            snapshots: None,
            sibling_traversal_map: SiblingTraversalMap::default(),
            invalidated: process_relative_selector_invalidation_result,
        };
        invalidator.invalidate_relative_selectors_for_dom_mutation(
            true,
            &data.stylist,
            inherited,
            DomMutationOperation::Append,
        );
        element = e.next_sibling_element();
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_MaybeInvalidateRelativeSelectorForRemoval(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
) {
    let element = GeckoElement(element);

    let search_direction = element.relative_selector_search_direction();
    // This element was in-tree, so we can safely say that if it was not on
    // the relative selector search path, its removal will not invalidate any
    // relative selector. For breakouts, also see comment in
    // `Servo_StyleSet_MaybeInvalidateRelativeSelectorForInsertion`.
    if search_direction.is_empty() {
        return;
    }
    let node = element.as_node();
    let (prev_sibling, next_sibling) = (node.prev_sibling_element(), node.next_sibling_element());

    let inherited =
        inherit_relative_selector_search_direction(element.parent_element(), prev_sibling);
    if inherited.is_empty() {
        return;
    }

    if let Some(sibling) = next_sibling.as_ref() {
        // This element may be the one that fully matched the relative selector. In that case,
        // our next sibling must inherit the information, so that the search can continue.
        sibling.apply_selector_flags(search_direction);
    }

    let data = raw_data.borrow();
    let quirks_mode = data.stylist.quirks_mode();
    // Same comment as insertion applies.
    match (prev_sibling, next_sibling) {
        (Some(prev_sibling), Some(next_sibling)) => {
            // Pretend the element isn't there.
            invalidate_relative_selector_prev_sibling_side_effect(
                prev_sibling,
                quirks_mode,
                SiblingTraversalMap::new(
                    prev_sibling,
                    prev_sibling.prev_sibling_element(),
                    Some(next_sibling),
                ),
                &data.stylist,
            );
            invalidate_relative_selector_next_sibling_side_effect(
                next_sibling,
                quirks_mode,
                SiblingTraversalMap::new(
                    next_sibling,
                    Some(prev_sibling),
                    next_sibling.next_sibling_element(),
                ),
                &data.stylist,
            );
        },
        _ => (),
    };
    let invalidator = RelativeSelectorInvalidator {
        element,
        quirks_mode,
        snapshots: None,
        sibling_traversal_map: SiblingTraversalMap::default(),
        invalidated: process_relative_selector_invalidation_result,
    };
    invalidator.invalidate_relative_selectors_for_dom_mutation(
        true,
        &data.stylist,
        inherited,
        DomMutationOperation::Remove,
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_HasStateDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    state: u64,
) -> bool {
    let element = GeckoElement(element);

    let state = ElementState::from_bits_retain(state);
    let data = raw_data.borrow();

    data.stylist
        .any_applicable_rule_data(element, |data| data.has_state_dependency(state))
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_HasNthOfCustomStateDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    state: *mut nsAtom,
) -> bool {
    let element = GeckoElement(element);
    let data = raw_data.borrow();
    data.stylist
        .any_applicable_rule_data(element, |data| unsafe {
            AtomIdent::with(state, |atom| data.has_nth_of_custom_state_dependency(atom))
        })
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_HasNthOfStateDependency(
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    state: u64,
) -> bool {
    let element = GeckoElement(element);

    let state = ElementState::from_bits_retain(state);
    let data = raw_data.borrow();

    data.stylist
        .any_applicable_rule_data(element, |data| data.has_nth_of_state_dependency(state))
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_RestyleSiblingsForNthOf(element: &RawGeckoElement, flags: u32) {
    let flags = slow_selector_flags_from_node_selector_flags(flags);
    let element = GeckoElement(element);
    restyle_for_nth_of(element, flags);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_StyleSet_HasDocumentStateDependency(
    raw_data: &PerDocumentStyleData,
    state: u64,
) -> bool {
    let state = DocumentState::from_bits_retain(state);
    let data = raw_data.borrow();

    data.stylist.has_document_state_dependency(state)
}

fn computed_or_resolved_value(
    style: &ComputedValues,
    prop: NonCustomPropertyId,
    mut context: Option<&mut resolved::Context>,
    value: &mut nsACString,
) {
    let shorthand = match prop.longhand_or_shorthand() {
        Ok(longhand) => {
            return style
                .computed_or_resolved_value(longhand, context, value)
                .unwrap();
        },
        Err(shorthand) => shorthand,
    };

    let mut block = PropertyDeclarationBlock::new();
    for longhand in shorthand.longhands() {
        block.push(
            style.computed_or_resolved_declaration(longhand, context.as_deref_mut()),
            Importance::Normal,
        );
    }
    block.shorthand_to_css(shorthand, value).unwrap();
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetComputedValue(
    style: &ComputedValues,
    prop: NonCustomCSSPropertyId,
    value: &mut nsACString,
) {
    let prop = NonCustomPropertyId::from_noncustomcsspropertyid(prop).unwrap();
    computed_or_resolved_value(style, prop, None, value)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetResolvedValue(
    style: &ComputedValues,
    prop: NonCustomCSSPropertyId,
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    value: &mut nsACString,
) {
    let data = raw_data.borrow();
    let device = data.stylist.device();
    let prop = NonCustomPropertyId::from_noncustomcsspropertyid(prop).unwrap();
    let mut context = resolved::Context {
        style,
        device,
        element_info: resolved::ResolvedElementInfo {
            element: GeckoElement(element),
        },
        for_property: PropertyId::NonCustom(prop),
        current_longhand: None,
    };

    computed_or_resolved_value(style, prop, Some(&mut context), value)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_GetPropertyTypedValueList(
    style: &ComputedValues,
    property_id: &structs::CSSPropertyId,
    result: &mut PropertyTypedValueList,
) -> bool {
    use style::properties::{CustomDeclaration, PropertyDeclaration};
    let property_id = get_property_id_from_csspropertyid!(property_id, false);

    let non_custom_property_id = match property_id {
        PropertyId::NonCustom(id) => id,
        PropertyId::Custom(name) => match style.custom_properties.get_for_cssom(&name) {
            None => {
                *result = PropertyTypedValueList::None;
                return true;
            },
            Some(value) => {
                let value = value.to_declared_value();
                *result = match value.to_typed_value_list() {
                    Some(l) => PropertyTypedValueList::Typed(l),
                    None => {
                        // We have a value, but we don't know how to reify it as
                        // a typed value yet, so fall back to exposing it as an
                        // unparsed value.
                        // TODO(bug 1990426): This should become effectively
                        // unreachable once we reify all custom property values.
                        let global_style_data = &*GLOBAL_STYLE_DATA;
                        let mut block = PropertyDeclarationBlock::new();
                        block.push(
                            PropertyDeclaration::Custom(CustomDeclaration { name, value }),
                            Importance::Normal,
                        );
                        PropertyTypedValueList::Unsupported(
                            Arc::new(global_style_data.shared_lock.wrap(block)).into(),
                        )
                    },
                };
                return true;
            },
        },
    };

    let typed_value_list: Option<TypedValueList> =
        match non_custom_property_id.longhand_or_shorthand() {
            Ok(longhand) => style.property_value_to_typed_value_list(longhand),
            Err(_) => None,
        };

    *result = match typed_value_list {
        None => {
            let global_style_data = &*GLOBAL_STYLE_DATA;
            let mut block = PropertyDeclarationBlock::new();

            match non_custom_property_id.longhand_or_shorthand() {
                Ok(longhand) => {
                    block.push(
                        style.computed_or_resolved_declaration(longhand, None),
                        Importance::Normal,
                    );
                },
                Err(shorthand) => {
                    for longhand in shorthand.longhands() {
                        block.push(
                            style.computed_or_resolved_declaration(longhand, None),
                            Importance::Normal,
                        );
                    }
                },
            };

            PropertyTypedValueList::Unsupported(
                Arc::new(global_style_data.shared_lock.wrap(block)).into(),
            )
        },

        Some(typed_value_list) => PropertyTypedValueList::Typed(typed_value_list),
    };

    true
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetCustomPropertyValue(
    style: &ComputedValues,
    name: &nsACString,
    raw_data: &PerDocumentStyleData,
    element: &RawGeckoElement,
    value: Option<&mut nsACString>,
) -> bool {
    let data = raw_data.borrow();
    let device = data.stylist.device();
    let name = Atom::from(unsafe { name.as_str_unchecked() });
    let computed_value = style.custom_properties.get_for_cssom(&name);
    let computed_value = match computed_value {
        Some(v) => v,
        None => return false,
    };

    let Some(value) = value else { return true };

    let mut context = resolved::Context {
        style,
        device,
        element_info: resolved::ResolvedElementInfo {
            element: GeckoElement(element),
        },
        for_property: PropertyId::Custom(name),
        current_longhand: None,
    };
    computed_value
        .clone()
        .to_resolved_value(&mut context)
        .to_css(&mut CssWriter::new(value))
        .unwrap();
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetCustomPropertiesCount(computed_values: &ComputedValues) -> u32 {
    // Just expose the custom property items from custom_properties.inherited
    // and custom_properties.non_inherited.
    let properties = computed_values.custom_properties();
    properties.inherited.len() as u32 + properties.non_inherited.len() as u32
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ComputedValues_HasCustomProperty(
    cv: &ComputedValues,
    prop: *mut nsAtom,
) -> bool {
    unsafe {
        Atom::with(prop, |prop| {
            cv.custom_properties.get_for_cssom(prop).is_some()
        })
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetCustomPropertyNameAt(
    computed_values: &ComputedValues,
    index: u32,
) -> *mut nsAtom {
    match &computed_values
        .custom_properties
        .property_at(index as usize)
    {
        Some((name, _value)) => name.as_ptr(),
        None => ptr::null_mut(),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_CssUrl_IsLocalRef(url: &url::CssUrl) -> bool {
    url.is_fragment()
}

fn relative_selector_dependencies_for_id<'a, 'b>(
    old_id: *const nsAtom,
    new_id: *const nsAtom,
    element: &GeckoElement<'a>,
    scope: Option<OpaqueElement>,
    quirks_mode: QuirksMode,
    invalidation_map: &'a InvalidationMap,
    collector: &mut RelativeSelectorDependencyCollector<'a, 'b, GeckoElement<'a>>,
) {
    [old_id, new_id]
        .iter()
        .filter(|id| !id.is_null())
        .for_each(|id| unsafe {
            AtomIdent::with(*id, |atom| {
                match invalidation_map.id_to_selector.get(atom, quirks_mode) {
                    Some(v) => {
                        for dependency in v {
                            collector.add_dependency(dependency, *element, scope);
                        }
                    },
                    None => (),
                };
            })
        });
}

fn relative_selector_dependencies_for_class<'a, 'b>(
    classes_changed: &SmallVec<[Atom; 8]>,
    element: &GeckoElement<'a>,
    scope: Option<OpaqueElement>,
    quirks_mode: QuirksMode,
    invalidation_map: &'a InvalidationMap,
    collector: &mut RelativeSelectorDependencyCollector<'a, 'b, GeckoElement<'a>>,
) {
    classes_changed.iter().for_each(|atom| {
        match invalidation_map.class_to_selector.get(atom, quirks_mode) {
            Some(v) => {
                for dependency in v {
                    collector.add_dependency(dependency, *element, scope);
                }
            },
            None => (),
        };
    });
}

fn relative_selector_dependencies_for_custom_state<'a, 'b>(
    state: *const nsAtom,
    element: GeckoElement<'a>,
    scope: Option<OpaqueElement>,
    invalidation_map: &'a InvalidationMap,
    collector: &mut RelativeSelectorDependencyCollector<'a, 'b, GeckoElement<'a>>,
) {
    unsafe {
        AtomIdent::with(state, |atom| {
            match invalidation_map.custom_state_affecting_selectors.get(atom) {
                Some(v) => {
                    for dependency in v {
                        collector.add_dependency(dependency, element, scope);
                    }
                },
                None => (),
            };
        })
    }
}

fn process_relative_selector_invalidations(
    element: &GeckoElement,
    snapshot_table: &ServoElementSnapshotTable,
    data: &PerDocumentStyleDataImpl,
) {
    let snapshot = match snapshot_table.get(element) {
        None => return,
        Some(s) => s,
    };
    let mut states = None;
    let mut classes = None;

    let quirks_mode: QuirksMode = data.stylist.quirks_mode();
    let snapshots = Snapshots::new(snapshot_table);
    let invalidator = RelativeSelectorInvalidator {
        element: *element,
        quirks_mode,
        invalidated: process_relative_selector_invalidation_result,
        sibling_traversal_map: SiblingTraversalMap::default(),
        snapshots: Some(&snapshots),
    };

    invalidator.invalidate_relative_selectors_for_this(
        &data.stylist,
        |element, scope, data, quirks_mode, collector| {
            let invalidation_map = data.relative_selector_invalidation_map();
            let states = *states
                .get_or_insert_with(|| ElementWrapper::new(*element, &snapshots).state_changes());
            let classes = classes.get_or_insert_with(|| classes_changed(element, snapshot_table));
            if snapshot.id_changed() {
                relative_selector_dependencies_for_id(
                    element
                        .id()
                        .map(|id| id.as_ptr().cast_const())
                        .unwrap_or(ptr::null()),
                    snapshot
                        .id_attr()
                        .map(|id| id.as_ptr().cast_const())
                        .unwrap_or(ptr::null()),
                    element,
                    scope,
                    quirks_mode,
                    invalidation_map,
                    collector,
                );
            }
            relative_selector_dependencies_for_class(
                &classes,
                element,
                scope,
                quirks_mode,
                invalidation_map,
                collector,
            );
            snapshot.each_attr_changed(|attr| {
                add_relative_selector_attribute_dependency(
                    element,
                    &scope,
                    invalidation_map,
                    attr,
                    collector,
                )
            });
            invalidation_map
                .state_affecting_selectors
                .lookup_with_additional(*element, quirks_mode, None, &[], states, |dependency| {
                    if !dependency.state.intersects(states) {
                        return true;
                    }
                    collector.add_dependency(&dependency.dep, *element, scope);
                    true
                });
        },
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ProcessSnapshotInvalidations(
    set: &PerDocumentStyleData,
    element: &RawGeckoElement,
    snapshots: *const ServoElementSnapshotTable,
) {
    debug_assert!(!snapshots.is_null());

    let element = GeckoElement(element);
    debug_assert!(element.has_snapshot());
    debug_assert!(!element.handled_snapshot());

    let snapshot_table = unsafe { &*snapshots };
    let per_doc_data = set.borrow();
    process_relative_selector_invalidations(&element, snapshot_table, &per_doc_data);

    let mut data = element.mutate_data();
    if data.is_none() {
        // Snapshot for unstyled element is really only meant for relative selector
        // invalidation, so this is fine.
        return;
    }

    let global_style_data = &*GLOBAL_STYLE_DATA;
    let guard = global_style_data.shared_lock.read();
    let per_doc_data = set.borrow();
    let shared_style_context = create_shared_context(
        &global_style_data,
        &guard,
        &per_doc_data.stylist,
        TraversalFlags::empty(),
        snapshot_table,
    );
    let mut data = data.as_mut().map(|d| &mut **d);

    let mut selector_caches = SelectorCaches::default();
    if let Some(ref mut data) = data {
        // FIXME(emilio): Ideally we could share the nth-index-cache across all the elements?
        let result = data.invalidate_style_if_needed(
            element,
            &shared_style_context,
            None,
            &mut selector_caches,
        );
        process_invalidation_result(element, &result);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_HasPendingRestyleAncestor(
    element: &RawGeckoElement,
    may_need_to_flush_layout: bool,
) -> bool {
    let mut has_yet_to_be_styled = false;
    let mut element = Some(GeckoElement(element));
    while let Some(e) = element {
        if e.has_any_animation() {
            return true;
        }

        // If the element needs a frame, it means that we haven't styled it yet
        // after it got inserted in the document, and thus we may need to do
        // that for transitions and animations to trigger.
        //
        // This is a fast path in the common case, but `has_yet_to_be_styled` is
        // the real check for this.
        if e.needs_frame() {
            return true;
        }

        let data = e.borrow_data();
        if let Some(ref data) = data {
            if !data.hint.is_empty() {
                return true;
            }
            if has_yet_to_be_styled && !data.styles.is_display_none() {
                return true;
            }
            // Ideally, DOM mutations wouldn't affect layout trees of siblings.
            //
            // In practice, this can happen because Gecko deals pretty badly
            // with some kinds of content insertion and removals.
            //
            // If we may need to flush layout, we need frames to accurately
            // determine whether we'll actually flush, so if we have to
            // reconstruct we need to flush style, which is what will take care
            // of ensuring that frames are constructed, even if the style itself
            // is up-to-date.
            if may_need_to_flush_layout && data.damage.contains(GeckoRestyleDamage::reconstruct()) {
                return true;
            }
        }
        has_yet_to_be_styled = data.is_none();

        element = e.traversal_parent();
    }
    false
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_Parse(
    selector_list: &nsACString,
    is_chrome: bool,
) -> *mut SelectorList {
    use style::selector_parser::SelectorParser;

    let url_data = if is_chrome {
        unsafe { dummy_chrome_url_data() }
    } else {
        unsafe { dummy_url_data() }
    };

    let input = unsafe { selector_list.as_str_unchecked() };
    let selector_list = match SelectorParser::parse_author_origin_no_namespace(&input, url_data) {
        Ok(selector_list) => selector_list,
        Err(..) => return ptr::null_mut(),
    };

    Box::into_raw(Box::new(selector_list))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SelectorList_Drop(list: *mut SelectorList) {
    let _ = unsafe { Box::from_raw(list) };
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IsValidCSSColor(value: &nsACString) -> bool {
    let mut input = Parser::new(unsafe { value.as_str_unchecked() });
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    specified::Color::is_valid(&context, &mut input)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IsValidCSSImage(value: &nsACString) -> bool {
    let mut input = Parser::new(unsafe { value.as_str_unchecked() });
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    input
        .parse_entirely(|input| specified::Image::parse(&context, input))
        .is_ok()
}

struct ComputeColorResult {
    result_color: AbsoluteColor,
    was_current_color: bool,
}

unsafe fn compute_color(
    raw_data: Option<&PerDocumentStyleData>,
    current_color: &AbsoluteColor,
    value: &nsACString,
    loader: *mut Loader,
) -> Result<ComputeColorResult, ()> {
    use style::error_reporting::ContextualParseError;
    use style_traits::StyleParseErrorKind;

    let value = unsafe { value.as_str_unchecked() };
    let mut input = Parser::new(value);
    let reporter = unsafe { loader.as_mut() }.and_then(|loader| {
        // Make an ErrorReporter that will report errors as being "from DOM".
        ErrorReporter::new(ptr::null_mut(), loader, ptr::null_mut())
    });

    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        reporter.as_ref().map(|e| e as &dyn ParseErrorReporter),
        None,
        /* attr_taint */ Default::default(),
    );

    let data;
    let device = match raw_data {
        Some(d) => {
            data = d.borrow();
            Some(data.stylist.device())
        },
        None => None,
    };

    let computed = specified::Color::parse_and_compute(&context, &mut input, device);

    if computed.is_err() && context.error_reporting_enabled() {
        // TODO(emilio): Revise whether we want to keep this at all, we use this only for canvas,
        // these warnings are disabled by default and not available on OffscreenCanvas anyways...
        let e = ParseError::custom(StyleParseErrorKind::OtherInvalidValue);
        let error = ContextualParseError::UnsupportedValue(value, e);
        context.log_css_error(SourceLocation::default(), error);
    }

    let computed = computed?;

    let result_color = computed.resolve_to_absolute(current_color);
    let was_current_color = computed.is_currentcolor();

    Ok(ComputeColorResult {
        result_color,
        was_current_color,
    })
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ComputeColor(
    raw_data: Option<&PerDocumentStyleData>,
    value: &nsACString,
    result_color: &mut AbsoluteColor,
    was_current_color: *mut bool,
    loader: *mut Loader,
) -> bool {
    let result = match unsafe { compute_color(raw_data, &AbsoluteColor::BLACK, value, loader) } {
        Ok(result) => result,
        Err(..) => return false,
    };

    *result_color = result.result_color;
    if !was_current_color.is_null() {
        unsafe {
            *was_current_color = result.was_current_color;
        }
    }
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_AbsoluteColor_ToCss(s: &AbsoluteColor, result: &mut nsACString) {
    s.to_css(&mut CssWriter::new(result)).unwrap()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ColorTo(
    from_color: &nsACString,
    to_color_space: &nsACString,
    result_color: &mut nsACString,
    result_components: &mut nsTArray<f32>,
    result_adjusted: &mut bool,
    loader: *mut Loader,
) -> bool {
    // Figure out the color space.
    let mut input = Parser::new(unsafe { to_color_space.as_str_unchecked() });
    let to_color_space = match ColorSpace::parse(&mut input) {
        Ok(color_space) => color_space,
        Err(_) => {
            // Can't parse the color space? Fail the conversion.
            return false;
        },
    };

    let mut input = Parser::new(unsafe { from_color.as_str_unchecked() });

    let reporter = unsafe { loader.as_mut() }.and_then(|loader| {
        // Make an ErrorReporter that will report errors as being "from DOM".
        ErrorReporter::new(ptr::null_mut(), loader, ptr::null_mut())
    });

    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        reporter.as_ref().map(|e| e as &dyn ParseErrorReporter),
        None,
        /* attr_taint */ Default::default(),
    );

    let specified = match specified::Color::parse(&context, &mut input) {
        Ok(color) => color,
        Err(_) => return false,
    };

    let color = match specified {
        specified::Color::Absolute(ref absolute) => &absolute.color,
        _ => {
            // Can't do anything with a non-absolute color from here, so we
            // fail the conversion.
            return false;
        },
    };

    let color = color.to_color_space(to_color_space);
    let mut s = String::new();
    color
        .write_author_preferred_value(&mut CssWriter::new(&mut s))
        .unwrap();
    result_color.assign(&s);

    result_components.extend(color.raw_components().iter().copied());

    // For now we don't do gamut mapping, so always false.
    *result_adjusted = false;

    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveColor(
    color: &computed::Color,
    foreground: &style::color::AbsoluteColor,
) -> style::color::AbsoluteColor {
    color.resolve_to_absolute(foreground)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveCalcLengthPercentage(
    calc: &computed::length_percentage::CalcLengthPercentage,
    basis: f32,
) -> f32 {
    calc.resolve(computed::Length::new(basis)).px()
}

/// Result of resolving a math function node potentially containing
/// anchor positioning function.
#[repr(u8)]
pub enum CalcAnchorPositioningFunctionResolution {
    /// Anchor positioning function is used, but at least one of them
    /// did not resolve to a valid reference - Property using this
    /// expression is now invalid at computed time.
    Invalid,
    /// Anchor positioning function is used, and all of them resolved
    /// to valid references, or specified a fallback.
    Valid(computed::LengthPercentage),
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveAnchorFunctionsInCalcPercentage(
    lp: &computed::LengthPercentage,
    allowed: &AllowAnchorPosResolutionInCalcPercentage,
    params: &AnchorPosOffsetResolutionParams,
    out: &mut CalcAnchorPositioningFunctionResolution,
) {
    use style::values::computed::length_percentage::Unpacked;
    *out = match lp.unpack() {
        Unpacked::Calc(c) => match c.resolve_anchor(*allowed, params) {
            Err(()) => CalcAnchorPositioningFunctionResolution::Invalid,
            Ok((node, clamping_mode)) => CalcAnchorPositioningFunctionResolution::Valid(
                computed::LengthPercentage::new_calc(node, clamping_mode),
            ),
        },
        Unpacked::Length(..) | Unpacked::Percentage(..) => {
            CalcAnchorPositioningFunctionResolution::Valid(lp.clone())
        },
    };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ConvertColorSpace(
    color: &AbsoluteColor,
    color_space: ColorSpace,
) -> AbsoluteColor {
    color.to_color_space(color_space)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GamutMapColorUsingBinarySearchMINDE(
    color: &AbsoluteColor,
    destination_color_space: ColorSpace,
) -> AbsoluteColor {
    color.gamut_map_binary_search(destination_color_space)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GamutMapColorUsingRaytrace(
    color: &AbsoluteColor,
    destination_color_space: ColorSpace,
) -> AbsoluteColor {
    color.gamut_map_raytrace(destination_color_space)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IntersectionObserverMargin_Parse(
    value: &nsACString,
    result: *mut IntersectionObserverMargin,
) -> bool {
    let value = unsafe { value.as_str_unchecked() };
    let result = unsafe { result.as_mut() }.unwrap();

    let mut parser = Parser::new(&value);

    let url_data = unsafe { dummy_url_data() };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    let margin = parser.parse_entirely(|p| IntersectionObserverMargin::parse(&context, p));
    match margin {
        Ok(margin) => {
            *result = margin;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_IntersectionObserverMargin_ToString(
    root_margin: &IntersectionObserverMargin,
    result: &mut nsACString,
) {
    let mut writer = CssWriter::new(result);
    root_margin.to_css(&mut writer).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseTransformIntoMatrix(
    value: &nsACString,
    contain_3d: &mut bool,
    result: &mut structs::Matrix4x4Components,
) -> bool {
    use style::properties::longhands::transform;

    let string = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(&string);
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    let transform = match parser.parse_entirely(|t| transform::parse(&context, t)) {
        Ok(t) => t,
        Err(..) => return false,
    };

    let (m, is_3d) = match transform.to_transform_3d_matrix(None) {
        Ok(result) => result,
        Err(..) => return false,
    };

    *result = m.to_array();
    *contain_3d = is_3d;
    true
}

/// How to treat url() filters.
#[repr(u8)]
pub enum FilterUrlHandling {
    Keep,
    Reject,
    Ignore,
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ParseFilters(
    value: &nsACString,
    url_handling: FilterUrlHandling,
    data: *mut URLExtraData,
    out: &mut style::OwnedSlice<Filter>,
) -> bool {
    use style::values::specified::effects::SpecifiedFilter;

    let string = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(&string);
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&data) };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        None,
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    let mut filters = vec![];

    if parser
        .try_parse(|i| i.expect_ident_matching("none"))
        .is_ok()
    {
        return parser.expect_exhausted().is_ok();
    }

    if parser.is_exhausted() {
        return false;
    }

    while !parser.is_exhausted() {
        let specified_filter = match SpecifiedFilter::parse(&context, &mut parser) {
            Ok(f) => f,
            Err(..) => return false,
        };

        let filter = match specified_filter.to_computed_value_without_context() {
            Ok(f) => f,
            Err(..) => return false,
        };

        if matches!(filter, Filter::Url(_)) {
            match url_handling {
                FilterUrlHandling::Ignore => continue,
                FilterUrlHandling::Reject => return false,
                FilterUrlHandling::Keep => {},
            }
        }

        filters.push(filter);
    }

    *out = style::OwnedSlice::from(filters);
    true
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_ParseFontShorthandForMatching(
    value: &nsACString,
    data: *mut URLExtraData,
    family: &mut FontFamilyList,
    style: &mut FontStyle,
    width: &mut FontWidth,
    weight: &mut FontWeight,
    size: Option<&mut f32>,
    small_caps: Option<&mut bool>,
) -> bool {
    use style::properties::shorthands::font;
    use style::values::generics::font::FontStyle as GenericFontStyle;
    use style::values::specified::font as specified;

    let string = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(string);
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&data) };
    let context = ParserContext::new(
        Origin::Author,
        url_data,
        Some(CssRuleType::FontFace),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    let font = match parser.parse_entirely(|f| font::parse_value(&context, f)) {
        Ok(f) => f,
        Err(..) => return false,
    };

    // The system font is not acceptable, so we return false.
    match font.font_family {
        specified::FontFamily::Values(list) => *family = list,
        specified::FontFamily::System(_) => return false,
    }

    let specified_font_style = match font.font_style {
        specified::FontStyle::Specified(ref s) => s,
        specified::FontStyle::System(_) => return false,
    };

    *style = match *specified_font_style {
        GenericFontStyle::Italic => FontStyle::ITALIC,
        GenericFontStyle::Oblique(ref angle) => match angle.degrees() {
            Some(d) => FontStyle::oblique(d),
            None => return false,
        },
    };

    *width = match font.font_width {
        specified::FontWidth::Keyword(ref k) => k.compute(),
        specified::FontWidth::Width(ref p) => match p.compute() {
            Some(v) => FontWidth::from_percentage(v.0),
            None => return false,
        },
        specified::FontWidth::System(_) => return false,
    };

    *weight = match font.font_weight {
        specified::FontWeight::Absolute(w) => match w.compute() {
            Some(v) => v,
            None => return false,
        },
        // Resolve relative font weights against the initial of font-weight
        // (normal, which is equivalent to 400).
        specified::FontWeight::Bolder => FontWeight::normal().bolder(),
        specified::FontWeight::Lighter => FontWeight::normal().lighter(),
        specified::FontWeight::System(_) => return false,
    };

    // XXX This is unfinished; see values::specified::FontSize::ToComputedValue
    // for a more complete implementation (but we can't use it as-is).
    if let Some(size) = size {
        *size = match font.font_size {
            specified::FontSize::Length(lp) => {
                use style::values::generics::transform::ToAbsoluteLength;
                match lp.to_pixel_length(None) {
                    Ok(len) => len,
                    Err(..) => return false,
                }
            },
            specified::FontSize::Keyword(info) => {
                let keyword = if info.kw != specified::FontSizeKeyword::Math {
                    info.kw
                } else {
                    specified::FontSizeKeyword::Medium
                };
                // Map absolute-size keywords to sizes.
                // TODO: Maybe get a meaningful quirks / base size from the caller?
                let quirks_mode = QuirksMode::NoQuirks;
                keyword
                    .to_length_without_context(
                        quirks_mode,
                        computed::Length::new(specified::FONT_MEDIUM_PX),
                    )
                    .0
                    .px()
            },
            // smaller, larger not currently supported
            specified::FontSize::Smaller
            | specified::FontSize::Larger
            | specified::FontSize::System(_) => {
                return false;
            },
        };
    }

    if let Some(small_caps) = small_caps {
        use style::computed_values::font_variant_caps::T::SmallCaps;
        *small_caps = font.font_variant_caps == SmallCaps;
    }

    true
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SourceSizeList_Parse(value: &nsACString) -> *mut SourceSizeList {
    let value = unsafe { value.as_str_unchecked() };
    let mut parser = Parser::new(value);

    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );

    // NB: Intentionally not calling parse_entirely.
    let list = SourceSizeList::parse(&context, &mut parser);
    Box::into_raw(Box::new(list))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SourceSizeList_Evaluate(
    raw_data: &PerDocumentStyleData,
    list: Option<&SourceSizeList>,
) -> i32 {
    let doc_data = raw_data.borrow();
    let device = doc_data.stylist.device();
    let quirks_mode = doc_data.stylist.quirks_mode();

    let result = match list {
        Some(list) => list.evaluate(device, quirks_mode),
        None => SourceSizeList::empty().evaluate(device, quirks_mode),
    };

    result.0
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SourceSizeList_Drop(list: *mut SourceSizeList) {
    let _ = unsafe { Box::from_raw(list) };
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_InvalidateStyleForDocStateChanges(
    root: &RawGeckoElement,
    document_style: &PerDocumentStyleData,
    non_document_styles: &nsTArray<&AuthorStyles>,
    states_changed: u64,
) {
    use style::invalidation::element::document_state::DocumentStateInvalidationProcessor;
    use style::invalidation::element::invalidator::TreeStyleInvalidator;

    let document_data = document_style.borrow();

    let iter = document_data
        .stylist
        .iter_origins()
        .map(|(data, _origin)| data)
        .chain(
            non_document_styles
                .iter()
                .map(|author_styles| &*author_styles.data),
        );

    let mut selector_caches = SelectorCaches::default();
    let root = GeckoElement(root);
    let mut processor = DocumentStateInvalidationProcessor::new(
        iter,
        DocumentState::from_bits_retain(states_changed),
        &mut selector_caches,
        root.as_node().owner_doc().quirks_mode(),
    );

    let result =
        TreeStyleInvalidator::new(root, /* stack_limit_checker = */ None, &mut processor)
            .invalidate();

    debug_assert!(
        !result.has_invalidated_siblings_or_sibling_descendants(),
        "How in the world?"
    );
    if result.has_invalidated_descendants() {
        unsafe {
            bindings::Gecko_NoteDirtySubtreeForInvalidation(root.0);
        }
    } else if result.has_invalidated_self() {
        unsafe {
            bindings::Gecko_NoteDirtyElement(root.0);
        }
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_PseudoClass_GetStates(name: &nsACString) -> u64 {
    let name = unsafe { name.as_str_unchecked() };
    match NonTSPseudoClass::parse_non_functional(name) {
        None => 0,
        // Ignore :any-link since it contains both visited and unvisited state.
        Some(NonTSPseudoClass::AnyLink) => 0,
        Some(pseudo_class) => pseudo_class.state_flag().bits(),
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_UseCounters_Create() -> *mut UseCounters {
    Box::into_raw(Box::<UseCounters>::default())
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_UseCounters_Drop(c: *mut UseCounters) {
    let _ = unsafe { Box::from_raw(c) };
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_UseCounters_Merge(
    doc_counters: &UseCounters,
    sheet_counters: &UseCounters,
) {
    doc_counters.merge(sheet_counters)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IsPropertyIdRecordedInUseCounter(
    use_counters: &UseCounters,
    id: NonCustomCSSPropertyId,
) -> bool {
    let id = NonCustomPropertyId::from_noncustomcsspropertyid(id).unwrap();
    use_counters.non_custom_properties.recorded(id)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IsUnknownPropertyRecordedInUseCounter(
    use_counters: &UseCounters,
    p: CountedUnknownProperty,
) -> bool {
    use_counters.counted_unknown_properties.recorded(p)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IsCustomUseCounterRecorded(
    use_counters: &UseCounters,
    c: CustomUseCounter,
) -> bool {
    use_counters.custom.recorded(c)
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_IsCssPropertyRecordedInUseCounter(
    use_counters: &UseCounters,
    property: &nsACString,
    known_prop: *mut bool,
) -> bool {
    unsafe {
        *known_prop = false;
    }

    let prop_name = unsafe { property.as_str_unchecked() };
    if let Ok(p) = PropertyId::parse_unchecked_for_testing(prop_name) {
        if let Some(id) = p.non_custom_id() {
            unsafe {
                *known_prop = true;
            }
            return use_counters.non_custom_properties.recorded(id);
        }
    }

    if let Some(p) = CountedUnknownProperty::parse_for_testing(prop_name) {
        unsafe {
            *known_prop = true;
        }
        return use_counters.counted_unknown_properties.recorded(p);
    }

    false
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SharedMemoryBuilder_Create(
    buffer: *mut u8,
    len: usize,
) -> *mut SharedMemoryBuilder {
    Box::into_raw(Box::new(unsafe { SharedMemoryBuilder::new(buffer, len) }))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SharedMemoryBuilder_AddStylesheet(
    builder: &mut SharedMemoryBuilder,
    contents: &StylesheetContents,
    error_message: &mut nsACString,
) -> *const LockedCssRules {
    // Assert some things we assume when we create a style sheet from shared
    // memory.
    debug_assert_eq!(contents.quirks_mode, QuirksMode::NoQuirks);
    debug_assert!(contents.source_map_url.is_none());
    debug_assert!(contents.source_url.is_none());

    match builder.write(&contents.rules) {
        Ok(rules_ptr) => unsafe { &**rules_ptr },
        Err(message) => {
            error_message.assign(&message);
            ptr::null()
        },
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SharedMemoryBuilder_GetLength(
    builder: &SharedMemoryBuilder,
) -> usize {
    builder.len()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_SharedMemoryBuilder_Drop(builder: *mut SharedMemoryBuilder) {
    let _ = unsafe { Box::from_raw(builder) };
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_StyleArcSlice_EmptyPtr() -> *mut c_void {
    style_traits::arc_slice::ArcSlice::<u64>::leaked_empty_ptr()
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_LoadData_GetLazy(
    source: &url::gecko::LoadDataSource,
) -> *const url::gecko::LoadData {
    unsafe { source.get() }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_LengthPercentage_ToCss(
    lp: &computed::LengthPercentage,
    result: &mut nsACString,
) {
    lp.to_css(&mut CssWriter::new(result)).unwrap();
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontStyle_ToCss(s: &FontStyle, result: &mut nsACString) {
    s.to_css(&mut CssWriter::new(result)).unwrap()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontWeight_ToCss(w: &FontWeight, result: &mut nsACString) {
    w.to_css(&mut CssWriter::new(result)).unwrap()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontWidth_ToCss(s: &FontWidth, result: &mut nsACString) {
    s.to_css(&mut CssWriter::new(result)).unwrap()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontWidth_SerializeKeyword(s: &FontWidth, result: &mut nsACString) -> bool {
    let kw = match s.as_keyword() {
        Some(kw) => kw,
        None => return false,
    };
    kw.to_css(&mut CssWriter::new(result)).unwrap();
    true
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CursorKind_Parse(
    cursor: &nsACString,
    result: &mut computed::ui::CursorKind,
) -> bool {
    match computed::ui::CursorKind::from_ident(unsafe { cursor.as_str_unchecked() }) {
        Ok(c) => {
            *result = c;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFamily_Generic(generic: GenericFontFamily) -> &'static FontFamily {
    FontFamily::generic(generic)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFamily_ForSystemFont(name: &nsACString, out: &mut FontFamily) {
    *out = FontFamily::for_system_font(&name.to_utf8());
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FontFamilyList_WithNames(
    names: &nsTArray<computed::font::SingleFontFamily>,
    out: &mut FontFamilyList,
) {
    *out = FontFamilyList {
        list: style_traits::arc_slice::ArcSlice::from_iter(names.iter().cloned()),
    };
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_FamilyName_Serialize(name: &FamilyName, result: &mut nsACString) {
    name.to_css(&mut CssWriter::new(result)).unwrap()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GenericFontFamily_Parse(input: &nsACString) -> GenericFontFamily {
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    let value = input.to_utf8();
    let mut input = Parser::new(&value);
    GenericFontFamily::parse(&context, &mut input).unwrap_or(GenericFontFamily::None)
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ColorScheme_Parse(input: &nsACString, out: &mut u8) -> bool {
    use style::values::specified::ColorScheme;

    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    let input = unsafe { input.as_str_unchecked() };
    let mut input = Parser::new(&input);
    let scheme = match input.parse_entirely(|i| ColorScheme::parse(&context, i)) {
        Ok(scheme) => scheme,
        Err(..) => return false,
    };
    *out = scheme.raw_bits();
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_LayerBlockRule_GetName(rule: &LayerBlockRule, result: &mut nsACString) {
    if let Some(ref name) = rule.name {
        name.to_css(&mut CssWriter::new(result)).unwrap()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ScopeRule_GetStart(rule: &ScopeRule, result: &mut nsACString) {
    if let Some(v) = rule.bounds.start.as_ref() {
        v.to_css(&mut CssWriter::new(result)).unwrap();
    } else {
        result.set_is_void(true);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ScopeRule_GetEnd(rule: &ScopeRule, result: &mut nsACString) {
    if let Some(v) = rule.bounds.end.as_ref() {
        v.to_css(&mut CssWriter::new(result)).unwrap();
    } else {
        result.set_is_void(true);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_LayerStatementRule_GetNameCount(rule: &LayerStatementRule) -> usize {
    rule.names.len()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_LayerStatementRule_GetNameAt(
    rule: &LayerStatementRule,
    index: usize,
    result: &mut nsACString,
) {
    if let Some(ref name) = rule.names.get(index) {
        name.to_css(&mut CssWriter::new(result)).unwrap()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ViewTransitionRule_GetNavigationDescriptor(
    rule: &ViewTransitionRule,
) -> NavigationType {
    rule.descriptors.navigation.unwrap_or_default()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ViewTransitionRule_GetNavigation(
    rule: &ViewTransitionRule,
    result: &mut nsACString,
) {
    if let Some(nav) = rule.descriptors.navigation {
        nav.to_css(&mut CssWriter::new(result)).unwrap()
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ViewTransitionRule_GetTypes(
    rule: &ViewTransitionRule,
    result: &mut nsTArray<*mut nsAtom>,
) {
    if let Some(ref types) = rule.descriptors.types {
        result.extend(types.iter().map(|ty| ty.0.as_ptr()));
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_InvalidateForViewportUnits(
    document_style: &PerDocumentStyleData,
    root: &RawGeckoElement,
    dynamic_only: bool,
) {
    let mut document_data = document_style.borrow_mut();
    let ref mut stylist = document_data.stylist;
    let device = stylist.device();

    if !device.used_viewport_size() {
        return;
    }

    if dynamic_only && !device.used_dynamic_viewport_size() {
        return;
    }

    // If the viewport changed, then initial values containing viewport units need to be recomputed.
    if stylist
        .get_custom_property_initial_values_flags()
        .intersects(ComputedValueFlags::USES_VIEWPORT_UNITS)
    {
        stylist.rebuild_initial_values_for_custom_properties();
    }

    if style::invalidation::viewport_units::invalidate(GeckoElement(root)) {
        // The invalidation machinery propagates the bits up, but we still need
        // to tell the Gecko restyle root machinery about it.
        unsafe {
            bindings::Gecko_NoteDirtySubtreeForInvalidation(root);
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_InterpolateColor(
    interpolation: ColorInterpolationMethod,
    start_color: &AbsoluteColor,
    end_color: &AbsoluteColor,
    progress: f32,
) -> AbsoluteColor {
    use style::color::mix;

    mix::mix_many(
        interpolation,
        &[
            mix::ColorMixItem::new(*start_color, 1.0 - progress),
            mix::ColorMixItem::new(*end_color, progress),
        ],
        ColorMixKind::Weighted,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_EasingFunctionAt(
    easing_function: &ComputedTimingFunction,
    progress: f64,
    before_flag: BeforeFlag,
) -> f64 {
    easing_function.calculate_output(progress, before_flag, 1e-7)
}

fn parse_no_context<'i, F, R>(string: &'i str, parse: F) -> Result<R, ()>
where
    F: FnOnce(&ParserContext, &mut Parser<'i>) -> Result<R, ParseError>,
{
    let context = ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        None,
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    );
    Parser::new(string)
        .parse_entirely(|i| parse(&context, i))
        .map_err(|_| ())
}

#[unsafe(no_mangle)]
// Parse a length without style context (for canvas2d letterSpacing/wordSpacing attributes).
// This accepts absolute lengths, and if a font-metrics-getter function is passed, also
// font-relative ones, but not other units (such as percentages, viewport-relative, etc)
// that would require a full style context to resolve.
pub extern "C" fn Servo_ParseLengthWithoutStyleContext(
    len: &nsACString,
    out: &mut f32,
    get_font_metrics: Option<unsafe extern "C" fn(*mut c_void) -> GeckoFontMetrics>,
    getter_context: *mut c_void,
) -> bool {
    let metrics_getter = if let Some(getter) = get_font_metrics {
        Some(move || -> GeckoFontMetrics { unsafe { getter(getter_context) } })
    } else {
        None
    };
    let value = parse_no_context(unsafe { len.as_str_unchecked() }, specified::Length::parse)
        .and_then(|p| p.to_computed_pixel_length_with_font_metrics(metrics_getter));
    match value {
        Ok(v) => {
            *out = v;
            true
        },
        Err(..) => false,
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SlowRgbToColorName(r: u8, g: u8, b: u8, result: &mut nsACString) -> bool {
    let mut candidates = SmallVec::<[&'static str; 5]>::new();
    for (name, color) in cssparser::color::all_named_colors() {
        if color == (r, g, b) {
            candidates.push(name);
        }
    }
    if candidates.is_empty() {
        return false;
    }
    // DevTools expect the first alphabetically.
    candidates.sort();
    result.assign(candidates[0]);
    true
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_SlowRgbToNearestColorName(
    r: f32,
    g: f32,
    b: f32,
    color_space: ColorSpace,
    result: &mut nsACString,
) -> bool {
    let absolute = |r, g, b, color_space| AbsoluteColor {
        components: ColorComponents(r, g, b),
        alpha: 1.0,
        color_space,
        flags: Default::default(),
    };

    let input = absolute(r, g, b, color_space).to_color_space(ColorSpace::Oklab);

    let mut nearest = (SquaredDistance::from_sqrt(f64::INFINITY), "black");
    for (name, color) in cssparser::color::all_named_colors() {
        let color = absolute(
            color.0 as f32 / 255.0,
            color.1 as f32 / 255.0,
            color.2 as f32 / 255.0,
            ColorSpace::Srgb,
        )
        .to_color_space(ColorSpace::Oklab);

        let distance = input.compute_squared_distance(&color).unwrap();
        if distance < nearest.0 {
            // DevTools expect the first alphabetically.
            nearest = (distance, name);
        }
    }
    result.assign(nearest.1);
    return nearest.0 == SquaredDistance::from_sqrt(0.0);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ColorNameToRgb(name: &nsACString, out: &mut AbsoluteColor) -> bool {
    match cssparser::color::parse_named_color(unsafe { name.as_str_unchecked() }) {
        Ok((r, g, b)) => {
            *out = AbsoluteColor::new(ColorSpace::Srgb, r, g, b, 1.0);
            true
        },
        _ => false,
    }
}

/// https://drafts.css-houdini.org/css-properties-values-api-1/#the-registerproperty-function
#[unsafe(no_mangle)]
pub extern "C" fn Servo_RegisterCustomProperty(
    per_doc_data: &PerDocumentStyleData,
    extra_data: *mut URLExtraData,
    name: &nsACString,
    syntax: &nsACString,
    inherits: bool,
    initial_value: Option<&nsACString>,
) -> RegisterCustomPropertyResult {
    let mut per_doc_data = per_doc_data.borrow_mut();
    let url_data = unsafe { UrlExtraData::from_ptr_ref(&extra_data) };
    let name = unsafe { name.as_str_unchecked() };
    let syntax = unsafe { syntax.as_str_unchecked() };
    let initial_value = initial_value.map(|v| unsafe { v.as_str_unchecked() });
    per_doc_data
        .stylist
        .register_custom_property(url_data, name, syntax, inherits, initial_value)
}

#[repr(C)]
pub struct PropDef {
    // The name of the property.
    pub name: Atom,
    // The syntax of the property.
    pub syntax: nsCString,
    // Whether the property inherits.
    pub inherits: bool,
    pub has_initial_value: bool,
    pub initial_value: nsCString,
    // True if the property was set with CSS.registerProperty
    pub from_js: bool,
}

impl PropDef {
    /// Creates a PropDef from a name and a PropertyRegistration.
    pub fn new(name: Atom, property_registration: &PropertyRegistration, from_js: bool) -> Self {
        let mut syntax = nsCString::new();
        if let Some(spec) = property_registration
            .descriptors
            .syntax
            .as_ref()
            .and_then(|s| s.specified_string())
        {
            syntax.assign(spec);
        } else {
            // FIXME: Descriptor::to_css should behave consistently (probably this shouldn't use
            // the ToCss trait).
            property_registration
                .descriptors
                .syntax
                .to_css(&mut CssWriter::new(&mut syntax))
                .unwrap();
        };
        let initial_value = property_registration
            .descriptors
            .initial_value
            .to_css_cssstring();
        PropDef {
            name,
            syntax,
            inherits: property_registration.descriptors.inherits(),
            has_initial_value: property_registration.descriptors.initial_value.is_some(),
            initial_value,
            from_js,
        }
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetRegisteredCustomProperties(
    per_doc_data: &PerDocumentStyleData,
    custom_properties: &mut nsTArray<PropDef>,
) {
    let stylist = &per_doc_data.borrow().stylist;

    custom_properties.extend(
        stylist
            .custom_property_script_registry()
            .get_all()
            .iter()
            .map(|(name, property_registration)| {
                PropDef::new(name.clone(), property_registration, /* from_js */ true)
            }),
    );

    for (cascade_data, _origin) in stylist.iter_origins() {
        custom_properties.extend(cascade_data.custom_property_registrations().iter().map(
            |(name, value)| {
                let property_registration = &value.last().unwrap().0;
                PropDef::new(
                    name.clone(),
                    property_registration,
                    /* from_js */
                    false,
                )
            },
        ))
    }
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetRegisteredCustomProperty(
    per_doc_data: &PerDocumentStyleData,
    name: &nsACString,
    custom_property: &mut PropDef,
) -> bool {
    let name = unsafe { name.as_str_unchecked() };
    if !name.starts_with("--") {
        return false;
    }
    // We store registered property names without the leading "--".
    let name = Atom::from(&name[2..]);

    let stylist = &per_doc_data.borrow().stylist;
    if let Some(property_registration) = stylist.custom_property_script_registry().get(&name) {
        *custom_property = PropDef::new(name, property_registration, /* from_js */ true);
        return true;
    }

    for (cascade_data, _) in stylist.iter_origins() {
        if let Some(property_registration) = cascade_data.custom_property_registrations().get(&name)
        {
            *custom_property = PropDef::new(name, property_registration, /* from_js */ false);
            return true;
        }
    }

    false
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_Value_Matches_Syntax(
    property: &nsACString,
    value: &nsACString,
    syntax: &nsACString,
    extra_data: *mut URLExtraData,
) -> bool {
    use crate::style::properties::CSSWideKeyword;
    use style::properties_and_values::syntax::Descriptor;
    use style::properties_and_values::value::{AllowComputationallyDependent, SpecifiedValue};

    // Attempt to consume a syntax definition from syntax.
    let syntax = unsafe { syntax.as_str_unchecked() };
    let Ok(syntax) = Descriptor::from_str(syntax, /* preserve_specified = */ false) else {
        return false;
    };

    let css_text = unsafe { value.as_str_unchecked() };
    let mut input = Parser::new(css_text);
    input.skip_whitespace();

    // Consider CSS-wide keywords to match any syntax.
    if input.try_parse(CSSWideKeyword::parse).is_ok() {
        return true;
    }

    let url_data = unsafe { UrlExtraData::from_ptr_ref(&extra_data) };
    let prop_str = unsafe { property.as_str_unchecked() };
    let property_id = PropertyId::parse_enabled_for_all_content(prop_str).ok();
    let property_id_ref = property_id.as_ref().map(PropertyIdRef::from);

    SpecifiedValue::parse(
        &mut input,
        &syntax,
        url_data,
        AllowComputationallyDependent::Yes,
        /* attr_taint */ Default::default(),
        property_id_ref,
    )
    .is_ok()
}

#[repr(C)]
pub struct SelectorWarningData {
    /// Index to the selector generating the warning.
    pub index: usize,
    /// Kind of the warning.
    pub kind: SelectorWarningKind,
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetSelectorWarnings(
    rule: &LockedStyleRule,
    warnings: &mut nsTArray<SelectorWarningData>,
) {
    read_locked_arc(rule, |r| {
        for (i, selector) in r.selectors.slice().iter().enumerate() {
            for k in SelectorWarningKind::from_selector(selector) {
                warnings.push(SelectorWarningData { index: i, kind: k });
            }
        }
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetRuleBodyText(initial_text: &nsACString, ret_val: &mut nsACString) {
    let css_text = unsafe { initial_text.as_str_unchecked() };
    let mut input = Parser::new(&css_text);

    let mut found_start = false;

    // Search forward for the opening brace.
    while let Ok(token) = input.next() {
        match *token {
            Token::CurlyBracketBlock => {
                found_start = true;
                break;
            },
            _ => {},
        }

        if token.is_parse_error() {
            break;
        }
    }

    if !found_start {
        ret_val.set_is_void(true);
        return;
    }

    let token_start = input.position();
    // Parse the nested block to move the parser to the end of the block
    let _ = input.parse_nested_block(|_i| -> Result<(), CssParseError<BasicParseError>> { Ok(()) });

    // We're not guaranteed to have a closing bracket, but when we do, we need to move
    // the end offset before it.
    let mut token_slice = input.slice_from(token_start);
    if token_slice.ends_with("}") {
        token_slice = token_slice.strip_suffix("}").unwrap();
    }
    ret_val.assign(token_slice);
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ReplaceBlockRuleBodyTextInStylesheetText(
    stylesheet_text: &nsACString,
    line: u32,
    column: u32,
    new_body_text: &nsACString,
    ret_val: &mut nsACString,
) {
    let css_text = unsafe { stylesheet_text.as_str_unchecked() };

    let Some(rule_start_index) = get_byte_index_from_line_and_column(css_text, line, column) else {
        ret_val.set_is_void(true);
        return;
    };

    let mut input = Parser::new(&css_text[rule_start_index..]);
    let mut found_start = false;

    // Search forward for the opening brace.
    while let Ok(token) = input.next() {
        if matches!(*token, Token::CurlyBracketBlock) {
            found_start = true;
            break;
        }

        if token.is_parse_error() {
            break;
        }
    }

    if !found_start {
        ret_val.set_is_void(true);
        return;
    }

    let token_start = input.position();
    let rule_body_start = rule_start_index + token_start.byte_index();
    // Parse the nested block to move the parser to the end of the block
    let _ = input.parse_nested_block(|_i| -> Result<(), CssParseError<BasicParseError>> { Ok(()) });
    let mut rule_body_end = rule_start_index + input.position().byte_index();

    // We're not guaranteed to have a closing bracket, but when we do, we need to move
    // the end offset before it.
    let token_slice = input.slice_from(token_start);
    if token_slice.ends_with("}") {
        rule_body_end -= 1;
    }

    ret_val.append(&css_text[..rule_body_start]);
    ret_val.append(new_body_text);
    ret_val.append(&css_text[rule_body_end..]);
}

/// Find css_text byte position corresponding to the passed line and column
fn get_byte_index_from_line_and_column(css_text: &str, line: u32, column: u32) -> Option<usize> {
    // Find the byte index of the start of the passed line within css_text
    let mut line_byte_index = Some(0);
    if line != 1 {
        let mut current_line = 1;
        let mut last_byte = None;
        let mut bytes_iter = css_text.bytes();
        line_byte_index = bytes_iter.position(|byte| {
            // We want to get the position _after_ the EOF sequence
            let on_expected_line = current_line == line;
            let is_previous_byte_carriage_return = last_byte == Some(b'\r');
            last_byte = Some(byte);

            if byte == b'\r' {
                current_line += 1;
            } else if byte == b'\n' {
                if !is_previous_byte_carriage_return {
                    current_line += 1;
                } else {
                    return false;
                }
            }
            on_expected_line
        });
    }

    if line_byte_index.is_none() {
        return None;
    }

    if column == 1 {
        return line_byte_index;
    }

    let line_byte_index = line_byte_index.unwrap();
    let mut current_column = 1;
    for (byte_index, char) in css_text[line_byte_index..].char_indices() {
        if current_column >= column {
            return Some(line_byte_index + byte_index);
        }
        current_column += char.len_utf16() as u32;
    }

    None
}

#[repr(C)]
pub struct CSSToken {
    pub text: nsCString,
    pub token_type: nsCString,
    pub has_unit: bool,
    pub unit: nsCString,
    pub has_number: bool,
    pub number: f32,
    pub has_value: bool,
    pub value: nsCString,
    // line and column at which the token starts
    pub line: u32,
    pub column: u32,
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CSSParser_create(text: &nsACString) -> *mut ParserState {
    let css_text = unsafe { text.as_str_unchecked() };
    let input = Parser::new(&css_text);
    Box::into_raw(Box::new(input.state()))
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CSSParser_destroy(state: *mut ParserState) {
    drop(unsafe { Box::from_raw(state) });
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CSSParser_GetCurrentLine(state: &ParserState) -> u32 {
    return state.source_location().line;
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CSSParser_GetCurrentColumn(state: &ParserState) -> u32 {
    return state.source_location().column;
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_CSSParser_NextToken(
    text: &nsACString,
    state: &mut ParserState,
    css_token: &mut CSSToken,
) -> bool {
    let css_text = unsafe { text.as_str_unchecked() };
    let mut input = Parser::new(&css_text);
    input.reset(state);

    let token_start = input.position();
    let location_start = state.source_location();
    let Ok(token) = &input.next_including_whitespace_and_comments() else {
        return false;
    };

    let token_type = match *token {
        Token::Ident(_) => "Ident",
        Token::AtKeyword(_) => "AtKeyword",
        Token::Hash(_) => "Hash",
        Token::IDHash(_) => "IDHash",
        Token::QuotedString(_) => "QuotedString",
        Token::UnquotedUrl(_) => "UnquotedUrl",
        Token::Delim(_) => "Delim",
        Token::Number { .. } => "Number",
        Token::Percentage { .. } => "Percentage",
        Token::Dimension { .. } => "Dimension",
        Token::WhiteSpace(_) => "WhiteSpace",
        Token::Comment(_) => "Comment",
        Token::Colon => "Colon",
        Token::Semicolon => "Semicolon",
        Token::Comma => "Comma",
        Token::IncludeMatch => "IncludeMatch",
        Token::DashMatch => "DashMatch",
        Token::PrefixMatch => "PrefixMatch",
        Token::SuffixMatch => "SuffixMatch",
        Token::SubstringMatch => "SubstringMatch",
        Token::CDO => "CDO",
        Token::CDC => "CDC",
        Token::Function(_) => "Function",
        Token::ParenthesisBlock => "ParenthesisBlock",
        Token::SquareBracketBlock => "SquareBracketBlock",
        Token::CurlyBracketBlock => "CurlyBracketBlock",
        Token::BadUrl(_) => "BadUrl",
        Token::BadString(_) => "BadString",
        Token::CloseParenthesis => "CloseParenthesis",
        Token::CloseSquareBracket => "CloseSquareBracket",
        Token::CloseCurlyBracket => "CloseCurlyBracket",
    };

    let token_value = match *token {
        Token::Ident(value) |
        Token::AtKeyword(value) |
        Token::Hash(value) |
        Token::IDHash(value) |
        Token::QuotedString(value) |
        Token::UnquotedUrl(value) |
        Token::Function(value) |
        Token::BadUrl(value) |
        Token::BadString(value) => {
            let mut text = nsCString::new();
            text.assign(value.as_bytes());
            Some(text)
        },
        // value is a str here, we need a different branch to handle it
        Token::Comment(value) => {
            let mut text = nsCString::new();
            text.assign(value.as_bytes());
            Some(text)
        },
        // Delim and WhiteSpace also have value, but they will be similar to text, so don't
        // include them
        Token::Delim(_) |
        Token::WhiteSpace(_) |
        // Number, Percentage and Dimension expose numeric values that will be exposed in `number`
        Token::Number{..}  |
        Token::Percentage{..}  |
        Token::Dimension{..}  |
        // The rest of the tokens don't expose a string value
        Token::Colon |
        Token::Semicolon |
        Token::Comma |
        Token::IncludeMatch |
        Token::DashMatch |
        Token::PrefixMatch |
        Token::SuffixMatch |
        Token::SubstringMatch |
        Token::CDO |
        Token::CDC |
        Token::ParenthesisBlock |
        Token::SquareBracketBlock |
        Token::CurlyBracketBlock |
        Token::CloseParenthesis |
        Token::CloseSquareBracket |
        Token::CloseCurlyBracket => None
    };

    let token_unit = match *token {
        Token::Dimension { unit, .. } => {
            let mut unit_text = nsCString::new();
            unit_text.assign(unit.as_bytes());
            Some(unit_text)
        },
        _ => None,
    };

    let token_number = match *token {
        Token::Dimension { value, .. } => Some(value),
        Token::Number { value, .. } => Some(value),
        Token::Percentage { unit_value, .. } => Some(unit_value),
        _ => None,
    };
    css_token.has_number = token_number.is_some();
    if css_token.has_number {
        css_token.number = *token_number.unwrap();
    }

    let need_to_parse_nested_block = match *token {
        Token::Function(_)
        | Token::ParenthesisBlock
        | Token::CurlyBracketBlock
        | Token::SquareBracketBlock => true,
        _ => false,
    };

    let mut text = nsCString::new();
    text.assign(&input.slice_from(token_start));

    css_token.text = text;
    css_token.token_type = token_type.into();
    css_token.has_value = token_value.is_some();
    if css_token.has_value {
        css_token.value = token_value.unwrap();
    }
    css_token.has_unit = token_unit.is_some();
    if css_token.has_unit {
        css_token.unit = token_unit.unwrap();
    }

    css_token.line = location_start.line;
    css_token.column = location_start.column;

    if need_to_parse_nested_block {
        let _ = input.parse_nested_block(|i| -> Result<(), CssParseError<BasicParseError>> {
            *state = i.state();
            Ok(())
        });
    } else {
        *state = input.state();
    }

    return true;
}

/// Result of resolving an anchor positioning function.
#[repr(u8)]
pub enum AnchorPositioningFunctionResolution {
    /// Anchor function invalid.
    Invalid,
    /// Anchor function resolved to a reference to fallback.
    ResolvedReference(*const computed::LengthPercentage),
    /// Anchor function resolved to a value.
    Resolved(computed::LengthPercentage),
}

fn resolve_anchor_function(
    func: &AnchorFunction,
    params: &AnchorPosOffsetResolutionParams,
    prop_side: PhysicalSide,
) -> AnchorPositioningFunctionResolution {
    if !func.valid_for(prop_side, params.mBaseParams.mPosition) {
        return resolve_inset_fallback(func.fallback.as_ref(), params, prop_side);
    }
    let result = AnchorFunction::resolve(&func.target_element, &func.side, prop_side, params);
    match result {
        Ok(l) => {
            AnchorPositioningFunctionResolution::Resolved(computed::LengthPercentage::new_length(l))
        },
        Err(()) => resolve_inset_fallback(func.fallback.as_ref(), params, prop_side),
    }
}

fn resolve_inset_fallback(
    fallback: Option<&computed::Inset>,
    params: &AnchorPosOffsetResolutionParams,
    prop_side: PhysicalSide,
) -> AnchorPositioningFunctionResolution {
    use style::values::computed::length_percentage::Unpacked;
    let Some(fallback) = fallback else {
        return AnchorPositioningFunctionResolution::Invalid;
    };
    match fallback {
        computed::Inset::Auto => AnchorPositioningFunctionResolution::Invalid,
        computed::Inset::LengthPercentage(lp) => {
            AnchorPositioningFunctionResolution::ResolvedReference(lp as *const _)
        },
        computed::Inset::AnchorSizeFunction(f) => do_resolve_anchor_size(
            f,
            params,
            AllowAnchorPosResolutionInCalcPercentage::Both(prop_side),
        ),
        computed::Inset::AnchorFunction(f) => resolve_anchor_function(f, params, prop_side),
        computed::Inset::AnchorContainingCalcFunction(clp) => {
            let Unpacked::Calc(clp) = clp.unpack() else {
                return AnchorPositioningFunctionResolution::ResolvedReference(clp as *const _);
            };
            match clp.resolve_anchor(
                AllowAnchorPosResolutionInCalcPercentage::Both(prop_side),
                params,
            ) {
                Ok((node, clamping_mode)) => AnchorPositioningFunctionResolution::Resolved(
                    computed::LengthPercentage::new_calc(node, clamping_mode),
                ),
                Err(_) => AnchorPositioningFunctionResolution::Invalid,
            }
        },
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveAnchorFunction(
    func: &AnchorFunction,
    params: &AnchorPosOffsetResolutionParams,
    prop_side: PhysicalSide,
    out: &mut AnchorPositioningFunctionResolution,
) {
    *out = resolve_anchor_function(func, params, prop_side);
}

trait AnchorSizeFallbackResolver {
    fn resolve_fallback(
        fallback: Option<&Self>,
        params: &AnchorPosOffsetResolutionParams,
        allowed: AllowAnchorPosResolutionInCalcPercentage,
    ) -> AnchorPositioningFunctionResolution;
}

impl AnchorSizeFallbackResolver for computed::Inset {
    fn resolve_fallback(
        fallback: Option<&Self>,
        params: &AnchorPosOffsetResolutionParams,
        allowed: AllowAnchorPosResolutionInCalcPercentage,
    ) -> AnchorPositioningFunctionResolution {
        let Some(fallback) = fallback else {
            return AnchorPositioningFunctionResolution::Invalid;
        };
        match fallback {
            computed::Inset::Auto => AnchorPositioningFunctionResolution::Invalid,
            computed::Inset::LengthPercentage(lp) => {
                AnchorPositioningFunctionResolution::ResolvedReference(lp as *const _)
            },
            computed::Inset::AnchorFunction(f) => {
                let side = match allowed {
                    AllowAnchorPosResolutionInCalcPercentage::Both(s) => s,
                    AllowAnchorPosResolutionInCalcPercentage::AnchorSizeOnly(_) => {
                        return AnchorPositioningFunctionResolution::Invalid;
                    },
                };
                resolve_anchor_function(f, params, side)
            },
            computed::Inset::AnchorSizeFunction(f) => do_resolve_anchor_size(f, params, allowed),
            computed::Inset::AnchorContainingCalcFunction(clp) => {
                let Unpacked::Calc(clp) = clp.unpack() else {
                    return AnchorPositioningFunctionResolution::ResolvedReference(clp as *const _);
                };
                match clp.resolve_anchor(allowed, &params) {
                    Ok((node, clamping_mode)) => AnchorPositioningFunctionResolution::Resolved(
                        computed::LengthPercentage::new_calc(node, clamping_mode),
                    ),
                    Err(_) => AnchorPositioningFunctionResolution::Invalid,
                }
            },
        }
    }
}

impl AnchorSizeFallbackResolver for computed::Margin {
    fn resolve_fallback(
        fallback: Option<&Self>,
        params: &AnchorPosOffsetResolutionParams,
        allowed: AllowAnchorPosResolutionInCalcPercentage,
    ) -> AnchorPositioningFunctionResolution {
        let Some(fallback) = fallback else {
            return AnchorPositioningFunctionResolution::Invalid;
        };
        match fallback {
            computed::Margin::Auto => AnchorPositioningFunctionResolution::Invalid,
            computed::Margin::LengthPercentage(lp) => {
                AnchorPositioningFunctionResolution::ResolvedReference(lp as *const _)
            },
            computed::Margin::AnchorSizeFunction(f) => do_resolve_anchor_size(f, params, allowed),
            computed::Margin::AnchorContainingCalcFunction(clp) => {
                let Unpacked::Calc(clp) = clp.unpack() else {
                    return AnchorPositioningFunctionResolution::ResolvedReference(clp as *const _);
                };
                match clp.resolve_anchor(allowed, &params) {
                    Ok((node, clamping_mode)) => AnchorPositioningFunctionResolution::Resolved(
                        computed::LengthPercentage::new_calc(node, clamping_mode),
                    ),
                    Err(_) => AnchorPositioningFunctionResolution::Invalid,
                }
            },
        }
    }
}

impl AnchorSizeFallbackResolver for computed::Size {
    fn resolve_fallback(
        fallback: Option<&Self>,
        params: &AnchorPosOffsetResolutionParams,
        allowed: AllowAnchorPosResolutionInCalcPercentage,
    ) -> AnchorPositioningFunctionResolution {
        let Some(fallback) = fallback else {
            return AnchorPositioningFunctionResolution::Invalid;
        };
        match fallback {
            computed::Size::Auto
            | computed::Size::MaxContent
            | computed::Size::MinContent
            | computed::Size::FitContent
            | computed::Size::MozAvailable
            | computed::Size::WebkitFillAvailable
            | computed::Size::Stretch
            | computed::Size::FitContentFunction(_) => AnchorPositioningFunctionResolution::Invalid,
            computed::Size::LengthPercentage(lp) => {
                AnchorPositioningFunctionResolution::ResolvedReference(&lp.0 as *const _)
            },
            computed::Size::AnchorSizeFunction(f) => do_resolve_anchor_size(f, params, allowed),
            computed::Size::AnchorContainingCalcFunction(clp) => {
                let Unpacked::Calc(clp) = clp.0.unpack() else {
                    return AnchorPositioningFunctionResolution::ResolvedReference(
                        &clp.0 as *const _,
                    );
                };
                match clp.resolve_anchor(allowed, &params) {
                    Ok((node, clamping_mode)) => AnchorPositioningFunctionResolution::Resolved(
                        computed::LengthPercentage::new_calc(node, clamping_mode),
                    ),
                    Err(_) => AnchorPositioningFunctionResolution::Invalid,
                }
            },
        }
    }
}

impl AnchorSizeFallbackResolver for computed::MaxSize {
    fn resolve_fallback(
        fallback: Option<&Self>,
        params: &AnchorPosOffsetResolutionParams,
        allowed: AllowAnchorPosResolutionInCalcPercentage,
    ) -> AnchorPositioningFunctionResolution {
        let Some(fallback) = fallback else {
            return AnchorPositioningFunctionResolution::Invalid;
        };
        match fallback {
            computed::MaxSize::None
            | computed::MaxSize::MaxContent
            | computed::MaxSize::MinContent
            | computed::MaxSize::FitContent
            | computed::MaxSize::MozAvailable
            | computed::MaxSize::WebkitFillAvailable
            | computed::MaxSize::Stretch
            | computed::MaxSize::FitContentFunction(_) => {
                AnchorPositioningFunctionResolution::Invalid
            },
            computed::MaxSize::LengthPercentage(lp) => {
                AnchorPositioningFunctionResolution::ResolvedReference(&lp.0 as *const _)
            },
            computed::MaxSize::AnchorSizeFunction(f) => do_resolve_anchor_size(f, params, allowed),
            computed::MaxSize::AnchorContainingCalcFunction(clp) => {
                let Unpacked::Calc(clp) = clp.0.unpack() else {
                    return AnchorPositioningFunctionResolution::ResolvedReference(
                        &clp.0 as *const _,
                    );
                };
                match clp.resolve_anchor(allowed, &params) {
                    Ok((node, clamping_mode)) => AnchorPositioningFunctionResolution::Resolved(
                        computed::LengthPercentage::new_calc(node, clamping_mode),
                    ),
                    Err(_) => AnchorPositioningFunctionResolution::Invalid,
                }
            },
        }
    }
}

fn do_resolve_anchor_size<Value: AnchorSizeFallbackResolver>(
    func: &GenericAnchorSizeFunction<Value>,
    params: &AnchorPosOffsetResolutionParams,
    allowed: AllowAnchorPosResolutionInCalcPercentage,
) -> AnchorPositioningFunctionResolution {
    use style::values::computed::length::resolve_anchor_size;
    if !func.valid_for(params.mBaseParams.mPosition) {
        return Value::resolve_fallback(func.fallback.as_ref(), params, allowed);
    }
    let result = resolve_anchor_size(
        &func.target_element,
        allowed.to_axis(),
        func.size,
        &params.mBaseParams,
    );
    match result {
        Ok(l) => {
            AnchorPositioningFunctionResolution::Resolved(computed::LengthPercentage::new_length(l))
        },
        Err(()) => return Value::resolve_fallback(func.fallback.as_ref(), params, allowed),
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveAnchorSizeFunctionForInset(
    func: &GenericAnchorSizeFunction<computed::Inset>,
    params: &AnchorPosOffsetResolutionParams,
    prop_axis: PhysicalAxis,
    out: &mut AnchorPositioningFunctionResolution,
) {
    *out = do_resolve_anchor_size(
        func,
        params,
        AllowAnchorPosResolutionInCalcPercentage::AnchorSizeOnly(prop_axis),
    );
}

fn offset_params_from_base_params(
    params: &AnchorPosResolutionParams,
) -> AnchorPosOffsetResolutionParams {
    AnchorPosOffsetResolutionParams {
        mCBSize: ptr::null(),
        mBaseParams: AnchorPosResolutionParams {
            mFrame: params.mFrame,
            mPosition: params.mPosition,
            mCache: params.mCache,
            mAutoResolutionOverrideParams: params.mAutoResolutionOverrideParams,
        },
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveAnchorSizeFunctionForMargin(
    func: &GenericAnchorSizeFunction<computed::Margin>,
    params: &AnchorPosResolutionParams,
    prop_axis: PhysicalAxis,
    out: &mut AnchorPositioningFunctionResolution,
) {
    *out = do_resolve_anchor_size(
        func,
        &offset_params_from_base_params(params),
        AllowAnchorPosResolutionInCalcPercentage::AnchorSizeOnly(prop_axis),
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveAnchorSizeFunctionForSize(
    func: &GenericAnchorSizeFunction<computed::Size>,
    params: &AnchorPosResolutionParams,
    prop_axis: PhysicalAxis,
    out: &mut AnchorPositioningFunctionResolution,
) {
    *out = do_resolve_anchor_size(
        func,
        &offset_params_from_base_params(params),
        AllowAnchorPosResolutionInCalcPercentage::AnchorSizeOnly(prop_axis),
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolveAnchorSizeFunctionForMaxSize(
    func: &GenericAnchorSizeFunction<computed::MaxSize>,
    params: &AnchorPosResolutionParams,
    prop_axis: PhysicalAxis,
    out: &mut AnchorPositioningFunctionResolution,
) {
    *out = do_resolve_anchor_size(
        func,
        &offset_params_from_base_params(params),
        AllowAnchorPosResolutionInCalcPercentage::AnchorSizeOnly(prop_axis),
    );
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_PhysicalizePositionArea(
    area: &mut PositionArea,
    cb_wm: &WritingMode,
    self_wm: &WritingMode,
) {
    *area = area.to_physical(*cb_wm, *self_wm);
}

/// https://drafts.csswg.org/css-anchor-position-1/#position-area-alignment
#[unsafe(no_mangle)]
pub extern "C" fn Servo_ResolvePositionAreaSelfAlignment(
    area: &PositionArea,
    axis: LogicalAxis,
    cb_wm: &WritingMode,
    self_wm: &WritingMode,
    out: &mut AlignFlags,
) {
    // As well as converting `area` and `axis` to the same form for comparison
    // this also makes sure `area`'s second keyword is explicit (not none).
    let physical_area = area.to_physical(*cb_wm, *self_wm);
    let physical_axis = axis.to_physical(*cb_wm);
    let area_keyword = match physical_axis {
        PhysicalAxis::Horizontal => physical_area.first,
        PhysicalAxis::Vertical => physical_area.second,
    };
    // Note that area_keyword is a physical value (left/right/top/bottom).
    let Some(align) = area_keyword.to_self_alignment(axis, cb_wm) else {
        debug_assert!(
            false,
            "ResolvePositionAreaSelfAlignment called on {:?}",
            area
        );
        return;
    };
    *out = align;
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_GetShadowRootForScoped(
    element: &RawGeckoElement,
    scope: CascadeLevel,
) -> *const RawShadowRoot {
    let element = GeckoElement(element);
    scope
        .get_shadow_root_for_scoped(element)
        .map_or(ptr::null(), |sr| sr.0 as *const _)
}

fn compute_arbritrary_substitution_functions(
    property_id: Option<PropertyIdRef>,
    string: &str,
    element: GeckoElement,
    style: &ComputedValues,
    data: &PerDocumentStyleDataImpl,
    parser_context: &ParserContext,
    context: &Context,
) -> Option<String> {
    use style::custom_properties::VariableValue;
    use style::properties::ARBITRARY_SUBSTITUTION_FUNCTIONS;

    let mut parser = Parser::new(&string);

    // Let's check if we have substitution functions (`var()`, `attr()`, `env()`) to handle.
    parser.look_for_arbitrary_substitution_functions(ARBITRARY_SUBSTITUTION_FUNCTIONS);
    let Ok(variable_value) = VariableValue::parse(parser_context, &mut parser) else {
        return None;
    };

    if !parser.seen_arbitrary_substitution_functions() || !variable_value.has_references() {
        return None;
    }

    // Build the attributes Map that ComputedSubstitutionFunctions needs
    let stylist = &data.stylist;
    let mut attribute_tracker = AttributeTracker::new(&element);
    let mut substitution_functions = custom_properties::ComputedSubstitutionFunctions::new(
        Some(style.custom_properties().clone()),
        None,
    );
    let attributes: style::custom_properties_map::OwnMap = variable_value
        .references
        .refs
        .iter()
        .filter_map(|reference| {
            let style::substitution::SubstitutionFunction::Attr(attr) = &reference.function else {
                return None;
            };
            let mut replacement_context = style::substitution::SubstitutionReplacementContext::new(
                None,
                &substitution_functions,
                stylist,
                context,
                &mut attribute_tracker,
                parser_context.url_data,
            );
            let arg = attr.replace_arg(&variable_value, &mut replacement_context);
            let arg = arg.value.filter(|arg| arg.has_type())?;
            let value = arg
                .name
                .value_for_cycle_resolution(&mut replacement_context, &variable_value.url_data)
                .ok()?;
            Some((arg.name.name.clone(), Some(value)))
        })
        .collect();
    substitution_functions.attributes = attributes;

    let Ok(result) = style::substitution::substitute(
        &variable_value,
        property_id,
        &substitution_functions,
        stylist,
        &context,
        &mut attribute_tracker,
    ) else {
        return None;
    };

    Some(result.css.to_string())
}

struct ContextForSubstitution<'a> {
    element: GeckoElement<'a>,
    is_pseudo: bool,
    parent_style: Option<Arc<ComputedValues>>,
    conditions: RuleCacheConditions,
    tree_counting_caches: TreeCountingCaches,
}

impl<'a> ContextForSubstitution<'a> {
    fn new(element: GeckoElement<'a>, pseudo_type: PseudoStyleType) -> Self {
        let pseudo = PseudoElement::from_pseudo_type(pseudo_type, None);
        let parent_element = if pseudo.is_none() {
            element.inheritance_parent()
        } else {
            Some(element)
        };
        let parent_style = parent_element
            .as_ref()
            .and_then(|e| e.borrow_data())
            .map(|d| d.styles.primary().clone());
        Self {
            element,
            is_pseudo: pseudo.is_some(),
            parent_style,
            conditions: Default::default(),
            tree_counting_caches: Default::default(),
        }
    }

    fn computed_context<'b>(
        &'b mut self,
        data: &'b PerDocumentStyleDataImpl,
        style: &'b ComputedValues,
    ) -> Context<'b> {
        create_context_for_animation(
            data,
            style,
            self.parent_style.as_deref(),
            /* for_smil_animation = */ false,
            &mut self.conditions,
            ContainerSizeQuery::for_element(
                self.element,
                self.parent_style.as_deref(),
                self.is_pseudo,
            ),
            &self.element,
            &mut self.tree_counting_caches,
        )
    }
}

fn dummy_author_style_rule_context() -> ParserContext<'static> {
    ParserContext::new(
        Origin::Author,
        unsafe { dummy_url_data() },
        Some(CssRuleType::Style),
        ParsingMode::DEFAULT,
        QuirksMode::NoQuirks,
        /* namespaces = */ Default::default(),
        None,
        None,
        /* attr_taint */ Default::default(),
    )
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetSubstitutedValue(
    property: &nsACString,
    str: &nsACString,
    raw_element: &RawGeckoElement,
    pseudo_type: PseudoStyleType,
    style: &ComputedValues,
    raw_data: &PerDocumentStyleData,
    out: &mut nsACString,
) {
    let element = GeckoElement(raw_element);
    let data = raw_data.borrow();
    let mut context = ContextForSubstitution::new(element, pseudo_type);
    let parser_context = dummy_author_style_rule_context();

    let property = unsafe { property.as_str_unchecked() };
    let property_id = PropertyId::parse(&property, &parser_context).ok();
    let property_id_ref = property_id.as_ref().map(PropertyIdRef::from);

    match compute_arbritrary_substitution_functions(
        property_id_ref,
        unsafe { str.as_str_unchecked() },
        element,
        style,
        &data,
        &parser_context,
        &context.computed_context(&data, style),
    ) {
        Some(s) => out.assign(&s),
        // Return null when the computation couldn't be done so we can differentiate
        // from valid empty strings.
        None => out.set_is_void(true),
    };
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetComputationStepsSupportedCSSFunctions(
    out: &mut nsTArray<nsCString>,
) {
    use style::properties::ARBITRARY_SUBSTITUTION_FUNCTIONS;
    use style::substitution::SubstitutionFunctionKind;
    use style::values::specified::calc::MathFunction;

    for func in ARBITRARY_SUBSTITUTION_FUNCTIONS {
        if SubstitutionFunctionKind::from_ident(func).is_ok() {
            out.push(nsCString::from(*func));
        }
    }
    for func in MathFunction::variants() {
        out.push(nsCString::from(func.as_ref()));
    }
}

#[derive(Clone)]
enum ComputationStepComponent<'a> {
    Node(style::values::specified::calc::CalcNode),
    String(&'a str),
}

#[unsafe(no_mangle)]
pub unsafe extern "C" fn Servo_GetComputationSteps(
    property: &nsACString,
    string: &nsACString,
    raw_element: &RawGeckoElement,
    pseudo_type: PseudoStyleType,
    style: &ComputedValues,
    raw_data: &PerDocumentStyleData,
    // The percentage basis for the property the expression is used for, in CSS pixels.
    // This will be NaN if we couldn't compute the percentage basis (see GetPercentageBasisFor in InspectorUtils.cpp)
    percentage_basis: f32,
    out: &mut nsTArray<nsCString>,
) {
    use style::values::generics::calc::SimplificationResult;
    use style::values::specified::calc::{CalcNode, CalcParseFlags, CalcPercentageLeaf, Leaf};

    let property = unsafe { property.as_str_unchecked() };
    let string = unsafe { string.as_str_unchecked() };
    let mut parser_context = dummy_author_style_rule_context();
    let property_id = PropertyId::parse(&property, &parser_context).ok();
    let mut substituted = None;
    let mut last_computation_step_string;
    let element = GeckoElement(raw_element);
    let data = raw_data.borrow();
    let mut context = ContextForSubstitution::new(element, pseudo_type);
    let context = context.computed_context(&data, style);

    let property_id_ref = property_id.as_ref().map(PropertyIdRef::from);

    let substitution_result = parser_context.with_property_id(property_id_ref, |parser_context| {
        compute_arbritrary_substitution_functions(
            property_id_ref,
            &string,
            element,
            style,
            &data,
            parser_context,
            &context,
        )
    });
    if let Some(s) = substitution_result {
        // We successfully substituted, let's add the initial string to the result array
        out.push(nsCString::from(string));
        // …as well as the substituted string.
        out.push(nsCString::from(&s));
        substituted = Some(s.clone());
    };

    let substituted_str = substituted.as_deref().unwrap_or(&string);
    let mut parser = Parser::new(substituted_str);

    let mut components: Vec<ComputationStepComponent> = Vec::new();

    parser_context.with_property_id(property_id_ref, |parser_context| {
        let flags = CalcParseFlags {
            percentage_context: PercentageContext::allowed(),
            in_place_operations: CalcNodeParseInPlaceOperations::No,
            ..Default::default()
        };

        // First we want to parse the whole expression to fill the `components` Vec,
        // so we can handle space and comma separated expressions
        while !parser.is_exhausted() {
            let parser_start_pos = parser.position();
            let Ok(token) = parser.next_including_whitespace_and_comments() else {
                break;
            };

            let node = match token {
                Token::Comment(_) => continue,
                Token::Function(name) => match CalcNode::math_function(&parser_context, name) {
                    Ok(math_func) => {
                        CalcNode::parse(&parser_context, &mut parser, math_func, flags).ok()
                    },
                    Err(_) => {
                        // This isn't a function we support, we just want to move until
                        // the closing parenthesis so we can put the whole function text
                        // in the ComputationStepComponent::String item.
                        let _ = parser.parse_nested_block(
                            |_| -> Result<(), CssParseError<BasicParseError>> { Ok(()) },
                        );
                        None
                    },
                },
                Token::Percentage { unit_value, .. } => Some(CalcNode::Leaf(Leaf::Percentage(
                    CalcPercentageLeaf::new(*unit_value, Optional::None),
                ))),
                Token::Dimension { value, unit, .. } => {
                    NoCalcLength::parse_dimension_with_context(&parser_context, *value, unit)
                        .ok()
                        .map(|length| CalcNode::Leaf(Leaf::Length(length)))
                },
                _ => None,
            };

            components.push(match node {
                Some(node) => ComputationStepComponent::Node(node),
                None => ComputationStepComponent::String(parser.slice_from(parser_start_pos)),
            });
        }
    });

    if components.is_empty()
        || (
            // if the expression wasn't substituted, and all the components are strings,
            // i.e. we can't compute any steps, then we shouldn't return anything.
            substituted.is_none()
                && components
                    .iter()
                    .all(|c| matches!(c, ComputationStepComponent::String(_)))
        )
    {
        return;
    }

    // The serialized components are the baseline to detect whether a later step changed something.
    let value = computation_steps_components_vec_to_css_string(&components);

    // If we didn't perform a substitution, we need to add the original string to the
    // output (if we did a substitution, the original string was already added to `out`)
    if substituted.is_none() {
        // `value` is the serialized version of `string`, which can be different from the
        // authored expression (for example `round(Infinity) will serialize as `round(infinity, 1)`).
        // We only want to put `string` in the array if it's significantly different (as in, it
        // should have more differences than juste whitespace/casing).
        if value.replace(" ", "").to_lowercase() != string.replace(" ", "").to_lowercase() {
            out.push(nsCString::from(string));
        }
        out.push(nsCString::from(&value));
    }
    last_computation_step_string = value;

    // Then we'll go over all the components so we can compute steps for the
    // ComputationStepComponent::Node items.
    for i in 0..components.len() {
        let ComputationStepComponent::Node(mut node) = components[i].clone() else {
            // No need to do anything if we have a ComputationStepComponent::String
            continue;
        };

        // Go through the leaves so we have consistent units to run the computation
        node = node.map_leaves(|leaf| match *leaf {
            Leaf::Percentage(p) => {
                // If percentage_basis is NaN, that means we couldn't compute it (see
                // InspectorUtils.cpp `GetPercentageBasisFor`).
                if percentage_basis.is_nan() {
                    return leaf.clone();
                }

                Leaf::Length(NoCalcLength::from_px(p.get() * percentage_basis))
            },
            Leaf::Length(l) => {
                let result = l.to_computed_value(&context);
                Leaf::Length(NoCalcLength::from_computed_value(&result))
            },
            Leaf::TreeCountingFunction(t) => {
                let result = t.to_computed_value(&context) as f32;
                Leaf::Number(NoCalcNumber::from_computed_value(&result))
            },
            Leaf::RandomKey(ref key) => {
                let base_value = *key.to_computed_value(&context) as f32;
                Leaf::Number(NoCalcNumber::from_computed_value(&base_value))
            },
            ref l => l.clone(),
        });

        // Swap the current item in the Vec with the new node so we can get the correct
        // step string from computation_steps_components_vec_to_css_string.
        components[i] = ComputationStepComponent::Node(node.clone());
        let computation_step_string = computation_steps_components_vec_to_css_string(&components);
        if computation_step_string != last_computation_step_string {
            last_computation_step_string = computation_step_string.clone();
            out.push(nsCString::from(&computation_step_string));
        }

        // We don't want to call node.simplify_and_sort() since it simplifies the whole tree
        // in one swoop. We do want to have it done incrementally to have the different steps.
        // So until we get a single leaf…
        while node.as_leaf().is_none() {
            // …use visit_depth_first to get to the first inner non-leaf node
            let mut res = SimplificationResult::Unchanged;
            node.visit_depth_first(|n| {
                // we don't have a way to stop this function to be called, so just bail
                // out when we already handled a node
                if matches!(res, SimplificationResult::Simplified) {
                    return;
                }

                if n.as_leaf().is_none() {
                    res = n.simplify_and_sort_direct_children();
                }
            });

            // If we didn't simplify any node during the last call to visit_depth_first,
            // consider we can't do better and break out of the loop
            match res {
                SimplificationResult::Unchanged => {
                    break;
                },
                SimplificationResult::Simplified => {
                    // Swap the current item in the Vec with the new node so we can get the correct
                    // step string from computation_steps_components_vec_to_css_string.
                    components[i] = ComputationStepComponent::Node(node.clone());

                    // If we did simplify something, we have a new step to put in our
                    // output
                    let computation_step_string =
                        computation_steps_components_vec_to_css_string(&components);
                    if computation_step_string != last_computation_step_string {
                        last_computation_step_string = computation_step_string.clone();
                        out.push(nsCString::from(&computation_step_string));
                    }
                },
            }
        }
    }
}

fn computation_steps_components_vec_to_css_string(vec: &[ComputationStepComponent]) -> String {
    vec.iter()
        .map(|component| match component {
            ComputationStepComponent::Node(node) => match node.as_leaf() {
                Some(l) => l.to_css_string(),
                None => node.to_css_string(),
            },
            ComputationStepComponent::String(s) => s.to_string(),
        })
        .collect()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_TextTransform_Case(text_transform: TextTransform) -> TextTransformCase {
    text_transform.case()
}

#[unsafe(no_mangle)]
pub extern "C" fn Servo_RuleType_Supports_Declarations(rule_type: CssRuleType) -> bool {
    rule_type == CssRuleType::NestedDeclarations
        || CssRuleTypes::from(rule_type).allows_declarations()
}
