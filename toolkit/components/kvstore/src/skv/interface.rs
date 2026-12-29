/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Component interface implementation.
//!
//! This module implements the `nsIKeyValue` XPCOM interfaces that are
//! exposed to C++ and chrome JS callers.

#![expect(
    clippy::unnecessary_wraps,
    reason = "xpcom_method! generates fallible signatures for infallible methods."
)]

use std::{
    collections::{BTreeMap, BTreeSet},
    fs, io,
    ops::Bound,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, Once, OnceLock, Weak},
};

use atomic_refcell::AtomicRefCell;
use crossbeam_utils::atomic::AtomicCell;
use firefox_on_glean::metrics::kvstore as glean;
use futures::channel::oneshot;
use nserror::{nsresult, NS_OK};
use nsstring::{nsACString, nsAString, nsCString, nsString};
use rkv::{
    backend::{
        RecoveryStrategy, SafeMode as RkvSafeMode, SafeModeEnvironment as RkvSafeModeEnvironment,
    },
    Rkv,
};
use storage_variant::{DataType, HashPropertyBag, NsIVariantExt, VariantType};
use thin_vec::ThinVec;
use xpcom::{
    getter_addrefs,
    interfaces::{
        nsIAsyncShutdownClient, nsIAsyncShutdownService, nsIEventTarget,
        nsIKeyValueDatabaseCallback, nsIKeyValueDatabaseImportOptions,
        nsIKeyValueEnumeratorCallback, nsIKeyValueImportSourceSpec, nsIKeyValueImporter,
        nsIKeyValuePair, nsIKeyValueVariantCallback, nsIKeyValueVoidCallback, nsIPropertyBag,
        nsISerialEventTarget, nsIVariant,
    },
    xpcom, xpcom_method, RefPtr,
};

use crate::{
    fs::WidePathBuf,
    skv::{
        abort::{AbortError, AbortSignal},
        coordinator::{Coordinator, CoordinatorClient, CoordinatorError},
        database::{Database, DatabaseError, GetOptions},
        importer::{
            CleanupPolicy, ConflictPolicy, ImporterError, NamedSourceDatabase, RkvImporter,
            SourceDatabases,
        },
        inflight,
        key::Key,
        store::{Store, StoreError, StorePath},
        value::{Value, ValueError},
    },
};

fn value_from_variant(variant: &nsIVariant) -> Result<Option<Value>, InterfaceError> {
    let raw_type = variant.get_data_type();
    let result = || -> Result<Option<Value>, nsresult> {
        Ok(Some(Value::from(match raw_type.try_into()? {
            DataType::Bool => serde_json::Value::from(bool::from_variant(variant)?),
            DataType::Int32 => serde_json::Value::from(i32::from_variant(variant)?),
            DataType::Int64 => serde_json::Value::from(i64::from_variant(variant)?),
            DataType::Double => serde_json::Value::from(f64::from_variant(variant)?),
            DataType::AString | DataType::WCharStr | DataType::WStringSizeIs => {
                serde_json::Value::from(nsString::from_variant(variant)?.to_string())
            }
            DataType::CString
            | DataType::CharStr
            | DataType::StringSizeIs
            | DataType::Utf8String => {
                serde_json::Value::from(nsCString::from_variant(variant)?.to_utf8().into_owned())
            }
            DataType::Void | DataType::EmptyArray | DataType::Empty => return Ok(None),
        })))
    }();
    result.map_err(|code| InterfaceError::FromVariant(raw_type, code))
}

fn value_to_variant(value: &Value) -> Result<RefPtr<nsIVariant>, ValueError> {
    Ok(match value.inner() {
        serde_json::Value::Null => ().into_variant(),
        serde_json::Value::Bool(v) => v.into_variant(),
        serde_json::Value::Number(n) if n.is_i64() => n
            .as_i64()
            .map(i64::into_variant)
            .ok_or(ValueError::ToVariant)?,
        serde_json::Value::Number(n) if n.is_f64() => n
            .as_f64()
            .map(f64::into_variant)
            .ok_or(ValueError::ToVariant)?,
        serde_json::Value::String(s) => nsCString::from(s).into_variant(),
        serde_json::Value::Number(_)
        | serde_json::Value::Array(_)
        | serde_json::Value::Object(_) => Err(ValueError::ToVariant)?,
    })
}

fn store_path_from_wide(path: &WidePathBuf) -> Result<StorePath, StoreError> {
    if *path == StorePath::IN_MEMORY_DATABASE_NAME {
        Ok(StorePath::for_in_memory())
    } else {
        let dir = path.canonicalize().map_err(StoreError::StorageDir)?;
        Ok(StorePath::for_storage_dir(dir))
    }
}

fn key_from_nscstring(s: &nsACString) -> Key {
    Key::from(&*s.to_utf8())
}

fn key_to_nscstring(key: Key) -> nsCString {
    nsCString::from(key.into_string())
}

const RKV_SAFE_MODE_FILENAME: &str = "data.safe.bin";
const RKV_CORRUPT_EXTENSION: &str = "bin.corrupt";

