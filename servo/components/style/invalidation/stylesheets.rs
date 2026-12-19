/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

//! A collection of invalidations due to changes in which stylesheets affect a
//! document.

#![deny(unsafe_code)]

use crate::Atom;
use crate::context::QuirksMode;
use crate::data::ElementData;
use crate::derives::*;
use crate::device::Device;
use crate::dom::{TDocument, TElement, TNode};
use crate::invalidation::element::element_wrapper::{ElementSnapshot, ElementWrapper, Snapshots};
use crate::invalidation::element::restyle_hints::RestyleHint;
use crate::selector_map::PrecomputedHashSet;
use crate::selector_parser::{SelectorImpl, Snapshot, SnapshotMap};
use crate::shared_lock::SharedRwLockReadGuard;
use crate::simple_buckets_map::{SimpleBucketKey, SimpleBucketsMap};
use crate::stylesheets::{
    CssRule, CssRuleRef, CustomMediaMap, EffectiveRules, EffectiveRulesIterator, LockedStyleRule,
    StylesheetInDocument,
};
use crate::stylist::CascadeDataDifference;
use crate::values::specified::position::PositionTryFallbacksItem;
use selectors::parser::{Combinator, Selector, SelectorList};

/// The kind of change that happened for a given rule.
#[repr(u32)]
#[derive(Clone, Copy, Debug, Eq, Hash, MallocSizeOf, PartialEq)]
pub enum RuleChangeKind {
    /// Some change in the rule which we don't know about, and could have made
    /// the rule change in any way.
    Generic = 0,
    /// The rule was inserted.
    Insertion,
    /// The rule was removed.
    Removal,
    /// A change in the declarations of a style rule.
    StyleRuleDeclarations,
    /// A change in the declarations of an @position-try rule.
    PositionTryDeclarations,
}

/// Whether we should invalidate just the element, its pseudo-elements too, or the whole subtree
/// within it.
#[derive(Clone, Copy, Debug, Default, Eq, MallocSizeOf, Ord, PartialEq, PartialOrd)]
enum InvalidationKind {
    #[default]
    None = 0,
    Element,
    ElementAndPseudos,
    Scope,
}

impl std::ops::BitOrAssign for InvalidationKind {
    #[inline]
    fn bitor_assign(&mut self, other: Self) {
        *self = std::cmp::max(*self, other);
    }
}

impl InvalidationKind {
    #[inline]
    fn is_scope(self) -> bool {
        matches!(self, Self::Scope)
    }

    fn restyle_hint(self) -> RestyleHint {
        match self {
            Self::None => RestyleHint::empty(),
            // process_invalidations_in_subtree invalidates the pseudo-elements itself.
            Self::Element | Self::ElementAndPseudos => RestyleHint::RESTYLE_SELF,
            Self::Scope => RestyleHint::restyle_subtree(),
        }
    }

    #[inline]
    fn add(&mut self, other: Option<&InvalidationKind>) {
        if let Some(other) = other {
            *self |= *other;
        }
    }
}

/// The nearest enclosing style or scope rule.
enum InvalidationAncestor<'a> {
    Style(&'a LockedStyleRule),
    Scope,
}

/// A set of invalidations due to stylesheet changes.
///
/// TODO(emilio): We might be able to do the same analysis for media query changes too (or even
/// selector changes?) specially now that we take the cascade data difference into account.
#[derive(Debug, Default, MallocSizeOf)]
pub struct StylesheetInvalidationSet {
    buckets: SimpleBucketsMap<InvalidationKind>,
    style_fully_invalid: bool,
    /// The difference between the old and new cascade data, incrementally collected until flush()
    /// returns it.
    pub cascade_data_difference: CascadeDataDifference,
}

impl StylesheetInvalidationSet {
    /// Create an empty `StylesheetInvalidationSet`.
    pub fn new() -> Self {
        Default::default()
    }

