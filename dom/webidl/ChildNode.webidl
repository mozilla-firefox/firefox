/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * The origin of this IDL file is
 * http://dom.spec.whatwg.org/#interface-childnode
 */

interface mixin ChildNode {
  [CEReactions, Throws, Unscopable]
  undefined before((Node or DOMString)... nodes);
  [CEReactions, Throws, Unscopable]
  undefined after((Node or DOMString)... nodes);
  [CEReactions, Throws, Unscopable]
  undefined replaceWith((Node or DOMString)... nodes);
  [CEReactions, Unscopable]
  undefined remove();
};

interface mixin NonDocumentTypeChildNode {
  [Pure]
  readonly attribute Element? previousElementSibling;
  [Pure]
  readonly attribute Element? nextElementSibling;
};

// https://html.spec.whatwg.org/#html-parsing-methods
// The TrustedHTMLParserOptions variant of the options argument is not
// supported yet (bug 2070137).
partial interface mixin NonDocumentTypeChildNode {
  // https://html.spec.whatwg.org/#dom-nondocumenttypechildnode-beforehtml
  [CEReactions, Throws, Pref="dom.template-for.enabled"]
  undefined beforeHTML(DOMString html, optional SetHTMLOptions options = {});
  // https://html.spec.whatwg.org/#dom-nondocumenttypechildnode-afterhtml
  [CEReactions, Throws, Pref="dom.template-for.enabled"]
  undefined afterHTML(DOMString html, optional SetHTMLOptions options = {});
  // https://html.spec.whatwg.org/#dom-nondocumenttypechildnode-replacewithhtml
  [CEReactions, Throws, Pref="dom.template-for.enabled"]
  undefined replaceWithHTML(DOMString html, optional SetHTMLOptions options = {});
  // https://html.spec.whatwg.org/#dom-nondocumenttypechildnode-beforehtmlunsafe
  [CEReactions, NeedsSubjectPrincipal=NonSystem, Throws, Pref="dom.template-for.enabled"]
  undefined beforeHTMLUnsafe((TrustedHTML or DOMString) html, optional SetHTMLUnsafeOptions options = {});
  // https://html.spec.whatwg.org/#dom-nondocumenttypechildnode-afterhtmlunsafe
  [CEReactions, NeedsSubjectPrincipal=NonSystem, Throws, Pref="dom.template-for.enabled"]
  undefined afterHTMLUnsafe((TrustedHTML or DOMString) html, optional SetHTMLUnsafeOptions options = {});
  // https://html.spec.whatwg.org/#dom-nondocumenttypechildnode-replacewithhtmlunsafe
  [CEReactions, NeedsSubjectPrincipal=NonSystem, Throws, Pref="dom.template-for.enabled"]
  undefined replaceWithHTMLUnsafe((TrustedHTML or DOMString) html, optional SetHTMLUnsafeOptions options = {});
};
