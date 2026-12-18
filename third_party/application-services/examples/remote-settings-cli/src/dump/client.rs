/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

use crate::error::*;
use crate::packaged::{PackagedAttachments, PackagedEntry};
use indicatif::{MultiProgress, ProgressBar, ProgressStyle};
use remote_settings::RemoteSettingsServer;
use serde::de::Error;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::{path::PathBuf, sync::Arc};
use url::Url;
use viaduct::{Request, Response};
use walkdir::WalkDir;

const DUMPS_DIR: &str = "dumps";
const CLIENT_SOURCE: &str = "src/client.rs";

pub struct CollectionDownloader {
    multi_progress: Arc<MultiProgress>,
    output_dir: PathBuf,
    url: Url,
}

pub struct CollectionUpdate {
    collection_key: String,
    attachments_updated: usize,
    attachments_removed: usize,
    list_changed: bool,
}

impl CollectionUpdate {
    fn attachments_changed(&self) -> bool {
        self.attachments_updated > 0 || self.attachments_removed > 0 || self.list_changed
    }
}

#[derive(Deserialize, Serialize)]
pub struct CollectionData {
    data: Vec<Value>,
    timestamp: u64,
}

pub struct UpdateResult {
    updated: Vec<CollectionUpdate>,
    up_to_date: Vec<String>,
    not_found: Vec<String>,
}

#[derive(Debug, Deserialize, Serialize)]
pub struct AttachmentMetadata {
    pub location: String,
    pub hash: String,
    pub size: u64,
}

#[derive(Debug, Deserialize)]
struct ServerInfo {
    capabilities: Capabilities,
}

#[derive(Debug, Deserialize)]
struct Capabilities {
    attachments: AttachmentsCapability,
}

#[derive(Debug, Deserialize)]
struct AttachmentsCapability {
    base_url: String,
}

// fn sort_search_config_collection() {

// }

impl CollectionDownloader {
    pub fn new(root_path: PathBuf) -> Self {
        let url = RemoteSettingsServer::Prod
            .get_url()
            .expect("Cannot set RemoteSettingsServer url");

        let output_dir = if root_path.ends_with("components/remote_settings") {
            root_path
        } else {
            root_path.join("components").join("remote_settings")
        };

        Self {
            multi_progress: Arc::new(MultiProgress::new()),
            output_dir,
            url,
        }
    }

    pub fn run(&self, dry_run: bool) -> Result<()> {
        let result = self.download_all(dry_run)?;

        if dry_run {
            println!("\nDry run summary:");
            println!("- Would update {} collections", result.updated.len());
            println!(
                "- {} collections already up to date",
                result.up_to_date.len()
            );
            println!(
                "- {} collections not found on remote",
                result.not_found.len()
            );
            return Ok(());
        }

        println!("\nExecution summary:");
        if !result.updated.is_empty() {
            println!("Updated collections:");
            for update in &result.updated {
                println!("  - {}", update.collection_key);
                if update.attachments_updated > 0 || update.attachments_removed > 0 {
                    println!(
                        "    {} attachments updated, {} attachment files removed",
                        update.attachments_updated, update.attachments_removed
                    );
                }
            }
        }

        if !result.up_to_date.is_empty() {
            println!("Collections already up to date:");
            for collection in &result.up_to_date {
                println!("  - {}", collection);
            }
        }

        if !result.not_found.is_empty() {
            println!("Collections not found on remote:");
            for collection in &result.not_found {
                println!("  - {}", collection);
            }
        }

        Ok(())
    }

    fn scan_local_dumps(&self) -> Result<HashMap<String, (String, u64)>> {
        let mut collections = HashMap::new();
        let dumps_dir = self.output_dir.join(DUMPS_DIR);

        for entry in WalkDir::new(dumps_dir).min_depth(2).max_depth(2) {
            let entry = entry?;
            if entry.file_type().is_file()
                && entry.path().extension().is_some_and(|ext| ext == "json")
            {
                // Get bucket name from parent directory
                let bucket = entry
                    .path()
                    .parent()
                    .and_then(|p| p.file_name())
                    .and_then(|n| n.to_str())
                    .ok_or_else(|| RemoteSettingsError::Path("Invalid bucket path".into()))?;

                // Get collection name from filename
                let collection_name = entry
                    .path()
                    .file_stem()
                    .and_then(|n| n.to_str())
                    .ok_or_else(|| RemoteSettingsError::Path("Invalid collection name".into()))?;

                // Read and parse the file to get timestamp
                let content = std::fs::read_to_string(entry.path())?;
                let data: serde_json::Value = serde_json::from_str(&content)?;
                let timestamp = data["timestamp"].as_u64().ok_or_else(|| {
                    RemoteSettingsError::Json(serde_json::Error::custom("No timestamp found"))
                })?;

                collections.insert(
                    format!("{}/{}", bucket, collection_name),
                    (bucket.to_string(), timestamp),
                );
            }
        }
        Ok(collections)
    }

