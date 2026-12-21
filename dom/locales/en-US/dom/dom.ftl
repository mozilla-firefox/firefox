# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## Messages reported to the Web Console by DOM code.

dom-get-element-by-id-empty-param = Empty string passed to getElementById().
dom-document-write-ignored = A call to document.write() from an asynchronously-loaded external script was ignored.

# Variables:
#   $url (String) - URL of a page with more information about speculative parsing.
dom-parser-speculation-failed = An unbalanced tree was written using document.write() causing data from the network to be reparsed. More information: { $url }

# Do not translate "EditContext.updateCharacterBounds()" and "characterboundsupdate".
# Variables:
#   $url (String) - URL of the documentation page for EditContext.updateCharacterBounds().
dom-edit-context-character-bounds-warning = EditContext.updateCharacterBounds() was not called synchronously in characterboundsupdate event listener. IME interface may move around unexpectedly for some users. More information: { $url }

# Do not translate "entryTypes".
# Variables:
#   $entryTypes (String) - Comma-separated list of the entry types that were ignored.
dom-performance-observer-unsupported-entry-types = Ignoring unsupported entryTypes: { $entryTypes }.

# Do not translate "entryTypes".
dom-performance-observer-no-valid-entry-types = No valid entryTypes; aborting registration.

# Variables:
#   $tagName (String) - Tag name of the element that starts the loop.
#   $id (String) - ID of the element.
dom-svg-reference-loop = The SVG <{ $tagName }> with ID “{ $id }” has a reference loop.
# Variables:
#   $tagName (String) - Tag name of the element where the chain was broken.
#   $id (String) - ID of the element.
dom-svg-reference-chain-length-exceeded = An SVG <{ $tagName }> reference chain which is too long was abandoned at the element with ID “{ $id }”.
# Variables:
#   $attribute (String) - Name of the SVG attribute.
#   $value (String) - Value of the attribute that could not be parsed.
dom-svg-attribute-parse-warning = Unexpected value { $value } parsing { $attribute } attribute.

# “<?{ $target }?>” is an XML processing instruction, and the prolog is the part
# of an XML document before its root element.
# Variables:
#   $target (String) - Target of the processing instruction, e.g. “csp”.
dom-xul-processing-instruction-not-in-prolog = <?{ $target }?> processing instruction does not have any effect outside the prolog.

## Messages reported when a WebSocket or EventSource connection fails.
## Variables:
##   $url (String) - The URL of the connection.

dom-connection-failure = The connection was refused when attempting to contact { $url }.
dom-connection-interrupted = The connection to { $url } has terminated unexpectedly. Some data may have been transferred.

## Messages reported when a request for fullscreen is denied, or when
## fullscreen is exited.

dom-fullscreen-denied-disabled = Request for fullscreen was denied because Fullscreen API is disabled by user preference.
# Document Picture-in-Picture is the name of a web API that provides a popup-like always-on-top document.
dom-fullscreen-denied-pip = Request for fullscreen was denied because the element is in a Document Picture-in-Picture window.
dom-fullscreen-denied-hidden = Request for fullscreen was denied because the document is no longer visible.
# Do not translate "<dialog>".
dom-fullscreen-denied-html-dialog = Request for fullscreen was denied because requesting element is a <dialog> element.
# Do not translate "iframe" and "allowfullscreen".
dom-fullscreen-denied-container-not-allowed = Request for fullscreen was denied because at least one of the document’s containing elements is not an iframe or does not have an “allowfullscreen” attribute.
# Do not translate "Element.requestFullscreen()".
dom-fullscreen-denied-not-input-driven = Request for fullscreen was denied because Element.requestFullscreen() was not called from inside a short running user-generated event handler.
# Do not translate "Element.requestFullscreen()".
dom-fullscreen-denied-mouse-event-only-left-button = Request for fullscreen was denied because Element.requestFullscreen() was called from inside a mouse event handler not triggered by left mouse button.
# Do not translate "<svg>", "<math>", and "HTML".
dom-fullscreen-denied-not-html-svg-or-mathml = Request for fullscreen was denied because requesting element is not <svg>, <math>, or an HTML element.
dom-fullscreen-denied-not-in-document = Request for fullscreen was denied because requesting element is no longer in its document.
dom-fullscreen-denied-moved-document = Request for fullscreen was denied because requesting element has moved document.
dom-fullscreen-denied-lost-window = Request for fullscreen was denied because we no longer have a window.
dom-fullscreen-denied-popover-open = Request for fullscreen was denied because the element is already open as a popover.
dom-fullscreen-denied-subdocument-fullscreen = Request for fullscreen was denied because a subdocument of the document requesting fullscreen is already fullscreen.
dom-fullscreen-denied-not-focused-tab = Request for fullscreen was denied because requesting element is not in the currently focused tab.
dom-fullscreen-denied-permissions-policy = Request for fullscreen was denied because of Permissions Policy directives.
dom-fullscreen-exit-window-focus = Exited fullscreen because a window was focused.
dom-fullscreen-element-removed = Exited fullscreen because fullscreen element was removed from document.
