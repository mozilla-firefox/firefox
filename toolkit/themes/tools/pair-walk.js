/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* exported pairWalk */
/* global parentOf, lockState, finishTransitions, liftRemoteControl, isVisible, textOf */

const XHTML_NS = "http://www.w3.org/1999/xhtml";
const SVG_NS = "http://www.w3.org/2000/svg";
const SIDES = ["top", "right", "bottom", "left"];

/**
 * For each system background color, the system colors its text and its borders may paint.
 */
const PAIRS = {
  Canvas: {
    text: ["CanvasText", "LinkText", "VisitedText", "ActiveText", "GrayText"],
    border: ["CanvasText", "ButtonBorder", "GrayText"],
  },
  Field: {
    text: ["FieldText", "GrayText"],
    border: ["FieldText", "ButtonBorder", "GrayText"],
  },
  ButtonFace: {
    text: ["ButtonText", "GrayText"],
    border: ["ButtonText", "ButtonBorder", "GrayText"],
  },
  SelectedItem: { text: ["SelectedItemText"], border: ["SelectedItemText"] },
  Highlight: { text: ["HighlightText"], border: ["HighlightText"] },
  AccentColor: { text: ["AccentColorText"], border: ["AccentColorText"] },
  Mark: { text: ["MarkText"], border: ["MarkText"] },
  // The design system's forced-colors buttons invert their pair on hover and when primary.
  SelectedItemText: { text: ["SelectedItem"], border: ["SelectedItem"] },
  ButtonText: { text: ["ButtonFace"], border: ["ButtonFace"] },
};

const FOREGROUNDS = [
  ...new Set(
    Object.values(PAIRS).flatMap(({ text, border }) => [...text, ...border])
  ),
];

const SYSTEM_COLORS = new Set(
  Object.entries(PAIRS).flatMap(([bg, p]) => [bg, ...p.text, ...p.border])
);

/**
 * The state one pairWalk call shares between its helpers.
 *
 * @typedef {object} WalkContext
 * @property {Window} win The window holding the subjects.
 * @property {CanvasRenderingContext2D} canvas Serializes the color forms parseColor does not match itself.
 * @property {Map<Element, string>} canvasRgb The Canvas color of each document root seen so far.
 * @property {Set<Element>} surfaces The elements that match the surface selector.
 * @property {Element|null} surfaceEl The match that stands in for the surface once the walk leaves the subject.
 * @property {Element|null} subject The subject being walked.
 * @property {Record<string, string>|null} sys The subject's system colors, by name.
 * @property {boolean} blackIsSystem Whether a system color of the subject is black.
 * @property {boolean} forcedColors Whether `(forced-colors)` matches.
 * @property {boolean} forcedColorsActive Whether `(forced-colors: active)` matches.
 */

/**
 * @typedef {object} ParsedColor
 * @property {string} rgb The rounded sRGB channels, joined by commas.
 * @property {number} a The alpha.
 */

function frames(win) {
  return new Promise(r =>
    win.requestAnimationFrame(() => win.requestAnimationFrame(r))
  );
}

/**
 * @param {string} v
 * @returns {ParsedColor|null}
 */
function parseRgb(v) {
  const m = v.match(
    /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/
  );
  return (
    m && {
      rgb: [+m[1], +m[2], +m[3]].map(Math.round).join(","),
      a: m[4] === undefined ? 1 : +m[4],
    }
  );
}

/**
 * @param {WalkContext} ctx
 * @param {string} v A computed color value.
 * @returns {ParsedColor|null}
 */
function parseColor(ctx, v) {
  let m = parseRgb(v);
  if (m) {
    return m;
  }
  m = v.match(
    /^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.]+))?\)$/
  );
  if (m) {
    return {
      rgb: [m[1], m[2], m[3]].map(x => Math.round(x * 255)).join(","),
      a: m[4] === undefined ? 1 : +m[4],
    };
  }
  // A canvas fillStyle serializes any other color form (e.g. oklch(), lab(), color(display-p3 …)) as sRGB.
  if (!ctx.win.CSS.supports("color", v)) {
    return null;
  }
  ctx.canvas.fillStyle = v;
  const s = ctx.canvas.fillStyle;
  m = s.match(/^#(..)(..)(..)$/);
  return m
    ? {
        rgb: m
          .slice(1)
          .map(x => parseInt(x, 16))
          .join(","),
        a: 1,
      }
    : parseRgb(s);
}

