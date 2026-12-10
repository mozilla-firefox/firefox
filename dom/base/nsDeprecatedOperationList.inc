/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */
// IWYU pragma: private, include "mozilla/dom/Document.h"

/*
 * This file contains the list of deprecated DOM operations.  It is
 * designed to be used as input to the C preprocessor *only*.
 *
 * DEPRECATED_OPERATION(name, l10nId, url, argNames...)
 *   l10nId: identifier of the warning message in dom/deprecations.ftl, or
 *           nullptr if the operation doesn't report a warning.
 *   url: URL passed to the message as $url, or nullptr.
 *   argNames: names of the Fluent variables for the positional parameters
 *             passed to Document::WarnOnceAbout, in order (up to 3).
 */

DEPRECATED_OPERATION(Components, "dom-deprecated-components", nullptr)
DEPRECATED_OPERATION(CSSContainerRuleSingleCondition, "dom-deprecated-css-container-rule-single-condition", nullptr)
DEPRECATED_OPERATION(NodeIteratorDetach, "dom-deprecated-node-iterator-detach", nullptr)
DEPRECATED_OPERATION(LenientThis, "dom-deprecated-lenient-this", nullptr)
DEPRECATED_OPERATION(UseOfCaptureEvents, "dom-deprecated-capture-events", "https://developer.mozilla.org/docs/Web/API/EventTarget/addEventListener")
DEPRECATED_OPERATION(UseOfReleaseEvents, "dom-deprecated-release-events", "https://developer.mozilla.org/docs/Web/API/EventTarget/removeEventListener")
DEPRECATED_OPERATION(SyncXMLHttpRequestDeprecated, "dom-deprecated-sync-xml-http-request", "https://xhr.spec.whatwg.org/#sync-warning")
DEPRECATED_OPERATION(Window_Cc_ontrollers, "dom-deprecated-window-controllers", nullptr)
DEPRECATED_OPERATION(ImportXULIntoContent, "dom-deprecated-import-xul-into-content", nullptr)
DEPRECATED_OPERATION(InstallTriggerDeprecated, "dom-deprecated-install-trigger", nullptr)
DEPRECATED_OPERATION(NavigatorGetUserMedia, "dom-deprecated-navigator-get-user-media", nullptr)
DEPRECATED_OPERATION(RTCPeerConnectionGetStreams, "dom-deprecated-rtc-peer-connection-get-streams", nullptr)
DEPRECATED_OPERATION(LenientSetter, nullptr, nullptr)
DEPRECATED_OPERATION(ImageBitmapRenderingContext_TransferImageBitmap, "dom-deprecated-image-bitmap-rendering-context-transfer-image-bitmap", nullptr)
DEPRECATED_OPERATION(MotionEvent, "dom-deprecated-motion-event", nullptr)
DEPRECATED_OPERATION(OrientationEvent, "dom-deprecated-orientation-event", nullptr)
DEPRECATED_OPERATION(ProximityEvent, "dom-deprecated-proximity-event", nullptr)
DEPRECATED_OPERATION(AmbientLightEvent, "dom-deprecated-ambient-light-event", nullptr)
DEPRECATED_OPERATION(DeprecatedTestingInterface, "dom-deprecated-testing-interface", nullptr)
DEPRECATED_OPERATION(DeprecatedTestingMethod, "dom-deprecated-testing-method", nullptr)
DEPRECATED_OPERATION(DeprecatedTestingAttribute, "dom-deprecated-testing-attribute", nullptr)
DEPRECATED_OPERATION(CreateImageBitmapCanvasRenderingContext2D, "dom-deprecated-create-image-bitmap-canvas-rendering-context-2d", nullptr)
DEPRECATED_OPERATION(DrawWindowCanvasRenderingContext2D, "dom-deprecated-draw-window", "https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/API/tabs/captureTab")
DEPRECATED_OPERATION(MozRequestFullScreenDeprecatedPrefix, "dom-deprecated-moz-request-full-screen", nullptr)
DEPRECATED_OPERATION(MozfullscreenchangeDeprecatedPrefix, "dom-deprecated-moz-fullscreen-change", nullptr)
DEPRECATED_OPERATION(MozfullscreenerrorDeprecatedPrefix, "dom-deprecated-moz-fullscreen-error", nullptr)
DEPRECATED_OPERATION(External_AddSearchProvider, "dom-deprecated-add-search-provider", nullptr)
DEPRECATED_OPERATION(MouseEvent_MozPressure, "dom-deprecated-mouse-event-moz-pressure", nullptr)
DEPRECATED_OPERATION(MozInputSource, "dom-deprecated-mouse-event-moz-input-source", nullptr)
DEPRECATED_OPERATION(InitMouseEvent, "dom-deprecated-init-mouse-event", nullptr)
DEPRECATED_OPERATION(InitNSMouseEvent, "dom-deprecated-init-ns-mouse-event", nullptr)
DEPRECATED_OPERATION(MathML_DeprecatedMathSpaceValue2, "dom-deprecated-mathml-math-space-value", nullptr, "value")
DEPRECATED_OPERATION(MathML_DeprecatedMathVariant, "dom-deprecated-mathml-math-variant", nullptr, "value")
DEPRECATED_OPERATION(MathML_DeprecatedMoExplicitAccent, "dom-deprecated-mathml-mo-explicit-accent", nullptr, "attribute", "element")
DEPRECATED_OPERATION(MathML_DeprecatedMoverNonExplicitAccent, "dom-deprecated-mathml-mover-non-explicit-accent", nullptr, "element")
DEPRECATED_OPERATION(MathML_DeprecatedMunderNonExplicitAccentunder, "dom-deprecated-mathml-munder-non-explicit-accentunder", nullptr, "element")
DEPRECATED_OPERATION(MathML_DeprecatedHrefLinkOnNonAnchorElement, "dom-deprecated-mathml-href-on-non-anchor-element", nullptr, "element")
DEPRECATED_OPERATION(FormSubmissionUntrustedEvent, "dom-deprecated-form-submission-untrusted-event", nullptr)
DEPRECATED_OPERATION(ElementSetCapture, "dom-deprecated-element-set-capture", "https://developer.mozilla.org/docs/Web/API/Element/setPointerCapture")
DEPRECATED_OPERATION(ElementReleaseCapture, "dom-deprecated-element-release-capture", "https://developer.mozilla.org/docs/Web/API/Element/releasePointerCapture")
DEPRECATED_OPERATION(DocumentReleaseCapture, "dom-deprecated-document-release-capture", "https://developer.mozilla.org/docs/Web/API/Element/releasePointerCapture")
DEPRECATED_OPERATION(OffscreenCanvasToBlob, "dom-deprecated-offscreen-canvas-to-blob", nullptr)
DEPRECATED_OPERATION(SVGDeselectAll, "dom-deprecated-svg-deselect-all", nullptr)
DEPRECATED_OPERATION(SVGUseInlineEventHandler, "dom-deprecated-svg-use-inline-event-handler", "https://github.com/w3c/svgwg/issues/1211")
DEPRECATED_OPERATION(IDBObjectStoreCreateIndexLocale, "dom-deprecated-idb-object-store-create-index-locale", nullptr)
DEPRECATED_OPERATION(FullscreenAttribute, "dom-deprecated-window-full-screen", nullptr)
DEPRECATED_OPERATION(XSLTDeprecated, "dom-deprecated-xslt", "https://github.com/mozilla/standards-positions/issues/1287")
DEPRECATED_OPERATION(CKEditor4CompatHack, "dom-compat-hack-ckeditor4", nullptr)
DEPRECATED_OPERATION(GWTRichTextAreaCompatHack, "dom-compat-hack-gwt-rich-text-area", nullptr)
DEPRECATED_OPERATION(OldZECompatHack, "dom-compat-hack-old-ze", nullptr)
DEPRECATED_OPERATION(SynologyFileStationCompatHack, "dom-compat-hack-synology-file-station", nullptr)
DEPRECATED_OPERATION(MozorientationDeprecated, "dom-deprecated-moz-orientation", nullptr)
DEPRECATED_OPERATION(MozorientationchangeDeprecated, "dom-deprecated-moz-orientation-change", nullptr)
DEPRECATED_OPERATION(MozlockorientationDeprecated, "dom-deprecated-moz-lock-orientation", nullptr)
DEPRECATED_OPERATION(MozunlockorientationDeprecated, "dom-deprecated-moz-unlock-orientation", nullptr)
DEPRECATED_OPERATION(IDBObjectStoreMozGetAll, "dom-deprecated-idb-object-store-moz-get-all", nullptr)
DEPRECATED_OPERATION(IDBIndexMozGetAll, "dom-deprecated-idb-index-moz-get-all", nullptr)
DEPRECATED_OPERATION(IDBIndexMozGetAllKeys, "dom-deprecated-idb-index-moz-get-all-keys", nullptr)
DEPRECATED_OPERATION(GamepadHand, "dom-deprecated-gamepad-hand", nullptr)
DEPRECATED_OPERATION(GamepadHapticActuators, "dom-deprecated-gamepad-haptic-actuators", nullptr)
DEPRECATED_OPERATION(GamepadPose, "dom-deprecated-gamepad-pose", nullptr)