/// Parses a legacy rkv `data.safe.bin` in `dir`, and returns its environment,
/// or `None` if the file is missing or `strategy` removed it.
///
/// For a file that rkv cannot parse, `Error` rejects, `Rename` moves the file
/// to `data.safe.bin.corrupt`, and `Discard` deletes it. rkv's `Discard` leaves
/// the file on disk and ignores its contents, but skv would never overwrite it,
/// so it is deleted here.
fn apply_rkv_recovery_strategy(
    dir: &Path,
    strategy: RecoveryStrategy,
) -> Result<Option<Rkv<RkvSafeModeEnvironment>>, String> {
    let rkv_path = dir.join(RKV_SAFE_MODE_FILENAME);
    if !rkv_path.exists() {
        return Ok(None);
    }

    match Rkv::new::<RkvSafeMode>(dir) {
        Ok(env) => return Ok(Some(env)),
        Err(rkv::StoreError::FileInvalid) => {}
        Err(err) => {
            glean::rkv_migration.get("unreadable").add(1);
            return Err(err.to_string());
        }
    }

    let (label, result) = match strategy {
        RecoveryStrategy::Error => {
            glean::rkv_recovery.get("rejected").add(1);
            return Err("FileInvalid".to_string());
        }
        RecoveryStrategy::Rename => (
            "renamed",
            fs::rename(&rkv_path, rkv_path.with_extension(RKV_CORRUPT_EXTENSION)),
        ),
        RecoveryStrategy::Discard => ("discarded", fs::remove_file(&rkv_path)),
    };
    glean::rkv_recovery
        .get(if result.is_ok() { label } else { "failed" })
        .add(1);
    result.map(|()| None).map_err(|err| err.to_string())
}

/// Imports all databases of the legacy rkv environment `env` into `store`
/// once. Values already in `store` are kept. A marker in `store` prevents a
/// second import, so a legacy file that a failed delete leaves behind is only
/// deleted again. Returns whether this call imported.
fn import_rkv(env: &Rkv<RkvSafeModeEnvironment>, store: &Store) -> Result<bool, InterfaceError> {
    Ok(RkvImporter::new(
        env,
        store,
        SourceDatabases::All {
            conflict_policy: ConflictPolicy::Ignore,
            cleanup_policy: CleanupPolicy::Keep,
        },
    )?
    .import_once()?)
}

/// Deletes the legacy rkv file in `dir` once the data imported into `store`
/// is safe on disk. Returns whether the file was deleted.
fn delete_imported_rkv(dir: &Path, store: &Store) -> Result<bool, InterfaceError> {
    // A passive checkpoint doesn't wait for readers on an older snapshot.
    let (busy, log, checkpointed) = store
        .writer()?
        .read(|conn| {
            conn.query_row("PRAGMA wal_checkpoint(PASSIVE)", [], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    row.get::<_, i64>(2)?,
                ))
            })
        })
        .map_err(StoreError::from)?;
    if busy != 0 || log < 0 || checkpointed != log {
        // Keep the legacy file; the next open retries the checkpoint and delete.
        return Ok(false);
    }
    fs::remove_file(dir.join(RKV_SAFE_MODE_FILENAME))?;
    Ok(true)
}

/// Applies `strategy` to the legacy rkv file in `dir`, then migrates it into
/// the store at `path`.
///
/// Only recovery errors reject. A failed migration is logged and leaves the
/// rkv file in place, so the open succeeds and the next open retries it.
fn recover_and_migrate_rkv(
    dir: &Path,
    strategy: RecoveryStrategy,
    client: &CoordinatorClient,
    path: &StorePath,
) -> Result<(), InterfaceError> {
    let lock = rkv_dir_lock(dir);
    let _legacy_files = lock.lock().unwrap();
    let Some(env) =
        apply_rkv_recovery_strategy(dir, strategy).map_err(InterfaceError::RkvRecovery)?
    else {
        return Ok(());
    };
    let store = client.store_for_path(path.clone())?;
    let label = match import_rkv(&env, &store) {
        Err(err) => {
            // A failed import rolls back without setting the marker, so the retry
            // imports again. `ConflictPolicy::Ignore` keeps values written in the
            // meantime, but keys deleted or cleared in this session come back.
            log::error!("kvstore: rkv import failed: {err}");
            "import_failed"
        }
        Ok(imported) => match delete_imported_rkv(dir, &store) {
            Ok(false) => "checkpoint_incomplete",
            Ok(true) if imported => "imported",
            Ok(true) => "already_imported",
            Err(err) => {
                log::error!("kvstore: rkv cleanup failed: {err}");
                "cleanup_failed"
            }
        },
    };
    glean::rkv_migration.get(label).add(1);
    Ok(())
}

/// Locks for the legacy rkv files of each storage directory, which recovery,
/// migration and importer cleanup change outside SQLite transactions. Keyed by
/// canonical path; an entry is pruned once no caller holds its lock.
static RKV_DIR_LOCKS: Mutex<BTreeMap<PathBuf, Weak<Mutex<()>>>> = Mutex::new(BTreeMap::new());

/// Returns the lock for the legacy rkv files in the canonical directory `dir`.
fn rkv_dir_lock(dir: &Path) -> Arc<Mutex<()>> {
    let mut locks = RKV_DIR_LOCKS.lock().unwrap();
    locks.retain(|_, lock| lock.strong_count() > 0);
    if let Some(lock) = locks.get(dir).and_then(Weak::upgrade) {
        return lock;
    }
    let lock = Arc::new(Mutex::new(()));
    locks.insert(dir.to_path_buf(), Arc::downgrade(&lock));
    lock
}

fn dispatch<T, F>(
    name: &'static str,
    target: Option<&nsIEventTarget>,
    work: F,
) -> impl std::future::Future<Output = Result<T, InterfaceError>> + use<T, F>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, InterfaceError> + Send + 'static,
{
    let (sender, receiver) = oneshot::channel();
    let runnable = moz_task::RunnableBuilder::new(name, move || {
        debug_assert!(!moz_task::is_main_thread());
        let _ = sender.send(work());
    })
    .options(
        moz_task::DispatchOptions::default()
            .may_block(true)
            .fallible(true),
    );
    let dispatched = match target {
        Some(target) => runnable.dispatch(target),
        None => runnable.dispatch_background_task(),
    };
    async move {
        dispatched?;
        receiver
            .await
            .map_err(|_| InterfaceError::Nsresult(nserror::NS_ERROR_ABORT))?
    }
}

