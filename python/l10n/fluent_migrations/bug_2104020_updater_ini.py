# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate.helpers import VARIABLE_REFERENCE
from fluent.migrate.transforms import COPY, REPLACE


def migrate(ctx):
    """Bug 2104020 - Migrate updater.ini to Fluent, part {index}."""

    source = "browser/updater/updater.ini"
    target = "browser/updater/updater.ftl"
    brand = {"%MOZ_APP_DISPLAYNAME%": VARIABLE_REFERENCE("BrandShortName")}
    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier("updater-window-title"),
                value=REPLACE(source, "TitleText", brand),
            ),
            FTL.Message(
                id=FTL.Identifier("updater-installing-message"),
                value=REPLACE(source, "InfoText", brand),
            ),
            FTL.Message(
                id=FTL.Identifier("updater-maintenance-service-description"),
                value=COPY(source, "MozillaMaintenanceDescription"),
            ),
        ],
    )
