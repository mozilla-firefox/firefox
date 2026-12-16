/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

//! Traversing the DOM tree; the bloom filter.

use crate::context::{ElementCascadeInputs, SharedStyleContext, StyleContext};
use crate::data::{ElementData, ElementDataFlags, ElementDataWrapper, ElementStyles, RestyleKind};
use crate::dom::{OpaqueNode, TElement, TNode};
use crate::invalidation::element::restyle_hints::RestyleHint;
use crate::matching::MatchMethods;
use crate::properties::ComputedValues;
use crate::selector_parser::PseudoElement;
use crate::sharing::StyleSharingTarget;
use crate::style_resolver::{
    PseudoElementResolution, ResolvedElementStyles, StyleResolverForElement,
};
use crate::stylist::RuleInclusion;
use crate::traversal_flags::TraversalFlags;
use hashbrown::HashMap;
use selectors::matching::SelectorCaches;
#[cfg(feature = "gecko")]
use selectors::parser::PseudoElement as PseudoElementTrait;
use servo_arc::Arc;
use smallvec::SmallVec;

/// A cache from element reference to known-valid computed style.
pub type UndisplayedStyleCache =
    HashMap<selectors::OpaqueElement, servo_arc::Arc<crate::properties::ComputedValues>>;

/// We use this structure, rather than just returning a boolean from pre_traverse,
/// to enforce that callers process root invalidations before starting the traversal.
pub struct PreTraverseToken<E: TElement>(Option<E>);
impl<E: TElement> PreTraverseToken<E> {
    /// Whether we should traverse children.
    pub fn should_traverse(&self) -> bool {
        self.0.is_some()
    }

    /// Returns the traversal root for the current traversal.
    pub(crate) fn traversal_root(self) -> Option<E> {
        self.0
    }
}

/// A DOM Traversal trait, that is used to generically implement styling for
/// Gecko and Servo.
pub trait DomTraversal<E: TElement>: Sync {
    /// Process `node` on the way down, before its children have been processed.
    ///
    /// The callback is invoked for each child node that should be processed by
    /// the traversal.
    fn process_preorder<F>(
        &self,
        context: &mut StyleContext<E>,
        node: E::ConcreteNode,
        note_child: F,
    ) where
        F: FnMut(E::ConcreteNode);

    /// Process `node` on the way up, after its children have been processed.
    ///
    /// This is only executed if `needs_postorder_traversal` returns true.
    fn process_postorder(&self, contect: &mut StyleContext<E>, node: E::ConcreteNode);

    /// Boolean that specifies whether a bottom up traversal should be
    /// performed.
    ///
    /// If it's false, then process_postorder has no effect at all.
    fn needs_postorder_traversal() -> bool {
        true
    }

    /// Handles the postorder step of the traversal, if it exists, by bubbling
    /// up the parent chain.
    ///
    /// If we are the last child that finished processing, recursively process
    /// our parent. Else, stop. Also, stop at the root.
    ///
    /// Thus, if we start with all the leaves of a tree, we end up traversing
    /// the whole tree bottom-up because each parent will be processed exactly
    /// once (by the last child that finishes processing).
    ///
    /// The only communication between siblings is that they both
    /// fetch-and-subtract the parent's children count. This makes it safe to
    /// call during the parallel traversal.
    fn handle_postorder_traversal(
        &self,
        context: &mut StyleContext<E>,
        root: OpaqueNode,
        mut node: E::ConcreteNode,
        children_to_process: isize,
    ) {
        // If the postorder step is a no-op, don't bother.
        if !Self::needs_postorder_traversal() {
            return;
        }

        if children_to_process == 0 {
            // We are a leaf. Walk up the chain.
            loop {
                self.process_postorder(context, node);
                if node.opaque() == root {
                    break;
                }
                let parent = node.traversal_parent().unwrap();
                let remaining = parent.did_process_child();
                if remaining != 0 {
                    // The parent has other unprocessed descendants. We only
                    // perform postorder processing after the last descendant
                    // has been processed.
                    break;
                }

                node = parent.as_node();
            }
        } else {
            // Otherwise record the number of children to process when the time
            // comes.
            node.as_element()
                .unwrap()
                .store_children_to_process(children_to_process);
        }
    }