    fn fetch_timestamps(&self) -> Result<HashMap<String, u64>> {
        let monitor_url = format!(
            "{}/buckets/monitor/collections/changes/changeset?_expected=0",
            self.url
        );
        let monitor_response: Value = self.get(&monitor_url)?.json()?;

        Ok(monitor_response["changes"]
            .as_array()
            .ok_or_else(|| {
                RemoteSettingsError::Json(serde_json::Error::custom(
                    "No changes array in monitor response",
                ))
            })?
            .iter()
            .filter_map(|record| {
                let bucket = record["bucket"].as_str()?;
                let collection_name = record["collection"].as_str()?;
                Some((
                    format!("{}/{}", bucket, collection_name),
                    record["last_modified"].as_u64()?,
                ))
            })
            .collect())
    }

    fn fetch_collection(
        &self,
        collection_name: String,
        last_modified: u64,
        pb: Arc<ProgressBar>,
    ) -> Result<(String, CollectionData)> {
        let parts: Vec<&str> = collection_name.split('/').collect();
        if parts.len() != 2 {
            return Err(RemoteSettingsError::Json(serde_json::Error::custom(
                "Invalid collection name format",
            ))
            .into());
        }
        let (bucket, name) = (parts[0], parts[1]);

        let url = format!(
            "{}/buckets/{}/collections/{}/changeset?_expected={}",
            self.url, bucket, name, last_modified
        );

        pb.set_message(format!("Downloading {}", name));

        let response = self.get(&url)?;
        let changeset: Value = response.json()?;

        let timestamp = changeset["timestamp"].as_u64().ok_or_else(|| {
            RemoteSettingsError::Json(serde_json::Error::custom("No timestamp in changeset"))
        })?;

        pb.finish_with_message(format!("Downloaded {}", name));

        Ok((
            collection_name,
            CollectionData {
                data: changeset["changes"]
                    .as_array()
                    .unwrap_or(&Vec::new())
                    .to_vec(),
                timestamp,
            },
        ))
    }

    fn get_attachments_base_url(&self) -> Result<String> {
        let server_info: ServerInfo = self.get(self.url.as_str())?.json()?;
        Ok(server_info.capabilities.attachments.base_url)
    }

    fn download_attachment(
        &self,
        base_url: &str,
        record_id: &str,
        attachment: &AttachmentMetadata,
        pb: &ProgressBar,
    ) -> Result<Vec<u8>> {
        let url = format!("{}{}", base_url, attachment.location);
        pb.set_message(format!("Downloading attachment for record {}", record_id));

        let response = self.get(&url)?;
        let data = response.body;

        // Verify size
        if data.len() as u64 != attachment.size {
            return Err(RemoteSettingsError::Attachment(format!(
                "Size mismatch for attachment {}: expected {}, got {}",
                record_id,
                attachment.size,
                data.len()
            ))
            .into());
        }

        // Verify hash
        let mut hasher = Sha256::new();
        hasher.update(&data);
        let hash = format!("{:x}", hasher.finalize());
        if hash != attachment.hash {
            return Err(RemoteSettingsError::Attachment(format!(
                "Hash mismatch for attachment {}: expected {}, got {}",
                record_id, attachment.hash, hash
            ))
            .into());
        }

        pb.set_message(format!("Verified attachment for record {}", record_id));
        Ok(data)
    }

    fn get_attachment_paths(
        &self,
        bucket: &str,
        collection: &str,
        record_id: &str,
    ) -> (PathBuf, PathBuf) {
        let base_path = self
            .output_dir
            .join(DUMPS_DIR)
            .join(bucket)
            .join("attachments")
            .join(collection);

        (
            base_path.join(record_id),
            base_path.join(format!("{}.meta.json", record_id)),
        )
    }

