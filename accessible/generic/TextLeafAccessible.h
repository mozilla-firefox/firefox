/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef mozilla_a11y_TextLeafAccessible_h_
#define mozilla_a11y_TextLeafAccessible_h_

#include "BaseAccessibles.h"

namespace mozilla {
namespace a11y {

/**
 * Generic class used for text nodes.
 */
class TextLeafAccessible : public LinkableAccessible {
 public:
  TextLeafAccessible(nsIContent* aContent, DocAccessible* aDoc);
  virtual ~TextLeafAccessible();

  // LocalAccessible
  virtual mozilla::a11y::role NativeRole() const override;
  virtual void AppendTextTo(nsAString& aText, uint32_t aStartOffset = 0,
                            uint32_t aLength = UINT32_MAX) override;
  virtual ENameValueFlag DirectName(nsString& aName) const override;
  virtual bool HasPrimaryAction() const override;

  // TextLeafAccessible
  void SetText(const nsAString& aText) { mText = aText; }
  const nsString& Text() const { return mText; }

 protected:
  nsString mText;
};

////////////////////////////////////////////////////////////////////////////////
// LocalAccessible downcast method

// HTMLListBulletAccessible is implemented as a TextLeafAccessible so that it
// can cache its text. However, it is fundamentally different in some ways; e.g.
// it doesn't have character bounds. Therefore, IsTextLeaf() returns false for
// it.
inline TextLeafAccessible* LocalAccessible::AsTextLeaf() {
  return IsTextLeaf() || IsHTMLListBullet()
             ? static_cast<TextLeafAccessible*>(this)
             : nullptr;
}

}  // namespace a11y
}  // namespace mozilla

#endif
