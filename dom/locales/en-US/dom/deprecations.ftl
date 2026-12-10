# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

### Deprecation warnings. They are reported to the Web Console, and may also be
### exposed to web pages through the Reporting API. Don't format numbers or dates
### using Fluent in these messages, as that could expose the user's regional
### preferences to web pages: pass numbers as strings, unless they're only used
### to select a plural form, and don't use NUMBER() or DATETIME().
###
### Don't translate the names of web technologies, objects, interfaces, methods,
### properties, attributes, events, options and elements used in these messages,
### for example “Components”, “captureEvents()”, “MouseEvent.mozPressure”,
### “onmozfullscreenchange”, “locale” or “XMLHttpRequest”.

## Variables:
##   $url (String) - URL of a page with more information.

dom-deprecated-capture-events = Use of captureEvents() is deprecated. To upgrade your code, use the DOM 2 addEventListener() method. For more help { $url }
dom-deprecated-release-events = Use of releaseEvents() is deprecated. To upgrade your code, use the DOM 2 removeEventListener() method. For more help { $url }
dom-deprecated-sync-xml-http-request = Synchronous XMLHttpRequest on the main thread is deprecated because of its detrimental effects to the end user’s experience. For more help { $url }
dom-deprecated-draw-window = Use of drawWindow method from CanvasRenderingContext2D is deprecated. Use tabs.captureTab extensions API instead { $url }
dom-deprecated-element-set-capture = Element.setCapture() is deprecated. Use Element.setPointerCapture() instead. For more help { $url }
dom-deprecated-element-release-capture = Element.releaseCapture() is deprecated. Use Element.releasePointerCapture() instead. For more help { $url }
dom-deprecated-document-release-capture = Document.releaseCapture() is deprecated. Use Element.releasePointerCapture() instead. For more help { $url }
dom-deprecated-svg-use-inline-event-handler = Inline event handlers on elements cloned by an SVG <use> element are not interoperable. See { $url }
dom-deprecated-xslt = XSLT will be removed from this web browser soon. See { $url }

## Deprecated web APIs.

dom-deprecated-components = The Components object is deprecated. It will soon be removed.
dom-deprecated-css-container-rule-single-condition = CSSContainerRule.containerName and CSSContainerRule.containerQuery don’t support multiple conditions. Use CSSContainerRule.conditions instead.
dom-deprecated-node-iterator-detach = Calling detach() on a NodeIterator no longer has an effect.
# Do not translate “[LenientThis]” (a Web IDL attribute) and “this”.
dom-deprecated-lenient-this = Ignoring get or set of property that has [LenientThis] because the “this” object is incorrect.
dom-deprecated-window-controllers = window.controllers/Controllers is deprecated. Do not use it for UA detection.
dom-deprecated-import-xul-into-content = Importing XUL nodes into a content document is deprecated. This functionality may be removed soon.
dom-deprecated-install-trigger = InstallTrigger is deprecated and will be removed in the future.
dom-deprecated-navigator-get-user-media = navigator.mozGetUserMedia has been replaced by navigator.mediaDevices.getUserMedia
dom-deprecated-rtc-peer-connection-get-streams = RTCPeerConnection.getLocalStreams/getRemoteStreams are deprecated. Use RTCPeerConnection.getSenders/getReceivers instead.
dom-deprecated-image-bitmap-rendering-context-transfer-image-bitmap = ImageBitmapRenderingContext.transferImageBitmap is deprecated and will be removed soon. Use ImageBitmapRenderingContext.transferFromImageBitmap instead.
dom-deprecated-create-image-bitmap-canvas-rendering-context-2d = Use of CanvasRenderingContext2D in createImageBitmap is deprecated.
dom-deprecated-moz-request-full-screen = mozRequestFullScreen() is deprecated.
dom-deprecated-moz-fullscreen-change = onmozfullscreenchange is deprecated.
dom-deprecated-moz-fullscreen-error = onmozfullscreenerror is deprecated.
dom-deprecated-window-full-screen = Window.fullScreen attribute is deprecated and will be removed in the future.
dom-deprecated-add-search-provider = AddSearchProvider is deprecated.
dom-deprecated-mouse-event-moz-pressure = MouseEvent.mozPressure is deprecated. Use PointerEvent.pressure instead.
dom-deprecated-mouse-event-moz-input-source = MouseEvent.mozInputSource is deprecated. Use PointerEvent.pointerType instead.
dom-deprecated-init-mouse-event = initMouseEvent() is deprecated. Use the MouseEvent() constructor instead.
dom-deprecated-init-ns-mouse-event = initNSMouseEvent() is deprecated. Use the MouseEvent() constructor instead.
dom-deprecated-form-submission-untrusted-event = Form submission via untrusted submit event is deprecated and will be removed at a future date.
dom-deprecated-offscreen-canvas-to-blob = OffscreenCanvas.toBlob() is deprecated. Use OffscreenCanvas.convertToBlob() instead.
dom-deprecated-svg-deselect-all = SVGSVGElement.deselectAll is deprecated as it duplicates functionality from the Selection API.
dom-deprecated-idb-object-store-create-index-locale = The ‘locale’ option for IDBObjectStore.createIndex() is deprecated.
dom-deprecated-idb-object-store-moz-get-all = IDBObjectStore.mozGetAll() is deprecated. Use IDBObjectStore.getAll() instead.
dom-deprecated-idb-index-moz-get-all = IDBIndex.mozGetAll() is deprecated. Use IDBIndex.getAll() instead.
dom-deprecated-idb-index-moz-get-all-keys = IDBIndex.mozGetAllKeys() is deprecated. Use IDBIndex.getAllKeys() instead.
dom-deprecated-moz-orientation = mozOrientation is deprecated. Use orientation.type instead.
dom-deprecated-moz-orientation-change = onmozorientationchange is deprecated. Use orientation.onchange instead.
dom-deprecated-moz-lock-orientation = mozLockOrientation() is deprecated. Use orientation.lock() instead.
dom-deprecated-moz-unlock-orientation = mozUnlockOrientation() is deprecated. Use orientation.unlock() instead.
dom-deprecated-gamepad-hand = Gamepad.hand is non-standard and deprecated.
dom-deprecated-gamepad-haptic-actuators = Gamepad.hapticActuators is non-standard and deprecated.
dom-deprecated-gamepad-pose = Gamepad.pose is non-standard and deprecated.