    /// Style invalidations happen when traversing from a parent to its children.
    /// However, this mechanism can't handle style invalidations on the root. As
    /// such, we have a pre-traversal step to handle that part and determine whether
    /// a full traversal is needed.
    fn pre_traverse(root: E, shared_context: &SharedStyleContext) -> PreTraverseToken<E> {
        use crate::invalidation::element::state_and_attributes::propagate_dirty_bit_up_to;

        let traversal_flags = shared_context.traversal_flags;

        let mut data = root.mutate_data();
        let mut data = data.as_deref_mut();

        if let Some(ref mut data) = data {
            // Invalidate our style, and that of our siblings and
            // descendants as needed.
            let invalidation_result = data.invalidate_style_if_needed(
                root,
                shared_context,
                None,
                &mut SelectorCaches::default(),
            );

            if invalidation_result.has_invalidated_siblings_or_sibling_descendants() {
                // We need to traverse from the common ancestor of all our siblings. Due to slots,
                // this is basically the shadow host, if we're a shadow host child.
                let actual_root = root.as_node().parent_element_or_host().expect(
                    "How in the world can you invalidate \
                         siblings without a parent?",
                );
                propagate_dirty_bit_up_to(actual_root, root);
                return PreTraverseToken(Some(actual_root));
            }
        }

        let should_traverse =
            Self::element_needs_traversal(root, traversal_flags, data.as_mut().map(|d| &**d));

        // If we're not going to traverse at all, we may need to clear some state off the root
        // (which would normally be done at the end of recalc_style_at).
        if !should_traverse && let Some(ref mut data) = data {
            clear_state_after_traversing(root, data, traversal_flags);
        }

        PreTraverseToken(if should_traverse { Some(root) } else { None })
    }

    /// Returns true if traversal is needed for the given element and subtree.
    fn element_needs_traversal(
        el: E,
        traversal_flags: TraversalFlags,
        data: Option<&ElementData>,
    ) -> bool {
        debug!(
            "element_needs_traversal({:?}, {:?}, {:?})",
            el, traversal_flags, data
        );

        // Unwrap the data.
        let data = match data {
            Some(d) if d.has_styles() => d,
            _ => return true,
        };

        // If the dirty descendants bit is set, we need to traverse no matter
        // what. Skip examining the ElementData.
        if el.has_dirty_descendants() {
            return true;
        }

        // If we have a restyle hint or need to recascade, we need to visit the
        // element.
        //
        // Note that this is different than checking has_current_styles_for_traversal(),
        // since that can return true even if we have a restyle hint indicating
        // that the element's descendants (but not necessarily the element) need
        // restyling.
        if !data.hint.is_empty() {
            return true;
        }

        // Servo uses the post-order traversal for flow construction, so we need
        // to traverse any element with damage so that we can perform fixup /
        // reconstruction on our way back up the tree.
        if cfg!(feature = "servo") && !data.damage.is_empty() {
            return true;
        }

        trace!("{:?} doesn't need traversal", el);
        false
    }

    /// Return the shared style context common to all worker threads.
    fn shared_context(&self) -> &SharedStyleContext<'_>;

    /// Called once per traversal after the sequential tasks it queued have run.
    /// Not called when the traversal queued no task.
    fn after_sequential_tasks(&self, _root: E) {}
}

