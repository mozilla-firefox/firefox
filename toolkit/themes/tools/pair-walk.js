/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* exported pairWalk */
/* global parentOf, lockState, finishTransitions, liftRemoteControl, textOf */

/* eslint-disable complexity */
/**
 * Walks the subjects and lists the foregrounds that leave the system-color pair of their surface.
 *
 * @param {Window} win The window holding the subjects.
 * @param {object} options
 * @param {string[]|null} options.selectors Subject selectors (">>>" pierces a shadow root), or null to use globalThis.pairWalkSubjects.
 * @param {string[]} options.states "default" or pseudo-class strings such as ":hover:active".
 * @param {string|null} options.surfaceSelector The surface behind the subject when a positioned sibling paints it.
 */
async function pairWalk(win, { selectors, states, surfaceSelector }) {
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
  };
  const frames = () =>
    new Promise(r =>
      win.requestAnimationFrame(() => win.requestAnimationFrame(r))
    );
  const parseRgb = v => {
    const m = v.match(
      /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/
    );
    return (
      m && {
        rgb: [+m[1], +m[2], +m[3]].map(Math.round).join(","),
        a: m[4] === undefined ? 1 : +m[4],
      }
    );
  };
  const parse = v => {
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
    if (!win.CSS.supports("color", v)) {
      return null;
    }
    canvasCtx.fillStyle = v;
    const s = canvasCtx.fillStyle;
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
  };
  const canvasCtx = win.document
    .createElementNS("http://www.w3.org/1999/xhtml", "canvas")
    .getContext("2d");
  // Resolved inside `anchor`, since a color-scheme on the way down changes what Canvas and CanvasText resolve to.
  const sysColors = anchor => {
    const probe = anchor.ownerDocument.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "span"
    );
    (anchor.shadowRoot || anchor).append(probe);
    const names = new Set(
      Object.entries(PAIRS).flatMap(([bg, p]) => [bg, ...p.text, ...p.border])
    );
    const out = {};
    for (const n of names) {
      probe.style.color = n;
      out[n] = parse(win.getComputedStyle(probe).color)?.rgb;
    }
    probe.remove();
    return out;
  };
  const describe = el => {
    let s = el.localName;
    if (el.id) {
      s += "#" + el.id;
    }
    if (typeof el.className == "string" && el.className.trim()) {
      s += "." + el.className.trim().split(/\s+/).join(".");
    }
    return s;
  };
  const queryAll = sel =>
    sel
      .split(">>>")
      .map(x => x.trim())
      .reduce(
        (roots, part) =>
          roots.flatMap(r => [...(r.shadowRoot || r).querySelectorAll(part)]),
        [win.document]
      );
  let subject = null,
    surfaceEl = null;
  const canvasRgb = new Map();
  const surfaceOf = el => {
    for (let n = el; n && n.nodeType == 1; n = parentOf(n)) {
      if (surfaceEl && n == parentOf(subject)) {
        const bg = win.getComputedStyle(surfaceEl).backgroundColor;
        return { el: surfaceEl, value: bg, ...parse(bg) };
      }
      const bg = win.getComputedStyle(n).backgroundColor;
      const p = parse(bg);
      if (p && p.a > 0) {
        return { el: n, value: bg, ...p };
      }
    }
    // No ancestor paints a background, so the canvas shows through.
    const root = el.ownerDocument.documentElement;
    if (!canvasRgb.has(root)) {
      canvasRgb.set(root, sysColors(root).Canvas);
    }
    return {
      el: root,
      canvas: true,
      value: "Canvas",
      rgb: canvasRgb.get(root),
      a: 1,
    };
  };
  const nameOf = surface =>
    surface.canvas ? "(canvas)" : describe(surface.el);
  const visible = el => {
    const r = el.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      (!el.checkVisibility ||
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
    );
  };
  // The border colors the stylesheets asked for, read with the forced color adjustment off.
  const authoredBorders = el => {
    const attr = el.getAttribute("style");
    el.style.setProperty("forced-color-adjust", "none", "important");
    const cs = win.getComputedStyle(el),
      out = {};
    for (const side of ["top", "right", "bottom", "left"]) {
      out[side] = cs.getPropertyValue(`border-${side}-color`);
    }
    if (attr === null) {
      el.removeAttribute("style");
    } else {
      el.setAttribute("style", attr);
    }
    return out;
  };
  const walk = function* (el) {
    yield el;
    for (const c of el.shadowRoot
      ? [...el.shadowRoot.children, ...el.children]
      : el.children) {
      yield* walk(c);
    }
  };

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
  if (!out.regime.prefersContrast && !out.regime.forcedColorsActive) {
    out.warning =
      "neither prefers-contrast nor forced colors: only a background authored as a system color can be judged";
  }
  const subjects = selectors
    ? selectors.flatMap(queryAll)
    : globalThis.pairWalkSubjects || [];
  if (!subjects.length) {
    out.error =
      "no subject: " +
      (selectors
        ? selectors.join(", ")
        : "globalThis.pairWalkSubjects is empty");
  }
  if (surfaceSelector) {
    surfaceEl = queryAll(surfaceSelector)[0];
    if (!surfaceEl) {
      out.error = "no surface: " + surfaceSelector;
    }
  }
  const restoreRemoteControl = liftRemoteControl(
    subjects.map(s => s.ownerDocument.documentElement)
  );
  try {
    for (subject of out.error ? [] : subjects) {
      const sys = sysColors(subject);
      const keywordsFor = rgb => Object.keys(PAIRS).filter(k => sys[k] == rgb);
      const allowedKind = (kind, surface) => {
        const kws = keywordsFor(surface.rgb);
        const names = [...new Set(kws.flatMap(k => PAIRS[k][kind]))];
        return { kws, names, rgbs: new Set(names.map(n => sys[n])) };
      };
      for (const state of states) {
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
            out.subjects.push(entry);
            continue;
          }
          const lock = lockState(subject, state);
          clearLocks = lock.clear;
          if (lock.notLocked.length) {
            entry.error = lock.notLocked
              .map(pc => `${pc} is not a pseudo-class InspectorUtils can lock`)
              .join("; ");
            clearLocks();
            out.subjects.push(entry);
            continue;
          }
        }
        finishTransitions(subject.ownerDocument);
        await frames();
        try {
          const own = surfaceOf(subject);
          entry.surface = {
            element: nameOf(own),
            value: own.value,
            keywords: own.a == 1 ? keywordsFor(own.rgb) : [],
          };
          const skipped = new Set();
          for (const el of walk(subject)) {
            if (!visible(el)) {
              continue;
            }
            const surface = surfaceOf(el);
            if (surface.a < 1 || !keywordsFor(surface.rgb).length) {
              if (!skipped.has(surface.el)) {
                skipped.add(surface.el);
                entry.notJudged.push({
                  surface: nameOf(surface),
                  value: surface.value,
                  reason: surface.a < 1 ? "translucent" : "not a system color",
                });
              }
              continue;
            }
            const cs = win.getComputedStyle(el);
            const checks = [];
            const authored = out.regime.forcedColorsActive
              ? authoredBorders(el)
              : null;
            const text = textOf(el, cs);
            if (text) {
              checks.push(["-webkit-text-fill-color", text.color, "text"]);
            }
            const svg = el.namespaceURI == "http://www.w3.org/2000/svg";
            // -moz-context-properties does not read back from getComputedStyle, so any image counts as using fill.
            const image =
              el.localName == "img" ||
              cs.backgroundImage != "none" ||
              cs.listStyleImage != "none";
            if ((svg || image) && parse(cs.fill)) {
              checks.push(["fill", cs.fill, "text"]);
            }
            if (svg && parse(cs.stroke)) {
              checks.push(["stroke", cs.stroke, "text"]);
            }
            for (const side of ["top", "right", "bottom", "left"]) {
              if (
                parseFloat(cs.getPropertyValue(`border-${side}-width`)) > 0 &&
                !["none", "hidden"].includes(
                  cs.getPropertyValue(`border-${side}-style`)
                )
              ) {
                checks.push([
                  `border-${side}-color`,
                  cs.getPropertyValue(`border-${side}-color`),
                  "border",
                  authored && authored[side],
                ]);
              }
            }
            if (cs.outlineStyle != "none" && parseFloat(cs.outlineWidth) > 0) {
              checks.push(["outline-color", cs.outlineColor, "border"]);
            }
            for (const [prop, value, kind, authoredValue] of checks) {
              const p = parse(value);
              if (!p || p.a == 0) {
                continue;
              }
              entry.checked++;
              const was = authoredValue && parse(authoredValue);
              if (kind == "border" && was && was.a == 0) {
                entry.findings.push({
                  element: describe(el),
                  prop,
                  value,
                  authored: authoredValue,
                  problem:
                    "transparent as authored, painted under forced colors (a spacer border reverts to the element color)",
                  surface: nameOf(surface),
                  surfaceKeywords: keywordsFor(surface.rgb),
                });
                continue;
              }
              if (kind == "border" && p.a == 1 && p.rgb == surface.rgb) {
                entry.invisibleBorders.push({
                  element: describe(el),
                  prop,
                  value,
                  surface: nameOf(surface),
                });
                continue;
              }
              const allowed = allowedKind(kind, surface);
              if (p.a == 1 && allowed.rgbs.has(p.rgb)) {
                continue;
              }
              entry.findings.push({
                element: describe(el),
                prop,
                value,
                equals: Object.keys(sys).filter(
                  n => sys[n] == p.rgb && p.a == 1
                ),
                surface: nameOf(surface),
                surfaceKeywords: allowed.kws,
                allowed: allowed.names,
              });
            }
          }
        } finally {
          clearLocks();
        }
        if (!entry.checked) {
          entry.warning =
            "checked nothing: no foreground sat on a surface that equals a system color";
        }
        out.subjects.push(entry);
      }
    }
  } finally {
    restoreRemoteControl();
  }
  return out;
}
/* eslint-enable complexity */
