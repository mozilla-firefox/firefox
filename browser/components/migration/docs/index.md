(components-migration)=

# Migration

The migration component is responsible for bringing data from outside applications running on the same computer into Firefox. This is typically done via a wizard where users can choose what types of data to migrate over.

The migrator is also used during a "Profile Refresh" to pave over a newly created Firefox profile with some data from an older one.

```{toctree}
:maxdepth: 3

migration-utils
migrators
migration-wizard
```

## Import improvements

The `importImprovements` Nimbus feature lets an experiment keep a group of users on the previous import behavior, so that the combined effect of future import improvements can be measured. While such an experiment is running, a user-facing change to importing data from other browsers should check `MigrationUtils.importImprovementsEnabled` when it runs, and keep the previous behavior if it is false. A change that does not check it also reaches the group that was meant to keep the previous behavior.

`MigrationUtils.importImprovementsEnabled` is true unless the profile is enrolled in an experiment or rollout that sets the feature's `enabled` variable to false.

Startup migrations, such as a Profile Refresh, are the exception, and are not part of the measurement. They run before Nimbus has loaded its enrollments, so `MigrationUtils.importImprovementsEnabled` is always true during one, and no exposure is recorded.

Nimbus exposure for the feature is recorded when an import starts, at most once per session. A change that the user can see before an import starts, such as in the wizard, should call `MigrationUtils.recordImportImprovementsExposure()`, without waiting for it.

This feature exists for measurement only. It is not a kill switch: a change that needs one should have its own pref, and check both.
