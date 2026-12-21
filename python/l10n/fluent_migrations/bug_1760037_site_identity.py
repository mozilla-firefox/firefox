# Any copyright is dedicated to the Public Domain.
# https://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 1760037 - Migrate site identity strings from browser.properties to Fluent, part {index}."""

    source = "browser/chrome/browser/browser.properties"
    target = "browser/browser/browser.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("identity-verified-by"),
                value=REPLACE(
                    source,
                    "identity.identified.verifier",
                    {"%1$S": VARIABLE_REFERENCE("issuer")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("identity-ev-content-owner"),
                value=REPLACE(
                    source,
                    "identity.ev.contentOwner2",
                    {"%1$S": VARIABLE_REFERENCE("owner")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("identity-state-and-country"),
                value=REPLACE(
                    source,
                    "identity.identified.state_and_country",
                    {
                        "%1$S": VARIABLE_REFERENCE("state"),
                        "%2$S": VARIABLE_REFERENCE("country"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("urlbar-trust-icon-notsecure-label"),
                value=COPY(source, "identity.notSecure.label"),
            ),
            FTL.Message(
                id=FTL.Identifier("identity-cert-exception-overridden"),
                value=COPY(source, "identity.identified.verified_by_you"),
            ),
            FTL.Message(
                id=FTL.Identifier("identity-not-secure-tooltip"),
                value=COPY(source, "identity.notSecure.tooltip"),
            ),
            FTL.Message(
                id=FTL.Identifier("identity-extension-label"),
                value=REPLACE(
                    source,
                    "identity.extension.label",
                    {"%1$S": VARIABLE_REFERENCE("extensionName")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("identity-extension-tooltip"),
                value=REPLACE(
                    source,
                    "identity.extension.tooltip",
                    {"%1$S": VARIABLE_REFERENCE("extensionName")},
                ),
            ),
        ],
    )
