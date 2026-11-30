/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef nsElementTable_h
#define nsElementTable_h

#include "nsHTMLTags.h"

class nsINode;

#ifdef DEBUG
void CheckElementTable();
#endif

struct nsHTMLElement {
  static bool IsContainer(nsHTMLTag aTag);
  static bool IsBlock(nsHTMLTag aTag);

  /**
   * Return true if aNode is an HTML element which cannot be a container, e.g.,
   * <br>.  ContentIterator treats the start of such element as before it.
   * Return false if aNode is not an HTML element.
   */
  static bool IsNonContainer(const nsINode& aNode);
};

#endif  // nsElementTable_h
