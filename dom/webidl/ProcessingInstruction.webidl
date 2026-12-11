/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/.
 *
 * The origin of this IDL file is
 * https://dom.spec.whatwg.org/#interface-processinginstruction
 * https://drafts.csswg.org/cssom/#requirements-on-user-agents-implementing-the-xml-stylesheet-processing-instruction
 *
 * Copyright © 2012 W3C® (MIT, ERCIM, Keio), All Rights Reserved. W3C
 * liability, trademark and document use rules apply.
 */

// https://dom.spec.whatwg.org/#interface-processinginstruction
[Exposed=Window]
interface ProcessingInstruction : CharacterData {
  readonly attribute DOMString target;

  [Pref="dom.processing-instruction-attributes.enabled"]
  boolean hasAttributes();
  [Pref="dom.processing-instruction-attributes.enabled"]
  sequence<DOMString> getAttributeNames();
  [Pref="dom.processing-instruction-attributes.enabled"]
  DOMString? getAttribute(DOMString name);
  [Pref="dom.processing-instruction-attributes.enabled", Throws]
  undefined setAttribute(DOMString name, DOMString value);
  [Pref="dom.processing-instruction-attributes.enabled"]
  undefined removeAttribute(DOMString name);
  [Pref="dom.processing-instruction-attributes.enabled", Throws]
  boolean toggleAttribute(DOMString name, optional boolean force);
  [Pref="dom.processing-instruction-attributes.enabled"]
  boolean hasAttribute(DOMString name);
};

// https://drafts.csswg.org/cssom/#requirements-on-user-agents-implementing-the-xml-stylesheet-processing-instruction
ProcessingInstruction includes LinkStyle;