    /// Mark the DOM tree styles' as fully invalid.
    pub fn invalidate_fully(&mut self) {
        debug!("StylesheetInvalidationSet::invalidate_fully");
        self.buckets.clear();
        self.style_fully_invalid = true;
    }

    /// Analyze the given stylesheet, and collect invalidations from their rules, in order to avoid
    /// doing a full restyle when we style the document next time.
    pub fn collect_invalidations_for<S>(
        &mut self,
        device: &Device,
        custom_media: &CustomMediaMap,
        stylesheet: &S,
        guard: &SharedRwLockReadGuard,
    ) where
        S: StylesheetInDocument,
    {
        debug!("StylesheetInvalidationSet::collect_invalidations_for");
        if self.style_fully_invalid {
            debug!(" > Fully invalid already");
            return;
        }

        if !stylesheet.enabled() || !stylesheet.is_effective_for_device(device, custom_media, guard)
        {
            debug!(" > Stylesheet was not effective");
            return; // Nothing to do here.
        }

        self.collect_invalidations_for_rules(
            stylesheet
                .contents(guard)
                .effective_rules(device, custom_media, guard),
            guard,
            device,
            device.quirks_mode(),
            None,
        );

        debug!(
            " > resulting class invalidations: {:?}",
            self.buckets.classes
        );
        debug!(" > resulting id invalidations: {:?}", self.buckets.ids);
        debug!(
            " > resulting local name invalidations: {:?}",
            self.buckets.local_names
        );
        debug!(
            " > resulting attribute invalidations: {:?}",
            self.buckets.attributes
        );
        debug!(" > style_fully_invalid: {}", self.style_fully_invalid);
    }

    /// Returns whether there's no invalidation to process.
    pub fn is_empty(&self) -> bool {
        !self.style_fully_invalid
            && self.buckets.is_empty()
            && self.cascade_data_difference.is_empty()
    }

    fn invalidation_kind_for<E>(
        &self,
        element: E,
        snapshot: Option<&Snapshot>,
        quirks_mode: QuirksMode,
    ) -> InvalidationKind
    where
        E: TElement,
    {
        debug_assert!(!self.style_fully_invalid);

        let mut kind = InvalidationKind::None;
        let is_scope = self.buckets.lookup(element, quirks_mode, |entry| {
            kind |= *entry;
            kind.is_scope()
        });
        if is_scope {
            return kind;
        }

        let Some(snapshot) = snapshot else {
            return kind;
        };

        if !self.buckets.classes.is_empty() {
            snapshot.each_class(|c| {
                kind.add(self.buckets.classes.get(c, quirks_mode));
            });

            if kind.is_scope() {
                return kind;
            }
        }

        if !self.buckets.ids.is_empty()
            && let Some(old_id) = snapshot.id_attr()
        {
            kind.add(self.buckets.ids.get(old_id, quirks_mode));
            if kind.is_scope() {
                return kind;
            }
        }

        if !self.buckets.attributes.is_empty() {
            snapshot.each_attr_changed(|name| {
                kind.add(self.buckets.attributes.get(name));
            });
        }

        kind
    }

    /// Processes the style invalidation set, invalidating elements as needed.
    /// Returns true if any style invalidations occurred.
    pub fn process_style<E>(&self, root: E, snapshots: Option<&SnapshotMap>) -> bool
    where
        E: TElement,
    {
        debug!(
            "StylesheetInvalidationSet::process_style({root:?}, snapshots: {})",
            snapshots.is_some()
        );

        {
            let mut data = match root.mutate_data() {
                Some(data) => data,
                None => return false,
            };

            if self.style_fully_invalid || self.cascade_data_difference.layer_order_changed {
                debug!(
                    "fully_invalid = {}, layer_order_changed = {}",
                    self.style_fully_invalid, self.cascade_data_difference.layer_order_changed,
                );
                data.hint.insert(RestyleHint::restyle_subtree());
                return true;
            }
        }

        if self.buckets.is_empty() {
            debug!("process_invalidations: empty invalidation set");
            return false;
        }

        let quirks_mode = root.as_node().owner_doc().quirks_mode();
        let snapshots = snapshots.map(Snapshots::new);
        self.process_invalidations_in_subtree(root, snapshots.as_ref(), quirks_mode, false)
    }