    fn is_attachment_up_to_date(
        &self,
        bucket: &str,
        collection: &str,
        record_id: &str,
        remote_attachment: &AttachmentMetadata,
    ) -> Result<bool> {
        let (bin_path, meta_path) = self.get_attachment_paths(bucket, collection, record_id);

        // If either file doesn't exist, attachment needs update
        if !bin_path.exists() || !meta_path.exists() {
            log::debug!(
                "Attachment files missing for {}/{}/{}",
                bucket,
                collection,
                record_id
            );
            return Ok(false);
        }

        // Read and parse metadata file
        let meta_content = std::fs::read_to_string(&meta_path)?;
        let local_attachment: AttachmentMetadata = serde_json::from_str(&meta_content)?;

        // Compare metadata
        if local_attachment.hash != remote_attachment.hash
            || local_attachment.size != remote_attachment.size
        {
            log::debug!(
                "Attachment metadata mismatch for {}/{}/{}: local hash={}, size={}, remote hash={}, size={}",
                bucket, collection, record_id,
                local_attachment.hash, local_attachment.size,
                remote_attachment.hash, remote_attachment.size
            );
            return Ok(false);
        }

        Ok(true)
    }

    fn download_attachments_bundle(
        &self,
        bucket: &str,
        collection: &str,
        pb: &ProgressBar,
    ) -> Result<()> {
        let base_url = self.get_attachments_base_url()?;
        let url = format!("{}bundles/{}--{}.zip", base_url, bucket, collection);

        pb.set_message(format!(
            "Downloading attachments bundle for {}/{}",
            bucket, collection
        ));

        // Try to download the bundle
        match self.get(&url) {
            Ok(response) => {
                if response.status == 200 {
                    let bytes = response.body;
                    let bundle_path = self
                        .output_dir
                        .join(DUMPS_DIR)
                        .join(bucket)
                        .join("attachments")
                        .join(collection)
                        .with_extension("zip");

                    std::fs::create_dir_all(bundle_path.parent().unwrap())?;
                    std::fs::write(&bundle_path, bytes)?;

                    // Extract bundle
                    let file = std::fs::File::open(&bundle_path)?;
                    let mut archive = zip::ZipArchive::new(file)?;

                    let extract_path = bundle_path.parent().unwrap();
                    archive.extract(extract_path)?;

                    // Clean up zip file
                    std::fs::remove_file(bundle_path)?;

                    pb.finish_with_message(format!(
                        "Downloaded and extracted attachments bundle for {}/{}",
                        bucket, collection
                    ));
                    return Ok(());
                }
            }
            Err(e) => {
                log::debug!("Failed to download or extract attachments bundle: {}", e);
            }
        }

        Ok(())
    }