/// Manually resolve style by sequentially walking up the parent chain to the
/// first styled Element, ignoring pending restyles. The resolved style is made
/// available via a callback, and can be dropped by the time this function
/// returns in the display:none subtree case.
pub fn resolve_style<E>(
    context: &mut StyleContext<E>,
    element: E,
    rule_inclusion: RuleInclusion,
    pseudo: Option<&PseudoElement>,
    mut undisplayed_style_cache: Option<&mut UndisplayedStyleCache>,
) -> ElementStyles
where
    E: TElement,
{
    debug_assert!(
        rule_inclusion == RuleInclusion::DefaultOnly
            || pseudo.is_some_and(|p| p.is_before_or_after())
            || element.borrow_data().is_none_or(|d| !d.has_styles()),
        "Why are we here?"
    );
    debug_assert!(
        rule_inclusion == RuleInclusion::All || undisplayed_style_cache.is_none(),
        "can't use the cache for default styles only"
    );

    let mut ancestors_requiring_style_resolution = SmallVec::<[E; 16]>::new();

    // Clear the bloom filter, just in case the caller is reusing TLS.
    context.thread_local.bloom_filter.clear();

    let mut style = None;
    let mut ancestor = element.traversal_parent();
    while let Some(current) = ancestor {
        if rule_inclusion == RuleInclusion::All
            && let Some(data) = current.borrow_data()
            && let Some(ancestor_style) = data.styles.get_primary()
        {
            style = Some(ancestor_style.clone());
            break;
        }
        if let Some(ref mut cache) = undisplayed_style_cache
            && let Some(s) = cache.get(&current.opaque())
        {
            style = Some(s.clone());
            break;
        }
        ancestors_requiring_style_resolution.push(current);
        ancestor = current.traversal_parent();
    }

    if let Some(ancestor) = ancestor {
        context.thread_local.bloom_filter.rebuild(ancestor);
        context.thread_local.bloom_filter.push(ancestor);
    }

    let mut layout_parent_style = style.clone();
    while let Some(style) = layout_parent_style.take() {
        if !style.is_display_contents() {
            layout_parent_style = Some(style);
            break;
        }

        ancestor = ancestor.unwrap().traversal_parent();
        layout_parent_style =
            ancestor.and_then(|a| a.borrow_data().map(|data| data.styles.primary().clone()));
    }

    for ancestor in ancestors_requiring_style_resolution.iter().rev() {
        context.thread_local.bloom_filter.assert_complete(*ancestor);
        context.thread_local.current_dom_depth = context.thread_local.bloom_filter.matching_depth();

        // Actually `PseudoElementResolution` doesn't really matter here.
        // (but it does matter below!).
        let primary_style = StyleResolverForElement::new(
            *ancestor,
            context,
            rule_inclusion,
            PseudoElementResolution::IfApplicable,
        )
        .resolve_primary_style(style.as_deref(), layout_parent_style.as_deref());

        let is_display_contents = primary_style.style().is_display_contents();

        style = Some(primary_style.style.0);
        if !is_display_contents {
            layout_parent_style = style.clone();
        }

        if let Some(ref mut cache) = undisplayed_style_cache {
            cache.insert(ancestor.opaque(), style.clone().unwrap());
        }
        context.thread_local.bloom_filter.push(*ancestor);
    }

    context.thread_local.bloom_filter.assert_complete(element);
    context.thread_local.current_dom_depth = context.thread_local.bloom_filter.matching_depth();
    let styles: ElementStyles = StyleResolverForElement::new(
        element,
        context,
        rule_inclusion,
        PseudoElementResolution::Force,
    )
    .resolve_style(style.as_deref(), layout_parent_style.as_deref())
    .into();

    if let Some(ref mut cache) = undisplayed_style_cache {
        cache.insert(element.opaque(), styles.primary().clone());
    }

    styles
}