    /// Process style invalidations in a given subtree. This traverses the
    /// subtree looking for elements that match the invalidations in our hash
    /// map members.
    ///
    /// `parent_pseudos_invalid` is whether the parent was invalidated along with its
    /// pseudo-elements.
    ///
    /// Returns whether it invalidated at least one element's style.
    #[allow(unsafe_code)]
    fn process_invalidations_in_subtree<E>(
        &self,
        element: E,
        snapshots: Option<&Snapshots>,
        quirks_mode: QuirksMode,
        parent_pseudos_invalid: bool,
    ) -> bool
    where
        E: TElement,
    {
        debug!("process_invalidations_in_subtree({:?})", element);
        let mut data = match element.mutate_data() {
            Some(data) => data,
            None => return false,
        };

        if !data.has_styles() {
            return false;
        }

        if data.hint.contains_subtree() {
            debug!(
                "process_invalidations_in_subtree: {:?} was already invalid",
                element
            );
            return false;
        }

        let element_wrapper = snapshots.map(|s| ElementWrapper::new(element, s));
        let snapshot = element_wrapper.as_ref().and_then(|e| e.snapshot());

        let mut kind = self.invalidation_kind_for(element, snapshot, quirks_mode);
        // Pseudo-elements can have pseudo-elements of their own, like `::before::marker`.
        if parent_pseudos_invalid && data.styles.primary().is_pseudo_style() {
            kind |= InvalidationKind::ElementAndPseudos;
        }
        if kind != InvalidationKind::None {
            debug!("process_invalidations_in_subtree: {element:?} matched {kind:?}");
            data.hint.insert(kind.restyle_hint());
            if kind.is_scope() {
                return true;
            }
        }

        let mut any_children_invalid = false;

        for child in element.traversal_children() {
            let child = match child.as_element() {
                Some(e) => e,
                None => continue,
            };

            any_children_invalid |= self.process_invalidations_in_subtree(
                child,
                snapshots,
                quirks_mode,
                kind == InvalidationKind::ElementAndPseudos,
            );
        }

        if any_children_invalid {
            debug!(
                "Children of {:?} changed, setting dirty descendants",
                element
            );
            unsafe { element.set_dirty_descendants() }
        }

        data.hint.contains(RestyleHint::RESTYLE_SELF) || any_children_invalid
    }

    /// Collects invalidations for the elements that `selectors` can match.
    fn collect_invalidations_for_selectors(
        &mut self,
        selectors: &SelectorList<SelectorImpl>,
        quirks_mode: QuirksMode,
    ) {
        for selector in selectors.slice() {
            self.collect_invalidations(selector, quirks_mode);
            if self.style_fully_invalid {
                return;
            }
        }
    }

