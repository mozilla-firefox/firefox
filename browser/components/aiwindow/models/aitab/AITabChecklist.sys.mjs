/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** @import { A2UISurface } from "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs" */
/** @import { AITabRow } from "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs" */
/** @import { HydratedAITabData } from "moz-src:///browser/components/aiwindow/ui/modules/A2UI.sys.mjs" */

import { AITabValidation } from "moz-src:///browser/components/aiwindow/models/aitab/AITabValidation.sys.mjs";

/**
 * Checklists on Smart Pages: Lists the model marks `checklist: true`.
 *
 * The user's checks are stored apart from the page, keyed by item id, so the
 * ids have to be unique on the page and stay with their item when the page is
 * revised. Firefox assigns them rather than the model: a new item gets a fresh
 * id, and a revision may only keep an id that was already on the page.
 */

// Characters in an item id. Random rather than sequential, so a model copying
// ids while revising a page has no numbering to continue or redo.
const ITEM_ID_LENGTH = 8;

/**
 * The groups of a List, wherever they live: literal on the component, bound
 * into the data model, or bound relative to the repeater scope the List is
 * instantiated for.
 *
 * @param {*} groups - The List's `groups` property.
 * @param {object} dataModel
 * @param {object} [scope] - Data of one repeater instance.
 * @returns {object[]}
 */
function resolveGroups(groups, dataModel, scope) {
  let resolved = groups;
  if (typeof groups?.path == "string") {
    if (groups.path.startsWith("/")) {
      resolved = AITabValidation.resolvePath(dataModel, groups.path);
    } else if (scope) {
      resolved = AITabValidation.resolvePath(scope, `/${groups.path}`);
    }
  }
  return Array.isArray(resolved) ? resolved : [];
}

/**
 * Every List item in a surface, in page order, split by whether its List is a
 * checklist. An item that two Lists share through the data model counts as a
 * checklist item when either of them is a checklist.
 *
 * @param {A2UISurface} [surface]
 * @returns {{checklistItems: object[], plainItems: object[]}}
 */
function listItems(surface) {
  const components = surface?.components ?? [];
  const dataModel = surface?.dataModel ?? {};
  const repeater = components.find(
    component => component?.id == "root"
  )?.children;
  const repeatedId = Array.isArray(repeater) ? null : repeater?.componentId;

  const checklistItems = new Set();
  const plainItems = new Set();
  for (const component of components) {
    if (component?.component != "List") {
      continue;
    }
    const scopes =
      component.id == repeatedId && repeater.path?.startsWith("/")
        ? AITabValidation.resolvePath(dataModel, repeater.path)
        : [undefined];
    const items = component.checklist === true ? checklistItems : plainItems;
    for (const scope of Array.isArray(scopes) ? scopes : []) {
      for (const group of resolveGroups(component.groups, dataModel, scope)) {
        for (const item of group?.items ?? []) {
          items.add(item);
        }
      }
    }
  }
  for (const item of checklistItems) {
    plainItems.delete(item);
  }
  return {
    checklistItems: [...checklistItems],
    plainItems: [...plainItems],
  };
}

/**
 * @param {Set<string>} taken - Ids already in use; the new id is added to it.
 * @returns {string} An item id not in `taken`.
 */
function freshItemId(taken) {
  let id;
  do {
    id = crypto.randomUUID().replaceAll("-", "").slice(0, ITEM_ID_LENGTH);
  } while (taken.has(id));
  taken.add(id);
  return id;
}

/**
 * The ids of the checklist items on a page.
 *
 * @param {A2UISurface} [surface]
 * @returns {Set<string>}
 */
export function checklistItemIds(surface) {
  return new Set(
    listItems(surface)
      .checklistItems.map(item => item.id)
      .filter(id => typeof id == "string")
  );
}

/**
 * Gives every checklist item in a generated surface its id, and drops the
 * checklist properties from items of Lists that are not checklists.
 *
 * A checklist item keeps an id only when it was on a checklist item of the
 * page being revised, and only on its first use; every other item gets a
 * fresh one. A fresh id is never one the revised page held or the user's
 * saved checks name, so a new item cannot pick up a check meant for another.
 *
 * @param {A2UISurface} surface - Validated surface, updated in place.
 * @param {AITabRow} [priorPage] - The stored page this surface revises.
 */
export function assignChecklistItemIds(surface, priorPage) {
  const priorIds = checklistItemIds(priorPage?.components?.surface);
  const taken = new Set([
    ...priorIds,
    ...Object.keys(priorPage?.localState?.checklistItems ?? {}),
  ]);

  const { checklistItems, plainItems } = listItems(surface);
  const kept = new Set();
  const needingIds = [];
  for (const item of checklistItems) {
    if (item.checked !== true) {
      delete item.checked;
    }
    if (priorIds.has(item.id) && !kept.has(item.id)) {
      kept.add(item.id);
    } else {
      delete item.id;
      needingIds.push(item);
    }
  }
  for (const item of needingIds) {
    item.id = freshItemId(taken);
  }

  for (const item of plainItems) {
    delete item.id;
    delete item.checked;
  }
}

/**
 * Marks each checklist item of a page prepared for rendering with the check
 * the user saved for it, as `userChecked`. An item keeps the model's
 * `checked` alongside, so the page shows `userChecked ?? checked ?? false`.
 *
 * @param {HydratedAITabData} page - Updated in place.
 * @param {?object} localState - The stored page's local state.
 */
export function applyUserChecks(page, localState) {
  const saved = localState?.checklistItems;
  if (!saved) {
    return;
  }
  for (const component of page.children) {
    if (component.component != "List" || component.checklist !== true) {
      continue;
    }
    for (const group of component.groups) {
      for (const item of group.items ?? []) {
        if (Object.hasOwn(saved, item.id)) {
          item.userChecked = saved[item.id].checked;
        }
      }
    }
  }
}