/// Calculates the style for a single node.
#[inline]
#[allow(unsafe_code)]
pub fn recalc_style_at<E, D, F>(
    _traversal: &D,
    context: &mut StyleContext<E>,
    element: E,
    data: &mut ElementData,
    note_child: F,
) where
    E: TElement,
    D: DomTraversal<E>,
    F: FnMut(E::ConcreteNode),
{
    let flags = context.shared.traversal_flags;
    let is_initial_style = !data.has_styles();

    context.thread_local.statistics.elements_traversed += 1;
    debug_assert!(
        flags.intersects(TraversalFlags::Forgetful)
            || is_initial_style
            || !element.has_snapshot()
            || element.handled_snapshot(),
        "Should've handled snapshots here already"
    );

    data.before_change_style = None;

    let restyle_kind = data.restyle_kind();
    debug!(
        "recalc_style_at: {:?} (restyle_kind={:?}, dirty_descendants={:?}, data={:?})",
        element,
        restyle_kind,
        element.has_dirty_descendants(),
        data
    );

    let mut child_restyle_hint = RestyleHint::empty();
    let mut is_animation_restyle = false;

    // Compute style for this element if necessary.
    if let Some(restyle_kind) = restyle_kind {
        let result = compute_style(context, element, data, restyle_kind);
        child_restyle_hint = result.child_hint;
        is_animation_restyle = result.animations_changed;

        // If we're restyling this element to display:none, throw away all style
        // data in the subtree.
        if data.styles.is_display_none() {
            debug!(
                "{:?} style is display:none - clearing data from descendants.",
                element
            );
            unsafe {
                clear_descendant_data(element, &mut context.thread_local.detached_element_data);
            }
        }

        // Inform any paint worklets of changed style, to speculatively
        // evaluate the worklet code. In the case that the size hasn't changed,
        // this will result in increased concurrency between script and layout.
        notify_paint_worklet(context, data);
    } else {
        debug_assert!(data.has_styles());
        data.set_traversed_without_styling();
    }

    // Now that matching and cascading is done, clear the bits corresponding to those operations and
    // compute the propagated restyle hint.
    child_restyle_hint |= data.hint.propagate();

    trace!(
        "child_restyle_hint={child_restyle_hint:?}, \
         is_display_none={:?}, implementing_pseudo={:?}",
        data.styles.is_display_none(),
        element.implemented_pseudo_element()
    );

    let has_dirty_descendants_for_this_restyle = element.has_dirty_descendants();

    // Before examining each child individually, try to prove that our children
    // don't need style processing. They need processing if any of the following
    // conditions hold:
    //
    //  * We have the dirty descendants bit.
    //  * We're propagating a restyle hint.
    //  * This is a servo non-incremental traversal.
    //
    // We only do this if we're not a display: none root, since in that case
    // it's useless to style children.
    let traverse_children = (has_dirty_descendants_for_this_restyle
        || !child_restyle_hint.is_empty())
        && !data.styles.is_display_none();

    // Examine our children, and enqueue the appropriate ones for traversal.
    if traverse_children {
        note_children::<E, D, F>(
            context,
            element,
            child_restyle_hint,
            is_animation_restyle,
            is_initial_style,
            note_child,
        );
    } else {
        // Our children are not going to use this, we can drop this now.
        data.before_change_style = None;
    }

    // FIXME(bholley): Make these assertions pass for servo.
    if cfg!(feature = "gecko") && cfg!(debug_assertions) && data.styles.is_display_none() {
        debug_assert!(!element.has_dirty_descendants());
    }

    clear_state_after_traversing(element, data, flags);
}

fn clear_state_after_traversing<E>(element: E, data: &mut ElementData, flags: TraversalFlags)
where
    E: TElement,
{
    data.flags
        .remove(ElementDataFlags::ANCESTOR_ANIMATIONS_CHANGED);
    if flags.intersects(TraversalFlags::Forgetful) {
        data.clear_restyle_flags_and_damage();
        unsafe {
            element.unset_dirty_descendants();
        }
    }
}

