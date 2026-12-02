/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#ifndef WIDGET_PANGOATTRPROXY_H_
#define WIDGET_PANGOATTRPROXY_H_

#include <pango/pango-attributes.h>

#include <tuple>

#include "mozilla/Attributes.h"
#include "mozilla/Maybe.h"

namespace mozilla::widget {

class MOZ_STACK_CLASS PangoAttrIteratorProxy final {
 public:
  PangoAttrIteratorProxy(const PangoAttrIteratorProxy&) = delete;
  PangoAttrIteratorProxy(PangoAttrIteratorProxy&&) = delete;
  PangoAttrIteratorProxy& operator=(const PangoAttrIteratorProxy&) = delete;
  ~PangoAttrIteratorProxy();

  explicit operator bool() const { return !!mIter; }

  // pango_attr_iterator_next
  bool Next();
  // pango_attr_iterator_range
  std::tuple<int, int> GetRangeStartAndEnd() const;
  // pango_attr_iterator_get with PANGO_ATTR_UNDERLINE
  Maybe<int> GetUnderline() const;
  // pango_attr_iterator_get with PANGO_ATTR_UNDERLINE_COLOR
  Maybe<PangoColor> GetUnderlineColor() const;
  // pango_attr_iterator_get with PANGO_ATTR_FOREGROUND
  Maybe<PangoColor> GetForegroundColor() const;
  // pango_attr_iterator_get with PANGO_ATTR_BACKGROUND
  Maybe<PangoColor> GetBackgroundColor() const;

 private:
  PangoAttrIteratorProxy() : mIter(nullptr) {}
  explicit PangoAttrIteratorProxy(PangoAttrIterator* aIter);

  PangoAttrIterator* mIter;

  friend class PangoAttrListProxy;
};

class MOZ_STACK_CLASS PangoAttrListProxy final {
 public:
  PangoAttrListProxy() : mAttrList(nullptr) {}
  explicit PangoAttrListProxy(PangoAttrList*& aAttrList);
  PangoAttrListProxy(const PangoAttrListProxy&) = delete;
  PangoAttrListProxy(PangoAttrListProxy&&) = delete;
  ~PangoAttrListProxy();

  explicit operator bool() const { return !!mAttrList; }

  PangoAttrListProxy& operator=(PangoAttrListProxy&&);

  // pango_attr_list_get_iterator
  PangoAttrIteratorProxy GetIterator() const;

 private:
  PangoAttrList* mAttrList;
};

}  // namespace mozilla::widget

#endif  // #ifndef WIDGET_PANGOATTRPROXY_H_