/**
 * Resolved inside `anchor`, since a color-scheme on the way down changes what Canvas and CanvasText resolve to.
 *
 * @param {WalkContext} ctx
 * @param {Element} anchor
 * @returns {Record<string, string>}
 */
function sysColors(ctx, anchor) {
  const probe = anchor.ownerDocument.createElementNS(XHTML_NS, "span");
  (anchor.shadowRoot || anchor).append(probe);
  const out = {};
  for (const n of SYSTEM_COLORS) {
    probe.style.color = n;
    out[n] = parseColor(ctx, ctx.win.getComputedStyle(probe).color)?.rgb;
  }
  probe.remove();
  return out;
}

function keywordsFor(ctx, rgb) {
  return Object.keys(PAIRS).filter(k => ctx.sys[k] == rgb);
}

/**
 * The system colors a foreground of `kind` may paint on `surface`.
 *
 * @param {WalkContext} ctx
 * @param {"text"|"border"} kind
 * @param {ParsedColor} surface
 */
function allowedKind(ctx, kind, surface) {
  const kws = keywordsFor(ctx, surface.rgb);
  const names = [...new Set(kws.flatMap(k => PAIRS[k][kind]))];
  return { kws, names, rgbs: new Set(names.map(n => ctx.sys[n])) };
}

function describe(el) {
  let s = el.localName;
  if (el.id) {
    s += "#" + el.id;
  }
  if (typeof el.className == "string" && el.className.trim()) {
    s += "." + el.className.trim().split(/\s+/).join(".");
  }
  return s;
}

function within(n, root) {
  for (; n; n = parentOf(n)) {
    if (n == root) {
      return true;
    }
  }
  return false;
}

function childrenOf(n) {
  if (n.shadowRoot) {
    return [...n.shadowRoot.children];
  }
  if (n.localName == "slot" && n.assignedElements().length) {
    return n.assignedElements();
  }
  return [...n.children];
}

/**
 * @param {Window} win
 * @param {string} sel A selector, with ">>>" piercing a shadow root.
 * @returns {Element[]}
 */
function queryAll(win, sel) {
  return sel
    .split(">>>")
    .map(x => x.trim())
    .reduce(
      (roots, part) =>
        roots.flatMap(r => [...(r.shadowRoot || r).querySelectorAll(part)]),
      [win.document]
    );
}

/**
 * The background `el` paints, or null if it paints none.
 *
 * @param {WalkContext} ctx
 * @param {Element} el
 */
function paintedBackground(ctx, el) {
  const value = ctx.win.getComputedStyle(el).backgroundColor;
  const p = parseColor(ctx, value);
  return p && p.a > 0 ? { el, value, ...p } : null;
}

/**
 * The element painting the background behind `el`, falling back to the canvas.
 *
 * @param {WalkContext} ctx
 * @param {Element} el
 */
function surfaceOf(ctx, el) {
  const { surfaces, surfaceEl, subject } = ctx;
  for (let c = null, n = el; n && n.nodeType == 1; c = n, n = parentOf(n)) {
    for (const s of c ? childrenOf(n) : []) {
      if (s != c && surfaces.has(s)) {
        const bg = paintedBackground(ctx, s);
        if (bg) {
          return bg;
        }
      }
    }
    if (surfaceEl && n == parentOf(subject)) {
      const bg = paintedBackground(ctx, surfaceEl);
      if (bg) {
        return bg;
      }
    }
    const bg = paintedBackground(ctx, n);
    if (bg) {
      return bg;
    }
  }
  // No ancestor paints a background, so the canvas shows through.
  const root = el.ownerDocument.documentElement;
  if (!ctx.canvasRgb.has(root)) {
    ctx.canvasRgb.set(root, sysColors(ctx, root).Canvas);
  }
  return {
    el: root,
    canvas: true,
    value: "Canvas",
    rgb: ctx.canvasRgb.get(root),
    a: 1,
  };
}

