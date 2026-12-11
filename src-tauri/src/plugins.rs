use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};

use crate::habits::{self, WatchState};

const OMARCHY_FALLBACK: &str = "/usr/share/omarchy/bin/omarchy";
const ALLOWED_HOSTS: [&str; 4] = [
    "api.github.com",
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
];
const MAX_TEXT_BYTES: usize = 1 << 20;
const MAX_ARCHIVE_BYTES: usize = 64 << 20;
const MAX_BINARY_BYTES: u64 = 128 << 20;

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "kebab-case")]
enum Availability {
    Available,
    #[serde(other)]
    NotYet,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Entry {
    id: String,
    pub(crate) name: String,
    availability: Availability,
    repo: String,
    binary_name: Option<String>,
    config_subdir: Option<String>,
    #[serde(default)]
    init_args: Vec<String>,
    #[serde(default)]
    pub(crate) allowed_subcommands: Vec<String>,
    omarchy_plugin_url: Option<String>,
    omarchy_plugin_id: Option<String>,
    #[serde(default)]
    assets: HashMap<String, String>,
}

impl Entry {
    pub(crate) fn installable(&self) -> Result<&str, String> {
        if self.availability != Availability::Available {
            return Err(format!("{} is not available to install yet.", self.name));
        }
        match self.binary_name.as_deref() {
            Some(binary) if is_plain_name(binary) => Ok(binary),
            Some(binary) => Err(format!("{} names an unsafe binary: {binary}", self.name)),
            None => Err(format!("{} has no binary to install.", self.name)),
        }
    }

    pub(crate) fn init_args(&self, vault: &str) -> Vec<String> {
        self.init_args
            .iter()
            .map(|arg| arg.replace("{vault}", vault))
            .collect()
    }

    fn omarchy(&self) -> Option<(&str, &str)> {
        let url = self.omarchy_plugin_url.as_deref()?;
        let id = self.omarchy_plugin_id.as_deref()?;
        if !is_plain_name(id) {
            return None;
        }
        Some((url, id))
    }

    fn config_env_var(&self) -> String {
        format!("{}_CONFIG", self.id.to_ascii_uppercase().replace('-', "_"))
    }
}

/// Accepts a single path segment so registry values joined onto a directory cannot escape it.
fn is_plain_name(name: &str) -> bool {
    name != "."
        && name != ".."
        && !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.".contains(&b))
}

#[derive(Deserialize)]
struct Registry {
    plugins: Vec<Entry>,
}

pub(crate) fn entry(plugin_id: &str) -> Result<&'static Entry, String> {
    static REGISTRY: OnceLock<Registry> = OnceLock::new();
    REGISTRY
        .get_or_init(|| {
            serde_json::from_str(include_str!("../../static/plugins.json"))
                .expect("static/plugins.json is valid")
        })
        .plugins
        .iter()
        .find(|p| p.id == plugin_id)
        .ok_or_else(|| format!("Unknown app or plugin: {plugin_id}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginStatus {
    id: String,
    installed: bool,
    binary_path: Option<String>,
    version: Option<String>,
    configured_vault: Option<String>,
    omarchy_available: bool,
    omarchy_plugin_installed: bool,
    platform: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInstallResult {
    status: PluginStatus,
    needs_vault_confirm: bool,
    existing_vault: Option<String>,
}

fn platform() -> &'static str {
    match std::env::consts::OS {
        os @ ("linux" | "macos" | "windows") => os,
        _ => "other",
    }
}

fn exe_name(base: &str) -> String {
    format!("{base}{}", std::env::consts::EXE_SUFFIX)
}

fn find_on_path(file_name: &str) -> Option<PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH")?)
        .map(|dir| dir.join(file_name))
        .find(|p| p.is_file())
}

/// Where Lull installs a binary: `~/.local/bin` on Linux, which the Omarchy plugin also searches,
/// and the app's local data folder elsewhere.
fn managed_binary(app: &AppHandle, binary_name: &str) -> Result<PathBuf, String> {
    let dir = if cfg!(target_os = "linux") {
        app.path()
            .home_dir()
            .map(|home| home.join(".local").join("bin"))
    } else {
        app.path().app_local_data_dir().map(|data| data.join("bin"))
    };
    let dir = dir.map_err(|e| format!("Could not find the install folder: {e}"))?;
    Ok(dir.join(exe_name(binary_name)))
}

pub(crate) fn installed_binary(app: &AppHandle, entry: &Entry) -> Option<PathBuf> {
    let binary_name = entry.installable().ok()?;
    managed_binary(app, binary_name)
        .ok()
        .filter(|p| p.is_file())
        .or_else(|| find_on_path(&exe_name(binary_name)))
}

fn binary_version(bin: &Path) -> Option<String> {
    let out = habits::command(bin).arg("--version").output().ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout)
        .split_whitespace()
        .nth(1)
        .map(str::to_owned)
}

fn config_path(app: &AppHandle, entry: &Entry) -> Option<PathBuf> {
    let subdir = entry
        .config_subdir
        .as_deref()
        .filter(|s| is_plain_name(s))?;
    if let Some(path) = std::env::var_os(entry.config_env_var()).filter(|v| !v.is_empty()) {
        return Some(PathBuf::from(path));
    }
    let config_dir = app.path().config_dir().ok()?;
    Some(config_dir.join(subdir).join("config.toml"))
}

fn configured_vault(app: &AppHandle, entry: &Entry) -> Option<PathBuf> {
    let raw = fs::read_to_string(config_path(app, entry)?).ok()?;
    parse_configured_vault(&raw, app.path().home_dir().ok().as_deref())
}