/// Computes the before-change style of the element for transitions, which is the old style, with
/// animations updated to the current time, inheriting from the before-change style of the parent.
/// Returns None if the element had no style, or if the before-change style is just the old style.
fn compute_before_change_style<E>(
    context: &mut StyleContext<E>,
    element: E,
    data: &ElementData,
    hint: RestyleHint,
    kind: &RestyleKind,
    new_styles: &ResolvedElementStyles,
) -> Option<Arc<ComputedValues>>
where
    E: TElement,
{
    if !data.has_styles() {
        return None;
    }
    if !hint.has_animation_hint()
        && !data
            .flags
            .contains(ElementDataFlags::ANCESTOR_ANIMATIONS_CHANGED)
    {
        // We don't need to compute a before-change style if neither the element nor any of its
        // ancestors is animating.
        return None;
    }

    // NOTE(emilio): This is tricky. If our rules only changed because of our own animations then
    // cascading the old rules with the animations updated would give us the new style.
    //
    // We can save some work, but also rely on this pointer identity to avoid updating existing
    // transitions on inheritance.
    //
    // We consider the style only changed for animations in the case that:
    //  * We didn't need to selector-match.
    //  * Non-animation replacements didn't change.
    //  * The parent has no before-change-style.
    let rules_changed_only_for_animations = !matches!(*kind, RestyleKind::MatchAndCascade)
        && !hint.intersects(RestyleHint::replacements() - RestyleHint::for_animations());
    if rules_changed_only_for_animations {
        let parent_has_before_change_style = element.inheritance_parent().is_some_and(|p| {
            p.borrow_data()
                .is_some_and(|d| d.before_change_style.is_some())
        });
        if !parent_has_before_change_style {
            return Some(new_styles.primary_style().clone());
        }
    }

    let mut inputs = ElementCascadeInputs::new_from_element_data(data);
    let replacements = hint & RestyleHint::for_animations();
    if !replacements.is_empty() {
        element.replace_rules(replacements, context, &mut inputs);
    }
    Some(
        StyleResolverForElement::new(
            element,
            context,
            RuleInclusion::All,
            PseudoElementResolution::IfApplicable,
        )
        .before_change_style(inputs.primary),
    )
}

/// The result of computing the style of an element.
struct ComputeStyleResult {
    /// The restyle hint for the children of the element.
    child_hint: RestyleHint,
    animations_changed: bool,
}

