# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### This file contains strings used in highlighters.
### Highlighters are visualizations that DevTools draws on top of content to aid
### in understanding content sizing, etc.

# The row and column position of a grid cell shown in the grid cell infobar when hovering
# over the CSS grid outline.
# Variables
# $row (integer) - The row index
# $column (integer) - The column index
grid-row-column-positions = Row { $row } / Column { $column }

# The layout type of an element shown in the infobar when hovering over a DOM element and
# it is a grid container.
gridtype-container = Grid Container

# The layout type of an element shown in the infobar when hovering over a DOM element and
# it is a grid item.
gridtype-item = Grid Item

# The layout type of an element shown in the infobar when hovering over a DOM element and
# it is both a grid container and a grid item.
gridtype-dual = Grid Container/Item

# The layout type of an element shown in the infobar when hovering over a DOM element and
# it is a flex container.
flextype-container = Flex Container

# The layout type of an element shown in the infobar when hovering over a DOM element and
# it is a flex item.
flextype-item = Flex Item

# The layout type of an element shown in the infobar when hovering over a DOM element and
# it is both a flex container and a flex item.
flextype-dual = Flex Container/Item

# The message displayed in the content page when the user clicks on the
# "Pick an element from the page" in about:devtools-toolbox inspector panel, when
# debugging a remote page.
# Variables
# $action (string) - Will either be remote-node-picker-notice-action-desktop or
#                    remote-node-picker-notice-action-touch
remote-node-picker-notice = DevTools Node Picker enabled. { $action }

# Text displayed in `remote-node-picker-notice`, when the remote page is on desktop
remote-node-picker-notice-action-desktop = Click an element to select it in the Inspector

# Text displayed in `remote-node-picker-notice`, when the remote page is on Android
remote-node-picker-notice-action-touch = Tap an element to select it in the Inspector

# The text displayed in the button that is in the notice in the content page when the user
# clicks on the "Pick an element from the page" in about:devtools-toolbox inspector panel,
# when debugging a remote page.
remote-node-picker-notice-hide-button = Hide

# The text displayed in a toolbox notification message which is only displayed
# if prefers-reduced-motion is enabled (via OS-level settings or by using the
# ui.prefersReducedMotion=1 preference).
simple-highlighters-message = When prefers-reduced-motion is enabled, a simpler highlighter can be enabled in the settings panel, to avoid flashing colors.

# Text displayed in a button inside the "simple-highlighters-message" toolbox
# notification. "Settings" here refers to the DevTools settings panel.
simple-highlighters-settings-button = Open Settings

# Text displayed in the Eyedropper, after a checkmark, when the user selects a
# color and it is copied to the clipboard.
eyedropper-color-copied = copied

## Infobar displayed by the accessibility highlighter, when hovering an
## accessible object in the Accessibility panel.

accessibility-infobar-contrast-label = Contrast:
# Used when the criteria used to evaluate the contrast ratio is the one for
# large text.
accessibility-infobar-contrast-label-large-text = Contrast (large text):
# Displayed instead of the contrast ratio when it can’t be calculated.
accessibility-infobar-contrast-error = Unable to calculate

## Issues with the text label or accessible name of the highlighted accessible
## object.

accessibility-infobar-text-label-issue-area = Use “alt” attribute to label “area” elements that have the “href” attribute.
accessibility-infobar-text-label-issue-dialog = Dialogs should be labeled.
accessibility-infobar-text-label-issue-document-title = Documents must have a title.
accessibility-infobar-text-label-issue-embed = Embedded content must be labeled.
accessibility-infobar-text-label-issue-figure = Figures with optional captions should be labeled.
accessibility-infobar-text-label-issue-fieldset = “fieldset” elements must be labeled.
accessibility-infobar-text-label-issue-fieldset-legend = Use a “legend” element to label a “fieldset”.
accessibility-infobar-text-label-issue-form = Form elements must be labeled.
accessibility-infobar-text-label-issue-form-visible = Form elements should have a visible text label.
accessibility-infobar-text-label-issue-frame = “frame” elements must be labeled.
accessibility-infobar-text-label-issue-glyph = Use “alt” attribute to label “mglyph” elements.
accessibility-infobar-text-label-issue-heading = Headings must be labeled.
accessibility-infobar-text-label-issue-heading-content = Headings should have visible text content.
accessibility-infobar-text-label-issue-iframe = Use “title” attribute to describe “iframe” content.
accessibility-infobar-text-label-issue-image = Content with images must be labeled.
accessibility-infobar-text-label-issue-interactive = Interactive elements must be labeled.
accessibility-infobar-text-label-issue-optgroup-label = Use a “label” attribute to label an “optgroup”.
accessibility-infobar-text-label-issue-toolbar = Toolbars must be labeled when there is more than one toolbar.

## Keyboard accessibility issues of the highlighted accessible object.

accessibility-infobar-keyboard-issue-semantics = Focusable elements should have interactive semantics.
accessibility-infobar-keyboard-issue-tabindex = Avoid using “tabindex” attribute greater than zero.
accessibility-infobar-keyboard-issue-action = Interactive elements must be able to be activated using a keyboard.
accessibility-infobar-keyboard-issue-focusable = Interactive elements must be focusable.
accessibility-infobar-keyboard-issue-focus-visible = Focusable element may be missing focus styling.
accessibility-infobar-keyboard-issue-mouse-only = Clickable elements must be focusable and should have interactive semantics.