function nameOf(surface) {
  return surface.canvas ? "(canvas)" : describe(surface.el);
}

/**
 * The border colors the stylesheets asked for, read with the forced color adjustment off.
 *
 * @param {Window} win
 * @param {Element} el
 * @returns {Record<string, string>}
 */
function authoredBorders(win, el) {
  const attr = el.getAttribute("style");
  el.style.setProperty("forced-color-adjust", "none", "important");
  const cs = win.getComputedStyle(el),
    out = {};
  for (const side of SIDES) {
    out[side] = cs.getPropertyValue(`border-${side}-color`);
  }
  if (attr === null) {
    el.removeAttribute("style");
  } else {
    el.setAttribute("style", attr);
  }
  return out;
}

function isDisabled(el) {
  for (let a = el; a; a = parentOf(a)) {
    if (
      a.nodeType == Node.ELEMENT_NODE &&
      (a.hasAttribute("disabled") || a.getAttribute("aria-disabled") == "true")
    ) {
      return true;
    }
  }
  return false;
}

function* walk(el) {
  yield el;
  for (const c of childrenOf(el)) {
    yield* walk(c);
  }
}

/**
 * A color `el` paints that has to pair with its surface.
 *
 * @typedef {object} Foreground
 * @property {string} prop The CSS property painting it.
 * @property {string} value Its computed value.
 * @property {"text"|"border"} kind Which side of the pair it has to come from.
 * @property {string|null} [authored] For a border under forced colors, the color the stylesheets asked for.
 */

/**
 * @param {WalkContext} ctx
 * @param {Element} el
 * @returns {Foreground[]}
 */
function foregroundsOf(ctx, el) {
  const cs = ctx.win.getComputedStyle(el);
  const checks = [];
  const borderSides = SIDES.filter(
    side =>
      parseFloat(cs.getPropertyValue(`border-${side}-width`)) > 0 &&
      !["none", "hidden"].includes(cs.getPropertyValue(`border-${side}-style`))
  );
  const authored =
    ctx.forcedColorsActive && borderSides.length
      ? authoredBorders(ctx.win, el)
      : null;
  const text = textOf(el, cs);
  if (text) {
    checks.push({
      prop: "-webkit-text-fill-color",
      value: text.color,
      kind: "text",
    });
  }
  const svg = el.namespaceURI == SVG_NS;
  // -moz-context-properties does not read back from getComputedStyle, so any image counts as using fill.
  // list-style-image inherits, and only a XUL image paints it.
  const image =
    el.localName == "img" ||
    el.localName == "image" ||
    cs.backgroundImage != "none";
  const fill = parseColor(ctx, cs.fill);
  // No rule set the fill when it is the initial black and no system color is black.
  const initialFill = fill?.rgb == "0,0,0" && !ctx.blackIsSystem;
  if ((svg || image) && fill && !initialFill) {
    checks.push({ prop: "fill", value: cs.fill, kind: "text" });
  }
  if (svg && parseColor(ctx, cs.stroke)) {
    checks.push({ prop: "stroke", value: cs.stroke, kind: "text" });
  }
  for (const side of borderSides) {
    checks.push({
      prop: `border-${side}-color`,
      value: cs.getPropertyValue(`border-${side}-color`),
      kind: "border",
      authored: authored && authored[side],
    });
  }
  if (cs.outlineStyle != "none" && parseFloat(cs.outlineWidth) > 0) {
    checks.push({
      prop: "outline-color",
      value: cs.outlineColor,
      kind: "border",
    });
  }
  return checks;
}

/**
 * Records in `entry` whether `foreground` leaves the pair of `surface`.
 *
 * @param {WalkContext} ctx
 * @param {object} entry The result for one subject and state.
 * @param {Element} el
 * @param {object} surface As surfaceOf returns it.
 * @param {Foreground} foreground
 * @param {boolean} halfPair Whether `surface` is a fixed color under forced colors.
 */