    /// Syncs the collection's attachments according to its entry in
    /// `packaged_attachments!`, then writes the collection dump if
    /// `write_dump` is set.
    ///
    /// The steps are ordered so that remote_settings still builds if any of
    /// them fail, and so that the next run retries: new attachments are
    /// downloaded before they are added to the list in client.rs, files are
    /// only deleted once they are no longer listed, and the dump (with its
    /// timestamp) is written last.
    ///
    /// Collections without an entry have their attachments directory removed.
    ///
    /// `add_attachments` are record ids to add to a listed (not `all`) entry.
    fn process_collection_update(
        &self,
        collection: String,
        data: &mut CollectionData,
        packaged: &mut PackagedAttachments,
        dry_run: bool,
        write_dump: bool,
        add_attachments: &[String],
    ) -> Result<CollectionUpdate> {
        let parts: Vec<&str> = collection.split('/').collect();

        if parts.len() != 2 {
            return Err(RemoteSettingsError::Path("Invalid collection path".into()).into());
        }

        let (bucket, name) = (parts[0], parts[1]);
        let mut update = CollectionUpdate {
            collection_key: collection.clone(),
            attachments_updated: 0,
            attachments_removed: 0,
            list_changed: false,
        };

        // Work out which attachments to package before writing anything, as
        // this fails if a listed attachment no longer exists.
        let plan = packaged
            .get(&collection)
            .map(|entry| -> Result<_> {
                let mut target = entry.clone();
                for id in add_attachments {
                    if entry.all {
                        return Err(RemoteSettingsError::Attachment(format!(
                            "{} packages every attachment (`all`), so --attachment isn't needed",
                            collection
                        ))
                        .into());
                    }
                    let exists = data.data.iter().any(|r| {
                        r["id"].as_str() == Some(id.as_str())
                            && r.get("attachment").is_some_and(|a| !a.is_null())
                    });
                    if !exists {
                        return Err(RemoteSettingsError::Attachment(format!(
                            "{} has no record {} with an attachment",
                            collection, id
                        ))
                        .into());
                    }
                    if !target.filenames.contains(id) {
                        target.filenames.push(id.clone());
                    }
                }
                let wanted = packaged_attachments_for(&target, &data.data, packaged.path())?;
                let wanted_ids: Vec<String> = wanted.iter().map(|(id, _)| id.clone()).collect();
                let list_changed = entry.filenames != wanted_ids;
                Ok((wanted, wanted_ids, list_changed, entry.all))
            })
            .transpose()?;

        match plan {
            None => {
                // Nothing is packaged, so nothing should be in the attachments directory.
                let stale = self.stale_attachment_files(bucket, name, &[])?;
                update.attachments_removed = stale.len();
                if dry_run {
                    if !stale.is_empty() {
                        println!(
                            "Collection {}: would remove its attachments directory ({} files)",
                            collection,
                            stale.len()
                        );
                    }
                } else {
                    let dir = self.get_attachments_dir(bucket, name);
                    if dir.exists() {
                        std::fs::remove_dir_all(dir)?;
                    }
                }
            }
            Some((wanted, wanted_ids, list_changed, all)) => {
                let mut outdated = Vec::new();
                for (record_id, attachment) in wanted {
                    if !self.is_attachment_up_to_date(bucket, name, &record_id, &attachment)? {
                        outdated.push((record_id, attachment));
                    }
                }
                update.attachments_updated = outdated.len();
                update.list_changed = list_changed;

                if dry_run {
                    let stale = self.stale_attachment_files(bucket, name, &wanted_ids)?;
                    update.attachments_removed = stale.len();
                    if update.attachments_changed() {
                        println!(
                            "Collection {}: would download {} attachments and remove {} files{}",
                            collection,
                            outdated.len(),
                            stale.len(),
                            if list_changed {
                                ", and update packaged_attachments!"
                            } else {
                                ""
                            }
                        );
                    }
                } else {
                    if !outdated.is_empty() {
                        let pb = Arc::new(self.multi_progress.add(ProgressBar::new(100)));
                        pb.set_style(
                            ProgressStyle::default_bar()
                                .template("[{elapsed_precise}] {bar:40.cyan/blue} {msg}")
                                .unwrap(),
                        );

                        self.process_attachments(bucket, name, outdated, all, &pb)?;
                    }

                    if list_changed {
                        packaged.set_filenames(&collection, wanted_ids.clone());
                        packaged.save()?;
                        println!("Updated packaged_attachments! for {}", collection);
                    }

                    // Remove anything that is no longer packaged, including any extra
                    // files extracted from the attachments bundle.
                    let stale = self.stale_attachment_files(bucket, name, &wanted_ids)?;
                    for path in &stale {
                        std::fs::remove_file(path)?;
                    }
                    update.attachments_removed = stale.len();
                }
            }
        }

        if write_dump && !dry_run {
            // Write collection data
            let dumps_path = self.get_dump_path(bucket, name);

            std::fs::create_dir_all(dumps_path.parent().unwrap())?;
            // We sort both the keys and the records in search-config-v2/3 to make it
            // easier to read and to experiment with making changes via the dump file.
            if name == "search-config-v2" || name == "search-config-v3" {
                data.data.sort_by(|a, b| {
                    if a["recordType"] == b["recordType"] {
                        a["identifier"].as_str().cmp(&b["identifier"].as_str())
                    } else {
                        a["recordType"].as_str().cmp(&b["recordType"].as_str())
                    }
                });
            } else {
                data.data.sort_by_key(|r| r["id"].to_string());
            }
            std::fs::write(&dumps_path, serde_json::to_string_pretty(&data)?)?;

            // Write timestamp file for fast timestamp checking without JSON parsing
            let timestamp_path = dumps_path.with_extension("timestamp");
            std::fs::write(&timestamp_path, data.timestamp.to_string())?;
        }

        Ok(update)
    }

    fn get_dump_path(&self, bucket: &str, collection: &str) -> PathBuf {
        self.output_dir
            .join(DUMPS_DIR)
            .join(bucket)
            .join(format!("{}.json", collection))
    }

    fn get_attachments_dir(&self, bucket: &str, collection: &str) -> PathBuf {
        self.output_dir
            .join(DUMPS_DIR)
            .join(bucket)
            .join("attachments")
            .join(collection)
    }