fn parse_configured_vault(raw: &str, home: Option<&Path>) -> Option<PathBuf> {
    let table: toml::Table = toml::from_str(raw).ok()?;
    let vault = table.get("vault")?.as_str()?.trim();
    let tilde_rest = vault
        .strip_prefix("~/")
        .or_else(|| vault.strip_prefix("~\\"));
    match (tilde_rest, home) {
        _ if vault.is_empty() => None,
        (Some(rest), Some(home)) => Some(home.join(rest)),
        (None, Some(home)) if vault == "~" => Some(home.to_path_buf()),
        _ => Some(PathBuf::from(vault)),
    }
}

fn vault_conflict(configured: Option<&Path>, requested: &Path) -> Option<PathBuf> {
    let configured = configured?;
    let same = configured == requested
        || matches!(
            (fs::canonicalize(configured), fs::canonicalize(requested)),
            (Ok(a), Ok(b)) if a == b
        );
    (!same).then(|| configured.to_path_buf())
}

fn omarchy_binary() -> Option<PathBuf> {
    find_on_path("omarchy")
        .or_else(|| Some(PathBuf::from(OMARCHY_FALLBACK)).filter(|p| p.is_file()))
}

fn omarchy_plugin_installed(app: &AppHandle, entry: &Entry) -> bool {
    let (Some((_, plugin_id)), Ok(home)) = (entry.omarchy(), app.path().home_dir()) else {
        return false;
    };
    let dir = home.join(".config/omarchy/plugins").join(plugin_id);
    dir.symlink_metadata().is_ok()
}

/// Run `omarchy` with `args`. Its subcommands call `omarchy-*` helpers by name, so their folder
/// goes on `PATH` in case the app was started with a bare one.
fn run_omarchy(bin: &Path, args: &[String]) -> Result<(), String> {
    let mut cmd = Command::new(bin);
    cmd.args(args).stdin(std::process::Stdio::null());
    if let Some(dir) = fs::canonicalize(bin)
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf))
    {
        let path = std::env::var_os("PATH").unwrap_or_default();
        if let Ok(joined) =
            std::env::join_paths(std::iter::once(dir).chain(std::env::split_paths(&path)))
        {
            cmd.env("PATH", joined);
        }
    }
    let out = cmd
        .output()
        .map_err(|e| format!("Could not run omarchy: {e}"))?;
    if out.status.success() {
        return Ok(());
    }
    let stderr = String::from_utf8_lossy(&out.stderr);
    let last_line = stderr.lines().rev().map(str::trim).find(|l| !l.is_empty());
    Err(last_line.unwrap_or("omarchy failed").to_owned())
}

fn status(app: &AppHandle, entry: &Entry) -> PluginStatus {
    let binary = installed_binary(app, entry);
    PluginStatus {
        id: entry.id.clone(),
        installed: binary.is_some(),
        version: binary.as_deref().and_then(binary_version),
        binary_path: binary.map(|p| p.display().to_string()),
        configured_vault: configured_vault(app, entry).map(|p| p.display().to_string()),
        omarchy_available: omarchy_binary().is_some(),
        omarchy_plugin_installed: omarchy_plugin_installed(app, entry),
        platform: platform(),
    }
}

#[tauri::command(async)]
pub fn plugin_status(app: AppHandle, plugin_id: String) -> Result<PluginStatus, String> {
    Ok(status(&app, entry(&plugin_id)?))
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum Step {
    Download,
    Verify,
    Place,
    Init,
    Omarchy,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
enum StepStatus {
    Running,
    Done,
    Skipped,
    Error,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallProgress<'a> {
    plugin_id: &'a str,
    step: Step,
    status: StepStatus,
    detail: String,
}

struct Progress<'a> {
    app: &'a AppHandle,
    plugin_id: &'a str,
}

impl Progress<'_> {
    fn emit(&self, step: Step, status: StepStatus, detail: impl Into<String>) {
        let event = InstallProgress {
            plugin_id: self.plugin_id,
            step,
            status,
            detail: detail.into(),
        };
        if let Err(e) = self.app.emit("plugin-install-progress", event) {
            log::warn!("Could not report install progress: {e}");
        }
    }

    fn finish<T>(
        &self,
        step: Step,
        result: Result<T, String>,
        done: impl FnOnce(&T) -> String,
    ) -> Result<T, String> {
        match &result {
            Ok(value) => self.emit(step, StepStatus::Done, done(value)),
            Err(e) => self.emit(step, StepStatus::Error, e.clone()),
        }
        result
    }
}

struct InstallLock;

static INSTALLING: AtomicBool = AtomicBool::new(false);

impl InstallLock {
    fn acquire() -> Result<Self, String> {
        INSTALLING
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| InstallLock)
            .map_err(|_| "Another install is still running.".to_owned())
    }
}

impl Drop for InstallLock {
    fn drop(&mut self) {
        INSTALLING.store(false, Ordering::Release);
    }
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| format!("Background task failed: {e}"))?
}

