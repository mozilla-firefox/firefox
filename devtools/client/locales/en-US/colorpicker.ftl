# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### These strings are used inside the color picker, displayed in the
### Inspector’s color picker tooltip and by color inputs in web pages
### (<input type="color">).

# A title text for the spectrum dragger panel in the color picker tooltip.
colorpicker-tooltip-spectrum-dragger-title = Spectrum

# A title text for the eyedropper in the color picker tooltip.
colorpicker-tooltip-eyedropper-title = Pick color on page

# A title text for the closest color name shown in the color picker tooltip, used together with the actual color.
# Variables:
#   $colorName (String): the color name the current color is closest to.
colorpicker-tooltip-color-name-title = Closest to: { $colorName }

# A title text for the hue slider in the color picker tooltip.
colorpicker-tooltip-hue-slider-title = Hue

# A title text for the alpha slider in the color picker tooltip.
colorpicker-tooltip-alpha-slider-title = Opacity

## Color contrast section of the color picker tooltip, displaying the contrast
## ratio of the text color against its background.

colorpicker-tooltip-contrast-label = Contrast:

# Label of the contrast ratio, used when the criteria used to evaluate it is the
# one for large text.
# Variables:
#   $largeText (String) - The text of colorpicker-tooltip-contrast-large-text, displayed as a tag.
colorpicker-tooltip-contrast-label-large-text = Contrast { $largeText }:

# This is lowercase because it’s displayed as a tag.
colorpicker-tooltip-contrast-large-text = large text
    .title = Text is 14 point and bold or larger, or 18 point or larger.

# Displayed instead of the contrast ratio when it can’t be calculated, because
# the text color is transparent.
colorpicker-tooltip-contrast-error = Unable to calculate
    .title = Pick a color that is not transparent.

# Link to the documentation about color contrast.
colorpicker-tooltip-contrast-learn-more = Learn more

## Tooltips of the contrast ratio, describing how it rates against the Web
## Content Accessibility Guidelines (WCAG).
## Variables:
##   $backgroundColor (String) - The background color the contrast ratio is calculated against (e.g. "rgba(255,255,255,1)").

colorpicker-tooltip-contrast-aa = Meets WCAG AA standards for accessible text. Calculated against background: { $backgroundColor }
colorpicker-tooltip-contrast-aaa = Meets WCAG AAA standards for accessible text. Calculated against background: { $backgroundColor }
colorpicker-tooltip-contrast-fail = Does not meet WCAG standards for accessible text. Calculated against background: { $backgroundColor }