    /// Collect invalidations for a given selector.
    ///
    /// We look at the local name, class, or ID selectors to the left of an
    /// ancestor combinator, in order to restyle only a given subtree.
    ///
    /// If the selector has no ancestor combinator, then we do the same for
    /// the only sequence it has, but record it as an element invalidation
    /// instead of a subtree invalidation. The element that originates a pseudo-element counts as
    /// the subject, but its invalidation restyles its pseudo-elements too. Element invalidations
    /// may also be keyed on an attribute.
    ///
    /// We key each invalidation on its most specific simple selector, see
    /// `SimpleBucketKey::keep_most_specific`. We also prefer subtree invalidations, since
    /// flushing them doesn't traverse the subtrees they restyle.
    ///
    /// TODO(emilio): Reuse the bucket stuff from selectormap? That handles :is() / :where() etc.
    fn collect_invalidations(
        &mut self,
        selector: &Selector<SelectorImpl>,
        quirks_mode: QuirksMode,
    ) {
        debug!(
            "StylesheetInvalidationSet::collect_invalidations({:?})",
            selector
        );

        let mut element_invalidation = None;
        let mut element_kind = InvalidationKind::Element;
        let mut subtree_invalidation = None;
        let mut is_element_or_pseudo = true;
        let mut is_ancestor = false;
        let mut iter = selector.iter();
        loop {
            for key in iter.by_ref().filter_map(SimpleBucketKey::for_component) {
                if is_element_or_pseudo {
                    SimpleBucketKey::keep_most_specific(&mut element_invalidation, key);
                } else if is_ancestor && !matches!(key, SimpleBucketKey::Attribute { .. }) {
                    // Attributes like `dir` or `lang` are often on the root element, so a
                    // subtree invalidation keyed on them could restyle the whole document.
                    SimpleBucketKey::keep_most_specific(&mut subtree_invalidation, key);
                }
            }
            let Some(combinator) = iter.next_sequence() else {
                break;
            };
            is_element_or_pseudo &= combinator == Combinator::PseudoElement;
            if is_element_or_pseudo {
                element_kind = InvalidationKind::ElementAndPseudos;
            }
            is_ancestor = combinator.is_ancestor();
        }

        if let Some(s) = subtree_invalidation {
            debug!(" > Found subtree invalidation: {:?}", s);
            if self.insert_invalidation(s, InvalidationKind::Scope, quirks_mode) {
                return;
            }
        }

        if let Some(s) = element_invalidation {
            debug!(" > Found element invalidation: {:?}", s);
            if self.insert_invalidation(s, element_kind, quirks_mode) {
                return;
            }
        }

        // The selector was of a form that we can't handle. Any element could
        // match it, so let's just bail out.
        debug!(" > Can't handle selector or OOMd, marking fully invalid");
        self.invalidate_fully()
    }

    fn insert_invalidation(
        &mut self,
        invalidation: SimpleBucketKey,
        kind: InvalidationKind,
        quirks_mode: QuirksMode,
    ) -> bool {
        self.buckets
            .try_update(invalidation, quirks_mode, |existing| *existing |= kind)
    }

    fn determines_invalidations_for_nested_declarations(rule: &CssRule) -> bool {
        matches!(rule, CssRule::Style(..) | CssRule::Scope(..))
    }

