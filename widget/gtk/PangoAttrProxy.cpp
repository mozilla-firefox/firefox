/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "PangoAttrProxy.h"

#include "js/Array.h"
#include "js/PropertyAndElement.h"
#include "mozilla/IntegerRange.h"
#include "nsDebug.h"

namespace mozilla::widget {

// Iterator for attribute list represented by a JS value from a test
// (The attrs parameter of nsIGtkIMContextEmulator::onGetPreeditString)
struct PangoAttrIteratorEmulator {
  PangoAttrIteratorEmulator(JSContext* aCx, JS::Handle<JSObject*> aValue)
      : mCx(aCx), mValue(aCx, aValue) {}
  PangoAttrIteratorEmulator(const PangoAttrIteratorEmulator& aOther) = default;

  void GetProperty(const char* aProperty,
                   JS::MutableHandle<JS::Value> aValue) const {
    JS::Rooted<JS::Value> element(mCx);
    if (!JS_GetElement(mCx, mValue, mIndex, &element) || !element.isObject()) {
      NS_WARNING("Attribute array should only contain objects.");
      return;
    }
    JS::Rooted<JSObject*> obj(mCx, &element.toObject());
    DebugOnly<bool> success = JS_GetProperty(mCx, obj, aProperty, aValue);
    MOZ_ASSERT(success, "Failed to get property of attribute.");
  }

  Maybe<PangoColor> GetColor(const char* aProperty) const {
    JS::Rooted<JS::Value> colorValue(mCx);
    GetProperty(aProperty, &colorValue);
    if (!colorValue.isObject()) {
      NS_WARNING_ASSERTION(colorValue.isUndefined(),
                           "Color property must be an object.");
      return {};
    }
    JS::Rooted<JSObject*> colorObject(mCx, &colorValue.toObject());
    uint32_t length = 0;
    if (!JS::GetArrayLength(mCx, colorObject, &length) || length != 3) {
      NS_WARNING("Color property must be a 3-element array.");
      return {};
    }
    guint16 color[3] = {};
    for (uint32_t i : IntegerRange(3)) {
      JS::Rooted<JS::Value> componentJS(mCx);
      if (!JS_GetElement(mCx, colorObject, i, &componentJS) ||
          !componentJS.isInt32()) {
        NS_WARNING("Color component must be an integer.");
        return {};
      }
      color[i] = AssertedCast<guint16>(componentJS.toInt32());
    }
    return Some(PangoColor{color[0], color[1], color[2]});
  }

  explicit operator bool() const {
    uint32_t length = 0;
    if (NS_WARN_IF(!JS::GetArrayLength(mCx, mValue, &length))) {
      return false;
    }
    return mIndex < length;
  }

  bool Next() {
    mIndex++;
    return bool(*this);
  }

  JSContext* mCx;
  JS::PersistentRooted<JSObject*> mValue;
  uint32_t mIndex = 0;
};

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

PangoAttrIteratorProxy::PangoAttrIteratorProxy(
    const PangoAttrIteratorEmulator& aIter)
    : mEmulatorIter(std::make_unique<PangoAttrIteratorEmulator>(aIter)) {}

PangoAttrIteratorProxy::operator bool() const {
  if (mEmulatorIter) [[unlikely]] {
    return bool(*mEmulatorIter);
  }
  return !!mIter;
}

bool PangoAttrIteratorProxy::Next() {
  if (mEmulatorIter) [[unlikely]] {
    return mEmulatorIter->Next();
  }
  if (NS_WARN_IF(!mIter)) {
    return false;
  }
  return pango_attr_iterator_next(mIter) != FALSE;
}

std::tuple<int, int> PangoAttrIteratorProxy::GetRangeStartAndEnd() const {
  if (mEmulatorIter) [[unlikely]] {
    JS::Rooted<JS::Value> startValue(mEmulatorIter->mCx);
    mEmulatorIter->GetProperty("start", &startValue);
    if (!startValue.isInt32()) {
      NS_WARNING("start property must be an integer");
      return {0, 0};
    }
    JS::Rooted<JS::Value> endValue(mEmulatorIter->mCx);
    mEmulatorIter->GetProperty("end", &endValue);
    if (!endValue.isInt32()) {
      NS_WARNING("end property must be an integer");
      return {0, 0};
    }
    return {startValue.toInt32(), endValue.toInt32()};
  }
  gint start;
  gint end;
  pango_attr_iterator_range(mIter, &start, &end);
  return {start, end};
}

Maybe<int> PangoAttrIteratorProxy::GetUnderline() const {
  if (mEmulatorIter) [[unlikely]] {
    JS::Rooted<JS::Value> underlineValue(mEmulatorIter->mCx);
    mEmulatorIter->GetProperty("underline", &underlineValue);
    if (!underlineValue.isInt32()) {
      NS_WARNING_ASSERTION(underlineValue.isUndefined(),
                           "underline property must be an integer");
      return Nothing();
    }
    return Some(underlineValue.toInt32());
  }
  PangoAttrInt* attr = reinterpret_cast<PangoAttrInt*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_UNDERLINE));
  return attr ? Some(attr->value) : Nothing();
}

Maybe<PangoColor> PangoAttrIteratorProxy::GetUnderlineColor() const {
  if (mEmulatorIter) [[unlikely]] {
    return mEmulatorIter->GetColor("underlineColor");
  }
  PangoAttrColor* attr = reinterpret_cast<PangoAttrColor*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_UNDERLINE_COLOR));
  return attr ? Some(attr->color) : Nothing();
}

Maybe<PangoColor> PangoAttrIteratorProxy::GetForegroundColor() const {
  if (mEmulatorIter) [[unlikely]] {
    return mEmulatorIter->GetColor("foreground");
  }
  PangoAttrColor* attr = reinterpret_cast<PangoAttrColor*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_FOREGROUND));
  return attr ? Some(attr->color) : Nothing();
}

Maybe<PangoColor> PangoAttrIteratorProxy::GetBackgroundColor() const {
  if (mEmulatorIter) [[unlikely]] {
    return mEmulatorIter->GetColor("background");
  }
  PangoAttrColor* attr = reinterpret_cast<PangoAttrColor*>(
      pango_attr_iterator_get(mIter, PANGO_ATTR_BACKGROUND));
  return attr ? Some(attr->color) : Nothing();
}

/*****************************************************************************
 * PangoAttrListProxy
 ****************************************************************************/

PangoAttrListProxy::PangoAttrListProxy() = default;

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
  mEmulatorStartIter = std::move(aOther.mEmulatorStartIter);
  return *this;
}

PangoAttrListProxy::~PangoAttrListProxy() { pango_attr_list_unref(mAttrList); }

PangoAttrIteratorProxy PangoAttrListProxy::GetIterator() const {
  if (mEmulatorStartIter) [[unlikely]] {
    return PangoAttrIteratorProxy(*mEmulatorStartIter);
  }
  return PangoAttrIteratorProxy(
      mAttrList ? pango_attr_list_get_iterator(mAttrList) : nullptr);
}

PangoAttrListProxy::PangoAttrListProxy(JSContext* aCx,
                                       JS::Handle<JS::Value> aValue) {
  if (!aValue.isObject()) {
    NS_WARNING("Attribute list must be an object.");
    return;
  }
  JS::Rooted<JSObject*> object(aCx, &aValue.toObject());
  mEmulatorStartIter = std::make_unique<PangoAttrIteratorEmulator>(aCx, object);
}

}  // namespace mozilla::widget
