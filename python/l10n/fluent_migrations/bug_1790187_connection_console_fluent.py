# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate import REPLACE
from fluent.migrate.helpers import VARIABLE_REFERENCE


def migrate(ctx):
    """Bug 1790187 - Migrate WebSocket and EventSource console messages from appstrings.properties to Fluent, part {index}."""

    target = "dom/dom/dom.ftl"

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("dom-connection-failure"),
                value=REPLACE(
                    "dom/chrome/appstrings.properties",
                    "connectionFailure",
                    {"%1$S": VARIABLE_REFERENCE("url")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("dom-connection-interrupted"),
                value=REPLACE(
                    "dom/chrome/appstrings.properties",
                    "netInterrupt",
                    {"%1$S": VARIABLE_REFERENCE("url")},
                ),
            ),
        ],
    )
