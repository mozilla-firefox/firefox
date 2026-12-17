# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import TERM_REFERENCE, VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2103198 - Migrate passwordmgr.properties to Fluent, part {index}."""

    source = "toolkit/chrome/passwordmgr/passwordmgr.properties"
    target = "toolkit/toolkit/main-window/autocomplete.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("autocomplete-use-generated-password"),
                value=COPY(source, "useASecurelyGeneratedPassword"),
            ),
            FTL.Message(
                id=FTL.Identifier("autocomplete-generated-password-will-be-saved"),
                value=REPLACE(
                    source,
                    "generatedPasswordWillBeSaved",
                    {"%1$S": TERM_REFERENCE("brand-shorter-name")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("autocomplete-login-from-this-website"),
                value=COPY(source, "displaySameOrigin"),
            ),
            FTL.Message(
                id=FTL.Identifier("autocomplete-edit-login"),
                value=COPY(source, "autocompleteEditLogin"),
            ),
            FTL.Message(
                id=FTL.Identifier("autocomplete-manage-passwords"),
                value=COPY(source, "managePasswords.label"),
            ),
        ],
    )

    target = "toolkit/toolkit/passwordmgr/passwordmgr.ftl"
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("password-manager-login-with-date"),
                value=REPLACE(
                    source,
                    "loginHostAge",
                    {
                        "%1$S": VARIABLE_REFERENCE("username"),
                        "%2$S": FTL.FunctionReference(
                            id=FTL.Identifier("DATETIME"),
                            arguments=FTL.CallArguments(
                                positional=[VARIABLE_REFERENCE("date")],
                                named=[
                                    FTL.NamedArgument(
                                        name=FTL.Identifier("dateStyle"),
                                        value=FTL.StringLiteral("medium"),
                                    )
                                ],
                            ),
                        ),
                    },
                ),
            ),
        ],
    )