#[tauri::command]
pub async fn plugin_install(
    app: AppHandle,
    plugin_id: String,
    vault_path: String,
    overwrite_vault: bool,
    enable_omarchy: bool,
) -> Result<PluginInstallResult, String> {
    let entry = entry(&plugin_id)?;
    let binary_name = entry.installable()?;
    let _lock = InstallLock::acquire()?;

    if !overwrite_vault {
        let configured = configured_vault(&app, entry);
        if let Some(existing) = vault_conflict(configured.as_deref(), Path::new(&vault_path)) {
            return Ok(PluginInstallResult {
                status: status(&app, entry),
                needs_vault_confirm: true,
                existing_vault: Some(existing.display().to_string()),
            });
        }
    }

    let progress = Progress {
        app: &app,
        plugin_id: &entry.id,
    };

    progress.emit(
        Step::Download,
        StepStatus::Running,
        format!("Fetching the latest {}", entry.repo),
    );
    let download = download_release(entry).await;
    let download = progress.finish(Step::Download, download, |d| d.asset_name.clone())?;

    progress.emit(Step::Verify, StepStatus::Running, "Checking SHA256SUMS");
    let verified = verify_sha256(&download.sums, &download.asset_name, &download.archive);
    progress.finish(Step::Verify, verified, |()| "Checksum matches".into())?;

    let target = managed_binary(&app, binary_name)?;
    progress.emit(
        Step::Place,
        StepStatus::Running,
        target.display().to_string(),
    );
    // A running watcher keeps the old binary busy, and Windows will not replace a running exe.
    app.state::<WatchState>().stop_for(&entry.id);
    let placed = archive_kind(&download.asset_name)
        .and_then(|kind| extract_binary(&download.archive, kind, &exe_name(binary_name)))
        .and_then(|binary| place_binary(&binary, &target));
    progress.finish(Step::Place, placed, |()| target.display().to_string())?;

    let init_args = entry.init_args(&vault_path);
    if init_args.is_empty() {
        progress.emit(Step::Init, StepStatus::Skipped, "Nothing to set up");
    } else {
        progress.emit(Step::Init, StepStatus::Running, vault_path.clone());
        let bin = target.clone();
        let init = blocking(move || habits::run(&bin, &init_args)).await;
        progress.finish(Step::Init, init, |_| vault_path.clone())?;
    }

    match (entry.omarchy(), omarchy_binary().filter(|_| enable_omarchy)) {
        (None, _) => progress.emit(Step::Omarchy, StepStatus::Skipped, "No bar widget"),
        (Some(_), None) if enable_omarchy => progress.emit(
            Step::Omarchy,
            StepStatus::Skipped,
            "Omarchy is not installed",
        ),
        (Some(_), None) => progress.emit(Step::Omarchy, StepStatus::Skipped, "Not requested"),
        (Some((url, plugin_id)), Some(omarchy)) => {
            progress.emit(Step::Omarchy, StepStatus::Running, "Adding the bar widget");
            let args: Vec<String> = if omarchy_plugin_installed(&app, entry) {
                vec!["plugin".into(), "enable".into(), plugin_id.into()]
            } else {
                // Without a terminal `omarchy plugin add` refuses to go on unless told `--yes`;
                // the user's install click is that confirmation.
                vec![
                    "plugin".into(),
                    "add".into(),
                    url.into(),
                    "--enable".into(),
                    "--yes".into(),
                ]
            };
            let name = &entry.name;
            let added = blocking(move || run_omarchy(&omarchy, &args))
                .await
                .map_err(|e| {
                    format!(
                        "{name} is installed, but the Omarchy bar widget could not be added: {e}"
                    )
                });
            progress.finish(Step::Omarchy, added, |()| plugin_id.to_owned())?;
        }
    }

    Ok(PluginInstallResult {
        status: status(&app, entry),
        needs_vault_confirm: false,
        existing_vault: None,
    })
}

#[tauri::command(async)]
pub fn plugin_uninstall(
    app: AppHandle,
    plugin_id: String,
    remove_omarchy: bool,
) -> Result<PluginStatus, String> {
    let entry = entry(&plugin_id)?;
    let binary_name = entry.installable()?;
    let _lock = InstallLock::acquire()?;
    app.state::<WatchState>().stop_for(&entry.id);

    let binary = managed_binary(&app, binary_name)?;
    match fs::remove_file(&binary) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
            return Err(format!("Could not remove {}: {e}", binary.display()));
        }
        _ => {}
    }

    if remove_omarchy && omarchy_plugin_installed(&app, entry) {
        if let (Some((_, plugin_id)), Some(omarchy)) = (entry.omarchy(), omarchy_binary()) {
            let args = ["plugin", "remove", plugin_id, "--yes"].map(String::from);
            if let Err(e) = run_omarchy(&omarchy, &args) {
                log::warn!("Could not remove the Omarchy plugin: {e}");
            }
        }
    }

    Ok(status(&app, entry))
}

struct Download {
    asset_name: String,
    archive: Vec<u8>,
    sums: String,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    name: String,
    browser_download_url: String,
}

fn release_api_url(repo: &str) -> Result<String, String> {
    match repo.split_once('/') {
        Some((owner, name)) if is_plain_name(owner) && is_plain_name(name) => Ok(format!(
            "https://api.github.com/repos/{owner}/{name}/releases/latest"
        )),
        _ => Err(format!("Not a GitHub repository: {repo}")),
    }
}