/// The coordinator client of a handle, released either by an explicit close or
/// when the handle is dropped.
struct OwnedClient {
    /// `None` once the client has been taken.
    client: Mutex<Option<CoordinatorClient<'static>>>,
    /// The client's abort signal, which stays available after the client is
    /// taken, so that pending responses can still observe the abort.
    signal: AbortSignal,
}

impl OwnedClient {
    fn new(client: CoordinatorClient<'static>) -> Self {
        let signal = client.signal();
        Self {
            client: Mutex::new(Some(client)),
            signal,
        }
    }

    /// Returns a copy of the client, or `NS_ERROR_ABORT` once it was taken.
    fn get(&self) -> Result<CoordinatorClient<'static>, InterfaceError> {
        self.client
            .lock()
            .unwrap()
            .clone()
            .ok_or(InterfaceError::Nsresult(nserror::NS_ERROR_ABORT))
    }

    fn signal(&self) -> AbortSignal {
        self.signal.clone()
    }

    /// Removes the client, so that later calls to `get` fail, and returns it
    /// on the first call only.
    fn take(&self) -> Option<CoordinatorClient<'static>> {
        self.client.lock().unwrap().take()
    }
}

/// Invalidates a client that was never taken on a background thread, unless
/// the coordinator has already aborted it. The cleanup counts as in-flight
/// work, so the shutdown close waits for it.
impl Drop for OwnedClient {
    fn drop(&mut self) {
        let Some(client) = self.client.get_mut().unwrap().take() else {
            return;
        };
        // After shutdown close, all signals are aborted; nothing to clean up.
        if self.signal.is_aborted() {
            return;
        }
        let guard = inflight::begin();
        let result = moz_task::RunnableBuilder::new("skv:OwnedClient:Drop", move || {
            let _guard = guard;
            client.invalidate();
        })
        .options(
            moz_task::DispatchOptions::default()
                .may_block(true)
                .fallible(true),
        )
        .dispatch_background_task();
        if let Err(err) = result {
            log::error!("kvstore: OwnedClient cleanup dispatch failed: {err}");
        }
    }
}

#[xpcom(implement(nsIKeyValueService), atomic)]
pub struct KeyValueService {
    client: CoordinatorClient<'static>,
}

impl KeyValueService {
    pub fn new() -> RefPtr<Self> {
        static ROOT: OnceLock<CoordinatorClient<'static>> = OnceLock::new();
        let client = ROOT
            .get_or_init(|| Coordinator::get_or_create().client_with_name("skv:KeyValueService"))
            .clone();
        Self::allocate(InitKeyValueService { client })
    }

    fn ensure_shutdown_blocker(&self) {
        static REGISTERED: Once = Once::new();
        REGISTERED.call_once(|| KeyValueServiceShutdownBlocker::register(self.client.clone()));
    }

    xpcom_method!(
        get_or_create => GetOrCreate(
            callback: *const nsIKeyValueDatabaseCallback,
            dir: *const nsAString,
            name: *const nsACString
        )
    );
    fn get_or_create(
        &self,
        callback: &nsIKeyValueDatabaseCallback,
        dir: &nsAString,
        name: &nsACString,
    ) -> Result<(), Infallible> {
        self.get_or_create_with_strategy(callback, dir, name, RecoveryStrategy::Error);
        Ok(())
    }

    xpcom_method!(
        get_or_create_with_options => GetOrCreateWithOptions(
            callback: *const nsIKeyValueDatabaseCallback,
            path: *const nsAString,
            name: *const nsACString,
            strategy: u8
        )
    );
    fn get_or_create_with_options(
        &self,
        callback: &nsIKeyValueDatabaseCallback,
        path: &nsAString,
        name: &nsACString,
        strategy: u8,
    ) -> Result<(), nsresult> {
        use xpcom::interfaces::nsIKeyValueService;
        let strategy = match strategy {
            nsIKeyValueService::ERROR => RecoveryStrategy::Error,
            nsIKeyValueService::DISCARD => RecoveryStrategy::Discard,
            nsIKeyValueService::RENAME => RecoveryStrategy::Rename,
            _ => return Err(nserror::NS_ERROR_INVALID_ARG),
        };
        self.get_or_create_with_strategy(callback, path, name, strategy);
        Ok(())
    }

