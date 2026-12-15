/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const DEFAULT_SHADOW = {
  x: "0",
  y: "0",
  blur: "0",
  spread: "0",
  color: "transparent",
};

/**
 * Parses a CSS box-shadow string and returns an array of shadow objects.
 * Any part of the string may be a token reference, and there is an assumption
 * that box-shadow color is the last part of the string.
 *
 * @param {string} input - The box-shadow string to parse. Must be a valid CSS box-shadow value.
 * @returns {Array<object>} An array of objects representing the parsed box-shadow values.
 * @throws {Error} Throws an error if the input is not a string or if the box-shadow syntax is invalid.
 */
export const parseBoxShadow = input => {
  if (typeof input !== "string") {
    throw new Error("Input must be a string");
  }
  // Regex to split multiple box-shadow definitions, ignoring commas inside parentheses
  const shadowSplitRegex = /,(?![^(]*\))/;
  // Regex to match individual parts of a box-shadow definition, ignoring spaces inside parentheses
  const shadowPartsRegex = /(?:[^\s()]+|\([^)]*\))+/g;
  // Regex to match valid length values (e.g., px, em, rem, %)
  const lengthValueRegex = /^-?\d*\.?\d+(px|em|rem|%)?$/;
  // Regex to match a token reference (e.g., {box-shadow.offset-x.level-1.layer-1})
  const referenceRegex = /^\{[^{}]+\}$/;

  const isLengthOrReference = part =>
    lengthValueRegex.test(part) || referenceRegex.test(part);

  return input.split(shadowSplitRegex).map(shadow => {
    const parts = shadow
      .trim()
      .match(shadowPartsRegex)
      .filter(part => part !== "inset" && part !== "outset");

    // eslint-disable-next-line no-shadow
    let x, y, blur, spread, color;
    let partValues = [];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];

      if (isLengthOrReference(part)) {
        partValues.push(part);
      } else {
        color = parts.slice(i).join(" ");
        break;
      }
    }

    if (
      !color &&
      partValues.length > 2 &&
      referenceRegex.test(partValues.at(-1))
    ) {
      color = partValues.pop();
    }

    if (partValues.length < 2 || partValues.length > 4) {
      throw new Error("Invalid box-shadow syntax");
    }

    [x, y, blur, spread] = partValues;

    return {
      x: x || DEFAULT_SHADOW.x,
      y: y || DEFAULT_SHADOW.y,
      blur: blur || DEFAULT_SHADOW.blur,
      spread: spread || DEFAULT_SHADOW.spread,
      color: color || DEFAULT_SHADOW.color,
    };
  });
};
