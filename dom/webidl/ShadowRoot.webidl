/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * The origin of this IDL file is
 * https://dvcs.w3.org/hg/webcomponents/raw-file/tip/spec/shadow/index.html
 *
 * Copyright © 2012 W3C® (MIT, ERCIM, Keio), All Rights Reserved. W3C
 * liability, trademark and document use rules apply.
 */

// https://dom.spec.whatwg.org/#enumdef-shadowrootmode
enum ShadowRootMode {
  "open",
  "closed"
};

enum SlotAssignmentMode { "manual", "named" };

// https://dom.spec.whatwg.org/#shadowroot
[Exposed=Window]
interface ShadowRoot : DocumentFragment
{
  // Shadow DOM v1
  readonly attribute ShadowRootMode mode;
  readonly attribute boolean delegatesFocus;
  readonly attribute SlotAssignmentMode slotAssignment;
  readonly attribute boolean clonable;
  readonly attribute boolean serializable;
  // The specification does not make this nullable, but the host is null after
  // a UA widget is torn down or the cycle collector unlinks the shadow root.
  readonly attribute Element? host;
  attribute EventHandler onslotchange;

  [Pref="dom.shadowdom.referenceTarget.enabled"]
  attribute DOMString? referenceTarget;

  Element? getElementById(DOMString elementId);

  // https://w3c.github.io/DOM-Parsing/#the-innerhtml-mixin
  [CEReactions, SetterThrows, SetterNeedsSubjectPrincipal=NonSystem]
  attribute (TrustedHTML or [LegacyNullToEmptyString] DOMString) innerHTML;

  // When JS invokes importNode or createElement, the binding code needs to
  // create a reflector, and so invoking those methods directly on the content
  // document would cause the reflector to be created in the content scope,
  // at which point it would be difficult to move into the UA Widget scope.
  // As such, these methods allow UA widget code to simultaneously create nodes
  // and associate them with the UA widget tree, so that the reflectors get
  // created in the right scope.
  [CEReactions, Throws, Func="IsChromeOrUAWidget"]
  Node importNodeAndAppendChildAt(Node parentNode, Node node, optional boolean deep = false);

  [CEReactions, Throws, Func="IsChromeOrUAWidget"]
  Node createElementAndAppendChildAt(Node parentNode, DOMString localName);

  // For triggering UA Widget scope in tests.
  [ChromeOnly]
  undefined setIsUAWidget();
  [ChromeOnly]
  boolean isUAWidget();
};

// Sanitizer API, https://wicg.github.io/sanitizer-api/
partial interface ShadowRoot {
  [CEReactions, UseCounter, Throws, Pref="dom.security.sanitizer.enabled"]
  undefined setHTML(DOMString aInnerHTML, optional SetHTMLOptions options = {});
};

partial interface ShadowRoot {
  // https://html.spec.whatwg.org/#dom-shadowroot-sethtmlunsafe
  [CEReactions, UseCounter, NeedsSubjectPrincipal=NonSystem, Throws]
  undefined setHTMLUnsafe((TrustedHTML or DOMString) html, optional SetHTMLUnsafeOptions options = {});
  DOMString getHTML(optional GetHTMLOptions options = {});
};

partial interface ShadowRoot {
  // https://html.spec.whatwg.org/#dom-shadowroot-appendhtml
  [CEReactions, Throws, Pref="dom.template-for.enabled"]
  undefined appendHTML(DOMString html, optional SetHTMLOptions options = {});
  // https://html.spec.whatwg.org/#dom-shadowroot-prependhtml
  [CEReactions, Throws, Pref="dom.template-for.enabled"]
  undefined prependHTML(DOMString html, optional SetHTMLOptions options = {});
  // https://html.spec.whatwg.org/#dom-shadowroot-appendhtmlunsafe
  // The TrustedHTMLParserOptions variant of the options argument is not
  // supported yet (bug 2070137).
  [CEReactions, NeedsSubjectPrincipal=NonSystem, Throws, Pref="dom.template-for.enabled"]
  undefined appendHTMLUnsafe((TrustedHTML or DOMString) html, optional SetHTMLUnsafeOptions options = {});
  // https://html.spec.whatwg.org/#dom-shadowroot-prependhtmlunsafe
  [CEReactions, NeedsSubjectPrincipal=NonSystem, Throws, Pref="dom.template-for.enabled"]
  undefined prependHTMLUnsafe((TrustedHTML or DOMString) html, optional SetHTMLUnsafeOptions options = {});
  // https://html.spec.whatwg.org/#dom-shadowroot-streamappendhtmlunsafe
  [NewObject, Throws, Pref="dom.template-for.enabled"]
  WritableStream streamAppendHTMLUnsafe(optional SetHTMLUnsafeOptions options = {});
};

ShadowRoot includes DocumentOrShadowRoot;
