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

## Context menu of a node in the markup view of the Inspector

# Only one of the Edit As items is shown, depending on the type of the node.
markup-context-menu-edit-as-html =
    .label = Edit As HTML
    .accesskey = E
markup-context-menu-edit-as-svg =
    .label = Edit As SVG
    .accesskey = E
markup-context-menu-edit-as-mathml =
    .label = Edit As MathML
    .accesskey = E
markup-context-menu-edit-as-xml =
    .label = Edit As XML
    .accesskey = E
markup-context-menu-create-new-node =
    .label = Create New Node
    .accesskey = w
markup-context-menu-duplicate-node =
    .label = Duplicate Node
    .accesskey = N
markup-context-menu-delete-node =
    .label = Delete Node
    .accesskey = D
# Opens a submenu of actions on the node's attributes.
markup-context-menu-attributes =
    .label = Attributes
    .accesskey = A
# Opens a submenu of DOM mutation breakpoints.
markup-context-menu-break-on =
    .label = Break on…
    .accesskey = B
markup-context-menu-use-in-console =
    .label = Use in Console
    .accesskey = U
markup-context-menu-show-dom-properties =
    .label = Show DOM Properties
    .accesskey = O
markup-context-menu-show-accessibility-properties =
    .label = Show Accessibility Properties
    .accesskey = i
# Jumps to the definition of the custom element in the Debugger.
markup-context-menu-show-custom-element =
    .label = Show Custom Element
    .accesskey = t
markup-context-menu-change-pseudo-class =
    .label = Change Pseudo-class
    .accesskey = h
markup-context-menu-screenshot-node =
    .label = Screenshot Node
    .accesskey = r
markup-context-menu-scroll-into-view =
    .label = Scroll Into View
    .accesskey = S
# Opens a submenu of Copy items.
markup-context-menu-copy =
    .label = Copy
    .accesskey = C
# Opens a submenu of Paste items.
markup-context-menu-paste =
    .label = Paste
    .accesskey = P
markup-context-menu-expand-all =
    .label = Expand All
    .accesskey = x
markup-context-menu-collapse-all =
    .label = Collapse All
    .accesskey = l
# Shown when a link in an attribute was right-clicked.
markup-context-menu-open-link-in-new-tab =
    .label = Open Link in New Tab
    .accesskey = k
markup-context-menu-open-in-style-editor =
    .label = Open File in Style-Editor
    .accesskey = F
markup-context-menu-open-in-debugger =
    .label = Open File in Debugger
    .accesskey = F
# Shown when an attribute referencing another element by id was right-clicked.
# Variables:
#   $id (String): The id of the referenced element.
markup-context-menu-select-element =
    .label = Select Element #{ $id }
    .accesskey = m
markup-context-menu-copy-link-address =
    .label = Copy Link Address
    .accesskey = y
# Items of the Copy submenu.
markup-context-menu-copy-inner-html =
    .label = Inner HTML
    .accesskey = I
markup-context-menu-copy-outer-html =
    .label = Outer HTML
    .accesskey = O
markup-context-menu-copy-css-selector =
    .label = CSS Selector
    .accesskey = S
markup-context-menu-copy-css-path =
    .label = CSS Path
    .accesskey = P
markup-context-menu-copy-xpath =
    .label = XPath
    .accesskey = X
markup-context-menu-copy-image-data-url =
    .label = Image Data-URL
    .accesskey = g
# Items of the Paste submenu.
markup-context-menu-paste-inner-html =
    .label = Inner HTML
    .accesskey = n
markup-context-menu-paste-outer-html =
    .label = Outer HTML
    .accesskey = O
markup-context-menu-paste-before =
    .label = Before
    .accesskey = B
markup-context-menu-paste-after =
    .label = After
    .accesskey = A
markup-context-menu-paste-as-first-child =
    .label = As First Child
    .accesskey = F
markup-context-menu-paste-as-last-child =
    .label = As Last Child
    .accesskey = L
# Items of the Attributes submenu.
markup-context-menu-add-attribute =
    .label = Add Attribute
    .accesskey = A
# Variables:
#   $value (String): The value of the right-clicked attribute, or an empty string if no attribute was right-clicked.
markup-context-menu-copy-attribute-value =
    .label = Copy Attribute Value “{ $value }”
    .accesskey = V
# Variables:
#   $name (String): The name of the right-clicked attribute, or an empty string if no attribute was right-clicked.
markup-context-menu-edit-attribute =
    .label = Edit Attribute “{ $name }”
    .accesskey = E
# Variables:
#   $name (String): The name of the right-clicked attribute, or an empty string if no attribute was right-clicked.
markup-context-menu-remove-attribute =
    .label = Remove Attribute “{ $name }”
    .accesskey = R
# Items of the Break on… submenu, each toggling a DOM mutation breakpoint.
markup-context-menu-break-on-subtree-modification =
    .label = Subtree Modification
markup-context-menu-break-on-attribute-modification =
    .label = Attribute Modification
markup-context-menu-break-on-node-removal =
    .label = Node Removal