/// Computes the style of the element.
fn compute_style<E>(
    context: &mut StyleContext<E>,
    element: E,
    data: &mut ElementData,
    kind: RestyleKind,
) -> ComputeStyleResult
where
    E: TElement,
{
    use crate::data::RestyleKind::*;

    context.thread_local.statistics.elements_styled += 1;
    debug!("compute_style: {:?} (kind={:?})", element, kind);

    let hint = data.hint;

    if data.has_styles() {
        data.set_restyled();
    }

    let mut important_rules_changed = false;
    let new_styles = match kind {
        MatchAndCascade => {
            // Ensure the bloom filter is up to date.
            context
                .thread_local
                .bloom_filter
                .insert_parents_recovering(element, context.thread_local.current_dom_depth);

            context.thread_local.bloom_filter.assert_complete(element);
            debug_assert_eq!(
                context.thread_local.bloom_filter.matching_depth(),
                context.thread_local.current_dom_depth
            );

            // This is only relevant for animations as of right now.
            important_rules_changed = true;

            let mut target = StyleSharingTarget::new(element);

            // Now that our bloom filter is set up, try the style sharing
            // cache.
            match target.share_style_if_possible(context) {
                Some(shared_styles) => {
                    context.thread_local.statistics.styles_shared += 1;
                    shared_styles
                },
                None => {
                    context.thread_local.statistics.elements_matched += 1;
                    // Perform the matching and cascading.
                    let new_styles = {
                        let mut resolver = StyleResolverForElement::new(
                            element,
                            context,
                            RuleInclusion::All,
                            PseudoElementResolution::IfApplicable,
                        );

                        resolver.resolve_style_with_default_parents()
                    };

                    let dom_depth = context.thread_local.current_dom_depth;
                    context.thread_local.sharing_cache.insert_if_possible(
                        &element,
                        &new_styles.primary,
                        Some(&mut target),
                        dom_depth,
                        context.shared,
                    );

                    new_styles
                },
            }
        },
        CascadeWithReplacements(flags) => {
            // Skipping full matching, load cascade inputs from previous values.
            let mut cascade_inputs = ElementCascadeInputs::new_from_element_data(data);
            important_rules_changed = element.replace_rules(flags, context, &mut cascade_inputs);

            let mut resolver = StyleResolverForElement::new(
                element,
                context,
                RuleInclusion::All,
                PseudoElementResolution::IfApplicable,
            );

            resolver.cascade_styles_with_default_parents(cascade_inputs)
        },
        CascadeOnly => {
            // Skipping full matching, load cascade inputs from previous values.
            let cascade_inputs = ElementCascadeInputs::new_from_element_data(data);

            let new_styles = {
                let mut resolver = StyleResolverForElement::new(
                    element,
                    context,
                    RuleInclusion::All,
                    PseudoElementResolution::IfApplicable,
                );

                resolver.cascade_styles_with_default_parents(cascade_inputs)
            };

            // Insert into the cache, but only if this style isn't reused from a
            // sibling or cousin. Otherwise, recascading a bunch of identical
            // elements would unnecessarily flood the cache with identical entries.
            //
            // This is analogous to the obvious "don't insert an element that just
            // got a hit in the style sharing cache" behavior in the MatchAndCascade
            // handling above.
            //
            // Note that, for the MatchAndCascade path, we still insert elements that
            // shared styles via the rule node, because we know that there's something
            // different about them that caused them to miss the sharing cache before
            // selector matching. If we didn't, we would still end up with the same
            // number of eventual styles, but would potentially miss out on various
            // opportunities for skipping selector matching, which could hurt
            // performance.
            if !new_styles.primary.reused_via_rule_node {
                context.thread_local.sharing_cache.insert_if_possible(
                    &element,
                    &new_styles.primary,
                    None,
                    context.thread_local.current_dom_depth,
                    context.shared,
                );
            }

            new_styles
        },
    };

    let before_change_style =
        compute_before_change_style(context, element, data, hint, &kind, &new_styles);
    let animations_changed = before_change_style.is_some();
    let before_change_style = before_change_style.or_else(|| data.styles.primary.clone());
    let mut child_hint = element.finish_restyle(
        context,
        data,
        new_styles,
        important_rules_changed,
        before_change_style,
    );

    if !element.matches_user_and_content_rules() {
        // We must always cascade native anonymous subtrees, since they
        // may have pseudo-elements underneath that would inherit from the
        // closest non-NAC ancestor instead of us.
        child_hint |= RestyleHint::RECASCADE_SELF;
    }

    ComputeStyleResult {
        child_hint,
        animations_changed,
    }
}

#[cfg(feature = "servo")]
fn notify_paint_worklet<E>(context: &StyleContext<E>, data: &ElementData)
where
    E: TElement,
{
    use crate::values::generics::image::Image;
    use style_traits::ToCss;

    // We speculatively evaluate any paint worklets during styling.
    // This allows us to run paint worklets in parallel with style and layout.
    // Note that this is wasted effort if the size of the node has
    // changed, but in may cases it won't have.
    if let Some(ref values) = data.styles.primary {
        for image in &values.get_background().background_image.0 {
            let (name, arguments) = match *image {
                Image::PaintWorklet(ref worklet) => (&worklet.name, &worklet.arguments),
                _ => continue,
            };
            let painter = match context.shared.registered_speculative_painters.get(name) {
                Some(painter) => painter,
                None => continue,
            };
            let properties = painter
                .properties()
                .iter()
                .filter_map(|(name, id)| id.as_shorthand().err().map(|id| (name, id)))
                .map(|(name, id)| (name.clone(), values.computed_value_to_string(id)))
                .collect();
            let arguments = arguments
                .iter()
                .map(|argument| argument.to_css_string())
                .collect();
            debug!("Notifying paint worklet {}.", painter.name());
            painter.speculatively_draw_a_paint_image(properties, arguments);
        }
    }
}

#[cfg(not(feature = "servo"))]
fn notify_paint_worklet<E>(_context: &StyleContext<E>, _data: &ElementData)
where
    E: TElement,
{
    // The CSS paint API is Servo-only at the moment
}