## Deprecated device sensors.

dom-deprecated-motion-event = Use of the motion sensor is deprecated.
dom-deprecated-orientation-event = Use of the orientation sensor is deprecated.
dom-deprecated-proximity-event = Use of the proximity sensor is deprecated.
dom-deprecated-ambient-light-event = Use of the ambient light sensor is deprecated.

## Deprecated MathML features. Don't translate “MathML”.

# Variables:
#   $value (String) - The deprecated length value, for example “thinmathspace”.
dom-deprecated-mathml-math-space-value = MathML length value “{ $value }” is deprecated and will be removed at a future date.
# Variables:
#   $value (String) - The deprecated value of the mathvariant attribute, for example “fraktur”.
dom-deprecated-mathml-math-variant = “mathvariant='{ $value }'” on MathML elements is deprecated and will be removed at a future date.
# Variables:
#   $attribute (String) - Name of the attribute to use instead: “accent”, “accentunder” or “accent/accentunder”.
#   $element (String) - Name of the parent MathML element: “mover”, “munder” or “munderover”.
dom-deprecated-mathml-mo-explicit-accent = Setting the accent attribute on mo elements is deprecated. Use the “{ $attribute }” attribute on “{ $element }” instead.
# Variables:
#   $element (String) - Name of the MathML element: “mover” or “munderover”.
dom-deprecated-mathml-mover-non-explicit-accent = Inferring the accent property from the core operator is deprecated. Consider adding an explicit accent attribute to “{ $element }”.
# Variables:
#   $element (String) - Name of the MathML element: “munder” or “munderover”.
dom-deprecated-mathml-munder-non-explicit-accentunder = Inferring the accentunder property from the core operator is deprecated. Consider adding an explicit accentunder attribute to “{ $element }”.
# Variables:
#   $element (String) - Name of the MathML element with the href attribute.
dom-deprecated-mathml-href-on-non-anchor-element = The href attribute on the MathML <{ $element }> element is deprecated. Consider using an <a> element instead.

## Messages reported when the browser alters its behavior for compatibility
## with web applications that detect it incorrectly. Don't translate the names
## of these applications: “CKEditor”, “GWT RichTextArea”, “ZE” and
## “Synology File Station”.

dom-compat-hack-ckeditor4 = Altered iframe load event timing for compatibility with CKEditor 4’s browser detection
dom-compat-hack-gwt-rich-text-area = Altered iframe load event timing for compatibility with GWT RichTextArea’s browser detection
dom-compat-hack-old-ze = Altered iframe load event timing for compatibility with an old version of the ZE rich text editor
# Do not translate “application/x-moz-file” (a MIME type).
dom-compat-hack-synology-file-station = Added application/x-moz-file to DataTransfer.types for compatibility with Synology File Station’s browser detection

## Testing-only messages. There's no need to translate them.

dom-deprecated-testing-interface = TestingDeprecatedInterface is a testing-only interface and this is its testing deprecation message.
dom-deprecated-testing-method = TestingDeprecatedInterface.deprecatedMethod() is a testing-only method and this is its testing deprecation message.
dom-deprecated-testing-attribute = TestingDeprecatedInterface.deprecatedAttribute is a testing-only attribute and this is its testing deprecation message.