    /// Returns the files in the collection's attachments directory that are
    /// not for one of `wanted_ids`.
    fn stale_attachment_files(
        &self,
        bucket: &str,
        collection: &str,
        wanted_ids: &[String],
    ) -> Result<Vec<PathBuf>> {
        let dir = self.get_attachments_dir(bucket, collection);
        if !dir.is_dir() {
            return Ok(Vec::new());
        }
        let wanted: HashSet<&str> = wanted_ids.iter().map(String::as_str).collect();
        let mut stale = Vec::new();
        for entry in std::fs::read_dir(&dir)? {
            let path = entry?.path();
            if !path.is_file() {
                continue;
            }
            let Some(filename) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let id = filename.strip_suffix(".meta.json").unwrap_or(filename);
            if !wanted.contains(id) {
                stale.push(path);
            }
        }
        stale.sort();
        Ok(stale)
    }

    pub fn download_all(&self, dry_run: bool) -> Result<UpdateResult> {
        std::fs::create_dir_all(self.output_dir.join(DUMPS_DIR))?;

        let local_collections = self.scan_local_dumps()?;
        if local_collections.is_empty() {
            println!(
                "No local collections found in {:?}",
                self.output_dir.join(DUMPS_DIR)
            );
            return Ok(UpdateResult {
                updated: vec![],
                up_to_date: vec![],
                not_found: vec![],
            });
        }

        let remote_timestamps = self.fetch_timestamps()?;
        let mut packaged = PackagedAttachments::load(&self.output_dir.join(CLIENT_SOURCE))?;
        let mut updates_needed = Vec::new();
        let mut up_to_date = Vec::new();
        let mut not_found = Vec::new();

        // First pass: check what needs updating
        for (collection_key, (_, local_timestamp)) in local_collections {
            let remote_timestamp = match remote_timestamps.get(&collection_key) {
                Some(&timestamp) => timestamp,
                None => {
                    println!("Warning: Collection {} not found on remote", collection_key);
                    not_found.push(collection_key);
                    continue;
                }
            };

            if local_timestamp >= remote_timestamp {
                println!("Collection {} is up to date", collection_key);
                up_to_date.push(collection_key);
                continue;
            }

            println!("Collection {} needs update", collection_key);
            updates_needed.push((collection_key, remote_timestamp));
        }

        let mut updated = Vec::new();

        // Collections that are up to date may still need their attachments
        // synced, e.g. if packaged_attachments! was edited, or a previous run
        // failed. Use the local dump for these.
        let mut still_up_to_date = Vec::new();
        for collection_key in up_to_date {
            let Some((bucket, name)) = collection_key.split_once('/') else {
                continue;
            };
            if packaged.get(&collection_key).is_none()
                && !self.get_attachments_dir(bucket, name).exists()
            {
                still_up_to_date.push(collection_key);
                continue;
            }
            let content = std::fs::read_to_string(self.get_dump_path(bucket, name))?;
            let mut data: CollectionData = serde_json::from_str(&content)?;
            let update = self.process_collection_update(
                collection_key.clone(),
                &mut data,
                &mut packaged,
                dry_run,
                false,
                &[],
            )?;
            if update.attachments_changed() {
                updated.push(update);
            } else {
                still_up_to_date.push(collection_key);
            }
        }
        let up_to_date = still_up_to_date;

        for (collection_key, remote_timestamp) in updates_needed {
            let pb = Arc::new(self.multi_progress.add(ProgressBar::new(100)));
            pb.set_style(
                ProgressStyle::default_bar()
                    .template("[{elapsed_precise}] {bar:40.cyan/blue} {msg}")
                    .unwrap(),
            );

            let pb_clone = Arc::clone(&pb);
            let (collection, mut data) =
                self.fetch_collection(collection_key, remote_timestamp, pb_clone)?;
            let update = self.process_collection_update(
                collection,
                &mut data,
                &mut packaged,
                dry_run,
                true,
                &[],
            )?;
            updated.push(update);
        }

        Ok(UpdateResult {
            updated,
            up_to_date,
            not_found,
        })
    }

