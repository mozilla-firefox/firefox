# Remote Settings API reference

Generated from the JSDoc in
{searchfox}`remote-settings.sys.mjs <services/settings/remote-settings.sys.mjs>`,
{searchfox}`RemoteSettingsClient.sys.mjs <services/settings/RemoteSettingsClient.sys.mjs>` and
{searchfox}`Attachments.sys.mjs <services/settings/Attachments.sys.mjs>`.
See {doc}`the usage guide <index>` for examples.

## RemoteSettings

```{js:autofunction} remote-settings.sys.RemoteSettings
```

```{js:autofunction} remote-settings.sys.RemoteSettings.enablePreviewMode
```

```{js:autofunction} remote-settings.sys.RemoteSettings.pollChanges
```

```{js:autofunction} remote-settings.sys.RemoteSettings.inspect
```

```{js:autofunction} remote-settings.sys.RemoteSettings.clearAll
```

```{js:autofunction} remote-settings.sys.jexlFilterCreator
```

## RemoteSettingsClient

```{js:autoclass} RemoteSettingsClient.sys.RemoteSettingsClient
:members: get, sync, maybeSync, getLastModified, db, attachments
```

### Events

```{js:autofunction} RemoteSettingsClient.sys.EventEmitter#on
```

```{js:autofunction} RemoteSettingsClient.sys.EventEmitter#off
```

## Attachments

The `attachments` attribute of a client is an `AttachmentDownloader`, which
stores the attachments in the client's local database. Its other methods are
inherited from `Downloader`.

```{js:autoclass} RemoteSettingsClient.sys.AttachmentDownloader
:members: deleteAll
```

```{js:autoclass} Attachments.sys.Downloader
:members: download, downloadAsBytes, get, cacheAll, isDownloaded, deleteDownloaded, prune
```
