# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE, transforms_from
from fluent.migrate.transforms import REPLACE


def migrate(ctx):
    """Bug 2101076 - Migrate pipnss.properties to Fluent, part {index}."""

    source = "security/manager/chrome/pipnss/pipnss.properties"
    target = "security/manager/security/pipnss/pipnss.ftl"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
pipnss-primary-password-prompt = {COPY(from_path, "CertPasswordPromptDefault")}
pipnss-root-cert-module-name = {COPY(from_path, "RootCertModuleName")}
pipnss-manufacturer-id = {COPY(from_path, "ManufacturerID")}
pipnss-token-description = {COPY(from_path, "TokenDescription")}
pipnss-private-token-description = {COPY(from_path, "PrivateTokenDescription")}
pipnss-slot-description = {COPY(from_path, "SlotDescription")}
pipnss-private-slot-description = {COPY(from_path, "PrivateSlotDescription")}
pipnss-fips140-token-description = {COPY(from_path, "Fips140TokenDescription")}
pipnss-fips140-slot-description = {COPY(from_path, "Fips140SlotDescription")}
pipnss-p12-default-nickname = {COPY(from_path, "P12DefaultNickname")}
pipnss-cert-no-email-address = {COPY(from_path, "CertNoEmailAddress")}
pipnss-cert-org-unknown = {COPY(from_path, "CertOrgUnknown")}
pipnss-cert-not-stored = {COPY(from_path, "CertNotStored")}
pipnss-ca-cert-exists = {COPY(from_path, "CaCertExists")}
pipnss-not-a-ca-cert = {COPY(from_path, "NotACACert")}
pipnss-user-cert-ignored-no-private-key = {COPY(from_path, "UserCertIgnoredNoPrivateKey")}
pipnss-user-cert-imported = {COPY(from_path, "UserCertImported")}
""",
            from_path=source,
        ),
    )

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("pipnss-security-device-authentication-prompt"),
                value=REPLACE(
                    source,
                    "CertSecurityDeviceAuthenticationPrompt",
                    {"%1$S": VARIABLE_REFERENCE("tokenName")},
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("pipnss-cert-nickname"),
                value=REPLACE(
                    source,
                    "nick_template",
                    {
                        "%1$s": VARIABLE_REFERENCE("commonName"),
                        "%2$s": VARIABLE_REFERENCE("caName"),
                    },
                ),
            ),
        ],
    )
