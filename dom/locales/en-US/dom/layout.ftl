# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### Messages reported to the Web Console by layout code.

## Warnings for invalid values of the “coords” attribute of <area> elements.
## Do not translate the attribute name (“coords”) and the HTML markup.

layout-image-map-rect-bounds-error = The “coords” attribute of the <area shape="rect"> tag is not in the “left,top,right,bottom” format.
layout-image-map-circle-wrong-number-of-coords = The “coords” attribute of the <area shape="circle"> tag is not in the “center-x,center-y,radius” format.
layout-image-map-circle-negative-radius = The “coords” attribute of the <area shape="circle"> tag has a negative radius.
layout-image-map-poly-wrong-number-of-coords = The “coords” attribute of the <area shape="poly"> tag is not in the “x1,y1,x2,y2 …” format.
layout-image-map-poly-odd-number-of-coords = The “coords” attribute of the <area shape="poly"> tag is missing the last “y” coordinate (the correct format is “x1,y1,x2,y2 …”).

##

# Variables:
#   $url (String) - URL of a page with more information about scroll-linked effects.
layout-scroll-linked-effect-found = This site appears to use a scroll-linked positioning effect. This may not work well with asynchronous panning; see { $url } for further details and to join the discussion on related tools and features!

# Do not translate <html>, <body>, CSS, “writing-mode”, “direction”,
# “text-orientation”, :root, and “The Principal Writing Mode”, because they are
# technical terms.
# Variables:
#   $url (String) - URL of the specification section about the principal writing mode.
layout-principal-writing-mode-propagation-warning = When rendering the <html> element, the used values of CSS properties “writing-mode”, “direction”, and “text-orientation” on the <html> element are taken from the computed values of the <body> element, not from the <html> element’s own values. Consider setting these properties on the :root CSS pseudo-class. For more information see “The Principal Writing Mode” in { $url }

# Variables:
#   $adjustments (Number) - Number of consecutive adjustments.
#   $average (Number) - Average distance adjusted, in CSS pixels.
#   $total (Number) - Total distance adjusted, in CSS pixels.
layout-scroll-anchoring-disabled-in-container = Scroll anchoring was disabled in a scroll container because of too many consecutive adjustments ({ $adjustments }) with too little total distance ({ $average } px average, { $total } px total).

layout-forced-layout-start = Layout was forced before the page was fully loaded. If stylesheets are not yet loaded this may cause a flash of unstyled content.

## Reasons why an animation cannot be run on the compositor, displayed in the
## Animations panel of the Developer Tools.
## Do not translate CSS property names, like ‘transform’ and ‘opacity’.

# Variables:
#   $frameArea (Number) - Area of the frame, in pixels.
#   $limitArea (Number) - Maximum area, based on the viewport size, in pixels.
layout-compositor-animation-warning-content-too-large-area = Animation cannot be run on the compositor because the area of the frame ({ NUMBER($frameArea, useGrouping: "false") }) is too large relative to the viewport (larger than { NUMBER($limitArea, useGrouping: "false") })
# Variables:
#   $frameWidth (Number), $frameHeight (Number) - Size of the frame, in pixels.
#   $viewportLimitWidth (Number), $viewportLimitHeight (Number) - Maximum size based on the viewport size, in pixels.
#   $absoluteLimitWidth (Number), $absoluteLimitHeight (Number) - Absolute maximum size, in pixels.
layout-compositor-animation-warning-content-too-large = Animation cannot be run on the compositor because the frame size ({ NUMBER($frameWidth, useGrouping: "false") }, { NUMBER($frameHeight, useGrouping: "false") }) is too large relative to the viewport (larger than ({ NUMBER($viewportLimitWidth, useGrouping: "false") }, { NUMBER($viewportLimitHeight, useGrouping: "false") })) or larger than the maximum allowed value ({ NUMBER($absoluteLimitWidth, useGrouping: "false") }, { NUMBER($absoluteLimitHeight, useGrouping: "false") })
layout-compositor-animation-warning-non-scaling-stroke = Animations of ‘transform’ on content containing non-scaling-stroke elements cannot be run on the compositor
layout-compositor-animation-warning-transform-svg = Animations of ‘transform’ on elements with SVG transforms cannot be run on the compositor
layout-compositor-animation-warning-transform-frame-inactive = Animation cannot be run on the compositor because the frame was not marked active for ‘transform’ animation
layout-compositor-animation-warning-transform-blocked-by-important-rules = Transform animation cannot be run on the compositor because transform-related properties are overridden by !important rules
layout-compositor-animation-warning-opacity-frame-inactive = Animation cannot be run on the compositor because the frame was not marked active for ‘opacity’ animation
layout-compositor-animation-warning-has-rendering-observer = Animation cannot be run on the compositor because the element has rendering observers (-moz-element or SVG clipping/masking)
layout-compositor-animation-warning-has-current-color = Animations of ‘background-color’ cannot be run on the compositor with ‘current-color’ keyframe.
layout-compositor-animation-warning-maybe-anchor-or-ancestor-of = Animations of a potential anchor and their ancestors cannot be run on the compositor