async fn download_release(entry: &Entry) -> Result<Download, String> {
    let key = format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH);
    let template = entry
        .assets
        .get(&key)
        .ok_or_else(|| format!("{} has no build for {key}", entry.name))?;

    let api = release_api_url(&entry.repo)?;
    let client = http_client()?;
    let release: Release = serde_json::from_slice(&get(&client, &api, MAX_TEXT_BYTES).await?)
        .map_err(|e| format!("Unexpected release data from GitHub: {e}"))?;

    let asset_name = template.replace("{version}", release.tag_name.trim_start_matches('v'));
    let url_of = |name: &str| {
        release
            .assets
            .iter()
            .find(|a| a.name == name)
            .map(|a| a.browser_download_url.as_str())
            .ok_or_else(|| format!("Release {} has no {name}", release.tag_name))
    };
    let sums = get(&client, url_of("SHA256SUMS")?, MAX_TEXT_BYTES).await?;
    let sums = String::from_utf8(sums).map_err(|_| "SHA256SUMS is not text".to_owned())?;
    let archive = get(&client, url_of(&asset_name)?, MAX_ARCHIVE_BYTES).await?;
    Ok(Download {
        asset_name,
        archive,
        sums,
    })
}

fn http_client() -> Result<reqwest::Client, String> {
    let redirects = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 10 {
            attempt.error("too many redirects")
        } else if is_allowed_url(attempt.url()) {
            attempt.follow()
        } else {
            let refused = format!("refusing to follow a redirect to {}", attempt.url());
            attempt.error(refused)
        }
    });
    reqwest::Client::builder()
        .user_agent(concat!("lull-pm/", env!("CARGO_PKG_VERSION")))
        .https_only(true)
        .redirect(redirects)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| format!("Could not start the downloader: {e}"))
}

fn is_allowed_url(url: &reqwest::Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
        && url
            .host_str()
            .is_some_and(|host| ALLOWED_HOSTS.contains(&host))
}

fn allowed_url(raw: &str) -> Result<reqwest::Url, String> {
    reqwest::Url::parse(raw)
        .ok()
        .filter(is_allowed_url)
        .ok_or_else(|| format!("Refusing to download {raw}: only GitHub is allowed"))
}

fn http_error(e: reqwest::Error) -> String {
    let mut message = format!("Download failed: {e}");
    let mut source = std::error::Error::source(&e);
    while let Some(cause) = source {
        message.push_str(&format!(": {cause}"));
        source = cause.source();
    }
    message
}

