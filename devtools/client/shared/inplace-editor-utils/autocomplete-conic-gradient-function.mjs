/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const {
  HUE_INTERPOLATION_METHODS,
  POLAR_COLOR_SPACE,
  RECTANGULAR_COLOR_SPACES,
} = ChromeUtils.importESModule(
  "resource://devtools/client/shared/inplace-editor-utils/constants.mjs"
);

const POSITION_HORIZONTAL_KEYWORDS = ["left", "right"];
const POSITION_VERTICAL_KEYWORDS = ["bottom", "top"];
const POSITION_KEYWORDS = [
  ...POSITION_HORIZONTAL_KEYWORDS,
  ...POSITION_VERTICAL_KEYWORDS,
  "center",
].sort();

/**
 * Compute the autocomplete data for the passed (repeating-)conic-gradient function.
 *
 * @param {object} params
 * @param {Function} params.getCSSValuesForPropertyName: A function that returns a list of
 *        CSS values valid for a provided property name to use for the autocompletion.
 * @param {Array<InspectorCSSToken>} params.functionTokens: The tokens representing the
 *        function parameters (i.e. what's inside the parenthesis)
 * @returns {object} Returns an object of the following shape:
 *            - {Array<string>} list: The list of autocomplete items
 */
// eslint-disable-next-line complexity
export function getAutocompleteDataForConicGradientFunction({
  getCSSValuesForPropertyName,
  functionTokens,
}) {
  /*
    conic-gradient(): https://drafts.csswg.org/css-images-4/#conic-gradients

    <conic-gradient-syntax> =
      [ [ [ from [ <angle> | <zero> ] ]? [ at <position> ]? ] || <color-interpolation-method> ]? ,
      <angular-color-stop-list>
    <color-interpolation-method> = in [ <rectangular-color-space> | <polar-color-space> <hue-interpolation-method>? ]
    <hue-interpolation-method> = [ shorter | longer | increasing | decreasing ] hue

    Note that `from` has to come before `at`, and that <color-interpolation-method>
    can only be put before or after both of them, not in between.
  */

  const list = [];
  const lastToken = functionTokens.at(-1);
  const isLastTokenComplete = !!lastToken?.complete;

  let hasComma = false;
  let hasFromKeyword = false;
  let hasAtKeyword = false;
  let hasInKeyword = false;
  // <color-interpolation-method> placed after `from`/`at`: nothing else can follow it
  let isInterpolationMethodLast = false;
  // Set when the first tokens can't be the optional part before the color stops
  // (e.g. the function directly starts with a color), or when we get something
  // we don't expect. We don't suggest anything until the next comma then.
  let isInColorStopsOrInvalid = false;

  // For the first token of the function, we can directly have colors
  let waitingForColor = true;
  let waitingForAngle = false;
  let waitingForColorSpace = false;
  let waitingForHueInterpolationMethod = false;
  let waitingForHueKeyword = false;

  // <position> handling, after the `at` keyword
  let isInPosition = false;
  let positionComponentsCount = 0;
  let hasHorizontalPosition = false;
  let hasVerticalPosition = false;
  // `center` can be used for both axes, so when it's the first component, we only
  // know which axis it's for once we get the second one.
  let hasPendingCenter = false;
  // A side keyword (left/right/top/bottom) used as the first component can be
  // followed by a <length-percentage> offset, which gives the 4-value syntax
  // (e.g. `left 10px top 20px`). Holds the axis of that first side keyword.
  let firstPositionSideAxis = null;
  // After `top 10px` (or `bottom 10px`), a horizontal side keyword and its offset
  // are required.
  let needsHorizontalSide = false;
  // After `left 10px` (or `right 10px`), the position can be complete (`10px` is the
  // vertical value), or `10px` is the offset of `left`, and a vertical side keyword
  // and its offset can follow.
  let canHaveVerticalSide = false;
  // After the third component of the 4-value syntax, we expect its offset.
  let waitingForPositionOffset = false;

  const canHaveFromKeyword = () =>
    !hasFromKeyword && !hasAtKeyword && !isInterpolationMethodLast;
  const canHaveAtKeyword = () => !hasAtKeyword && !isInterpolationMethodLast;
  // The position must have at least one component, and can't stop in the middle of
  // the 4-value syntax.
  const canEndPosition = () =>
    positionComponentsCount > 0 &&
    !needsHorizontalSide &&
    !waitingForPositionOffset;

  for (const token of functionTokens) {
    // Don't handle last token if it's not complete
    if (token === lastToken && !isLastTokenComplete) {
      continue;
    }

    const { tokenType, text } = token;

    if (tokenType === "Comma") {
      hasComma = true;
      // If we're after a comma, the function only expects color stops
      waitingForColor = true;

      isInColorStopsOrInvalid = false;
      isInPosition = false;
      waitingForAngle = false;
      waitingForColorSpace = false;
      waitingForHueInterpolationMethod = false;
      waitingForHueKeyword = false;
      continue;
    }

    if (
      // If we have an ident
      tokenType === "Ident" ||
      // or an hexcolor (#123 is a Hash, #abc is a IDHash, even if it describes a color)
      tokenType === "Hash" ||
      tokenType === "IDHash" ||
      // or a number (e.g. an angle)
      tokenType === "Number" ||
      tokenType === "Dimension" ||
      tokenType === "Percentage" ||
      // or a function (e.g. `rgb()` or `calc()`)
      tokenType === "Function"
    ) {
      // we shouldn't autocomplete with colors
      waitingForColor = false;
    }

    if (hasComma || isInColorStopsOrInvalid) {
      continue;
    }

    // At this point, we have `in`, we're expecting a color space
    if (waitingForColorSpace) {
      waitingForColorSpace = false;
      if (tokenType === "Ident" && RECTANGULAR_COLOR_SPACES.includes(text)) {
        // `<color-interpolation-method>` is complete
        continue;
      }
      if (tokenType === "Ident" && POLAR_COLOR_SPACE.includes(text)) {
        // The <hue-interpolation-method> is optional
        waitingForHueInterpolationMethod = true;
        continue;
      }
      isInColorStopsOrInvalid = true;
      continue;
    }

    if (waitingForHueKeyword) {
      waitingForHueKeyword = false;
      if (tokenType !== "Ident" || text !== "hue") {
        isInColorStopsOrInvalid = true;
      }
      // `<color-interpolation-method>` is complete
      continue;
    }

    if (waitingForHueInterpolationMethod) {
      waitingForHueInterpolationMethod = false;
      if (tokenType === "Ident" && HUE_INTERPOLATION_METHODS.includes(text)) {
        waitingForHueKeyword = true;
        continue;
      }
      // The <hue-interpolation-method> is optional, so let the token be handled below
    }

    // At this point, we have `from`, we're expecting an angle (or a unitless zero)
    if (waitingForAngle) {
      waitingForAngle = false;
      if (
        tokenType !== "Number" &&
        tokenType !== "Dimension" &&
        tokenType !== "Function"
      ) {
        isInColorStopsOrInvalid = true;
      }
      continue;
    }

    if (
      tokenType === "Ident" &&
      text === "in" &&
      !hasInKeyword &&
      (!isInPosition || canEndPosition())
    ) {
      hasInKeyword = true;
      isInterpolationMethodLast = hasFromKeyword || hasAtKeyword;
      isInPosition = false;
      waitingForColorSpace = true;
      continue;
    }

    if (tokenType === "Ident" && text === "from" && canHaveFromKeyword()) {
      hasFromKeyword = true;
      waitingForAngle = true;
      continue;
    }

    if (tokenType === "Ident" && text === "at" && canHaveAtKeyword()) {
      hasAtKeyword = true;
      isInPosition = true;
      continue;
    }

    if (isInPosition) {
      positionComponentsCount++;
      const isLengthPercentage =
        tokenType === "Number" ||
        tokenType === "Dimension" ||
        tokenType === "Percentage" ||
        tokenType === "Function";
      const isHorizontalSide =
        tokenType === "Ident" && POSITION_HORIZONTAL_KEYWORDS.includes(text);
      const isVerticalSide =
        tokenType === "Ident" && POSITION_VERTICAL_KEYWORDS.includes(text);

      if (waitingForPositionOffset) {
        // Last component of the 4-value syntax
        waitingForPositionOffset = false;
        if (!isLengthPercentage) {
          isInColorStopsOrInvalid = true;
        }
        continue;
      }

      if (
        (needsHorizontalSide && isHorizontalSide) ||
        (canHaveVerticalSide && isVerticalSide)
      ) {
        // Third component of the 4-value syntax
        needsHorizontalSide = false;
        canHaveVerticalSide = false;
        hasHorizontalPosition = true;
        hasVerticalPosition = true;
        waitingForPositionOffset = true;
        continue;
      }

      if (needsHorizontalSide || canHaveVerticalSide) {
        // e.g. `top 10px center` or `left 10px 20px`
        isInColorStopsOrInvalid = true;
        continue;
      }

      if (
        positionComponentsCount === 2 &&
        firstPositionSideAxis &&
        isLengthPercentage
      ) {
        // The offset of the first side keyword (e.g. `top 10px`)
        if (firstPositionSideAxis === "vertical") {
          needsHorizontalSide = true;
        } else {
          canHaveVerticalSide = true;
          hasVerticalPosition = true;
        }
        continue;
      }
      if (
        positionComponentsCount === 1 &&
        (isHorizontalSide || isVerticalSide)
      ) {
        firstPositionSideAxis = isHorizontalSide ? "horizontal" : "vertical";
      }

      if (
        tokenType === "Ident" &&
        POSITION_HORIZONTAL_KEYWORDS.includes(text)
      ) {
        hasHorizontalPosition = true;
        if (hasPendingCenter) {
          hasVerticalPosition = true;
        }
      } else if (
        tokenType === "Ident" &&
        POSITION_VERTICAL_KEYWORDS.includes(text)
      ) {
        hasVerticalPosition = true;
        if (hasPendingCenter) {
          hasHorizontalPosition = true;
        }
      } else if (tokenType === "Ident" && text === "center") {
        if (hasPendingCenter) {
          // center center
          hasHorizontalPosition = true;
          hasVerticalPosition = true;
        } else if (hasHorizontalPosition) {
          hasVerticalPosition = true;
        } else if (hasVerticalPosition) {
          hasHorizontalPosition = true;
        } else {
          hasPendingCenter = true;
          continue;
        }
      } else if (
        tokenType === "Number" ||
        tokenType === "Dimension" ||
        tokenType === "Percentage" ||
        tokenType === "Function"
      ) {
        // <length-percentage>. When it comes first, it's for the horizontal axis.
        if (hasPendingCenter) {
          hasHorizontalPosition = true;
          hasVerticalPosition = true;
        } else if (!hasHorizontalPosition) {
          hasHorizontalPosition = true;
        } else {
          hasVerticalPosition = true;
        }
      } else {
        isInColorStopsOrInvalid = true;
      }
      hasPendingCenter = false;
      continue;
    }

    // Anything else means we're directly in the color stops (e.g. `conic-gradient(red`),
    // or that we got something unexpected.
    isInColorStopsOrInvalid = true;
  }

  // Now that we went over all the tokens, we can populate the list of suggestions
  // based on the state we're in.

  if (hasComma || isInColorStopsOrInvalid) {
    if (waitingForColor) {
      list.push(...getCSSValuesForPropertyName("color"));
    }
  } else if (waitingForColorSpace) {
    list.push(...RECTANGULAR_COLOR_SPACES, ...POLAR_COLOR_SPACE);
  } else if (waitingForHueKeyword) {
    list.push("hue");
  } else if (waitingForAngle) {
    // We can't suggest anything for the angle
  } else if (isInPosition) {
    if (waitingForPositionOffset) {
      // We can't suggest anything for the offset
    } else if (needsHorizontalSide) {
      list.push(...POSITION_HORIZONTAL_KEYWORDS);
    } else if (canHaveVerticalSide) {
      list.push(...POSITION_VERTICAL_KEYWORDS);
    } else if (!hasHorizontalPosition && !hasVerticalPosition) {
      list.push(...POSITION_KEYWORDS);
    } else if (!hasVerticalPosition) {
      list.push(...POSITION_VERTICAL_KEYWORDS, "center");
    } else if (!hasHorizontalPosition) {
      list.push(...POSITION_HORIZONTAL_KEYWORDS, "center");
    }
    // The position can be a single value, so we can have the color interpolation
    // method after the first component
    if (canEndPosition() && !hasInKeyword) {
      list.push("in");
    }
  } else {
    if (waitingForColor) {
      list.push(...getCSSValuesForPropertyName("color"));
    }
    if (waitingForHueInterpolationMethod) {
      list.push(...HUE_INTERPOLATION_METHODS);
    }
    if (canHaveFromKeyword()) {
      list.push("from");
    }
    if (canHaveAtKeyword()) {
      list.push("at");
    }
    if (!hasInKeyword) {
      list.push("in");
    }
  }

  // the autocomplete mechanism expect the list to be sorted
  list.sort();

  return { list };
}