function judgeForeground(ctx, entry, el, surface, foreground, halfPair) {
  const { prop, value, kind, authored } = foreground;
  const p = parseColor(ctx, value);
  if (!p || p.a == 0) {
    return;
  }
  entry.checked++;
  if (halfPair) {
    const equals = FOREGROUNDS.filter(n => ctx.sys[n] == p.rgb);
    if (p.a == 1 && equals.length) {
      entry.findings.push({
        element: describe(el),
        prop,
        value,
        equals,
        problem:
          "a system foreground on a background that is not a system color",
        surface: nameOf(surface),
        surfaceValue: surface.value,
        surfaceKeywords: [],
      });
    }
    return;
  }
  if (kind == "border" && p.a == 1 && p.rgb == surface.rgb) {
    entry.invisibleBorders.push({
      element: describe(el),
      prop,
      value,
      surface: nameOf(surface),
    });
    return;
  }
  const allowed = allowedKind(ctx, kind, surface);
  if (p.a == 1 && allowed.rgbs.has(p.rgb)) {
    return;
  }
  // Outside forced colors a disabled element fades its paired foreground by design; under forced colors it paints GrayText.
  if (
    !ctx.forcedColors &&
    p.a < 1 &&
    allowed.rgbs.has(p.rgb) &&
    isDisabled(el)
  ) {
    return;
  }
  // Outside forced colors an opaque color that is no system color is the design's own, chosen with the color scheme, and AccentColor stands in for it in the native theme.
  if (
    !ctx.forcedColors &&
    p.a == 1 &&
    ((p.rgb == ctx.sys.AccentColor && p.rgb != surface.rgb) ||
      !Object.values(ctx.sys).includes(p.rgb))
  ) {
    return;
  }
  const was = authored && parseColor(ctx, authored);
  const spacer = kind == "border" && was && was.a == 0;
  entry.findings.push({
    element: describe(el),
    prop,
    value,
    ...(spacer && {
      authored,
      problem:
        "transparent as authored, painted under forced colors (a spacer border reverts to the element color)",
    }),
    equals: Object.keys(ctx.sys).filter(n => ctx.sys[n] == p.rgb && p.a == 1),
    surface: nameOf(surface),
    surfaceKeywords: allowed.kws,
    allowed: allowed.names,
  });
}

/**
 * Judges the foregrounds of one visible element against its surface.
 *
 * @param {WalkContext} ctx
 * @param {object} entry The result for one subject and state.
 * @param {Element} el
 * @param {Set<Element>} skipped The surfaces already listed as not judged.
 */
function checkElement(ctx, entry, el, skipped) {
  const surface = surfaceOf(ctx, el);
  // Under forced colors a fixed background survives only through forced-color-adjust: none, or in chrome's requested state where no rule reduced it to a system color, so a system foreground on it is half a pair.
  const surfaceIsSystem = !!keywordsFor(ctx, surface.rgb).length;
  const halfPair = surface.a == 1 && !surfaceIsSystem && ctx.forcedColors;
  if (!halfPair && (surface.a < 1 || !surfaceIsSystem)) {
    if (!skipped.has(surface.el)) {
      skipped.add(surface.el);
      entry.notJudged.push({
        surface: nameOf(surface),
        value: surface.value,
        reason: surface.a < 1 ? "translucent" : "not a system color",
      });
    }
    return;
  }
  for (const foreground of foregroundsOf(ctx, el)) {
    judgeForeground(ctx, entry, el, surface, foreground, halfPair);
  }
}

/**
 * The surface match outside `subject` that stands in once the walk leaves it: the one beside the subject's nearest ancestor, else the first.
 *
 * @param {Set<Element>} surfaces
 * @param {Element} subject
 * @returns {Element|null}
 */
function standInSurface(surfaces, subject) {
  const outside = [...surfaces].filter(s => !within(s, subject));
  for (let a = parentOf(subject); a; a = parentOf(a)) {
    const beside = outside.find(s => parentOf(s) == a);
    if (beside) {
      return beside;
    }
  }
  return outside[0] || null;
}

/**
 * Locks `state` on the subject and walks it.
 *
 * @param {WalkContext} ctx
 * @param {string} state
 */