    fn get_or_create_with_strategy(
        &self,
        callback: &nsIKeyValueDatabaseCallback,
        dir: &nsAString,
        name: &nsACString,
        strategy: RecoveryStrategy,
    ) {
        self.ensure_shutdown_blocker();
        let pending = inflight::begin_request();
        let client = self.client.clone();
        let dir = WidePathBuf::new(dir);
        let request = dispatch("skv:KeyValueService:GetOrCreate:Request", None, move || {
            let _pending = pending?;
            let path = store_path_from_wide(&dir)?;
            let database_client = client.child_with_name("skv:KeyValueDatabase")?;
            if let StorePath::OnDisk(file) = &path {
                let dir = file.parent().unwrap();
                // Opens without legacy data skip the lock; the file is checked again under it.
                if dir.join(RKV_SAFE_MODE_FILENAME).exists() {
                    if let Err(err) =
                        recover_and_migrate_rkv(dir, strategy, &database_client, &path)
                    {
                        database_client.invalidate();
                        return Err(err);
                    }
                }
            }
            Ok((database_client, path))
        });

        let name = nsCString::from(name);
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueService:GetOrCreate:Response", async move {
            match request.await.and_then(|(client, path)| {
                KeyValueDatabase::new(client, path, name.to_utf8().into())
            }) {
                Ok(db) => unsafe { callback.Resolve(db.coerce()) },
                Err::<_, InterfaceError>(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();
    }

    xpcom_method!(
        create_importer => CreateImporter(
            type_: *const nsACString,
            dir: *const nsAString
        ) -> *const nsIKeyValueImporter
    );
    fn create_importer(
        &self,
        type_: &nsACString,
        dir: &nsAString,
    ) -> Result<RefPtr<nsIKeyValueImporter>, nsresult> {
        self.ensure_shutdown_blocker();
        let _pending = inflight::begin_request().map_err(|_| nserror::NS_ERROR_ABORT)?;
        match &*type_.to_utf8() {
            RkvSafeModeKeyValueImporter::TYPE => {
                let client = self
                    .client
                    .child_with_name("skv:RkvSafeModeKeyValueImporter")
                    .map_err(|_| nserror::NS_ERROR_FAILURE)?;
                let importer = RkvSafeModeKeyValueImporter::new(client, WidePathBuf::new(dir));
                Ok(RefPtr::new(importer.coerce()))
            }
            _ => Err(nserror::NS_ERROR_INVALID_ARG),
        }
    }
}

#[xpcom(implement(nsIKeyValueDatabase), atomic)]
pub struct KeyValueDatabase {
    client: OwnedClient,
    path: StorePath,
    name: String,
    queue: RefPtr<nsISerialEventTarget>,
}

impl KeyValueDatabase {
    fn new(
        client: CoordinatorClient<'static>,
        path: StorePath,
        name: String,
    ) -> Result<RefPtr<Self>, InterfaceError> {
        let client = OwnedClient::new(client);
        let queue = moz_task::create_background_task_queue(c"KeyValueDatabase")?;
        Ok(Self::allocate(InitKeyValueDatabase {
            client,
            path,
            name,
            queue,
        }))
    }

    /// Runs `work` on this handle's serial queue, so that requests complete in
    /// the order they were made. The returned future keeps the handle alive
    /// until it completes.
    fn request<T, F>(
        &self,
        name: &'static str,
        work: F,
    ) -> impl std::future::Future<Output = Result<T, InterfaceError>> + use<T, F>
    where
        T: Send + 'static,
        F: FnOnce() -> Result<T, InterfaceError> + Send + 'static,
    {
        let owner = RefPtr::new(self);
        let pending = inflight::begin_request();
        let request = dispatch(name, Some(self.queue.coerce()), move || {
            let _pending = pending?;
            work()
        });
        async move {
            let _owner = owner;
            request.await
        }
    }

    fn store(&self) -> Result<Arc<Store>, InterfaceError> {
        Ok(self.client.get()?.store_for_path(self.path.clone())?)
    }

    xpcom_method!(
        is_empty => IsEmpty(
            callback: *const nsIKeyValueVariantCallback
        )
    );
    fn is_empty(&self, callback: &nsIKeyValueVariantCallback) -> Result<(), Infallible> {
        let store = self.store();
        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:IsEmpty:Request", move || {
            let store = store?;
            let db = Database::new(&store, &name);
            Ok(db.is_empty()?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:IsEmpty:Response", async move {
            match signal.aborting(request).await {
                Ok(b) => unsafe { callback.Resolve(b.into_variant().coerce()) },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("isEmpty: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        count => Count(
            callback: *const nsIKeyValueVariantCallback
        )
    );
    fn count(&self, callback: &nsIKeyValueVariantCallback) -> Result<(), Infallible> {
        let store = self.store();
        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Count:Request", move || {
            let store = store?;
            let db = Database::new(&store, &name);
            Ok(db.count()?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Count:Response", async move {
            match signal.aborting(request).await {
                Ok(n) => unsafe { callback.Resolve(n.into_variant().coerce()) },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("count: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        size => Size(
            callback: *const nsIKeyValueVariantCallback
        )
    );
    fn size(&self, callback: &nsIKeyValueVariantCallback) -> Result<(), Infallible> {
        let store = self.store();
        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Size:Request", move || {
            let store = store?;
            let db = Database::new(&store, &name);
            Ok(db.size()?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Size:Response", async move {
            match signal.aborting(request).await {
                Ok(n) => unsafe { callback.Resolve(n.into_variant().coerce()) },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("size: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        put => Put(
            callback: *const nsIKeyValueVoidCallback,
            key: *const nsACString,
            value: *const nsIVariant
        )
    );
    fn put(
        &self,
        callback: &nsIKeyValueVoidCallback,
        key: &nsACString,
        value: &nsIVariant,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let key = key_from_nscstring(key);
            let value = value_from_variant(value)?;
            Ok((store, key, value))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Put:Request", move || {
            let (store, key, value) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.put(&[(key, value)])?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Put:Response", async move {
            match signal.aborting(request).await {
                Ok(()) => unsafe { callback.Resolve() },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("put: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        write_many => WriteMany(
            callback: *const nsIKeyValueVoidCallback,
            pairs: *const ThinVec<Option<RefPtr<nsIKeyValuePair>>>
        )
    );
    fn write_many(
        &self,
        callback: &nsIKeyValueVoidCallback,
        pairs: &ThinVec<Option<RefPtr<nsIKeyValuePair>>>,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let pairs = pairs
                .into_iter()
                .flatten()
                .map(|pair| {
                    let mut key = nsCString::new();
                    unsafe { pair.GetKey(&raw mut *key) }.to_result()?;
                    let value = getter_addrefs(|p| unsafe { pair.GetValue(p) })?;
                    Ok((
                        key_from_nscstring(&key),
                        value_from_variant(value.coerce())?,
                    ))
                })
                .collect::<Result<Vec<_>, InterfaceError>>()?;
            Ok((store, pairs))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:WriteMany:Request", move || {
            let (store, pairs) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.put(pairs.as_slice())?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:WriteMany:Response", async move {
            match signal.aborting(request).await {
                Ok(()) => unsafe { callback.Resolve() },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("writeMany: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        get => Get(
            callback: *const nsIKeyValueVariantCallback,
            key: *const nsACString,
            default_value: *const nsIVariant
        )
    );
    fn get(
        &self,
        callback: &nsIKeyValueVariantCallback,
        key: &nsACString,
        default_value: &nsIVariant,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let key = key_from_nscstring(key);
            let default_value = value_from_variant(default_value)?;
            Ok((store, key, default_value))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Get:Request", move || {
            let (store, key, default_value) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.get(&key, &GetOptions::new())?.or(default_value))
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Get:Response", async move {
            let result = signal.aborting(request).await.and_then(|value| {
                Ok(match value {
                    Some(value) => value_to_variant(&value)?,
                    // A missing key with no usable default resolves to null, as with rkv.
                    None => ().into_variant(),
                })
            });
            match result {
                Ok(variant) => unsafe { callback.Resolve(variant.coerce()) },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("get: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        has => Has(callback: *const nsIKeyValueVariantCallback, key: *const nsACString)
    );
    fn has(
        &self,
        callback: &nsIKeyValueVariantCallback,
        key: &nsACString,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let key = key_from_nscstring(key);
            Ok((store, key))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Has:Request", move || {
            let (store, key) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.has(&key, &GetOptions::new())?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Has:Response", async move {
            match signal.aborting(request).await {
                Ok(b) => unsafe { callback.Resolve(b.into_variant().coerce()) },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("has: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        delete => Delete(callback: *const nsIKeyValueVoidCallback, key: *const nsACString)
    );
    fn delete(
        &self,
        callback: &nsIKeyValueVoidCallback,
        key: &nsACString,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let key = key_from_nscstring(key);
            Ok((store, key))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Delete:Request", move || {
            let (store, key) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.delete(&key)?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Delete:Response", async move {
            match signal.aborting(request).await {
                Ok(()) => unsafe { callback.Resolve() },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("delete: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        delete_range => DeleteRange(
            callback: *const nsIKeyValueVoidCallback,
            from_key: *const nsACString,
            to_key: *const nsACString
        )
    );
    fn delete_range(
        &self,
        callback: &nsIKeyValueVoidCallback,
        from_key: &nsACString,
        to_key: &nsACString,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let from_key = if from_key.is_empty() {
                Bound::Unbounded
            } else {
                Bound::Included(key_from_nscstring(from_key))
            };
            let to_key = if to_key.is_empty() {
                Bound::Unbounded
            } else {
                Bound::Excluded(key_from_nscstring(to_key))
            };
            Ok((store, from_key, to_key))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:DeleteRange:Request", move || {
            let (store, from_key, to_key) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.delete_range((from_key, to_key))?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:DeleteRange:Response", async move {
            match signal.aborting(request).await {
                Ok(()) => unsafe { callback.Resolve() },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("deleteRange: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        clear => Clear(callback: *const nsIKeyValueVoidCallback)
    );
    fn clear(&self, callback: &nsIKeyValueVoidCallback) -> Result<(), Infallible> {
        let store = self.store();
        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Clear:Request", move || {
            let store = store?;
            let db = Database::new(&store, &name);
            Ok(db.clear()?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Clear:Response", async move {
            match signal.aborting(request).await {
                Ok(()) => unsafe { callback.Resolve() },
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("clear: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        enumerate => Enumerate(
            callback: *const nsIKeyValueEnumeratorCallback,
            from_key: *const nsACString,
            to_key: *const nsACString
        )
    );
    fn enumerate(
        &self,
        callback: &nsIKeyValueEnumeratorCallback,
        from_key: &nsACString,
        to_key: &nsACString,
    ) -> Result<(), Infallible> {
        let inputs = || -> Result<_, InterfaceError> {
            let store = self.store()?;
            let from_key = if from_key.is_empty() {
                Bound::Unbounded
            } else {
                Bound::Included(key_from_nscstring(from_key))
            };
            let to_key = if to_key.is_empty() {
                Bound::Unbounded
            } else {
                Bound::Excluded(key_from_nscstring(to_key))
            };
            Ok((store, from_key, to_key))
        }();

        let name = self.name.clone();
        let request = self.request("skv:KeyValueDatabase:Enumerate:Request", move || {
            let (store, from_key, to_key) = inputs?;
            let db = Database::new(&store, &name);
            Ok(db.enumerate((from_key, to_key), GetOptions::new().concurrent(true))?)
        });

        let signal = self.client.signal();
        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Enumerate:Response", async move {
            match signal.aborting(request).await {
                Ok(pairs) => {
                    let enumerator = KeyValueEnumerator::new(pairs);
                    unsafe { callback.Resolve(enumerator.coerce()) }
                }
                Err(InterfaceError::Abort(_)) => unsafe {
                    callback.Reject(&raw const *nsCString::from("enumerate: aborted"))
                },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            }
        })
        .detach();

        Ok(())
    }

    xpcom_method!(
        close => Close(
            callback: *const nsIKeyValueVoidCallback
        )
    );
    fn close(&self, callback: &nsIKeyValueVoidCallback) -> Result<(), Infallible> {
        let client = self.client.take();
        let pending = inflight::begin();
        let request = dispatch(
            "skv:KeyValueDatabase:Close:Request",
            Some(self.queue.coerce()),
            move || {
                let _pending = pending;
                if let Some(client) = client {
                    client.invalidate();
                }
                Ok(())
            },
        );

        let callback = RefPtr::new(callback);
        moz_task::spawn_local("skv:KeyValueDatabase:Close:Response", async move {
            match request.await {
                Ok(()) => unsafe { callback.Resolve() },
                Err(err) => unsafe {
                    callback.Reject(&raw const *nsCString::from(err.to_string()))
                },
            };
        })
        .detach();

        Ok(())
    }
}

#[xpcom(implement(nsIKeyValueEnumerator), atomic)]
pub struct KeyValueEnumerator {
    iter: AtomicRefCell<std::vec::IntoIter<(Key, Value)>>,
}

impl KeyValueEnumerator {
    fn new(pairs: Vec<(Key, Value)>) -> RefPtr<Self> {
        Self::allocate(InitKeyValueEnumerator {
            iter: AtomicRefCell::new(pairs.into_iter()),
        })
    }

    xpcom_method!(has_more_elements => HasMoreElements() -> bool);
    fn has_more_elements(&self) -> Result<bool, Infallible> {
        Ok(!self.iter.borrow().as_slice().is_empty())
    }

    xpcom_method!(get_next => GetNext() -> *const nsIKeyValuePair);
    fn get_next(&self) -> Result<RefPtr<nsIKeyValuePair>, nsresult> {
        let mut iter = self.iter.borrow_mut();
        let (key, value) = iter.next().ok_or(nserror::NS_ERROR_FAILURE)?;
        let pair = KeyValuePair::new(key, value);
        Ok(RefPtr::new(pair.coerce()))
    }
}

#[xpcom(implement(nsIKeyValuePair), atomic)]
pub struct KeyValuePair {
    key: Key,
    value: Value,
}

impl KeyValuePair {
    fn new(key: Key, value: Value) -> RefPtr<Self> {
        Self::allocate(InitKeyValuePair { key, value })
    }

    xpcom_method!(get_key => GetKey() -> nsACString);
    fn get_key(&self) -> Result<nsCString, Infallible> {
        Ok(key_to_nscstring(self.key.clone()))
    }

    xpcom_method!(get_value => GetValue() -> *const nsIVariant);
    fn get_value(&self) -> Result<RefPtr<nsIVariant>, nsresult> {
        value_to_variant(&self.value).map_err(|_| nserror::NS_ERROR_FAILURE)
    }
}

#[xpcom(implement(nsIAsyncShutdownBlocker), nonatomic)]
pub struct KeyValueServiceShutdownBlocker {
    client: CoordinatorClient<'static>,
}

impl KeyValueServiceShutdownBlocker {
    fn new(client: CoordinatorClient<'static>) -> RefPtr<Self> {
        assert!(moz_task::is_main_thread());
        Self::allocate(InitKeyValueServiceShutdownBlocker { client })
    }

    /// Registers a blocker that closes all stores on shutdown. If it can't be
    /// registered, for example because those shutdown phases have already
    /// finished, stops accepting requests and closes all stores right away.
    fn register(client: CoordinatorClient<'static>) {
        assert!(moz_task::is_main_thread());
        if let Err(err) = Self::do_register(client.clone()) {
            log::error!("kvstore shutdown blocker registration failed: {err}");
            inflight::stop_accepting();
            moz_task::spawn_local("skv:Shutdown:RegistrationFailed", Self::close(client)).detach();
        }
    }

    fn do_register(client: CoordinatorClient<'static>) -> Result<(), InterfaceError> {
        let service = xpcom::components::AsyncShutdown::service::<nsIAsyncShutdownService>()?;
        // sendTelemetry covers Windows session end; xpcomWillShutdown covers xpcshell.
        // Both follow profileBeforeChange, where consumers finish writing.
        let barriers = [
            getter_addrefs(|p| unsafe { service.GetSendTelemetry(p) })?,
            getter_addrefs(|p| unsafe { service.GetXpcomWillShutdown(p) })?,
        ];
        let blocker = Self::new(client);
        for (index, barrier) in barriers.iter().enumerate() {
            let result = unsafe {
                barrier.AddBlocker(
                    blocker.coerce(),
                    &raw const *nsString::from(file!()),
                    line!() as i32,
                    &raw const *nsString::new(),
                )
            }
            .to_result();
            if let Err(err) = result {
                for registered in &barriers[..index] {
                    unsafe { registered.RemoveBlocker(blocker.coerce()) };
                }
                return Err(err.into());
            }
        }
        Ok(())
    }

    /// Waits for accepted requests to complete, then closes all stores.
    ///
    /// Handle closes and drops are still admitted while the stores close,
    /// because they must run during shutdown too, so the second wait lets them
    /// finish before the blocker is removed. The waits are unbounded: a stuck
    /// SQLite write blocks until AsyncShutdown's crash timeout fires.
    async fn close(client: CoordinatorClient<'static>) {
        inflight::wait_for_idle().await;
        inflight::set_phase(inflight::Phase::ClosingStores);
        let result = dispatch("skv:Shutdown:Close", None, move || {
            client.invalidate();
            Ok(())
        })
        .await;
        if let Err(err) = result {
            log::error!("kvstore: shutdown close dispatch failed: {err}");
        }
        inflight::wait_for_idle().await;
        inflight::set_phase(inflight::Phase::Done);
    }

    xpcom_method!(
        block_shutdown => BlockShutdown(
            barrier: *const nsIAsyncShutdownClient
        )
    );
    fn block_shutdown(&self, barrier: &nsIAsyncShutdownClient) -> Result<(), Infallible> {
        assert!(moz_task::is_main_thread());
        let first = inflight::stop_accepting();
        let client = self.client.clone();
        let barrier = RefPtr::new(barrier);
        let blocker = RefPtr::new(self);
        moz_task::spawn_local("skv:Shutdown:Response", async move {
            if first {
                Self::close(client).await;
            }
            unsafe { barrier.RemoveBlocker(blocker.coerce()) };
        })
        .detach();
        Ok(())
    }

    xpcom_method!(
        get_name => GetName() -> nsAString
    );
    fn get_name(&self) -> Result<nsString, Infallible> {
        Ok("KeyValueService: shutdown".into())
    }

    xpcom_method!(
        get_state => GetState() -> *const nsIPropertyBag
    );
    fn get_state(&self) -> Result<RefPtr<nsIPropertyBag>, Infallible> {
        let mut state = HashPropertyBag::new();
        state.set("phase", nsCString::from(inflight::phase().as_str()));
        state.set("pendingOperations", inflight::pending() as i64);
        Ok(RefPtr::new(state.bag().coerce()))
    }
}

#[xpcom(implement(nsIKeyValueImporter), atomic)]
pub struct RkvSafeModeKeyValueImporter {
    client: OwnedClient,
    specs: AtomicRefCell<Vec<RefPtr<KeyValueImportSourceSpec>>>,
}

impl RkvSafeModeKeyValueImporter {
    const TYPE: &'static str = "rkv-safe-mode";

    pub fn new(client: CoordinatorClient<'static>, dir: WidePathBuf) -> RefPtr<Self> {
        Self::allocate(InitRkvSafeModeKeyValueImporter {
            client: OwnedClient::new(client),
            // The first spec is always the destination storage directory.
            specs: vec![KeyValueImportSourceSpec::new(dir)].into(),
        })
    }

    xpcom_method!(get_type => GetType() -> nsACString);
    fn get_type(&self) -> Result<nsCString, Infallible> {
        Ok(Self::TYPE.into())
    }

    xpcom_method!(get_path => GetPath() -> nsAString);
    fn get_path(&self) -> Result<nsString, Infallible> {
        self.specs.borrow()[0].get_path()
    }

    xpcom_method!(add_path => AddPath(dir: *const nsAString) -> *const nsIKeyValueImportSourceSpec);
    fn add_path(&self, dir: &nsAString) -> Result<RefPtr<nsIKeyValueImportSourceSpec>, Infallible> {
        let spec = KeyValueImportSourceSpec::new(WidePathBuf::new(dir));
        self.specs.borrow_mut().push(spec.clone());
        Ok(RefPtr::new(spec.coerce()))
    }

    xpcom_method!(
        add_database => AddDatabase(
            name: *const nsACString
        ) -> *const nsIKeyValueDatabaseImportOptions
    );
    fn add_database(
        &self,
        name: &nsACString,
    ) -> Result<RefPtr<nsIKeyValueDatabaseImportOptions>, nsresult> {
        self.specs.borrow()[0].add_database(name)
    }

    xpcom_method!(add_all_databases => AddAllDatabases() -> *const nsIKeyValueDatabaseImportOptions);
    fn add_all_databases(&self) -> Result<RefPtr<nsIKeyValueDatabaseImportOptions>, nsresult> {
        self.specs.borrow()[0].add_all_databases()
    }

    xpcom_method!(
        import => Import(
            callback: *const nsIKeyValueVoidCallback
        )
    );
    fn import(&self, callback: &nsIKeyValueVoidCallback) -> Result<(), Infallible> {
        let pending = inflight::begin_request();
        let client = self.client.get();
        let specs = self.specs.borrow().clone();
        let request = dispatch(
            "skv:RkvSafeModeKeyValueImporter:Import:Request",
            None,
            move || {
                let _pending = pending?;
                let path = store_path_from_wide(&specs[0].dir)?;
                let store = client?.store_for_path(path)?;
                let mut sources = Vec::with_capacity(specs.len());
                for spec in specs {
                    if let Some(dbs) = spec.to_source_databases() {
                        sources.push((spec.dir.canonicalize()?, dbs));
                    }
                }
                // Sorted, so that importers sharing directories lock them in the same order.
                let dirs: BTreeSet<&Path> = sources.iter().map(|(dir, _)| dir.as_path()).collect();
                let locks: Vec<_> = dirs.into_iter().map(rkv_dir_lock).collect();
                let _legacy_files: Vec<_> = locks.iter().map(|lock| lock.lock().unwrap()).collect();
                // An Rkv environment is unique to a storage directory;
                // if we're importing from multiple directories, we need to
                // open an environment for each directory.
                let rkvs = {
                    let mut manager = rkv::Manager::<RkvSafeModeEnvironment>::singleton()
                        .write()
                        .unwrap();
                    let mut rkvs = Vec::with_capacity(sources.len());
                    for (dir, dbs) in sources {
                        let builder = Rkv::environment_builder::<RkvSafeMode>();
                        let rkv = manager.get_or_create_from_builder(
                            dir.as_path(),
                            builder,
                            Rkv::from_builder::<RkvSafeMode>,
                        )?;
                        rkvs.push((rkv, dbs));
                    }
                    rkvs
                };

                // Import all databases from each directory, in order.
                for (rkv, dbs) in rkvs {
                    let env = rkv.read().unwrap();
                    let importer = RkvImporter::new(&*env, &store, dbs)?;
                    importer.import()?;
                    importer.cleanup();
                }
                Ok(())
            },
        );

        let signal = self.client.signal();
        let owner = RefPtr::new(self);
        let callback = RefPtr::new(callback);
        moz_task::spawn_local(
            "skv:RkvSafeModeKeyValueImporter:Import:Response",
            async move {
                let _owner = owner;
                match signal.aborting(request).await {
                    Ok(()) => unsafe { callback.Resolve() },
                    Err(InterfaceError::Abort(_)) => unsafe {
                        callback.Reject(&raw const *nsCString::from("import: aborted"))
                    },
                    Err(err) => unsafe {
                        callback.Reject(&raw const *nsCString::from(err.to_string()))
                    },
                }
            },
        )
        .detach();

        Ok(())
    }
}

#[derive(Clone)]
enum KeyValueImportSource {
    Databases(Vec<(String, RefPtr<KeyValueDatabaseImportOptions>)>),
    AllDatabases(RefPtr<KeyValueDatabaseImportOptions>),
}

#[xpcom(implement(nsIKeyValueImportSourceSpec), atomic)]
pub struct KeyValueImportSourceSpec {
    dir: WidePathBuf,
    source: AtomicRefCell<Option<KeyValueImportSource>>,
}

impl KeyValueImportSourceSpec {
    fn new(dir: WidePathBuf) -> RefPtr<Self> {
        Self::allocate(InitKeyValueImportSourceSpec {
            dir,
            source: AtomicRefCell::default(),
        })
    }

    fn to_source_databases(&self) -> Option<SourceDatabases> {
        self.source.borrow().as_ref().map(|source| match source {
            KeyValueImportSource::Databases(dbs) => SourceDatabases::Named(
                dbs.iter()
                    .map(|(name, options)| NamedSourceDatabase {
                        name: name.clone().into(),
                        conflict_policy: options.conflict_policy.load(),
                        cleanup_policy: options.cleanup_policy.load(),
                    })
                    .collect(),
            ),
            KeyValueImportSource::AllDatabases(options) => SourceDatabases::All {
                conflict_policy: options.conflict_policy.load(),
                cleanup_policy: options.cleanup_policy.load(),
            },
        })
    }

    xpcom_method!(get_path => GetPath() -> nsAString);
    fn get_path(&self) -> Result<nsString, Infallible> {
        Ok(self.dir.as_wide().into())
    }

    xpcom_method!(
        add_database => AddDatabase(
            dir: *const nsACString
        ) -> *const nsIKeyValueDatabaseImportOptions
    );
    fn add_database(
        &self,
        name: &nsACString,
    ) -> Result<RefPtr<nsIKeyValueDatabaseImportOptions>, nsresult> {
        let mut guard = self.source.borrow_mut();
        let source = guard.get_or_insert_with(|| KeyValueImportSource::Databases(Vec::new()));
        let options = match source {
            KeyValueImportSource::Databases(dbs) => {
                let options = KeyValueDatabaseImportOptions::new();
                dbs.push((name.to_utf8().into_owned(), options.clone()));
                options
            }
            KeyValueImportSource::AllDatabases(_) => {
                return Err(nserror::NS_ERROR_ALREADY_INITIALIZED)
            }
        };
        Ok(RefPtr::new(options.coerce()))
    }

    xpcom_method!(add_all_databases => AddAllDatabases() -> *const nsIKeyValueDatabaseImportOptions);
    fn add_all_databases(&self) -> Result<RefPtr<nsIKeyValueDatabaseImportOptions>, nsresult> {
        let mut guard = self.source.borrow_mut();
        if guard.is_some() {
            return Err(nserror::NS_ERROR_ALREADY_INITIALIZED);
        }
        let options = KeyValueDatabaseImportOptions::new();
        *guard = Some(KeyValueImportSource::AllDatabases(options.clone()));
        Ok(RefPtr::new(options.coerce()))
    }
}

#[xpcom(implement(nsIKeyValueDatabaseImportOptions), atomic)]
pub struct KeyValueDatabaseImportOptions {
    conflict_policy: AtomicCell<ConflictPolicy>,
    cleanup_policy: AtomicCell<CleanupPolicy>,
}

impl KeyValueDatabaseImportOptions {
    fn new() -> RefPtr<Self> {
        Self::allocate(InitKeyValueDatabaseImportOptions {
            conflict_policy: AtomicCell::new(ConflictPolicy::Error),
            cleanup_policy: AtomicCell::new(CleanupPolicy::Keep),
        })
    }

    xpcom_method!(
        set_conflict_policy => SetConflictPolicy(
            policy: u8
        ) -> *const nsIKeyValueDatabaseImportOptions
    );
    fn set_conflict_policy(
        &self,
        policy: u8,
    ) -> Result<RefPtr<nsIKeyValueDatabaseImportOptions>, nsresult> {
        let policy = ConflictPolicy::try_from(policy).map_err(|_| nserror::NS_ERROR_INVALID_ARG)?;
        self.conflict_policy.store(policy);
        Ok(RefPtr::new(self.coerce()))
    }

    xpcom_method!(
        set_cleanup_policy => SetCleanupPolicy(
            policy: u8
        ) -> *const nsIKeyValueDatabaseImportOptions
    );
    fn set_cleanup_policy(
        &self,
        policy: u8,
    ) -> Result<RefPtr<nsIKeyValueDatabaseImportOptions>, nsresult> {
        let policy = CleanupPolicy::try_from(policy).map_err(|_| nserror::NS_ERROR_INVALID_ARG)?;
        self.cleanup_policy.store(policy);
        Ok(RefPtr::new(self.coerce()))
    }
}

/// The error type for interface methods that never return an error.
///
/// This is equivalent to [`std::convert::Infallible`], but implements
/// `Into<nsresult>`, which we can't implement on [`std::convert::Infallible`]
/// because of the orphan rule.
enum Infallible {}

impl From<Infallible> for nsresult {
    fn from(_: Infallible) -> Self {
        nserror::NS_ERROR_FAILURE
    }
}

#[derive(Debug, thiserror::Error)]
pub enum InterfaceError {
    #[error("coordinator: {0}")]
    Coordinator(#[from] CoordinatorError),
    #[error(transparent)]
    Abort(#[from] AbortError),
    #[error("database: {0}")]
    Database(#[from] DatabaseError),
    #[error("store: {0}")]
    Store(#[from] StoreError),
    #[error("value: {0}")]
    Value(#[from] ValueError),
    #[error("from variant of type {0}: {1}")]
    FromVariant(u16, nsresult),
    #[error("rkv store: {0}")]
    RkvStore(#[from] rkv::StoreError),
    #[error("importer: {0}")]
    Importer(#[from] ImporterError),
    #[error("I/O: {0}")]
    Io(#[from] io::Error),
    #[error("error code: {0}")]
    Nsresult(#[from] nsresult),
    #[error("{0}")]
    RkvRecovery(String),
}

#[cfg(feature = "gtest")]
pub mod gtest_only;