fn note_children<E, D, F>(
    context: &mut StyleContext<E>,
    element: E,
    child_restyle_hint: RestyleHint,
    is_animation_restyle: bool,
    is_initial_style: bool,
    mut note_child: F,
) where
    E: TElement,
    D: DomTraversal<E>,
    F: FnMut(E::ConcreteNode),
{
    trace!("note_children: {:?}", element);
    let flags = context.shared.traversal_flags;

    if element.may_have_slotted_snapshots() {
        unsafe { element.unset_may_have_slotted_snapshots() };
        if !is_initial_style && element.shadow_root().is_some() {
            invalidate_shadow_host_children(context, element);
        }
    }

    // Loop over all the traversal children.
    for child_node in element.traversal_children() {
        let Some(child) = child_node.as_element() else {
            continue;
        };

        let mut child_data = child.mutate_data();
        let mut child_data = child_data.as_deref_mut();
        trace!(
            " > {:?} -> {:?} + {:?}, pseudo: {:?}",
            child,
            child_data.as_ref().map(|d| d.hint),
            child_restyle_hint,
            child.implemented_pseudo_element()
        );

        if let Some(ref mut child_data) = child_data {
            if is_animation_restyle {
                child_data
                    .flags
                    .insert(ElementDataFlags::ANCESTOR_ANIMATIONS_CHANGED);
            }
            child_data.hint.insert(child_restyle_hint);

            // Handle element snapshots and invalidation of descendants and siblings
            // as needed.
            //
            // NB: This will be a no-op if there's no snapshot.
            child_data.invalidate_style_if_needed(
                child,
                context.shared,
                Some(&context.thread_local.stack_limit_checker),
                &mut context.thread_local.selector_caches,
            );
        }

        if D::element_needs_traversal(child, flags, child_data.map(|d| &*d)) {
            note_child(child_node);

            // Set the dirty descendants bit on the parent as needed, so that we
            // can find elements during the post-traversal.
            //
            // Note that these bits may be cleared again at the bottom of
            // recalc_style_at if requested by the caller.
            if !is_initial_style {
                unsafe {
                    element.set_dirty_descendants();
                }
            }
        }
    }
}

/// Process the snapshots of the light tree children of a shadow host before traversing its flat
/// tree children. Due to slot reordering, a child's sibling invalidations can reach flat tree
/// subtrees that we'd have otherwise already skipped.
fn invalidate_shadow_host_children<E>(context: &mut StyleContext<E>, host: E)
where
    E: TElement,
{
    for child in host.as_node().dom_children() {
        let Some(child) = child.as_element() else {
            continue;
        };
        let Some(mut child_data) = child.mutate_data() else {
            continue;
        };
        child_data.invalidate_style_if_needed(
            child,
            context.shared,
            Some(&context.thread_local.stack_limit_checker),
            &mut context.thread_local.selector_caches,
        );
    }
}

/// Clear style data for all the subtree under `root` (but not for root itself).
///
/// The detached data may be moved into `detached` rather than dropped, see
/// `TElement::clear_data_into`.
///
/// We use a list to avoid unbounded recursion, which we need to avoid in the
/// parallel traversal because the rayon stacks are small.
pub unsafe fn clear_descendant_data<E>(root: E, detached: &mut Vec<Box<ElementDataWrapper>>)
where
    E: TElement,
{
    let mut parents = SmallVec::<[E; 32]>::new();
    parents.push(root);
    while let Some(p) = parents.pop() {
        for kid in p.traversal_children() {
            if let Some(kid) = kid.as_element() {
                // We maintain an invariant that, if an element has data, all its
                // ancestors have data as well.
                //
                // By consequence, any element without data has no descendants with
                // data.
                if kid.has_data() {
                    unsafe {
                        kid.clear_data_into(detached);
                    }
                    parents.push(kid);
                }
            }
        }
    }

    // Make sure not to clear NeedsFrame on the root.
    unsafe {
        root.clear_descendant_bits();
    }
}
