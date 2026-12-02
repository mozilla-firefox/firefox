/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "PangoAttrProxy.h"

#include "nsDebug.h"

namespace mozilla::widget {

/*****************************************************************************
 * PangoAttrIteratorProxy
 ****************************************************************************/

PangoAttrIteratorProxy::PangoAttrIteratorProxy(PangoAttrIterator* aIter)
    : mIter(aIter) {}

PangoAttrIteratorProxy::~PangoAttrIteratorProxy() {
  if (mIter) {
    pango_attr_iterator_destroy(mIter);
  }
}

bool PangoAttrIteratorProxy::Next() {
  if (NS_WARN_IF(!mIter)) {
    return false;
  }
  return pango_attr_iterator_next(mIter) != FALSE;
}

std::tuple<int, int> PangoAttrIteratorProxy::GetRangeStartAndEnd() const {
  gint start;
  gint end;
  pango_attr_iterator_range(mIter, &start, &end);
  return {start, end};
}

Maybe<int> PangoAttrIteratorProxy::GetUnderline() const {
  PangoAttrInt* attr = reinterpret_cast<PangoAttrInt*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_UNDERLINE));
  return attr ? Some(attr->value) : Nothing();
}

Maybe<PangoColor> PangoAttrIteratorProxy::GetUnderlineColor() const {
  PangoAttrColor* attr = reinterpret_cast<PangoAttrColor*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_UNDERLINE_COLOR));
  return attr ? Some(attr->color) : Nothing();
}

Maybe<PangoColor> PangoAttrIteratorProxy::GetForegroundColor() const {
  PangoAttrColor* attr = reinterpret_cast<PangoAttrColor*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_FOREGROUND));
  return attr ? Some(attr->color) : Nothing();
}

Maybe<PangoColor> PangoAttrIteratorProxy::GetBackgroundColor() const {
  PangoAttrColor* attr = reinterpret_cast<PangoAttrColor*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_BACKGROUND));
  return attr ? Some(attr->color) : Nothing();
}

/*****************************************************************************
 * PangoAttrListProxy
 ****************************************************************************/

PangoAttrListProxy::PangoAttrListProxy(PangoAttrList*& aAttrList)
    : mAttrList(aAttrList) {
  aAttrList = nullptr;
}

PangoAttrListProxy& PangoAttrListProxy::operator=(PangoAttrListProxy&& aOther) {
  if (this == &aOther) {
    return *this;
  }
  pango_attr_list_unref(mAttrList);
  mAttrList = aOther.mAttrList;
  aOther.mAttrList = nullptr;
  return *this;
}

PangoAttrListProxy::~PangoAttrListProxy() { pango_attr_list_unref(mAttrList); }

PangoAttrIteratorProxy PangoAttrListProxy::GetIterator() const {
  return PangoAttrIteratorProxy(
      mAttrList ? pango_attr_list_get_iterator(mAttrList) : nullptr);
}

}  // namespace mozilla::widget