## CSS parser errors, reported in the web console.
## A single error can combine up to three of these messages, separated by spaces, e.g.
## “Unknown pseudo-class or pseudo-element ‘::foo’.” followed by “Ruleset ignored due to bad selector.”
## $snippet is the CSS source text where the error was found, as written in the
## stylesheet, e.g. “color: invalid;”.

# Shown when the text of a CSS error is missing.
css-error-unknown = Error in parsing CSS.

css-declaration-dropped = Declaration dropped.
css-declaration-skipped = Skipped to next declaration.
css-declaration-expected = Expected declaration but found ‘{ $snippet }’.
css-unknown-property = Unknown property ‘{ $snippet }’.
css-value-parsing-error = Error in parsing value for ‘{ $snippet }’.
css-important-declaration-error = Property cannot be declared as !important in this context.
css-unknown-at-rule = Unrecognized at-rule or error parsing at-rule ‘{ $snippet }’.
css-namespace-unexpected-token = Unexpected token within @namespace: ‘{ $snippet }’.
css-keyframes-bad-name = Expected identifier for name of @keyframes rule.
css-import-rule-disallowed = @import rules are not yet valid in constructed stylesheets.
css-unknown-font-face-descriptor = Unknown descriptor ‘{ $snippet }’ in @font-face rule.
css-unknown-view-transition-descriptor = Unknown descriptor ‘{ $snippet }’ in @view-transition rule.

## CSS parser errors in the descriptors of @property rules.
## $snippet is the CSS source text of the descriptor, e.g. “inherits: maybe;”.

css-property-syntax-missing = @property syntax descriptor is missing.
css-property-syntax-empty = @property syntax descriptor is empty.
css-property-syntax-expected-pipe = @property syntax descriptor ‘{ $snippet }’ contains components without a pipe between them.
css-property-syntax-invalid-name-start = @property syntax descriptor ‘{ $snippet }’ contains a component name that starts with an invalid character.
css-property-syntax-invalid-name = @property syntax descriptor ‘{ $snippet }’ contains a component name with an invalid character.
css-property-syntax-unclosed-data-type-name = @property syntax descriptor ‘{ $snippet }’ contains an unclosed data type name.
css-property-syntax-unexpected-eof = @property syntax descriptor ‘{ $snippet }’ is incomplete.
css-property-syntax-unknown-data-type-name = @property syntax descriptor ‘{ $snippet }’ contains an unknown data type name.
# Do not translate “inherits”, it’s a technical term.
css-property-inherits-missing = @property inherits descriptor is missing.
# Do not translate “inherits”, it’s a technical term.
css-property-inherits-invalid = @property inherits descriptor ‘{ $snippet }’ does not match specified syntax.

## CSS parser errors in selectors.
## $snippet is the CSS source text of the selector, e.g. “x[a=5]”.

