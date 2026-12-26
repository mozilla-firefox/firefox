# Tab Group Data

This page describes how tab group data is stored, how it reaches the rest of the app, and how it is tested.

Tab groups are persisted by the `feature-tabgroups-storage` Android component, separately from tab data, which lives in `BrowserState`. The [global organized tab data ADR](/mobile/android/adrs/0002-global-organized-tab-data.md) explains why the two are kept apart. Most consumers should not read this storage directly: the [Tab Data Coordinator](Tab-Data-Coordinator.md) merges it with tab data and is the supported way to read and write tab groups. The coordinator page also defines the terms, such as *closed tab group* and *ungroup*, used below.

## Layers

```{mermaid}
:caption: Tab group data flows from Room through the repository and coordinator to the UI.

flowchart TD
    subgraph storage["feature-tabgroups-storage"]
        DB[("Room database<br/><i>tab_groups</i>")]
        DAO["TabGroupOperationsDao<br/><i>internal</i>"]
        REPO["DefaultTabGroupRepository"]
    end
    COORD["DefaultTabDataCoordinator"]
    UI(["Tab manager, tab strip,<br/>menus and other features"])
    DIRECT(["TabGroupMiddleware<br/>CollectionsToTabGroupsMigration<br/>Debug drawer tools"])

    DB -- "Room queries" --> DAO
    DAO -- "Flow of StoredTabGroupWithAssignments" --> REPO
    REPO -- "tabGroupDataFlow" --> COORD
    COORD -- "tabsSnapshot" --> UI
    UI -. "suspend write APIs" .-> COORD
    COORD -. "repository writes" .-> REPO
    DIRECT -. "repository writes" .-> REPO
    REPO -. "@Transaction DAO calls" .-> DAO
```

The Room database, its entities and its DAOs are `internal`. Code outside the component only sees `TabGroupRepository` and the public `TabGroupData` / `TabGroup` models, so the storage schema can change without affecting consumers.

## Stored data

The database is named `tab_groups` and has two tables. A group's metadata and its membership are stored separately: the group row knows nothing about its tabs, and each tab that belongs to a group has one assignment row.

```{mermaid}
:caption: The two tables of the tab group database.

erDiagram
    stored_tab_groups ||--o{ stored_tab_group_assignments : "tabGroupId"
    stored_tab_groups {
        TEXT id PK "UUID"
        TEXT title
        TEXT theme
        INTEGER closed
        INTEGER lastModified
    }
    stored_tab_group_assignments {
        TEXT id PK "tab ID"
        TEXT tabGroupId
    }
```

