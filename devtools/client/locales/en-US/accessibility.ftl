# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### These strings are used inside the Accessibility panel, which is in the
### Developer Tools, available in the Browser Tools sub-menu -> 'Web Developer Tools'.
###
### The correct localization of this file might be to keep it in English,
### or another language commonly spoken among web developers. You want to
### make that choice consistent across the developer tools. A good criteria
### is the language in which you’d find the best documentation on web
### development on the web.

## Landing page, displayed when accessibility features are turned off.

accessibility-logo =
    .alt = Accessibility Logo

# The text between <a> and </a> is a link to the Accessibility Inspector
# documentation.
accessibility-description-general = Accessibility Inspector lets you examine the current page’s accessibility tree, which is used by screen readers and other assistive technologies. <a>Learn more</a>

# Displayed when accessibility features can’t be turned on because of a privacy
# preference.
accessibility-enable-disabled-by-pref = Accessibility service can not be turned on. It is turned off via accessibility services privacy preference.

## Toolbar of the Accessibility panel

# Tooltip of the toolbox button used to pick accessible objects from the page.
accessibility-pick-button-tooltip = Pick accessible object from the page

# Label displayed before the menu button used to filter the accessibility tree
# by type of accessibility issue.
accessibility-tree-filters-label = Check for issues:

# Tooltip of the button used to open the menu with the preferences of the
# Accessibility panel.
accessibility-prefs-button-tooltip = Configure preferences

# Checkbox in the preferences menu, used to automatically scroll the
# selected node into view.
accessibility-pref-scroll-into-view =
    .label = Scroll into view
    .title = Automatically scroll selected node into view

# Item in the preferences menu, used to open the Accessibility Inspector
# documentation.
accessibility-prefs-documentation =
    .label = Documentation…
    .title = Learn more

# Label displayed before the menu button used to simulate vision deficiencies.
accessibility-simulation-label = Simulate:

# Checkbox used to display focusable elements of the page with their tabbing order.
accessibility-display-tabbing-order = Show Tabbing Order
    .title = Show tabbing order of elements and their tabbing index.

## Items of the menu used to filter the accessibility tree, displaying only
## nodes with specific accessibility issues. The selected filters are also
## displayed as the label of the menu button.

# Resets all filters.
accessibility-filter-none = None
accessibility-filter-all = All Issues
accessibility-filter-contrast = Contrast
accessibility-filter-keyboard = Keyboard
accessibility-filter-text-label = Text Labels

## Items of the menu used to simulate vision deficiencies. The selected option
## is also displayed as the label of the menu button.

# Turns off the simulation.
accessibility-simulation-none = None
accessibility-simulation-protanopia = Protanopia (no red)
accessibility-simulation-deuteranopia = Deuteranopia (no green)
accessibility-simulation-tritanopia = Tritanopia (no blue)
accessibility-simulation-contrast-loss = Contrast loss
accessibility-simulation-achromatopsia = Achromatopsia (no color)
# Opens the documentation about vision deficiency simulations.
accessibility-simulation-documentation = Documentation…

## Accessibility tree

# Accessible name of the accessibility tree.
accessibility-tree-label = Accessibility Tree

# Context menu item of a row of the accessibility tree, used to print the
# accessible object and its descendants as JSON.
accessibility-tree-print-to-json = Print to JSON

# Accessible name of the group of badges displayed in a row of the
# accessibility tree when one or more accessibility checks fail.
accessibility-badges-label = Accessibility checks

## Headers of the columns of the accessibility tree, displaying the role and the
## name of each accessible object.

accessibility-tree-header-role = Role
accessibility-tree-header-name = Name

## Badges displayed in a row of the accessibility tree when the accessible object
## doesn’t meet a WCAG guideline. The value is displayed in the badge, and the
## title is used as its tooltip. These are lowercase because they’re displayed as
## tags.

accessibility-badge-contrast = contrast
    .aria-label = contrast warning
    .title = Does not meet WCAG standards for accessible text.
accessibility-badge-keyboard = keyboard
    .title = Does not meet WCAG standards for keyboard accessibility.
accessibility-badge-text-label = text label
    .title = Does not meet WCAG standards for text alternative.

## Sidebar displaying the details of the selected accessible object

accessibility-sidebar-checks-header = Checks
accessibility-sidebar-properties-header = Properties

# Displayed in the checks section when the selected node has no
# accessibility issues.
accessibility-checks-empty = No checks for this node.

# Displayed when there is no accessible object to show.
accessibility-accessible-not-available = Accessible Information Unavailable

# Tooltip of the button displayed next to accessible objects in the relations
# section, used to select the object in the accessibility tree.
accessibility-select-in-tree-tooltip = Click to select the node in the Accessibility Tree

# Tooltip of the button displayed next to DOM nodes, used to select the node
# in the Inspector panel.
accessibility-select-in-inspector-tooltip = Click to select the node in the inspector