    /// Collects invalidations for a given CSS rule, if not fully invalid already.
    pub fn rule_changed<S>(
        &mut self,
        stylesheet: &S,
        rule: &CssRule,
        guard: &SharedRwLockReadGuard,
        device: &Device,
        quirks_mode: QuirksMode,
        custom_media: &CustomMediaMap,
        change_kind: RuleChangeKind,
        ancestors: &[CssRuleRef],
    ) where
        S: StylesheetInDocument,
    {
        debug!("StylesheetInvalidationSet::rule_changed");
        if !stylesheet.enabled() || !stylesheet.is_effective_for_device(device, custom_media, guard)
        {
            debug!(" > Stylesheet was not effective");
            return; // Nothing to do here.
        }

        let needs_ancestor = !Self::determines_invalidations_for_nested_declarations(rule);
        let mut pending_ancestor = None;
        for ancestor in ancestors {
            if !EffectiveRules::is_effective(guard, device, quirks_mode, custom_media, ancestor) {
                debug!(" > Ancestor rules not effective");
                return;
            }
            if needs_ancestor && pending_ancestor.is_none() {
                pending_ancestor = match *ancestor {
                    CssRuleRef::Style(style) => Some(InvalidationAncestor::Style(style)),
                    CssRuleRef::Scope(..) => Some(InvalidationAncestor::Scope),
                    _ => None,
                };
            }
        }

        if change_kind == RuleChangeKind::PositionTryDeclarations {
            // @position-try declaration changes need to be dealt explicitly, since the
            // declarations are mutable and we can't otherwise detect changes to them.
            match *rule {
                CssRule::PositionTry(ref pt) => {
                    self.cascade_data_difference
                        .changed_position_try_names
                        .insert(pt.read_with(guard).name.0.clone());
                },
                _ => debug_assert!(false, "how did position-try decls change on anything else?"),
            }
            return;
        }

        if self.style_fully_invalid {
            return;
        }

        // If the change is generic, we don't have the old rule information to know e.g., the old
        // media condition, or the old selector text, so we might need to invalidate more
        // aggressively. That only applies to the changed rules, for other rules we can just
        // collect invalidations as normal.
        let is_generic_change = change_kind == RuleChangeKind::Generic;
        self.collect_invalidations_for_rule(
            rule,
            guard,
            device,
            quirks_mode,
            is_generic_change,
            &mut pending_ancestor,
        );
        if self.style_fully_invalid || change_kind == RuleChangeKind::StyleRuleDeclarations {
            return;
        }

        let children = if is_generic_change {
            rule.children(guard)
        } else {
            EffectiveRulesIterator::<&CustomMediaMap>::children(
                rule,
                device,
                quirks_mode,
                custom_media,
                guard,
            )
            .unwrap_or_default()
        };
        if children.is_empty() {
            return;
        }

        self.collect_invalidations_for_rules(
            EffectiveRulesIterator::new(device, quirks_mode, custom_media, guard, children.iter()),
            guard,
            device,
            quirks_mode,
            pending_ancestor,
        );
    }

    fn collect_invalidations_for_rules(
        &mut self,
        mut rules: EffectiveRulesIterator<'_, '_, &CustomMediaMap>,
        guard: &SharedRwLockReadGuard,
        device: &Device,
        quirks_mode: QuirksMode,
        mut pending_ancestor: Option<InvalidationAncestor>,
    ) {
        while let Some(rule) = rules.next() {
            self.collect_invalidations_for_rule(
                rule,
                guard,
                device,
                quirks_mode,
                /* is_generic_change = */ false,
                &mut pending_ancestor,
            );
            if self.style_fully_invalid {
                return;
            }
            // Keep the outer invalidation pending for siblings of this rule.
            if pending_ancestor.is_some()
                && Self::determines_invalidations_for_nested_declarations(rule)
                && let Some(children) = rules.take_children()
            {
                self.collect_invalidations_for_rules(children, guard, device, quirks_mode, None);
                if self.style_fully_invalid {
                    return;
                }
            }
        }
    }

