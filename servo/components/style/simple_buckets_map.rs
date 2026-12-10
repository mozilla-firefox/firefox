/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

use crate::context::QuirksMode;
use crate::derives::*;
use crate::dom::TElement;
use crate::selector_map::{MaybeCaseInsensitiveHashMap, PrecomputedHashMap};
use crate::selector_parser::SelectorImpl;
use crate::{Atom, LocalName, ShrinkIfNeeded};
use selectors::parser::Component;

/// Something that a simple selector requires of an element, which keys a `SimpleBucketsMap`.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum SimpleBucketKey<'a> {
    /// A local name, which an element matches as is or in ASCII lowercase depending on whether
    /// it's an HTML element in an HTML document.
    LocalName {
        name: &'a LocalName,
        lower_name: &'a LocalName,
    },
    /// An attribute, whose local name an element matches as is or in ASCII lowercase depending
    /// on whether it's an HTML element in an HTML document.
    Attribute {
        name: &'a LocalName,
        lower_name: &'a LocalName,
    },
    /// A class.
    Class(&'a Atom),
    /// An ID.
    ID(&'a Atom),
}

impl<'a> SimpleBucketKey<'a> {
    /// Returns the key that the given component requires, if any.
    pub fn for_component(component: &'a Component<SelectorImpl>) -> Option<Self> {
        if let Some((name, lower_name)) = component.attribute_local_names() {
            return Some(Self::Attribute { name, lower_name });
        }
        Some(match *component {
            Component::LocalName(ref local_name) => Self::LocalName {
                name: &local_name.name,
                lower_name: &local_name.lower_name,
            },
            Component::Class(ref class) => Self::Class(&class.0),
            Component::ID(ref id) => Self::ID(&id.0),
            _ => return None,
        })
    }

    /// How few elements are expected to have this kind of key, relative to the other kinds.
    fn specificity(&self) -> u8 {
        match *self {
            Self::LocalName { .. } => 0,
            Self::Attribute { .. } => 1,
            Self::Class(..) => 2,
            Self::ID(..) => 3,
        }
    }

    /// Sets `best` to `key` if it's more specific, so that the first of equally specific keys is
    /// kept.
    pub fn keep_most_specific(best: &mut Option<Self>, key: Self) {
        if best.is_none_or(|best| key.specificity() > best.specificity()) {
            *best = Some(key);
        }
    }
}

/// A map for filtering by easily-discernable features in a selector.
#[derive(Clone, Debug, MallocSizeOf)]
pub struct SimpleBucketsMap<T> {
    pub classes: MaybeCaseInsensitiveHashMap<Atom, T>,
    pub ids: MaybeCaseInsensitiveHashMap<Atom, T>,
    pub local_names: PrecomputedHashMap<LocalName, T>,
    pub attributes: PrecomputedHashMap<LocalName, T>,
}

impl<T> Default for SimpleBucketsMap<T> {
    fn default() -> Self {
        // TODO(dshin): This is a bit annoying - even if these maps would be empty,
        // deriving this trait requires `T: Default`
        // This is a known issue - See https://github.com/rust-lang/rust/issues/26925.
        Self {
            classes: Default::default(),
            ids: Default::default(),
            local_names: Default::default(),
            attributes: Default::default(),
        }
    }
}

impl<T> SimpleBucketsMap<T> {
    /// Clears the map.
    #[inline(always)]
    pub fn clear(&mut self) {
        self.classes.clear();
        self.ids.clear();
        self.local_names.clear();
        self.attributes.clear();
    }

    /// Shrink the capacity of the map if needed.
    #[inline(always)]
    pub fn shrink_if_needed(&mut self) {
        self.classes.shrink_if_needed();
        self.ids.shrink_if_needed();
        self.local_names.shrink_if_needed();
        self.attributes.shrink_if_needed();
    }

    /// Returns whether there's nothing in the map.
    #[inline(always)]
    pub fn is_empty(&self) -> bool {
        self.classes.is_empty()
            && self.ids.is_empty()
            && self.local_names.is_empty()
            && self.attributes.is_empty()
    }

    /// Calls `f` with the entries of the keys that the element has, until it returns true.
    /// Returns whether it did.
    pub fn lookup<E: TElement>(
        &self,
        element: E,
        quirks_mode: QuirksMode,
        mut f: impl FnMut(&T) -> bool,
    ) -> bool {
        if !self.ids.is_empty()
            && let Some(id) = element.id()
            && let Some(entry) = self.ids.get(id, quirks_mode)
            && f(entry)
        {
            return true;
        }

        if !self.classes.is_empty() {
            let mut done = false;
            element.each_class(|class| {
                if !done && let Some(entry) = self.classes.get(class, quirks_mode) {
                    done = f(entry);
                }
            });
            if done {
                return true;
            }
        }

        if !self.attributes.is_empty() {
            let mut done = false;
            element.each_attr_name(|name| {
                if !done && let Some(entry) = self.attributes.get(name) {
                    done = f(entry);
                }
            });
            if done {
                return true;
            }
        }

        self.local_names
            .get(element.local_name())
            .is_some_and(|entry| f(entry))
    }
}

impl<T: Default> SimpleBucketsMap<T> {
    /// Calls `f` with the entries of the key, inserting them if needed. Returns false on OOM.
    pub fn try_update(
        &mut self,
        key: SimpleBucketKey,
        quirks_mode: QuirksMode,
        mut f: impl FnMut(&mut T),
    ) -> bool {
        fn update_atom<T: Default>(
            map: &mut MaybeCaseInsensitiveHashMap<Atom, T>,
            atom: &Atom,
            quirks_mode: QuirksMode,
            f: impl FnOnce(&mut T),
        ) -> bool {
            match map.try_get_or_insert_with(atom, quirks_mode, T::default) {
                Ok(entry) => {
                    f(entry);
                    true
                },
                Err(..) => false,
            }
        }

        fn update_local_name<T: Default>(
            map: &mut PrecomputedHashMap<LocalName, T>,
            name: &LocalName,
            f: impl FnOnce(&mut T),
        ) -> bool {
            if map.try_reserve(1).is_err() {
                return false;
            }
            f(map.entry_ref(name).or_insert_with(T::default));
            true
        }

        let (map, name, lower_name) = match key {
            SimpleBucketKey::LocalName { name, lower_name } => {
                (&mut self.local_names, name, lower_name)
            },
            SimpleBucketKey::Attribute { name, lower_name } => {
                (&mut self.attributes, name, lower_name)
            },
            SimpleBucketKey::Class(class) => {
                return update_atom(&mut self.classes, class, quirks_mode, f);
            },
            SimpleBucketKey::ID(id) => return update_atom(&mut self.ids, id, quirks_mode, f),
        };
        // The element may have either name, so key on both.
        update_local_name(map, name, &mut f)
            && (name == lower_name || update_local_name(map, lower_name, &mut f))
    }
}
