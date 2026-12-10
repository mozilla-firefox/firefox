# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def url_replacement(url):
    """Replace url, or the same url with en-US, with the $url variable."""
    return {
        variant: VARIABLE_REFERENCE("url")
        for variant in dict.fromkeys([
            url,
            url.replace("developer.mozilla.org/", "developer.mozilla.org/en-US/"),
        ])
    }


def migrate(ctx):
    """Bug 2102895 - Migrate deprecation warnings from dom.properties to Fluent, part {index}."""

    source = "dom/chrome/dom/dom.properties"
    target = "dom/dom/deprecations.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-components"),
                value=COPY(source, "ComponentsWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-css-container-rule-single-condition"),
                value=COPY(source, "CSSContainerRuleSingleConditionWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-node-iterator-detach"),
                value=COPY(source, "NodeIteratorDetachWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-lenient-this"),
                value=COPY(source, "LenientThisWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-sync-xml-http-request"),
                value=REPLACE(
                    source,
                    "SyncXMLHttpRequestDeprecatedWarning",
                    url_replacement("https://xhr.spec.whatwg.org/#sync-warning"),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-window-controllers"),
                value=COPY(source, "Window_Cc_ontrollersWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-import-xul-into-content"),
                value=COPY(source, "ImportXULIntoContentWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-install-trigger"),
                value=COPY(source, "InstallTriggerDeprecatedWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-navigator-get-user-media"),
                value=COPY(source, "NavigatorGetUserMediaWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-rtc-peer-connection-get-streams"),
                value=COPY(source, "RTCPeerConnectionGetStreamsWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier(
                    "dom-deprecated-image-bitmap-rendering-context-transfer-image-bitmap"
                ),
                value=COPY(
                    source, "ImageBitmapRenderingContext_TransferImageBitmapWarning"
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-motion-event"),
                value=COPY(source, "MotionEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-orientation-event"),
                value=COPY(source, "OrientationEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-proximity-event"),
                value=COPY(source, "ProximityEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-ambient-light-event"),
                value=COPY(source, "AmbientLightEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-testing-interface"),
                value=COPY(source, "DeprecatedTestingInterfaceWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-testing-method"),
                value=COPY(source, "DeprecatedTestingMethodWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-testing-attribute"),
                value=COPY(source, "DeprecatedTestingAttributeWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier(
                    "dom-deprecated-create-image-bitmap-canvas-rendering-context-2d"
                ),
                value=COPY(source, "CreateImageBitmapCanvasRenderingContext2DWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-draw-window"),
                value=REPLACE(
                    source,
                    "DrawWindowCanvasRenderingContext2DWarning",
                    url_replacement(
                        "https://developer.mozilla.org/docs/Mozilla/Add-ons/WebExtensions/API/tabs/captureTab"
                    ),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-request-full-screen"),
                value=COPY(source, "MozRequestFullScreenDeprecatedPrefixWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-fullscreen-change"),
                value=COPY(source, "MozfullscreenchangeDeprecatedPrefixWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-fullscreen-error"),
                value=COPY(source, "MozfullscreenerrorDeprecatedPrefixWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-add-search-provider"),
                value=COPY(source, "External_AddSearchProviderWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-mouse-event-moz-pressure"),
                value=COPY(source, "MouseEvent_MozPressureWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-mouse-event-moz-input-source"),
                value=COPY(source, "MozInputSourceWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-init-mouse-event"),
                value=COPY(source, "InitMouseEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-init-ns-mouse-event"),
                value=COPY(source, "InitNSMouseEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-mathml-math-space-value"),
                value=REPLACE(
                    source,
                    "MathML_DeprecatedMathSpaceValue2Warning",
                    {
                        "%1$S": VARIABLE_REFERENCE("value"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-mathml-math-variant"),
                value=REPLACE(
                    source,
                    "MathML_DeprecatedMathVariantWarning",
                    {
                        "%1$S": VARIABLE_REFERENCE("value"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-mathml-mover-non-explicit-accent"),
                value=REPLACE(
                    source,
                    "MathML_DeprecatedMoverNonExplicitAccentWarning",
                    {
                        "%1$S": VARIABLE_REFERENCE("element"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier(
                    "dom-deprecated-mathml-munder-non-explicit-accentunder"
                ),
                value=REPLACE(
                    source,
                    "MathML_DeprecatedMunderNonExplicitAccentunderWarning",
                    {
                        "%1$S": VARIABLE_REFERENCE("element"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-mathml-href-on-non-anchor-element"),
                value=REPLACE(
                    source,
                    "MathML_DeprecatedHrefLinkOnNonAnchorElementWarning",
                    {
                        "%1$S": VARIABLE_REFERENCE("element"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-form-submission-untrusted-event"),
                value=COPY(source, "FormSubmissionUntrustedEventWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-element-set-capture"),
                value=REPLACE(
                    source,
                    "ElementSetCaptureWarning",
                    url_replacement(
                        "https://developer.mozilla.org/docs/Web/API/Element/setPointerCapture"
                    ),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-element-release-capture"),
                value=REPLACE(
                    source,
                    "ElementReleaseCaptureWarning",
                    url_replacement(
                        "https://developer.mozilla.org/docs/Web/API/Element/releasePointerCapture"
                    ),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-document-release-capture"),
                value=REPLACE(
                    source,
                    "DocumentReleaseCaptureWarning",
                    url_replacement(
                        "https://developer.mozilla.org/docs/Web/API/Element/releasePointerCapture"
                    ),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-offscreen-canvas-to-blob"),
                value=COPY(source, "OffscreenCanvasToBlobWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-svg-deselect-all"),
                value=COPY(source, "SVGDeselectAllWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-svg-use-inline-event-handler"),
                value=REPLACE(
                    source,
                    "SVGUseInlineEventHandlerWarning",
                    url_replacement("https://github.com/w3c/svgwg/issues/1211"),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier(
                    "dom-deprecated-idb-object-store-create-index-locale"
                ),
                value=COPY(source, "IDBObjectStoreCreateIndexLocaleWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-window-full-screen"),
                value=COPY(source, "FullscreenAttributeWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-xslt"),
                value=REPLACE(
                    source,
                    "XSLTDeprecatedWarning",
                    url_replacement(
                        "https://github.com/mozilla/standards-positions/issues/1287"
                    ),
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-compat-hack-ckeditor4"),
                value=COPY(source, "CKEditor4CompatHackWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-compat-hack-gwt-rich-text-area"),
                value=COPY(source, "GWTRichTextAreaCompatHackWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-compat-hack-old-ze"),
                value=COPY(source, "OldZECompatHackWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-compat-hack-synology-file-station"),
                value=COPY(source, "SynologyFileStationCompatHackWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-orientation"),
                value=COPY(source, "MozorientationDeprecatedWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-orientation-change"),
                value=COPY(source, "MozorientationchangeDeprecatedWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-lock-orientation"),
                value=COPY(source, "MozlockorientationDeprecatedWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-moz-unlock-orientation"),
                value=COPY(source, "MozunlockorientationDeprecatedWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-idb-index-moz-get-all"),
                value=COPY(source, "IDBIndexMozGetAllWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-idb-index-moz-get-all-keys"),
                value=COPY(source, "IDBIndexMozGetAllKeysWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-gamepad-hand"),
                value=COPY(source, "GamepadHandWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-gamepad-haptic-actuators"),
                value=COPY(source, "GamepadHapticActuatorsWarning"),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-deprecated-gamepad-pose"),
                value=COPY(source, "GamepadPoseWarning"),
            ),
        ],
    )
