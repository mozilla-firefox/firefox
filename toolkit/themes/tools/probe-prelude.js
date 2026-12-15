/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/* exported parentOf, lockState, finishTransitions, liftRemoteControl, textOf */

/**
 * The flat-tree parent of a node: its assigned slot, else its parent element,
 * else the host of its shadow root.
 *
 * @param {Node} n The node.
 * @returns {Node|null} The parent in the flat tree.
 */
function parentOf(n) {
  return n.assignedSlot || n.parentElement || n.getRootNode().host;
}

/**
 * Locks `state` ("default", or pseudo-classes such as ":hover:active") on
 * subject. :hover and :active also lock on every flat-tree ancestor, as a
 * real pointer sets them, so the subject can be a descendant of the element
 * a rule names; any other pseudo-class locks on the subject only. Returns
 * the pseudo-classes that did not lock and a function clearing the locks.
 *
 * @param {Element} subject The element to lock.
 * @param {string} state "default" or colon-prefixed pseudo-classes.
 * @returns {{notLocked: string[], clear: Function}}
 */
function lockState(subject, state) {
  const locked = new Set([subject]);
  InspectorUtils.clearPseudoClassLocks(subject);
  const pcs =
    state == "default"
      ? []
      : state
          .split(":")
          .filter(Boolean)
          .map(pc => ":" + pc);
  for (const pc of pcs) {
    const chain = [subject];
    if (pc == ":hover" || pc == ":active") {
      for (let a = parentOf(subject); a; a = parentOf(a)) {
        chain.push(a);
      }
    }
    for (const el of chain) {
      InspectorUtils.addPseudoClassLock(el, pc);
      locked.add(el);
    }
  }
  return {
    notLocked: pcs.filter(
      pc => !InspectorUtils.hasPseudoClassLock(subject, pc)
    ),
    clear: () => {
      for (const el of locked) {
        InspectorUtils.clearPseudoClassLocks(el);
      }
    },
  };
}

/**
 * Finishes the CSS transitions of a document and of its open and closed
 * shadow trees, so that a read sees their end values. A locked state starts
 * its transitions. document.getAnimations() leaves out shadow trees.
 *
 * @param {Document} doc The document to finish transitions in.
 */
function finishTransitions(doc) {
  const scopes = [doc];
  for (let i = 0; i < scopes.length; i++) {
    for (const a of scopes[i].getAnimations()) {
      if (doc.defaultView.CSSTransition.isInstance(a)) {
        a.finish();
      }
    }
    for (const el of scopes[i].querySelectorAll("*")) {
      if (el.openOrClosedShadowRoot) {
        scopes.push(el.openOrClosedShadowRoot);
      }
    }
  }
}

/**
 * Lifts the harness's remote-control cue (stripes over the address bar) off
 * each root element; returns the function that puts it back.
 *
 * @param {Element[]} roots The root elements to lift the cue from.
 * @returns {Function} A function restoring the cue on each root.
 */
function liftRemoteControl(roots) {
  const saved = new Map();
  for (const root of roots) {
    if (!saved.has(root)) {
      saved.set(root, root.getAttribute("remotecontrol"));
      root.removeAttribute("remotecontrol");
    }
  }
  return () => {
    for (const [root, value] of saved) {
      if (value !== null) {
        root.setAttribute("remotecontrol", value);
      }
    }
  };
}

/**
 * The text el paints and its -webkit-text-fill-color (which paints the
 * glyphs over `color`), or null when it has no text the walk can see.
 *
 * @param {Element} el The element to read the text of.
 * @param {CSSStyleDeclaration} cs The computed style of el.
 * @returns {{text: string, color: string}|null}
 */
function textOf(el, cs) {
  const NO_TEXT_INPUTS = [
    "checkbox",
    "radio",
    "range",
    "color",
    "image",
    "hidden",
  ];
  if (
    el.namespaceURI ==
      "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul" &&
    el.matches(":is(label, description)[value]")
  ) {
    return {
      text: el.getAttribute("value"),
      // documentGlobal is chrome-only, and content probes call this too.
      // eslint-disable-next-line mozilla/use-documentGlobal
      color: el.ownerDocument.defaultView.getComputedStyle(el, "::before")
        .webkitTextFillColor,
    };
  }
  if (
    el.localName == "textarea" ||
    (el.localName == "input" && !NO_TEXT_INPUTS.includes(el.type))
  ) {
    return el.value ? { text: el.value, color: cs.webkitTextFillColor } : null;
  }
  const text = [...el.childNodes]
    .filter(n => n.nodeType == 3)
    .map(n => n.textContent)
    .join("")
    .trim();
  return text ? { text, color: cs.webkitTextFillColor } : null;
}
