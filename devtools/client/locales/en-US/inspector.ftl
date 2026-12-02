# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### These strings are used inside the Inspector
### which is available from the Browser Tools sub-menu -> 'Inspect'.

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

# A text for the toggle for the element-specific pseudo-classes panel.
inspector-element-specific-pseudo-classes-heading = Element-specific pseudo-classes

# A title text for the button in the Inspector toolbar that opens the menu
# controlling how the Inspector panels are split.
inspector-split-orientation-button-title = Panel layout

# A label for the split orientation menu item that switches the layout
# automatically based on the panel width.
inspector-split-orientation-auto = Auto

# A label for the split orientation menu item that locks the panels side by side.
inspector-split-orientation-side-by-side = Side by side

# A label for the split orientation menu item that locks the panels on top of
# each other.
inspector-split-orientation-stacked = Stacked

# A title text for the light color scheme emulation options
inspector-color-scheme-emulation-light =
  .title = Toggle light color scheme emulation for the page

# A title text for the dark color scheme emulation options
inspector-color-scheme-emulation-dark =
  .title = Toggle dark color scheme emulation for the page

# A title text for the emulation panel toggle button in the Rule View toolbar
# that toggles the emulation features panel.
inspector-emulation-panel-toggle =
  .title = Toggle CSS emulation features
  .aria-label = Toggle CSS emulation features

inspector-emulation-panel-color-scheme = Color scheme emulation

# A label text for the print emulation options
inspector-emulation-panel-print = Enable
  .aria-label = Enable print media emulation

# A label text for the light color scheme emulation radio button option.
inspector-emulation-panel-color-scheme-light = Light
  .aria-label = Enable light color scheme emulation

# A label text for the dark color scheme emulation radio button option.
inspector-emulation-panel-color-scheme-dark = Dark
  .aria-label = Enable dark color scheme emulation

# A label text for the no color scheme emulation radio button option (uses user's preference).
inspector-emulation-panel-color-scheme-none = No emulation
  .aria-label = Disable color scheme emulation

# A label text for the reduced motion emulation radio button option.
inspector-emulation-panel-reduced-motion-reduce = Reduce
  .aria-label = Enable reduced motion emulation

# A label text for the no preference for reduced motion emulation radio button option.
inspector-emulation-panel-reduced-motion-no-preference = No preference
  .aria-label = Enable no preference for reduced motion emulation

# A label text for the no reduced motion emulation radio button option (uses user's preference).
inspector-emulation-panel-reduced-motion-none = No emulation
  .aria-label = Disable reduced motion emulation

## Context menu of the Rules and Computed views

style-inspector-context-menu-copy =
    .label = Copy
    .accesskey = C
# Copies the source location of the rule.
style-inspector-context-menu-copy-location =
    .label = Copy Location
    .accesskey = t
style-inspector-context-menu-copy-rule =
    .label = Copy Rule
    .accesskey = e
# Shown when a color value was clicked.
style-inspector-context-menu-copy-color =
    .label = Copy Color
    .accesskey = L
# Shown for an image URL. Copies the URL to the clipboard.
style-inspector-context-menu-copy-url =
    .label = Copy URL
    .accesskey = U
# Shown for an image URL. Copies the image as a Data-URL to the clipboard.
style-inspector-context-menu-copy-image-data-url =
    .label = Copy Image Data-URL
    .accesskey = I
style-inspector-context-menu-copy-declaration =
    .label = Copy Declaration
    .accesskey = D
style-inspector-context-menu-copy-property-name =
    .label = Copy Property Name
    .accesskey = P
style-inspector-context-menu-copy-property-value =
    .label = Copy Property Value
    .accesskey = V
style-inspector-context-menu-copy-selector =
    .label = Copy Selector
    .accesskey = S
style-inspector-context-menu-select-all =
    .label = Select All
    .accesskey = A
# This should match inspector.addRule.tooltip in inspector.properties.
style-inspector-context-menu-add-new-rule =
    .label = Add New Rule
    .accesskey = R
style-inspector-context-menu-toggle-original-sources =
    .label = Show Original Sources
    .accesskey = O
