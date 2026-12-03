# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2099698 - Migrate nsserrors.properties to Fluent, part {index}."""

    target = "toolkit/toolkit/neterror/nsserrors.ftl"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
mozilla-pkix-error-insufficient-certificate-transparency = {COPY(from_path, "MOZILLA_PKIX_ERROR_INSUFFICIENT_CERTIFICATE_TRANSPARENCY")}
""",
            from_path="security/manager/chrome/pipnss/nsserrors.properties",
        ),
    )

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
psmerr-mitm-detected = {COPY(from_path, "certErrorTrust_MitM")}
""",
            from_path="security/manager/chrome/pipnss/pipnss.properties",
        ),
    )