    /// Downloads a single collection. `add_attachments` are record ids to
    /// download and add to the collection's listed entry in
    /// `packaged_attachments!`.
    pub fn download_single(
        &self,
        bucket: &str,
        collection_name: &str,
        add_attachments: &[String],
    ) -> Result<()> {
        std::fs::create_dir_all(self.output_dir.join(DUMPS_DIR))?;

        let collection_key = format!("{}/{}", bucket, collection_name);
        let mut packaged = PackagedAttachments::load(&self.output_dir.join(CLIENT_SOURCE))?;
        if !add_attachments.is_empty() && packaged.get(&collection_key).is_none() {
            return Err(RemoteSettingsError::Attachment(format!(
                "To package attachments for {}, first add `(\"{}\", \"{}\") => [],` to \
                 packaged_attachments! in {}",
                collection_key,
                bucket,
                collection_name,
                packaged.path().display()
            ))
            .into());
        }
        let pb = Arc::new(self.multi_progress.add(ProgressBar::new(100)));
        pb.set_style(
            ProgressStyle::default_bar()
                .template("[{elapsed_precise}] {bar:40.cyan/blue} {msg}")
                .unwrap(),
        );

        let (collection, mut data) = self.fetch_collection(collection_key.clone(), 0, pb)?;
        let update = self.process_collection_update(
            collection,
            &mut data,
            &mut packaged,
            false,
            true,
            add_attachments,
        )?;

        println!(
            "Successfully downloaded collection to {:?}/dumps/{}/{}.json",
            self.output_dir, bucket, collection_name
        );

        if update.attachments_updated > 0 {
            println!("Updated {} attachments", update.attachments_updated);
        }
        if update.attachments_removed > 0 {
            println!("Removed {} attachment files", update.attachments_removed);
        }

        Ok(())
    }

    fn process_attachments(
        &self,
        bucket: &str,
        collection: &str,
        mut outdated_attachments: Vec<(String, AttachmentMetadata)>,
        use_bundle: bool,
        pb: &Arc<ProgressBar>,
    ) -> Result<()> {
        let base_url = self.get_attachments_base_url()?;

        // Try the bundle first. It contains every attachment in the collection,
        // so it's only worth it when we package them all.
        if use_bundle
            && self
                .download_attachments_bundle(bucket, collection, pb)
                .is_ok()
        {
            // Bundle downloaded successfully, verify all attachments now
            let mut still_outdated = Vec::new();
            for (record_id, attachment) in outdated_attachments {
                if !self.is_attachment_up_to_date(bucket, collection, &record_id, &attachment)? {
                    still_outdated.push((record_id, attachment));
                }
            }
            outdated_attachments = still_outdated;
        }

        // Download remaining outdated attachments individually
        for (record_id, attachment) in outdated_attachments {
            let (bin_path, meta_path) = self.get_attachment_paths(bucket, collection, &record_id);
            std::fs::create_dir_all(bin_path.parent().unwrap())?;

            let data = self.download_attachment(&base_url, &record_id, &attachment, pb)?;

            std::fs::write(&bin_path, data)?;
            std::fs::write(&meta_path, serde_json::to_string_pretty(&attachment)?)?;
        }

        pb.finish_with_message(format!("Updated attachments for {}/{}", bucket, collection));

        Ok(())
    }

    fn get(&self, url: &str) -> Result<Response> {
        let url = Url::parse(url)?;
        Ok(Request::get(url).send()?.require_success()?)
    }
}

/// Returns the (record id, attachment) pairs that should be packaged for a
/// collection, given its `packaged_attachments!` entry and its records.
///
/// For `all` entries this is every attachment, sorted by id. Otherwise it is
/// the listed attachments, and it is an error if any of them no longer exist.
fn packaged_attachments_for(
    entry: &PackagedEntry,
    records: &[Value],
    source: &std::path::Path,
) -> Result<Vec<(String, AttachmentMetadata)>> {
    let mut attachments = HashMap::new();
    for record in records {
        if let Some(attachment) = record.get("attachment") {
            let record_id = record["id"].as_str().ok_or_else(|| {
                RemoteSettingsError::Json(serde_json::Error::custom("No record id"))
            })?;
            let attachment: AttachmentMetadata = serde_json::from_value(attachment.clone())?;
            attachments.insert(record_id.to_string(), attachment);
        }
    }

    if entry.all {
        let mut wanted: Vec<_> = attachments.into_iter().collect();
        wanted.sort_by(|a, b| a.0.cmp(&b.0));
        return Ok(wanted);
    }

    entry
        .filenames
        .iter()
        .map(|id| {
            attachments
                .remove(id)
                .map(|attachment| (id.clone(), attachment))
                .ok_or_else(|| {
                    RemoteSettingsError::Attachment(format!(
                        "{} lists attachment {} for {}, but the collection no longer has it. \
                         Update packaged_attachments! to package a different attachment.",
                        source.display(),
                        id,
                        entry.key()
                    ))
                    .into()
                })
        })
        .collect()
}