async function walkState(ctx, state) {
  const { subject } = ctx;
  const entry = {
    subject: describe(subject),
    state,
    surface: null,
    findings: [],
    notJudged: [],
    invisibleBorders: [],
    checked: 0,
  };
  let clearLocks = () => {};
  if (state != "default") {
    if (typeof InspectorUtils == "undefined") {
      entry.error = "pseudo-class locks need the chrome context";
      return entry;
    }
    const lock = lockState(subject, state);
    clearLocks = lock.clear;
    if (lock.notLocked.length) {
      entry.error = lock.notLocked
        .map(pc => `${pc} is not a pseudo-class InspectorUtils can lock`)
        .join("; ");
      clearLocks();
      return entry;
    }
  }
  finishTransitions(subject.ownerDocument);
  await frames(ctx.win);
  try {
    const own = surfaceOf(ctx, subject);
    entry.surface = {
      element: nameOf(own),
      value: own.value,
      keywords: own.a == 1 ? keywordsFor(ctx, own.rgb) : [],
    };
    const skipped = new Set();
    for (const el of walk(subject)) {
      if (isVisible(el)) {
        checkElement(ctx, entry, el, skipped);
      }
    }
  } finally {
    clearLocks();
  }
  if (!entry.checked) {
    entry.warning =
      "checked nothing: no foreground sat on a surface that equals a system color";
  }
  return entry;
}

/**
 * Walks the subjects and lists the foregrounds that leave the system-color pair of their surface.
 *
 * @param {Window} win The window holding the subjects.
 * @param {object} options
 * @param {string[]|null} options.selectors Subject selectors (">>>" pierces a shadow root), or null to use globalThis.pairWalkSubjects.
 * @param {string[]} options.states "default" or pseudo-class strings such as ":hover:active".
 * @param {string|null} options.surfaceSelector Elements that paint behind their siblings. Climbing from a child to its parent, a painting sibling that matches is the surface; failing that, the first match outside the subject stands in once the walk leaves the subject, preferring the match beside the subject's nearest ancestor.
 */
async function pairWalk(win, { selectors, states, surfaceSelector }) {
  const mq = q => win.matchMedia(q).matches;
  const out = {
    regime: {
      forcedColors: mq("(forced-colors)"),
      forcedColorsActive: mq("(forced-colors: active)"),
      prefersContrast: mq("(prefers-contrast)"),
      dark: mq("(prefers-color-scheme: dark)"),
    },
    subjects: [],
  };
  /** @type {WalkContext} */
  const ctx = {
    win,
    canvas: win.document.createElementNS(XHTML_NS, "canvas").getContext("2d"),
    canvasRgb: new Map(),
    surfaces: new Set(),
    surfaceEl: null,
    subject: null,
    sys: null,
    blackIsSystem: false,
    forcedColors: out.regime.forcedColors,
    forcedColorsActive: out.regime.forcedColorsActive,
  };
  if (!out.regime.prefersContrast && !out.regime.forcedColors) {
    out.warning =
      "neither prefers-contrast nor forced colors: only a background authored as a system color can be judged";
  }
  const subjects = selectors
    ? selectors.flatMap(sel => queryAll(win, sel))
    : globalThis.pairWalkSubjects || [];
  if (!subjects.length) {
    out.error =
      "no subject: " +
      (selectors
        ? selectors.join(", ")
        : "globalThis.pairWalkSubjects is empty");
  }
  if (surfaceSelector) {
    ctx.surfaces = new Set(queryAll(win, surfaceSelector));
    if (!ctx.surfaces.size) {
      out.error = "no surface: " + surfaceSelector;
    }
  }
  const restoreRemoteControl = liftRemoteControl(
    subjects.map(s => s.ownerDocument.documentElement)
  );
  try {
    for (const subject of out.error ? [] : subjects) {
      ctx.subject = subject;
      ctx.surfaceEl = standInSurface(ctx.surfaces, subject);
      ctx.sys = sysColors(ctx, subject);
      ctx.blackIsSystem = Object.values(ctx.sys).includes("0,0,0");
      for (const state of states) {
        out.subjects.push(await walkState(ctx, state));
      }
    }
  } finally {
    restoreRemoteControl();
  }
  return out;
}