css-ruleset-ignored-bad-selector = Ruleset ignored due to bad selector.
css-selector-expected = Selector expected.
css-selector-dangling-combinator = Dangling combinator.
css-class-selector-not-identifier = Expected identifier for class selector but found ‘{ $snippet }’.
css-type-selector-not-type = Expected element name or ‘*’ but found ‘{ $snippet }’.
css-unknown-namespace-prefix = Unknown namespace prefix ‘{ $snippet }’.
css-attribute-name-expected = Expected identifier for attribute name but found ‘{ $snippet }’.
css-attribute-name-or-namespace-expected = Expected attribute name or namespace but found ‘{ $snippet }’.
css-attribute-selector-no-bar = Expected ‘|’ but found ‘{ $snippet }’.
css-attribute-selector-unexpected-token = Unexpected token in attribute selector: ‘{ $snippet }’.
css-attribute-selector-bad-value = Expected identifier or string for value in attribute selector but found ‘{ $snippet }’.
css-pseudo-selector-bad-name = Expected identifier for pseudo-class or pseudo-element but found ‘{ $snippet }’.
css-pseudo-selector-end-or-user-action = Expected end of selector or a user action pseudo-class after pseudo-element but found ‘{ $snippet }’.
css-pseudo-selector-unknown = Unknown pseudo-class or pseudo-element ‘{ $snippet }’.
css-pseudo-class-argument-not-identifier = Expected identifier for pseudo-class parameter but found ‘{ $snippet }’.
css-never-matching-host-selector = :host selector in ‘{ $snippet }’ is not featureless and will never match. Maybe you intended to use :host()?

## CSS parser errors in media queries.
## $snippet is the CSS source text of the media rule.

css-media-query-unexpected-operator = Unexpected operator in media list.
css-media-query-unexpected-token = Unexpected token ‘{ $snippet }’ in media list.
css-media-query-expected-feature-name = Expected media feature name but found ‘{ $snippet }’.
css-media-query-min-max-without-value = Media features with min- or max- must have a value.
css-media-query-invalid-feature-value = Found invalid value for media feature.

## CSS rendering warnings, reported in the web console.

css-border-radius-too-large-dashed = Border radius is too large for ‘dashed’ style (the limit is 100000px). Rendering as solid.
css-border-radius-too-large-dotted = Border radius is too large for ‘dotted’ style (the limit is 100000px). Rendering as solid.

## Messages reported for invalid MathML markup.
## Do not translate the MathML markup, like <mmultiscripts/>.

# Variables:
#   $childTag (String) - Tag name of the child element that is not allowed.
#   $parentTag (String) - Tag name of the parent element.
mathml-invalid-child = Invalid markup: <{ $childTag }> is not allowed as a child of <{ $parentTag }>.
# Variables:
#   $tagName (String) - Tag name of the element.
mathml-incorrect-child-count = Invalid markup: Incorrect number of children for <{ $tagName }/> tag.
mathml-duplicate-mprescripts = Invalid markup: More than one <mprescripts/> in <mmultiscripts/>.
# The first child of <mmultiscripts/> is the base, that is the element to which
# scripts are attached.
mathml-no-base = Invalid markup: Expected exactly one Base element in <mmultiscripts/>.  Found none.
mathml-sub-sup-mismatch = Invalid markup: Incomplete subscript/superscript pair in <mmultiscripts/>.
# Variables:
#   $value (String) - Value of the attribute that could not be parsed.
#   $attribute (String) - Name of the attribute.
#   $tagName (String) - Tag name of the element.
mathml-attribute-parsing-error = Error in parsing the value ‘{ $value }’ for ‘{ $attribute }’ attribute of <{ $tagName }/>.  Attribute ignored.
# Variables:
#   $value (String) - Value of the attribute that could not be parsed.
#   $attribute (String) - Name of the attribute.
mathml-attribute-parsing-error-no-tag = Error in parsing the value ‘{ $value }’ for ‘{ $attribute }’ attribute.  Attribute ignored.
# Variables:
#   $value (String) - Value of the attribute that could not be parsed.
mathml-length-parsing-error = Error in parsing MathML attribute value ‘{ $value }’ as length.  Attribute ignored.
