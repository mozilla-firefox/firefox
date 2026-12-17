/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

#include "AnimationPerformanceWarning.h"

#include "mozilla/Span.h"
#include "nsContentUtils.h"

namespace mozilla {

bool AnimationPerformanceWarning::ToLocalizedString(
    nsAString& aLocalizedString) const {
  const char* l10nId = nullptr;
  // Names of the Fluent arguments for the values in mParams, in order.
  Span<const char* const> argNames;

  switch (mType) {
    case Type::ContentTooLarge: {
      static constexpr const char* kArgNames[] = {
          "frameWidth",          "frameHeight",        "viewportLimitWidth",
          "viewportLimitHeight", "absoluteLimitWidth", "absoluteLimitHeight"};
      l10nId = "layout-compositor-animation-warning-content-too-large";
      argNames = kArgNames;
      break;
    }
    case Type::ContentTooLargeArea: {
      static constexpr const char* kArgNames[] = {"frameArea", "limitArea"};
      l10nId = "layout-compositor-animation-warning-content-too-large-area";
      argNames = kArgNames;
      break;
    }
    case Type::NonScalingStroke:
      l10nId = "layout-compositor-animation-warning-non-scaling-stroke";
      break;
    case Type::TransformSVG:
      l10nId = "layout-compositor-animation-warning-transform-svg";
      break;
    case Type::TransformFrameInactive:
      l10nId = "layout-compositor-animation-warning-transform-frame-inactive";
      break;
    case Type::TransformIsBlockedByImportantRules:
      l10nId =
          "layout-compositor-animation-warning-transform-blocked-by-important-"
          "rules";
      break;
    case Type::OpacityFrameInactive:
      l10nId = "layout-compositor-animation-warning-opacity-frame-inactive";
      break;
    case Type::HasRenderingObserver:
      l10nId = "layout-compositor-animation-warning-has-rendering-observer";
      break;
    case Type::HasCurrentColor:
      l10nId = "layout-compositor-animation-warning-has-current-color";
      break;
    case Type::MaybeAnchorOrAncestorOf:
      l10nId =
          "layout-compositor-animation-warning-maybe-anchor-or-ancestor-of";
      break;
    case Type::None:
      MOZ_ASSERT_UNREACHABLE("Uninitialized type shouldn't be used");
      return false;
  }

  MOZ_DIAGNOSTIC_ASSERT(argNames.Length() == (mParams ? mParams->Length() : 0),
                        "Unexpected number of parameters");
  AutoTArray<intl::FluentArg, 6> args;
  for (size_t i = 0; i < argNames.Length() && mParams && i < mParams->Length();
       ++i) {
    args.EmplaceBack(nsDependentCString(argNames[i]), (*mParams)[i]);
  }

  return NS_SUCCEEDED(nsContentUtils::FormatFluentString(
      dom::FluentResourceFile::LAYOUT, nsDependentCString(l10nId), args,
      aLocalizedString));
}

}  // namespace mozilla
