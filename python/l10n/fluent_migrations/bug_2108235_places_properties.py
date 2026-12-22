# Any copyright is dedicated to the Public Domain.
# https://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2108235 - Migrate places.properties to Fluent, part {index}."""

    source = "toolkit/chrome/places/places.properties"
    target = "toolkit/toolkit/places/places.ftl"
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
places-bookmarks-menu-folder-title = {COPY(from_path, "BookmarksMenuFolderTitle")}
places-bookmarks-toolbar-folder-title = {COPY(from_path, "BookmarksToolbarFolderTitle")}
places-other-bookmarks-folder-title = {COPY(from_path, "OtherBookmarksFolderTitle")}
places-tags-folder-title = {COPY(from_path, "TagsFolderTitle")}
places-mobile-bookmarks-folder-title = {COPY(from_path, "MobileBookmarksFolderTitle")}
places-organizer-query-history = {COPY(from_path, "OrganizerQueryHistory")}
places-organizer-query-downloads = {COPY(from_path, "OrganizerQueryDownloads")}
places-organizer-query-all-bookmarks = {COPY(from_path, "OrganizerQueryAllBookmarks")}
places-history-age-today = {COPY(from_path, "finduri-AgeInDays-is-0")}
places-history-age-yesterday = {COPY(from_path, "finduri-AgeInDays-is-1")}
places-history-age-this-month = {COPY(from_path, "finduri-AgeInMonths-is-0")}
places-history-local-files = {COPY(from_path, "localhost")}
""",
            from_path=source,
        ),
    )
