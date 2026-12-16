# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

import fluent.syntax.ast as FTL
from fluent.migrate import REPLACE
from fluent.migrate.helpers import TERM_REFERENCE, VARIABLE_REFERENCE, transforms_from


def migrate(ctx):
    """Bug 1494039 - Migrate about:studies to Fluent, part {index}."""

    target = "toolkit/toolkit/about/aboutStudies.ftl"
    source = "toolkit/chrome/global/aboutStudies.properties"

    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
about-studies-page-title = { COPY(from_path, "pageTitle") }
about-studies-status-disabled = { COPY(from_path, "disabledList") }
about-studies-learn-more = { COPY(from_path, "learnMore") }
about-studies-list-no-studies = { COPY(from_path, "noStudies") }
about-studies-list-active-title = { COPY(from_path, "activeStudiesList") }
about-studies-list-completed-title = { COPY(from_path, "completedStudiesList") }
about-studies-study-status-active = { COPY(from_path, "activeStatus") }
about-studies-study-status-complete = { COPY(from_path, "completeStatus") }
about-studies-study-remove-button-label = { COPY(from_path, "removeButton") }
""",
            from_path=source,
        ),
    )

    ctx.add_transforms(
        target,
        target,
        [
            FTL.Message(
                id=FTL.Identifier(name="about-studies-status-enabled"),
                value=REPLACE(
                    source,
                    "enabledList",
                    {
                        "%1$S": TERM_REFERENCE("brand-short-name"),
                    },
                ),
            ),
            FTL.Message(
                id=FTL.Identifier("about-studies-preference-study-description"),
                value=REPLACE(
                    source,
                    "preferenceStudyDescription",
                    {
                        "%1$S": VARIABLE_REFERENCE("preferenceName"),
                        "%2$S": VARIABLE_REFERENCE("preferenceValue"),
                    },
                ),
            ),
        ],
    )