    /// Collects invalidations for a given CSS rule.
    fn collect_invalidations_for_rule(
        &mut self,
        rule: &CssRule,
        guard: &SharedRwLockReadGuard,
        device: &Device,
        quirks_mode: QuirksMode,
        is_generic_change: bool,
        pending_ancestor: &mut Option<InvalidationAncestor>,
    ) {
        use crate::stylesheets::CssRule::*;
        debug!("StylesheetInvalidationSet::collect_invalidations_for_rule");
        debug_assert!(!self.style_fully_invalid, "Not worth being here!");

        match *rule {
            Style(ref lock) => {
                if is_generic_change {
                    // TODO(emilio): We need to do this for selector / keyframe
                    // name / font-face changes, because we don't have the old
                    // selector / name.  If we distinguish those changes
                    // specially, then we can at least use this invalidation for
                    // style declaration changes.
                    return self.invalidate_fully();
                }

                self.collect_invalidations_for_selectors(
                    &lock.read_with(guard).selectors,
                    quirks_mode,
                );
            },
            NestedDeclarations(..) => {
                // Blocks using the same enclosing selectors match the same elements
                // and pseudo-elements. Only the first needs to update the buckets.
                match pending_ancestor.take() {
                    Some(InvalidationAncestor::Style(style)) => self
                        .collect_invalidations_for_selectors(
                            &style.read_with(guard).selectors,
                            quirks_mode,
                        ),
                    Some(InvalidationAncestor::Scope) => self.invalidate_fully(),
                    None => {},
                }
            },
            Namespace(..) => {
                // It's not clear what handling changes for this correctly would
                // look like.
            },
            LayerStatement(..) => {
                // Layer insertions might alter styling order, but are dealt via
                // cascade_data_difference.
            },
            Document(..) | Import(..) | Media(..) | Supports(..) | Container(..)
            | LayerBlock(..) | StartingStyle(..) | AppearanceBase(..) => {
                // Do nothing, relevant nested rules are visited as part of rule iteration.
            },
            FontFace(..) => {
                // Do nothing, @font-face doesn't affect computed style information on it's own.
                // We'll restyle when the font face loads, if needed.
            },
            Page(..) | Margin(..) => {
                // Do nothing, we don't support OM mutations on print documents, and page rules
                // can't affect anything else.
            },
            Keyframes(ref lock) => {
                if is_generic_change {
                    return self.invalidate_fully();
                }
                let keyframes_rule = lock.read_with(guard);
                if device.animation_name_may_be_referenced(&keyframes_rule.name) {
                    debug!(
                        " > Found @keyframes rule potentially referenced \
                         from the page, marking the whole tree invalid."
                    );
                    self.invalidate_fully();
                } else {
                    // Do nothing, this animation can't affect the style of existing elements.
                }
            },
            CounterStyle(..) | Property(..) | FontFeatureValues(..) | FontPaletteValues(..) => {
                debug!(" > Found unsupported rule, marking the whole subtree invalid.");
                self.invalidate_fully();
            },
            Scope(..) => {
                // Addition/removal of @scope requires re-evaluation of scope proximity to properly
                // figure out the styling order.
                self.invalidate_fully();
            },
            PositionTry(..) => {
                // @position-try changes doesn't change style-time information (only layout
                // information) and is handled by invalidate_position_try. So do nothing.
            },
            ViewTransition(..) => {
                // @view-transition doesn't affect element styles.
            },
            CustomMedia(..) => {
                // @custom-media might be referenced by other rules which we can't get a hand on in
                // here, so we don't know which elements are affected.
                //
                // TODO: Maybe track referenced custom-media rules like we do for @keyframe?
                self.invalidate_fully();
            },
        }
    }
}

/// Invalidates for any absolutely positioned element that references the given @position-try fallback names.
pub fn invalidate_position_try<E>(
    element: E,
    changed_names: &PrecomputedHashSet<Atom>,
    invalidate_self: &mut impl FnMut(E, &mut ElementData),
    invalidated_descendants: &mut impl FnMut(E),
) -> bool
where
    E: TElement,
{
    debug_assert!(
        !changed_names.is_empty(),
        "Don't call me if there's nothing to do"
    );
    let mut data = match element.mutate_data() {
        Some(data) => data,
        None => return false,
    };

    let mut self_invalid = false;
    let style = data.styles.primary();
    if style.get_box().get_position().is_absolutely_positioned() {
        let fallbacks = style.get_position_try_fallbacks();
        let referenced = fallbacks.value.0.iter().any(|f| match f {
            PositionTryFallbacksItem::IdentAndOrTactic(ident_or_tactic) => {
                changed_names.contains(&ident_or_tactic.ident.0)
            },
            PositionTryFallbacksItem::PositionArea(..) => false,
        });

        if referenced {
            self_invalid = true;
            invalidate_self(element, &mut data);
        }
    }
    let mut any_children_invalid = false;
    for child in element.traversal_children() {
        let Some(e) = child.as_element() else {
            continue;
        };
        any_children_invalid |=
            invalidate_position_try(e, changed_names, invalidate_self, invalidated_descendants);
    }
    if any_children_invalid {
        invalidated_descendants(element);
    }
    self_invalid || any_children_invalid
}
