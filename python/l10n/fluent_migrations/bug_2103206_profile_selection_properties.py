# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import TERM_REFERENCE, VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def platform_selector(mac_value, other_value):
    return FTL.Pattern(
        elements=[
            FTL.Placeable(
                expression=FTL.SelectExpression(
                    selector=FTL.FunctionReference(
                        id=FTL.Identifier("PLATFORM"), arguments=FTL.CallArguments()
                    ),
                    variants=[
                        FTL.Variant(key=FTL.Identifier("macos"), value=mac_value),
                        FTL.Variant(
                            key=FTL.Identifier("other"),
                            value=other_value,
                            default=True,
                        ),
                    ],
                )
            )
        ]
    )


def message(l10n_id, value):
    return FTL.Message(id=FTL.Identifier(l10n_id), value=value)


def migrate(ctx):
    """Bug 2103206 - Migrate profileSelection.properties to Fluent, part {index}."""

    source = "toolkit/chrome/mozapps/profile/profileSelection.properties"

    def brand(key, term="brand-short-name"):
        return REPLACE(
            source,
            key,
            {f"%{n}$S": TERM_REFERENCE(term) for n in range(1, 5)},
        )

    def product(key):
        return brand(key, "brand-product-name")

    ctx.add_transforms(
        "toolkit/toolkit/global/profileSelection.ftl",
        "toolkit/toolkit/global/profileSelection.ftl",
        [
            FTL.Message(
                id=FTL.Identifier("profile-selection-list-item"),
                attributes=[
                    FTL.Attribute(
                        id=FTL.Identifier("tooltiptext"),
                        value=REPLACE(
                            source,
                            "profileTooltip",
                            {
                                "%1$S": VARIABLE_REFERENCE("name"),
                                "%2$S": VARIABLE_REFERENCE("path"),
                            },
                        ),
                    )
                ],
            ),
            message(
                "profile-selection-no-profile-selected-title",
                COPY(source, "pleaseSelectTitle"),
            ),
            message(
                "profile-selection-no-profile-selected-message",
                brand("pleaseSelect"),
            ),
            message(
                "profile-selection-rename-title", COPY(source, "renameProfileTitle")
            ),
            message(
                "profile-selection-rename-prompt",
                REPLACE(
                    source,
                    "renameProfilePrompt",
                    {"%1$S": VARIABLE_REFERENCE("name")},
                ),
            ),
            message(
                "profile-selection-invalid-name-title",
                COPY(source, "profileNameInvalidTitle"),
            ),
            message(
                "profile-selection-invalid-name-message",
                REPLACE(
                    source,
                    "profileNameInvalid",
                    {"%1$S": VARIABLE_REFERENCE("name")},
                ),
            ),
            message("profile-selection-delete-title", COPY(source, "deleteTitle")),
            message(
                "profile-selection-delete-message",
                REPLACE(
                    source,
                    "deleteProfileConfirm",
                    {"%1$S": VARIABLE_REFERENCE("path")},
                ),
            ),
            message(
                "profile-selection-delete-files-button", COPY(source, "deleteFiles")
            ),
            message(
                "profile-selection-dont-delete-files-button",
                COPY(source, "dontDeleteFiles"),
            ),
            message(
                "profile-selection-deletion-failed-title",
                COPY(source, "profileDeletionFailedTitle"),
            ),
            message(
                "profile-selection-deletion-failed-message",
                COPY(source, "profileDeletionFailed"),
            ),
            message(
                "profile-selection-flush-failed-title", COPY(source, "flushFailTitle")
            ),
            message(
                "profile-selection-flush-failed-message",
                COPY(source, "flushFailMessage"),
            ),
            message(
                "profile-selection-flush-failed-restart-button",
                brand("flushFailRestartButton"),
            ),
            message(
                "profile-selection-flush-failed-exit-button",
                COPY(source, "flushFailExitButton"),
            ),
        ],
    )

    ctx.add_transforms(
        "toolkit/toolkit/global/createProfileWizard.ftl",
        "toolkit/toolkit/global/createProfileWizard.ftl",
        [
            message("create-profile-choose-folder-title", COPY(source, "chooseFolder")),
            message(
                "create-profile-finish-text",
                platform_selector(
                    COPY(source, "profileFinishTextMac"),
                    COPY(source, "profileFinishText"),
                ),
            ),
            message("create-profile-name-empty", COPY(source, "profileNameEmpty")),
            message(
                "create-profile-name-invalid-character",
                REPLACE(
                    source,
                    "invalidChar",
                    {"%1$S": VARIABLE_REFERENCE("character")},
                ),
            ),
            message("create-profile-name-exists", COPY(source, "profileExists")),
            message(
                "create-profile-creation-failed-title",
                COPY(source, "profileCreationFailedTitle"),
            ),
            message(
                "create-profile-creation-failed-message",
                COPY(source, "profileCreationFailed"),
            ),
        ],
    )

    ctx.add_transforms(
        "toolkit/toolkit/global/profileStartup.ftl",
        "toolkit/toolkit/global/profileStartup.ftl",
        [
            message("profile-locked-title", product("restartTitle")),
            message(
                "profile-locked-message",
                platform_selector(
                    product("restartMessageNoUnlockerMac"),
                    product("restartMessageNoUnlocker2"),
                ),
            ),
            message(
                "profile-locked-unlocker-message",
                platform_selector(
                    product("restartMessageUnlockerMac"),
                    product("restartMessageUnlocker"),
                ),
            ),
            message("profile-missing-title", COPY(source, "profileMissingTitle")),
            message("profile-missing-message", product("profileMissing")),
            message(
                "profile-encrypted-but-pref-off-title",
                COPY(source, "profileEncryptedButPrefOffTitle"),
            ),
            message(
                "profile-encrypted-but-pref-off-message",
                product("profileEncryptedButPrefOff"),
            ),
            message(
                "profile-not-encrypted-but-pref-on-title",
                COPY(source, "profileNotEncryptedButPrefOnTitle"),
            ),
            message(
                "profile-not-encrypted-but-pref-on-message",
                product("profileNotEncryptedButPrefOn"),
            ),
            message("profile-reset-backup-folder", product("resetBackupDirectory")),
        ],
    )
