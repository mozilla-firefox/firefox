# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate import COPY, REPLACE
from fluent.migrate.helpers import TERM_REFERENCE


def migrate(ctx):
    """Bug 1790187 - Migrate the repost confirmation dialog from appstrings.properties to Fluent, part {index}."""

    source = "browser/chrome/overrides/appstrings.properties"
    target = "browser/browser/tabbrowser.ftl"

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("tabbrowser-confirm-repost-message"),
                value=REPLACE(
                    source,
                    "confirmRepostPrompt",
                    {"%1$S": TERM_REFERENCE("brand-short-name")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("tabbrowser-confirm-repost-resend-button"),
                value=COPY(source, "resendButton.label"),
            ),
        ],
    )