async fn get(client: &reqwest::Client, url: &str, limit: usize) -> Result<Vec<u8>, String> {
    let url = allowed_url(url)?;
    let mut response = client
        .get(url.clone())
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(http_error)?;
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(http_error)? {
        if body.len() + chunk.len() > limit {
            return Err(format!("{url} is larger than expected"));
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

fn expected_sha256<'a>(sums: &'a str, asset_name: &str) -> Result<&'a str, String> {
    sums.lines()
        .find_map(|line| {
            let (digest, name) = line.trim().split_once(char::is_whitespace)?;
            // `*name` is sha256sum's binary-mode marker.
            let name = name.trim_start();
            let name = name.strip_prefix('*').unwrap_or(name);
            (name == asset_name).then_some(digest)
        })
        .filter(|digest| digest.len() == 64 && digest.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or_else(|| format!("SHA256SUMS has no checksum for {asset_name}"))
}

fn sha256_hex(data: &[u8]) -> String {
    Sha256::digest(data)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn verify_sha256(sums: &str, asset_name: &str, data: &[u8]) -> Result<(), String> {
    let expected = expected_sha256(sums, asset_name)?;
    let actual = sha256_hex(data);
    if actual.eq_ignore_ascii_case(expected) {
        Ok(())
    } else {
        Err(format!(
            "Checksum mismatch for {asset_name}: expected {expected}, got {actual}"
        ))
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum ArchiveKind {
    TarGz,
    Zip,
}

fn archive_kind(asset_name: &str) -> Result<ArchiveKind, String> {
    if asset_name.ends_with(".tar.gz") {
        Ok(ArchiveKind::TarGz)
    } else if asset_name.ends_with(".zip") {
        Ok(ArchiveKind::Zip)
    } else {
        Err(format!("Unknown archive type: {asset_name}"))
    }
}

fn bad_archive(e: impl std::fmt::Display) -> String {
    format!("Could not read the archive: {e}")
}

fn is_wanted_entry(path: &Path, file_name: &str) -> Result<bool, String> {
    let mut parts = Vec::new();
    for component in path.components() {
        match component {
            Component::Normal(part) => parts.push(part),
            Component::CurDir => {}
            _ => {
                return Err(format!(
                    "The archive contains an unsafe path: {}",
                    path.display()
                ))
            }
        }
    }
    Ok(parts.len() <= 2 && parts.last().is_some_and(|last| *last == file_name))
}

fn read_capped(entry: impl Read) -> Result<Vec<u8>, String> {
    let mut binary = Vec::new();
    entry
        .take(MAX_BINARY_BYTES + 1)
        .read_to_end(&mut binary)
        .map_err(bad_archive)?;
    if binary.len() as u64 > MAX_BINARY_BYTES {
        return Err("The binary in the archive is implausibly large".into());
    }
    Ok(binary)
}

fn extract_binary(archive: &[u8], kind: ArchiveKind, file_name: &str) -> Result<Vec<u8>, String> {
    match kind {
        ArchiveKind::TarGz => {
            let mut tar = tar::Archive::new(flate2::read::GzDecoder::new(archive));
            for entry in tar.entries().map_err(bad_archive)? {
                let entry = entry.map_err(bad_archive)?;
                let path = entry.path().map_err(bad_archive)?.into_owned();
                if is_wanted_entry(&path, file_name)? && entry.header().entry_type().is_file() {
                    return read_capped(entry);
                }
            }
        }
        ArchiveKind::Zip => {
            let mut zip = zip::ZipArchive::new(Cursor::new(archive)).map_err(bad_archive)?;
            for index in 0..zip.len() {
                let entry = zip.by_index(index).map_err(bad_archive)?;
                let name = entry.name().map_err(bad_archive)?.into_owned();
                if entry.enclosed_name().is_none() {
                    return Err(format!("The archive contains an unsafe path: {name}"));
                }
                if is_wanted_entry(Path::new(&name), file_name)? && entry.is_file() {
                    return read_capped(entry);
                }
            }
        }
    }
    Err(format!("The archive has no {file_name}"))
}

fn place_binary(binary: &[u8], target: &Path) -> Result<(), String> {
    let failed = |e: std::io::Error| format!("Could not install {}: {e}", target.display());
    let (Some(dir), Some(name)) = (target.parent(), target.file_name()) else {
        return Err(format!("Not a file path: {}", target.display()));
    };
    fs::create_dir_all(dir).map_err(failed)?;
    let partial = dir.join(format!(".{}.partial", name.to_string_lossy()));
    let written = (|| -> std::io::Result<()> {
        let mut file = fs::File::create(&partial)?;
        file.write_all(binary)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            file.set_permissions(fs::Permissions::from_mode(0o755))?;
        }
        file.sync_all()?;
        drop(file);
        fs::rename(&partial, target)
    })();
    if written.is_err() {
        let _ = fs::remove_file(&partial);
    }
    written.map_err(failed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::habits::tests::real_habits;
    use flate2::write::GzEncoder;

    const ABC_SHA256: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    fn tar_gz(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut builder =
            tar::Builder::new(GzEncoder::new(Vec::new(), flate2::Compression::default()));
        for (path, data) in entries {
            let mut header = tar::Header::new_gnu();
            header.set_size(data.len() as u64);
            header.set_mode(0o755);
            header.set_entry_type(tar::EntryType::Regular);
            // Written straight into the header: `set_path` would refuse the hostile paths these
            // tests need.
            header.as_old_mut().name[..path.len()].copy_from_slice(path.as_bytes());
            header.set_cksum();
            builder.append(&header, *data).unwrap();
        }
        builder.into_inner().unwrap().finish().unwrap()
    }

    fn zip(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut writer = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        for (path, data) in entries {
            writer.start_file(*path, options).unwrap();
            writer.write_all(data).unwrap();
        }
        writer.finish().unwrap().into_inner()
    }

    fn entry_from(json: serde_json::Value) -> Entry {
        serde_json::from_value(json).unwrap()
    }

    #[test]
    fn the_registry_names_lull_habits_release_assets_for_every_desktop_platform() {
        let plugin = entry("lull-habits").unwrap();
        assert_eq!(plugin.repo, "lull-software/lull-habits");
        assert_eq!(
            plugin.omarchy(),
            Some((
                "https://github.com/lull-software/lull-habits.git",
                "software.lull.habits"
            ))
        );
        for (key, expected) in [
            (
                "linux-x86_64",
                "habits-1.2.3-x86_64-unknown-linux-musl.tar.gz",
            ),
            ("macos-aarch64", "habits-1.2.3-aarch64-apple-darwin.tar.gz"),
            ("macos-x86_64", "habits-1.2.3-x86_64-apple-darwin.tar.gz"),
            ("windows-x86_64", "habits-1.2.3-x86_64-pc-windows-msvc.zip"),
        ] {
            assert_eq!(plugin.assets[key].replace("{version}", "1.2.3"), expected);
        }
    }

    #[test]
    fn only_lull_habits_can_be_installed() {
        assert_eq!(entry("lull-habits").unwrap().installable(), Ok("habits"));
        for (id, name) in [
            ("lull-focus", "Lull Focus"),
            ("lull-assistant", "Lull Assistant"),
            ("lull-node-setup", "Lull Node & PC setup"),
        ] {
            assert_eq!(
                entry(id).unwrap().installable(),
                Err(format!("{name} is not available to install yet."))
            );
        }
        for id in ["software.lull.habits", "../lull-habits", "Lull-Habits", ""] {
            assert_eq!(
                entry(id).err(),
                Some(format!("Unknown app or plugin: {id}"))
            );
        }
    }

    #[test]
    fn every_registry_entry_is_well_formed() {
        let raw: serde_json::Value =
            serde_json::from_str(include_str!("../../static/plugins.json")).unwrap();
        assert_eq!(raw["schemaVersion"], 2);
        let entries = raw["plugins"].as_array().unwrap();
        let mut ids = std::collections::HashSet::new();
        for raw in entries {
            let id = raw["id"].as_str().unwrap();
            assert!(ids.insert(id), "{id} is listed twice");
            assert!(
                ["app", "device-setup"].contains(&raw["kind"].as_str().unwrap()),
                "{id}"
            );
            assert!(raw["category"].is_string(), "{id}");
            assert!(
                ["available", "coming-soon"].contains(&raw["availability"].as_str().unwrap()),
                "{id}"
            );

            let entry = entry(id).unwrap();
            assert!(
                allowed_url(&release_api_url(&entry.repo).unwrap()).is_ok(),
                "{id}"
            );
            assert!(
                entry.config_subdir.as_deref().map_or(true, is_plain_name),
                "{id}"
            );
            assert!(
                entry.omarchy_plugin_id.as_deref().map_or(true, is_plain_name),
                "{id}"
            );
            if entry.installable().is_err() {
                continue;
            }
            for platform in [
                "linux-x86_64",
                "macos-aarch64",
                "macos-x86_64",
                "windows-x86_64",
            ] {
                let asset = &entry.assets[platform];
                assert!(asset.contains("{version}"), "{id} {platform}");
                assert!(archive_kind(asset).is_ok(), "{id} {platform}");
            }
            assert!(!entry.allowed_subcommands.is_empty(), "{id}");
        }
    }

    #[test]
    fn an_available_entry_without_a_binary_installs_nothing() {
        let entry = entry_from(serde_json::json!({
            "id": "lull-sync",
            "name": "Lull Sync",
            "availability": "available",
            "repo": "lull-software/lull-sync"
        }));
        assert_eq!(
            entry.installable(),
            Err("Lull Sync has no binary to install.".into())
        );
        let unknown = entry_from(serde_json::json!({
            "id": "lull-beta",
            "name": "Lull Beta",
            "availability": "beta",
            "repo": "lull-software/lull-beta",
            "binaryName": "beta"
        }));
        assert_eq!(
            unknown.installable(),
            Err("Lull Beta is not available to install yet.".into())
        );
        for binary in ["../../bin/sh", "/bin/sh", "..", "bin/sh", "sh;reboot", ""] {
            let escaping = entry_from(serde_json::json!({
                "id": "lull-evil",
                "name": "Lull Evil",
                "availability": "available",
                "repo": "lull-software/lull-evil",
                "binaryName": binary
            }));
            assert_eq!(
                escaping.installable(),
                Err(format!("Lull Evil names an unsafe binary: {binary}"))
            );
        }
    }

    #[test]
    fn init_arguments_get_the_vault_path() {
        let habits = entry("lull-habits").unwrap();
        assert_eq!(
            habits.init_args("/home/me/My Vault"),
            ["init", "--vault", "/home/me/My Vault"]
        );
        assert_eq!(habits.config_env_var(), "LULL_HABITS_CONFIG");

        let bare = entry_from(serde_json::json!({
            "id": "lull-timer",
            "name": "Lull Timer",
            "availability": "available",
            "repo": "lull-software/lull-timer",
            "binaryName": "timer",
            "initArgs": ["setup", "--vault={vault}", "--quiet"]
        }));
        assert_eq!(bare.init_args("/v"), ["setup", "--vault=/v", "--quiet"]);
        assert_eq!(bare.config_env_var(), "LULL_TIMER_CONFIG");
        assert!(entry("lull-focus").unwrap().init_args("/v").is_empty());
    }

    #[test]
    fn the_omarchy_step_needs_both_its_url_and_its_id() {
        let only_url = entry_from(serde_json::json!({
            "id": "lull-timer",
            "name": "Lull Timer",
            "availability": "available",
            "repo": "lull-software/lull-timer",
            "binaryName": "timer",
            "omarchyPluginUrl": "https://github.com/lull-software/lull-timer.git"
        }));
        assert_eq!(only_url.omarchy(), None);
        assert_eq!(entry("lull-focus").unwrap().omarchy(), None);
    }

    #[test]
    fn release_urls_are_built_only_from_owner_and_name() {
        assert_eq!(
            release_api_url("lull-software/lull-habits"),
            Ok("https://api.github.com/repos/lull-software/lull-habits/releases/latest".into())
        );
        assert!(release_api_url("Owner_1/repo.name-2").is_ok());
        for repo in [
            "",
            "lull-habits",
            "/lull-habits",
            "lull-software/",
            "lull-software/lull-habits/extra",
            "../lull-habits",
            "lull-software/..",
            "evil.example@lull-software/x",
            "lull-software/x?redirect=https://evil.example",
            "lull-software/x#frag",
            "lull software/x",
            "lull-software\\x",
        ] {
            assert!(release_api_url(repo).is_err(), "{repo:?} was accepted");
        }
    }

    #[test]
    fn a_matching_checksum_passes() {
        let sums = format!(
            "{}  habits-1.2.3-x86_64-apple-darwin.tar.gz\n{ABC_SHA256}  habits-1.2.3-x86_64-unknown-linux-musl.tar.gz\n",
            "0".repeat(64)
        );
        assert_eq!(
            verify_sha256(
                &sums,
                "habits-1.2.3-x86_64-unknown-linux-musl.tar.gz",
                b"abc"
            ),
            Ok(())
        );
        let binary_mode = format!("{} *habits.zip\n", ABC_SHA256.to_uppercase());
        assert_eq!(verify_sha256(&binary_mode, "habits.zip", b"abc"), Ok(()));
    }

    #[test]
    fn a_different_checksum_fails() {
        let sums = format!("{ABC_SHA256}  habits.tar.gz\n");
        let error = verify_sha256(&sums, "habits.tar.gz", b"abd").unwrap_err();
        assert!(error.starts_with("Checksum mismatch"), "{error}");
    }

    #[test]
    fn a_missing_or_malformed_checksum_fails() {
        let sums = format!("{ABC_SHA256}  habits-other.tar.gz\n");
        assert!(verify_sha256(&sums, "habits.tar.gz", b"abc").is_err());
        let sums = format!("{ABC_SHA256}  xhabits.tar.gz\n{ABC_SHA256}  habits.tar.gz.sig\n");
        assert!(verify_sha256(&sums, "habits.tar.gz", b"abc").is_err());
        assert!(verify_sha256("abc123  habits.tar.gz\n", "habits.tar.gz", b"abc").is_err());
        assert!(verify_sha256("", "habits.tar.gz", b"abc").is_err());
    }

    #[test]
    fn github_release_hosts_are_allowed() {
        for url in [
            "https://api.github.com/repos/lull-software/lull-habits/releases/latest",
            "https://github.com/lull-software/lull-habits/releases/download/v1.2.3/SHA256SUMS",
            "https://objects.githubusercontent.com/github-production-release-asset/1/2",
            "https://release-assets.githubusercontent.com/github-production-release-asset/1/2",
            "https://GitHub.com/lull-software/lull-habits",
            "https://github.com:443/lull-software/lull-habits",
        ] {
            assert!(allowed_url(url).is_ok(), "{url} was refused");
        }
    }

    #[test]
    fn other_hosts_and_schemes_are_refused() {
        for url in [
            "http://github.com/lull-software/lull-habits",
            "https://evil.example/habits.tar.gz",
            "https://github.com.evil.example/habits.tar.gz",
            "https://evil.example/github.com/habits.tar.gz",
            "https://github.com@evil.example/habits.tar.gz",
            "https://user:pass@github.com/habits.tar.gz",
            "https://github.com:8443/habits.tar.gz",
            "https://raw.githubusercontent.com/lull-software/lull-habits/main/x",
            "https://gist.github.com/x",
            "file:///etc/passwd",
            "github.com/lull-software/lull-habits",
            "",
        ] {
            assert!(allowed_url(url).is_err(), "{url} was allowed");
        }
    }

    #[test]
    fn a_release_shaped_tar_gz_yields_its_binary() {
        let archive = tar_gz(&[
            ("habits-1.2.3-x86_64-unknown-linux-musl/", b""),
            ("habits-1.2.3-x86_64-unknown-linux-musl/LICENSE", b"MIT"),
            (
                "habits-1.2.3-x86_64-unknown-linux-musl/habits",
                b"\x7fELF binary",
            ),
            (
                "habits-1.2.3-x86_64-unknown-linux-musl/README.md",
                b"# Lull Habits",
            ),
        ]);
        assert_eq!(
            extract_binary(&archive, ArchiveKind::TarGz, "habits"),
            Ok(b"\x7fELF binary".to_vec())
        );
    }

    #[test]
    fn a_release_shaped_zip_yields_its_binary() {
        let archive = zip(&[
            ("habits-1.2.3-x86_64-pc-windows-msvc/LICENSE", b"MIT"),
            (
                "habits-1.2.3-x86_64-pc-windows-msvc/habits.exe",
                b"MZ binary",
            ),
        ]);
        assert_eq!(
            extract_binary(&archive, ArchiveKind::Zip, "habits.exe"),
            Ok(b"MZ binary".to_vec())
        );
    }

    #[test]
    fn archives_with_escaping_paths_are_refused() {
        for path in [
            "../habits",
            "/habits",
            "dir/../../habits",
            "../../../../home/me/.local/bin/habits",
        ] {
            let archive = tar_gz(&[(path, b"evil")]);
            let error = extract_binary(&archive, ArchiveKind::TarGz, "habits").unwrap_err();
            assert!(error.contains("unsafe path"), "{path}: {error}");
        }
        let archive = tar_gz(&[("../.bashrc", b"evil"), ("habits", b"binary")]);
        assert!(extract_binary(&archive, ArchiveKind::TarGz, "habits").is_err());

        for path in ["../habits.exe", "/habits.exe"] {
            let archive = zip(&[(path, b"evil")]);
            let error = extract_binary(&archive, ArchiveKind::Zip, "habits.exe").unwrap_err();
            assert!(error.contains("unsafe path"), "{path}: {error}");
        }
    }

    #[test]
    fn archives_without_the_binary_at_the_top_are_refused() {
        let deep = tar_gz(&[
            ("a/b/habits", b"too deep"),
            ("habits-1.2.3/habitsx", b"other"),
        ]);
        assert!(extract_binary(&deep, ArchiveKind::TarGz, "habits").is_err());

        let mut builder =
            tar::Builder::new(GzEncoder::new(Vec::new(), flate2::Compression::default()));
        let mut header = tar::Header::new_gnu();
        header.set_entry_type(tar::EntryType::Symlink);
        header.set_size(0);
        builder
            .append_link(&mut header, "habits", "/bin/sh")
            .unwrap();
        let symlink = builder.into_inner().unwrap().finish().unwrap();
        assert!(extract_binary(&symlink, ArchiveKind::TarGz, "habits").is_err());

        assert!(extract_binary(b"not an archive", ArchiveKind::TarGz, "habits").is_err());
        assert!(extract_binary(b"not an archive", ArchiveKind::Zip, "habits.exe").is_err());
    }

    #[test]
    fn archive_kind_follows_the_asset_name() {
        assert_eq!(
            archive_kind("habits-1.2.3-x86_64-apple-darwin.tar.gz"),
            Ok(ArchiveKind::TarGz)
        );
        assert_eq!(
            archive_kind("habits-1.2.3-x86_64-pc-windows-msvc.zip"),
            Ok(ArchiveKind::Zip)
        );
        assert!(archive_kind("habits-1.2.3.exe").is_err());
    }

    #[test]
    fn placing_replaces_the_binary_and_leaves_no_temp_file() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("bin").join("habits");
        fs::create_dir_all(target.parent().unwrap()).unwrap();
        fs::write(dir.path().join("bin/.habits.partial"), b"half written").unwrap();
        fs::write(&target, b"old").unwrap();

        place_binary(b"new binary", &target).unwrap();

        assert_eq!(fs::read(&target).unwrap(), b"new binary");
        let names: Vec<_> = fs::read_dir(target.parent().unwrap())
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert_eq!(names, ["habits"]);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&target).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o755);
        }
    }

    #[test]
    fn the_real_habits_binary_survives_archive_and_placement() {
        let Some(installed) = real_habits() else {
            eprintln!("skipped: no habits binary on this machine");
            return;
        };
        let version = binary_version(&installed).expect("habits --version");
        let binary = fs::read(&installed).unwrap();
        let name = format!("habits-{version}-x86_64-unknown-linux-musl");
        let (license, habits) = (format!("{name}/LICENSE"), format!("{name}/habits"));
        let archive = tar_gz(&[(&license, b"MIT"), (&habits, &binary)]);
        let asset = format!("{name}.tar.gz");
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join(&asset), &archive).unwrap();
        let sums = Command::new("sha256sum")
            .arg(&asset)
            .current_dir(dir.path())
            .output()
            .unwrap();
        let sums = String::from_utf8(sums.stdout).unwrap();
        verify_sha256(&sums, &asset, &archive).unwrap();

        let target = dir.path().join("bin").join("habits");
        let extracted = extract_binary(&archive, archive_kind(&asset).unwrap(), "habits").unwrap();
        place_binary(&extracted, &target).unwrap();
        assert_eq!(binary_version(&target), Some(version));
    }

    #[test]
    fn habits_version_is_read_from_the_real_binary() {
        let Some(bin) = real_habits() else {
            eprintln!("skipped: no habits binary on this machine");
            return;
        };
        let version = binary_version(&bin).expect("habits --version");
        let parts: Vec<_> = version.split('.').collect();
        assert_eq!(parts.len(), 3, "{version}");
        assert!(parts.iter().all(|p| p.parse::<u32>().is_ok()), "{version}");
        assert_eq!(binary_version(Path::new("/nonexistent/habits")), None);
    }

    #[test]
    fn the_configured_vault_is_read_like_the_cli_reads_it() {
        let home = Path::new("/home/me");
        let parse = |raw| parse_configured_vault(raw, Some(home));
        assert_eq!(
            parse("vault = \"/home/me/Vault\"\n"),
            Some(PathBuf::from("/home/me/Vault"))
        );
        assert_eq!(
            parse("vault = '/home/me/My \"Vault\"'"),
            Some(PathBuf::from("/home/me/My \"Vault\""))
        );
        assert_eq!(
            parse("vault = \"C:\\\\Users\\\\me\\\\Vault\""),
            Some(PathBuf::from("C:\\Users\\me\\Vault"))
        );
        assert_eq!(
            parse("other = 1\nvault = \"  /v  \"\n"),
            Some(PathBuf::from("/v"))
        );
        assert_eq!(
            parse("vault = \"~/Notes\""),
            Some(PathBuf::from("/home/me/Notes"))
        );
        assert_eq!(parse("vault = \"~\""), Some(PathBuf::from("/home/me")));
        assert_eq!(parse("vault = \"\""), None);
        assert_eq!(parse("vault = 3"), None);
        assert_eq!(parse("other = \"/v\""), None);
        assert_eq!(parse("vault = \"/v"), None);
        assert_eq!(parse(""), None);
    }

    #[test]
    fn a_different_configured_vault_is_a_conflict() {
        let root = tempfile::tempdir().unwrap();
        let a = root.path().join("a");
        let b = root.path().join("b");
        fs::create_dir(&a).unwrap();
        fs::create_dir(&b).unwrap();

        assert_eq!(vault_conflict(None, &a), None);
        assert_eq!(vault_conflict(Some(&a), &a), None);
        assert_eq!(vault_conflict(Some(&a), &root.path().join("a/")), None);
        assert_eq!(vault_conflict(Some(&a), &root.path().join("b/../a")), None);
        assert_eq!(vault_conflict(Some(&a), &b), Some(a.clone()));
        assert_eq!(
            vault_conflict(Some(&root.path().join("gone")), &a),
            Some(root.path().join("gone"))
        );
        #[cfg(unix)]
        {
            let link = root.path().join("link-to-a");
            std::os::unix::fs::symlink(&a, &link).unwrap();
            assert_eq!(vault_conflict(Some(&a), &link), None);
        }
    }

    #[test]
    fn omarchy_errors_carry_its_last_message() {
        let dir = tempfile::tempdir().unwrap();
        let script = dir.path().join("omarchy");
        fs::write(&script, "#!/bin/sh\necho cloning >&2\necho \"omarchy-plugin-add: plugin $3 is broken\" >&2\nexit 1\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).unwrap();
            let args = ["plugin", "add", "x; rm -rf ~", "--yes"].map(String::from);
            assert_eq!(
                run_omarchy(&script, &args),
                Err("omarchy-plugin-add: plugin x; rm -rf ~ is broken".into())
            );
        }
    }

    #[test]
    #[ignore]
    fn live_github_release_client_redirect() {
        tauri::async_runtime::block_on(async {
            let client = http_client().unwrap();
            let api = "https://api.github.com/repos/cli/cli/releases/latest";
            let release: Release =
                serde_json::from_slice(&get(&client, api, MAX_TEXT_BYTES).await.unwrap()).unwrap();
            let checksums = release
                .assets
                .iter()
                .find(|a| a.name.ends_with("checksums.txt"))
                .unwrap();
            let body = get(&client, &checksums.browser_download_url, MAX_TEXT_BYTES)
                .await
                .unwrap();
            let text = String::from_utf8(body).unwrap();
            let first = text.lines().next().unwrap();
            let (_, name) = first.split_once(char::is_whitespace).unwrap();
            assert!(expected_sha256(&text, name.trim()).is_ok(), "{first}");
        });
    }
}