* **A tab belongs to at most one group.** The assignment's primary key is the tab ID, so adding a tab to a second group replaces its first assignment.
* **There is no foreign key.** Deleting a group row does not cascade to its assignments. Orphaned assignments are never emitted, because the emitted data is read group by group (see [Emitted data](#emitted-data)), but use `ungroupTabGroup` rather than `deleteTabGroupById` when the intent is to dissolve a group.
* **`lastModified` is maintained by storage.** Opening, closing, and every assignment change update the affected group's `lastModified` within the same transaction.
* **`theme` is a raw string.** Fenix writes `TabGroupTheme.toStorageValue()`, which is the enum entry's name, and reads it back with `String.toTabGroupTheme()`, which falls back to the default theme for an unknown value. Renaming a `TabGroupTheme` entry therefore needs a database migration, as `MIGRATION_1_2` did when `Violet` became `Purple`.
* **Order is not stored.** Tab order belongs to the tab source. A group is displayed at the position of its first tab, which is why the coordinator keeps a group's tabs next to each other.

On a debuggable build, the `tab_groups` database can be examined and modified live with Android Studio's [Database Inspector](https://developer.android.com/studio/inspect/database), under **View > Tool Windows > App Inspection**, on devices running API level 26 or higher. Because `tabGroupDataFlow` observes both tables, edits made there are emitted to the coordinator and show up in the app right away. Edits made this way bypass the coordinator's rules, so they can produce states the app would not create on its own.

## Emitted data

`TabGroupRepository.tabGroupDataFlow` emits a new `TabGroupData` every time either table changes.

```{mermaid}
:caption: How each stored row maps onto the models emitted by the repository and by the coordinator.

classDiagram
    class StoredTabGroupWithAssignments {
        <<internal>>
        group: StoredTabGroup
        assignments: List~TabGroupAssignment~
    }
    class TabGroupData {
        tabGroups: List~TabGroup~
        tabGroupAssignments: Map of tab ID to group ID
    }
    class StorageTabGroup["TabGroup (storage)"] {
        id: String
        title: String
        theme: String
        closed: Boolean
        lastModified: Long
        tabIds: List~String~
    }
    class CoordinatorTabGroup["TabGroup (coordinator)"] {
        id: String
        title: String
        theme: String
        closed: Boolean
        lastModified: Long
        tabIds: List~String~
    }
    StoredTabGroupWithAssignments --> TabGroupData : tabGroupDataFlow
    TabGroupData --> StorageTabGroup
    StorageTabGroup --> CoordinatorTabGroup : processTabGroups
```

* `TabGroupData.tabGroups` holds every stored group, open or closed, each with the IDs of the tabs assigned to it. `tabIds` is unordered.
* `TabGroupData.tabGroupAssignments` maps each assigned tab ID to its group ID. It holds the same information as the groups' `tabIds`, indexed by tab.
* Storage does not know which tabs are open. A group's `tabIds` can name tabs that have already been closed, and a group can have no tabs at all.

The coordinator turns this into the `TabGroup` model of `feature-tabdata-coordinator`, which has the same fields. On every snapshot it filters `tabIds` against the open tabs and returns them in tab order, sets `Tab.tabGroupId` on each grouped tab, and drops all tab group data when the tab groups feature is disabled. See [Emitted data](Tab-Data-Coordinator.md#emitted-data) on the coordinator page for the resulting `TabsSnapshot`.

## Consuming tab group data

### Through the coordinator

Read tab groups from `TabDataCoordinator.tabsSnapshot`, and change them through the coordinator's write APIs. Any write that touches both tabs and tab groups has to go through the coordinator, which keeps the two sources consistent. The [Tab Data Coordinator](Tab-Data-Coordinator.md#writing-tab-data) page lists those APIs and the rules they enforce.

### Directly through the repository

Fenix creates a single `DefaultTabGroupRepository` lazily as `Core.tabGroupRepository`, and passes it to the coordinator. The repository does not enforce any of the coordinator's rules; it writes exactly what it is asked to. A few consumers use it directly because they only affect tab group storage:

| Consumer | Why it uses the repository |
| :--- | :--- |
| `TabGroupMiddleware` | Keeps storage in sync with tab removals in `BrowserStore`. See [Keeping storage in sync with tabs](#keeping-storage-in-sync-with-tabs). |
| `CollectionsToTabGroupsMigration` | One-time migration of collections into closed tab groups. |
| `TabGroupTools` (debug drawer) | Debug-only tools to inspect, generate and clear tab groups. |
| `AppDataCleaner`, `StateProbe` (UI tests) | Clear and inspect tab group storage between and during UI tests. |

:::{important}
New features should not be added to this list. If a feature needs a tab group operation the coordinator lacks, add it to the coordinator.
:::

### Keeping storage in sync with tabs

Tabs can be closed from many places that know nothing about tab groups. `TabGroupMiddleware`, a `BrowserStore` middleware, reacts to tab removals after they are reduced:

```{mermaid}
:caption: How TabGroupMiddleware reacts to tab removals in BrowserStore.

sequenceDiagram
    participant BS as BrowserStore
    participant MW as TabGroupMiddleware
    participant R as TabGroupRepository
    BS->>MW: RemoveTabAction / RemoveTabsAction
    MW->>R: deleteTabGroupAssignmentById(s)
    BS->>MW: RemoveAllNormalTabsAction / RemoveAllTabsAction
    MW->>R: closeAllTabGroups
```

* Closing one or more tabs deletes their assignments. Their group is kept, even when it is left with no tabs. The coordinator enforces rules ensuring no empty groups exist.
* Closing all tabs closes every group instead of deleting it.
* Private tab actions are ignored, since private tabs are never grouped.

## Changing the schema

Room exports each schema version to the component's `schemas/` directory, and the migration tests read them from there.

1. Change the entity, such as `StoredTabGroup`, and bump `version` on `TabGroupDatabase`.
2. Add a `Migration` to `TabGroupDatabase`'s companion object, and register it with `addMigrations` in `DefaultTabGroupRepository`.
3. Build the component, and commit the newly exported schema JSON.
4. Add a test to `TabGroupDatabaseMigrationTest` that creates the database at the old version, runs the migration, and checks the data.

When adding a field to a group, also add it to the public `TabGroup`, map it in `TabGroupDataTransforms.kt`, and follow the coordinator's checklist for [adding a field to `Tab` or `TabGroup`](Tab-Data-Coordinator.md#checklists) if consumers need it.

## Testing

### Test doubles

`feature-tabgroups-storage` publishes its test doubles as test fixtures. Pull them in with:

```groovy
testImplementation testFixtures(project(':components:feature-tabgroups-storage'))
```

| Double | Backed by | Use it for |
| :--- | :--- | :--- |
| `FakeTabGroupRepository` | A `MutableStateFlow` of `TabGroupData` | Unit tests of consumers, such as middleware and the coordinator. |
| `getTestTabGroupDatabase` with `createTestTabGroupRepository` | An in-memory Room database | Integration tests that rely on the real storage behavior. |

`FakeTabGroupRepository` takes an `initialTabGroupData`, and emits the result of each write it models. It does not model every operation the way Room does: `closeAllTabGroups` and `deleteTabGroupAssignmentById(s)` only invoke the callbacks passed to its constructor, `deleteAllTabGroupAssignmentsForGroup` does nothing, and it does not update `lastModified` on assignment changes. When a test depends on that behavior, use the in-memory database instead:

```kotlin
val repository =
    createTestTabGroupRepository(
        database = getTestTabGroupDatabase(context = testContext),
        ioDispatcher = testDispatcher,
        dateTimeProvider = FakeDateTimeProvider(),
    )
```

For consumers of the coordinator, build a real `DefaultTabDataCoordinator` on top of either double, as shown in the coordinator's [Testing](Tab-Data-Coordinator.md#testing) section.

### Where tests live

| Test | Covers |
| :--- | :--- |
| [DefaultTabGroupRepositoryTest](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/test/java/mozilla/components/feature/tabgroups/storage/repository/DefaultTabGroupRepositoryTest.kt#31) | Repository operations against an in-memory database. |
| [TabGroupDataTransformsTest](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/test/java/mozilla/components/feature/tabgroups/storage/data/TabGroupDataTransformsTest.kt#11) | Mapping between `StoredTabGroup` and the public `TabGroup`. |
| [TabGroupDatabaseMigrationTest](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/test/java/mozilla/components/feature/tabgroups/storage/database/TabGroupDatabaseMigrationTest.kt#17) | Schema migrations, against the exported schemas. |
| [DefaultTabDataCoordinatorTest](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabdata-coordinator/src/test/java/mozilla/components/feature/tabdata/coordinator/DefaultTabDataCoordinatorTest.kt#30) | Merging tab group data with tabs, and the coordinator's writes. |
| [TabGroupMiddlewareTest](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/test/java/org/mozilla/fenix/tabgroups/middleware/TabGroupMiddlewareTest.kt#20) | Fenix's sync of storage with tab removals. |
| [CollectionsToTabGroupsMigrationIntegrationTest](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/test/java/org/mozilla/fenix/home/collections/migration/CollectionsToTabGroupsMigrationIntegrationTest.kt#33) | The collections migration against an in-memory database. |

Run the component's tests with:

```shell
./mach gradle -p mobile/android/android-components :components:feature-tabgroups-storage:testDebugUnitTest
```

For any bugs, please file them under the `Tabs` Bugzilla component.

## Code

* Tab Group Repository ([interface](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/repository/TabGroupRepository.kt#25), [default implementation](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/repository/TabGroupRepository.kt#87))
* [TabGroupData and TabGroup](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/data/TabGroupData.kt#15)
* [Storage model transforms](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/data/TabGroupDataTransforms.kt#10)
* Database ([TabGroupDatabase and migrations](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/database/TabGroupDatabase.kt#17), [StoredTabGroup](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/database/StoredTabGroup.kt#23), [TabGroupAssignment](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/database/TabGroupAssignment.kt#19), [TabGroupOperationsDao](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/main/java/mozilla/components/feature/tabgroups/storage/database/TabGroupOperationsDao.kt#19))
* [Exported schemas](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/schemas/mozilla.components.feature.tabgroups.storage.database.TabGroupDatabase)
* Test fixtures ([FakeTabGroupRepository](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/testFixtures/kotlin/mozilla/components/feature/tabgroups/storage/fakes/FakeTabGroupRepository.kt#16), [getTestTabGroupDatabase](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/testFixtures/kotlin/mozilla/components/feature/tabgroups/storage/database/TabGroupDatabaseTestFixtures.kt#16), [createTestTabGroupRepository](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabgroups-storage/src/testFixtures/kotlin/mozilla/components/feature/tabgroups/storage/repository/TabGroupRepositoryTestFixtures.kt#18))
* Components attachment: [Core.tabGroupRepository](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/components/Core.kt#720)
* [Coordinator tab group processing](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/android-components/components/feature/tabdata-coordinator/src/main/java/mozilla/components/feature/tabdata/coordinator/TabDataCoordinator.kt#459)
* [TabGroupMiddleware](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/tabgroups/middleware/TabGroupMiddleware.kt#23)
* [CollectionsToTabGroupsMigration](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/home/collections/migration/CollectionsToTabGroupsMigration.kt#52)
* TabGroupTheme ([enum](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/tabstray/data/TabGroupTheme.kt#18), [storage value parsing](https://searchfox.org/firefox-main/rev/49f8ea81b66bb9ae77006b114d3b5856903d9254/mobile/android/fenix/app/src/main/java/org/mozilla/fenix/tabstray/data/TabGroupTheme.kt#138))
