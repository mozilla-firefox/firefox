/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

export const STARTER_SOURCE = Object.freeze({
  RESUME: "resume",
  SIDEBAR_LLM: "sidebar-llm",
  STATIC: "static",
});

export const DYNAMIC_SLOT = "dynamic";

// Show 3 undismissed candidates from the larger generated pool.
const MAX_RESUME_STARTERS = 3;
// Fits the resume pills and the static starters.
const MAX_FULLPAGE_STARTERS = 6;
// Room for a journey and the model starters.
export const MAX_SIDEBAR_STARTERS = 3;

const RESERVED_RESUME_SLOT = Object.freeze({
  reserved: [STARTER_SOURCE.RESUME],
  // Drop the slot rather than fill it from the dynamic pool.
  collapse: true,
});

/**
 * @typedef {object} StarterSource
 * @property {Array<object>} [items] - Starters from this source.
 * @property {boolean} [pending] - Not resolved yet.
 * @property {boolean} [likely] - Shows a skeleton in the reserved slot while
 *   pending.
 *
 * @typedef {{[source: string]: StarterSource}} StarterSources
 * @typedef {ReturnType<typeof starterLayout>} StarterLayout
 */

// Dynamic starters can fill any slot a reserved one leaves empty.
function starterLayout(maxItems, reserved, dynamic) {
  return Object.freeze({
    maxItems,
    slots: [...reserved, ...Array(maxItems).fill(DYNAMIC_SLOT)],
    dynamic,
  });
}

export const STARTER_LAYOUTS = Object.freeze({
  sidebar: starterLayout(MAX_SIDEBAR_STARTERS, [RESERVED_RESUME_SLOT], {
    sources: [STARTER_SOURCE.SIDEBAR_LLM, STARTER_SOURCE.STATIC],
    // Model starters replace static ones rather than mix.
    exclusive: true,
  }),
  fullpage: starterLayout(
    MAX_FULLPAGE_STARTERS,
    Array(MAX_RESUME_STARTERS).fill(RESERVED_RESUME_SLOT),
    { sources: [STARTER_SOURCE.STATIC] }
  ),
});

const NO_STARTERS = Object.freeze({ items: [] });

function dedupeKey(starter) {
  if (starter.memory) {
    return `memory:${starter.memory.id}`;
  }
  return `text:${starter.text.trim().toLowerCase()}`;
}

function buildDynamicPool(dynamic, stateOf) {
  const pool = [];
  for (const source of dynamic.sources) {
    const { items = [], pending } = stateOf(source);
    // Stop here so lower priority starters can’t show first and get swapped.
    if (pending) {
      break;
    }
    // Use the first source with starters, without topping up from later ones.
    if (dynamic.exclusive) {
      if (items.length) {
        return [...items];
      }
      continue;
    }
    pool.push(...items);
  }
  return pool;
}

function fillReservedSlots(slots, stateOf, takeUnique) {
  const queues = new Map();
  const queueFor = source => {
    if (!queues.has(source)) {
      queues.set(source, [...(stateOf(source).items ?? [])]);
    }
    return queues.get(source);
  };

  return slots.map(slot => {
    if (slot === DYNAMIC_SLOT) {
      return DYNAMIC_SLOT;
    }
    for (const source of slot.reserved) {
      const item = takeUnique(queueFor(source));
      if (item) {
        return item;
      }
    }
    const showSkeleton = slot.reserved.some(source => {
      const { pending, likely } = stateOf(source);
      return pending && likely;
    });
    if (showSkeleton) {
      return { type: "skeleton" };
    }
    return slot.collapse ? null : DYNAMIC_SLOT;
  });
}

/**
 * @param {StarterLayout} layout
 * @param {StarterSources} sources - Missing sources are empty.
 * @returns {{starters: Array<object>, settled: boolean}} settled is false
 *   while a source is pending.
 */
export function fillStarterSlots(layout, sources) {
  const stateOf = source => sources[source] ?? NO_STARTERS;
  const seen = new Set();
  const takeUnique = queue => {
    while (queue.length) {
      const item = queue.shift();
      const key = dedupeKey(item);
      if (!seen.has(key)) {
        seen.add(key);
        return item;
      }
    }
    return null;
  };

  // Reserved slots fill first so they win the dedupe over dynamic sources.
  const filled = fillReservedSlots(layout.slots, stateOf, takeUnique);

  const pool = buildDynamicPool(layout.dynamic, stateOf);
  const starters = [];
  for (const slot of filled) {
    if (slot === DYNAMIC_SLOT) {
      const item = takeUnique(pool);
      if (item) {
        starters.push(item);
      }
    } else if (slot) {
      starters.push(slot);
    }
  }

  const usedSources = new Set([
    ...layout.slots.flatMap(slot =>
      slot === DYNAMIC_SLOT ? [] : slot.reserved
    ),
    ...layout.dynamic.sources,
  ]);
  const settled = [...usedSources].every(source => !stateOf(source).pending);

  return { starters: starters.slice(0, layout.maxItems), settled };
}