## Color and contrast check

accessibility-contrast-header = Color and Contrast

# Displayed instead of the contrast ratio when it can’t be calculated.
accessibility-contrast-error = Unable to calculate

# Displayed next to the contrast ratio, when the criteria used to evaluate it is
# the one for large text. This is lowercase because it’s displayed as a tag.
accessibility-contrast-large-text = large text
    .title = Text is 14 point and bold or larger, or 18 point or larger.

## Descriptions of how the contrast ratio rates against the Web Content
## Accessibility Guidelines (WCAG). The text between <a> and </a> is a link to
## the documentation about color contrast.

accessibility-contrast-annotation-aa = Meets WCAG AA standards for accessible text. <a>Learn more</a>
accessibility-contrast-annotation-aaa = Meets WCAG AAA standards for accessible text. <a>Learn more</a>
accessibility-contrast-annotation-fail = Does not meet WCAG standards for accessible text. <a>Learn more</a>

## Text labels and keyboard checks

accessibility-text-label-header = Text Labels and Names

accessibility-keyboard-header = Keyboard

## These strings are used in the overlay displayed when running an audit in the accessibility panel

accessibility-progress-initializing = Initializing…
  .aria-valuetext = Initializing…

# This string is displayed in the audit progress bar in the accessibility panel.
# Variables:
#   $nodeCount (Integer) - The number of nodes for which the audit was run so far.
accessibility-progress-progressbar =
    { $nodeCount ->
        [one] Checking { $nodeCount } node
       *[other] Checking { $nodeCount } nodes
    }

accessibility-progress-finishing = Finishing up…
  .aria-valuetext = Finishing up…

## Text entries that are used as text alternative for icons that depict accessibility issues.

accessibility-warning =
  .alt = Warning

accessibility-fail =
  .alt = Error

accessibility-best-practices =
  .alt = Best Practices

## Text entries for a paragraph used in the accessibility panel sidebar's checks section
## that describe that currently selected accessible object has an accessibility issue
## with its text label or accessible name.

accessibility-text-label-issue-area = Use <code>alt</code> attribute to label <div>area</div> elements that have the <span>href</span> attribute. <a>Learn more</a>

accessibility-text-label-issue-dialog = Dialogs should be labeled. <a>Learn more</a>

accessibility-text-label-issue-document-title = Documents must have a <code>title</code>. <a>Learn more</a>

accessibility-text-label-issue-embed = Embedded content must be labeled. <a>Learn more</a>

accessibility-text-label-issue-figure = Figures with optional captions should be labeled. <a>Learn more</a>

accessibility-text-label-issue-fieldset = <code>fieldset</code> elements must be labeled. <a>Learn more</a>

accessibility-text-label-issue-fieldset-legend2 = Use a <code>legend</code> element to label a <span>fieldset</span>. <a>Learn more</a>

accessibility-text-label-issue-form = Form elements must be labeled. <a>Learn more</a>

accessibility-text-label-issue-form-visible = Form elements should have a visible text label. <a>Learn more</a>

accessibility-text-label-issue-frame = <code>frame</code> elements must be labeled. <a>Learn more</a>

accessibility-text-label-issue-glyph = Use <code>alt</code> attribute to label <span>mglyph</span> elements. <a>Learn more</a>

accessibility-text-label-issue-heading = Headings must be labeled. <a>Learn more</a>

accessibility-text-label-issue-heading-content = Headings should have visible text content. <a>Learn more</a>

accessibility-text-label-issue-iframe = Use <code>title</code> attribute to describe <span>iframe</span> content. <a>Learn more</a>

accessibility-text-label-issue-image = Content with images must be labeled. <a>Learn more</a>

accessibility-text-label-issue-interactive = Interactive elements must be labeled. <a>Learn more</a>

accessibility-text-label-issue-optgroup-label2 = Use a <code>label</code> attribute to label an <span>optgroup</span>. <a>Learn more</a>

accessibility-text-label-issue-toolbar = Toolbars must be labeled when there is more than one toolbar. <a>Learn more</a>

## Text entries for a paragraph used in the accessibility panel sidebar's checks section
## that describe that currently selected accessible object has a keyboard accessibility
## issue.

accessibility-keyboard-issue-semantics = Focusable elements should have interactive semantics. <a>Learn more</a>

accessibility-keyboard-issue-tabindex = Avoid using <code>tabindex</code> attribute greater than zero. <a>Learn more</a>

accessibility-keyboard-issue-action = Interactive elements must be able to be activated using a keyboard. <a>Learn more</a>

accessibility-keyboard-issue-focusable = Interactive elements must be focusable. <a>Learn more</a>

accessibility-keyboard-issue-focus-visible = Focusable element may be missing focus styling. <a>Learn more</a>

accessibility-keyboard-issue-mouse-only = Clickable elements must be focusable and should have interactive semantics. <a>Learn more</a>
