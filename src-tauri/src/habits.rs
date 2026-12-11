use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};

use crate::plugins::{self, Entry};

const HABITS_ID: &str = "lull-habits";
const STATUS_EVENT: &str = "habits-status";
const WATCH_ERROR_EVENT: &str = "habits-watch-error";

pub fn command(bin: &Path) -> Command {
    let mut cmd = Command::new(bin);
    cmd.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

fn checked_args(entry: &Entry, args: Vec<String>) -> Result<Vec<String>, String> {
    let program = entry.installable()?;
    match args.first() {
        None => Err(format!("No {program} command given")),
        Some(sub) if entry.allowed_subcommands.contains(sub) => Ok(args),
        Some(sub) => Err(format!("`{program} {sub}` is not allowed")),
    }
}

pub fn with_vault(args: Vec<String>, vault: Option<&str>) -> Vec<String> {
    let named = args
        .iter()
        .any(|a| a == "--vault" || a.starts_with("--vault="));
    match vault.filter(|v| !v.is_empty() && !named) {
        Some(vault) => ["--vault".to_owned(), vault.to_owned()]
            .into_iter()
            .chain(args)
            .collect(),
        None => args,
    }
}

pub fn run(bin: &Path, args: &[String]) -> Result<Value, String> {
    let out = command(bin)
        .args(args)
        .output()
        .map_err(|e| format!("Could not run {}: {e}", bin.display()))?;
    let program = bin.file_stem().unwrap_or_default().to_string_lossy();
    parse_output(&program, out.status.code(), &out.stdout, &out.stderr)
}

fn parse_output(
    program: &str,
    exit_code: Option<i32>,
    stdout: &[u8],
    stderr: &[u8],
) -> Result<Value, String> {
    let json = serde_json::from_slice::<Value>(stdout).ok();
    if exit_code == Some(0) {
        return json.ok_or_else(|| format!("{program} printed something that is not JSON"));
    }
    if let Some(error) = json
        .as_ref()
        .and_then(|v| v.get("error"))
        .filter(|v| v.is_object())
    {
        return Err(error.to_string());
    }
    Err(match String::from_utf8_lossy(stderr).trim() {
        "" => format!("{program} failed"),
        stderr => stderr.to_owned(),
    })
}

fn installed_binary(app: &AppHandle, entry: &Entry) -> Result<std::path::PathBuf, String> {
    plugins::installed_binary(app, entry).ok_or_else(|| format!("{} is not installed", entry.name))
}

#[tauri::command(async)]
pub fn plugin_run(
    app: AppHandle,
    plugin_id: String,
    args: Vec<String>,
    vault_path: Option<String>,
) -> Result<Value, String> {
    let entry = plugins::entry(&plugin_id)?;
    let args = with_vault(checked_args(entry, args)?, vault_path.as_deref());
    run(&installed_binary(&app, entry)?, &args)
}

#[tauri::command(async)]
pub fn habits_run(
    app: AppHandle,
    args: Vec<String>,
    vault_path: Option<String>,
) -> Result<Value, String> {
    plugin_run(app, HABITS_ID.into(), args, vault_path)
}

#[derive(Default)]
pub struct WatchState(Mutex<Option<WatchHandle>>);

impl WatchState {
    fn lock(&self) -> MutexGuard<'_, Option<WatchHandle>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn stop(&self) {
        let running = self.lock().take();
        drop(running);
    }

    pub fn stop_for(&self, plugin_id: &str) {
        if plugin_id == HABITS_ID {
            self.stop();
        }
    }
}

struct WatchHandle {
    child: Child,
    stopped: Arc<AtomicBool>,
}

impl Drop for WatchHandle {
    fn drop(&mut self) {
        self.stopped.store(true, Ordering::Release);
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn spawn_watch(
    bin: &Path,
    args: &[String],
    emit: impl Fn(&'static str, Value) + Send + 'static,
) -> Result<WatchHandle, String> {
    let mut child = command(bin)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Could not start {}: {e}", bin.display()))?;
    let stdout = child.stdout.take().expect("stdout is piped");
    let stopped = Arc::new(AtomicBool::new(false));
    let reader_stopped = Arc::clone(&stopped);
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if !line.trim().is_empty() {
                let (event, payload) = watch_event(&line);
                emit(event, payload);
            }
        }
        if !reader_stopped.load(Ordering::Acquire) {
            let message = "The habits watcher stopped unexpectedly.";
            emit(
                WATCH_ERROR_EVENT,
                json!({ "code": "watch_exited", "message": message }),
            );
        }
    });
    Ok(WatchHandle { child, stopped })
}

fn watch_event(line: &str) -> (&'static str, Value) {
    match serde_json::from_str::<Value>(line) {
        Ok(mut value) => match value.get_mut("error").map(Value::take) {
            Some(error) => (WATCH_ERROR_EVENT, error),
            None => (STATUS_EVENT, value),
        },
        Err(e) => (
            WATCH_ERROR_EVENT,
            json!({ "code": "invalid_output", "message": format!("habits watch printed something that is not JSON: {e}") }),
        ),
    }
}

#[tauri::command]
pub fn habits_watch_start(
    app: AppHandle,
    state: State<'_, WatchState>,
    vault_path: Option<String>,
) -> Result<(), String> {
    let mut running = state.lock();
    running.take();
    let bin = installed_binary(&app, plugins::entry(HABITS_ID)?)?;
    let args = with_vault(vec!["watch".into()], vault_path.as_deref());
    let handle = spawn_watch(&bin, &args, move |event, payload| {
        if let Err(e) = app.emit(event, payload) {
            log::warn!("Could not emit {event}: {e}");
        }
    })?;
    *running = Some(handle);
    Ok(())
}

#[tauri::command]
pub fn habits_watch_stop(state: State<'_, WatchState>) -> Result<(), String> {
    state.stop();
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use std::path::PathBuf;
    use std::sync::mpsc;
    use std::time::Duration;

    fn strings(args: &[&str]) -> Vec<String> {
        args.iter().map(|s| s.to_string()).collect()
    }

    fn habits() -> &'static Entry {
        plugins::entry(HABITS_ID).unwrap()
    }

    pub(crate) fn real_habits() -> Option<PathBuf> {
        let on_path = std::env::var_os("PATH").and_then(|path| {
            std::env::split_paths(&path)
                .map(|dir| dir.join(format!("habits{}", std::env::consts::EXE_SUFFIX)))
                .find(|p| p.is_file())
        });
        on_path.or_else(|| {
            let home = std::env::var_os("HOME")?;
            Some(PathBuf::from(home).join(".local/bin/habits")).filter(|p| p.is_file())
        })
    }

    fn temp_vault() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir(dir.path().join(".obsidian")).unwrap();
        dir
    }

    #[test]
    fn every_documented_subcommand_is_allowed() {
        for sub in [
            "status",
            "toggle",
            "history",
            "add",
            "set",
            "reorder",
            "archive",
            "unarchive",
            "goal",
            "doctor",
            "init",
            "undo",
            "journal",
        ] {
            let args = strings(&[sub, "Run/Workout"]);
            assert_eq!(checked_args(habits(), args.clone()), Ok(args), "{sub}");
        }
    }

    #[test]
    fn other_subcommands_and_shell_syntax_are_refused() {
        for sub in [
            "watch",
            "rename",
            "purge",
            "",
            "STATUS",
            " status",
            "status; rm -rf ~",
            "status && reboot",
            "$(reboot)",
            "`reboot`",
            "status | sh",
            "--vault",
            "/bin/sh",
            "../habits",
        ] {
            assert!(
                checked_args(habits(), strings(&[sub])).is_err(),
                "{sub:?} was allowed"
            );
        }
        assert_eq!(
            checked_args(habits(), Vec::new()),
            Err("No habits command given".into())
        );
        assert_eq!(
            checked_args(habits(), strings(&["watch"])),
            Err("`habits watch` is not allowed".into())
        );
    }

    #[test]
    fn each_app_runs_only_its_own_subcommands() {
        let timer: Entry = serde_json::from_value(json!({
            "id": "lull-timer",
            "name": "Lull Timer",
            "availability": "available",
            "repo": "lull-software/lull-timer",
            "binaryName": "timer",
            "allowedSubcommands": ["start", "stop"]
        }))
        .unwrap();
        assert_eq!(
            checked_args(&timer, strings(&["start", "25m"])),
            Ok(strings(&["start", "25m"]))
        );
        assert_eq!(
            checked_args(&timer, strings(&["status"])),
            Err("`timer status` is not allowed".into())
        );
        assert!(checked_args(habits(), strings(&["start"])).is_err());

        let silent: Entry = serde_json::from_value(json!({
            "id": "lull-silent",
            "name": "Lull Silent",
            "availability": "available",
            "repo": "lull-software/lull-silent",
            "binaryName": "silent"
        }))
        .unwrap();
        assert!(checked_args(&silent, strings(&["status"])).is_err());

        let focus = plugins::entry("lull-focus").unwrap();
        assert_eq!(
            checked_args(focus, strings(&["status"])),
            Err("Lull Focus is not available to install yet.".into())
        );
    }

    #[test]
    fn the_vault_goes_first_unless_the_arguments_name_one() {
        assert_eq!(
            with_vault(strings(&["toggle", "Read"]), Some("/v")),
            strings(&["--vault", "/v", "toggle", "Read"])
        );
        let named = strings(&["status", "--vault", "/other"]);
        assert_eq!(with_vault(named.clone(), Some("/v")), named);
        let named_inline = strings(&["status", "--vault=/other"]);
        assert_eq!(with_vault(named_inline.clone(), Some("/v")), named_inline);
        assert_eq!(with_vault(strings(&["status"]), None), strings(&["status"]));
        assert_eq!(
            with_vault(strings(&["status"]), Some("")),
            strings(&["status"])
        );
    }

    #[test]
    fn output_is_the_json_or_the_error_message() {
        assert_eq!(
            parse_output("habits", Some(0), b"{\"goal\":4}\n", b""),
            Ok(json!({ "goal": 4 }))
        );
        let error = br#"{"error":{"code":"habit_not_found","message":"unknown habit: Nope","habit":"Nope"}}"#;
        let parsed: Value =
            serde_json::from_str(&parse_output("habits", Some(2), error, b"").unwrap_err())
                .unwrap();
        assert_eq!(parsed["code"], "habit_not_found");
        assert_eq!(parsed["message"], "unknown habit: Nope");
        assert_eq!(
            parse_output(
                "habits",
                Some(2),
                b"",
                b"error: unexpected argument '--nope'\n"
            ),
            Err("error: unexpected argument '--nope'".into())
        );
        assert_eq!(
            parse_output("habits", None, b"", b""),
            Err("habits failed".into())
        );
        assert_eq!(
            parse_output("timer", Some(0), b"not json", b""),
            Err("timer printed something that is not JSON".into())
        );
    }

    #[test]
    fn watch_lines_become_status_or_error_events() {
        let (event, payload) = watch_event(r#"{"date":"2026-11-21","bar":{"done":1}}"#);
        assert_eq!(event, "habits-status");
        assert_eq!(
            payload,
            json!({ "date": "2026-11-21", "bar": { "done": 1 } })
        );

        let (event, payload) =
            watch_event(r#"{"error":{"code":"io_error","message":"disk on fire"}}"#);
        assert_eq!(event, "habits-watch-error");
        assert_eq!(
            payload,
            json!({ "code": "io_error", "message": "disk on fire" })
        );

        let (event, payload) = watch_event("garbage");
        assert_eq!(event, "habits-watch-error");
        assert_eq!(payload["code"], "invalid_output");
    }

    #[test]
    fn real_cli_status_and_error() {
        let Some(bin) = real_habits() else {
            eprintln!("skipped: no habits binary on this machine");
            return;
        };
        let vault = temp_vault();
        let vault_path = vault.path().to_str().unwrap();

        let args = with_vault(
            checked_args(habits(), strings(&["status"])).unwrap(),
            Some(vault_path),
        );
        let status = run(&bin, &args).unwrap();
        assert_eq!(status["vaultPath"], vault_path);
        assert!(status["habits"].is_array());
        let entries: Vec<_> = std::fs::read_dir(vault.path()).unwrap().collect();
        assert_eq!(entries.len(), 1);

        let missing = vault.path().join("missing");
        let args = with_vault(strings(&["status"]), missing.to_str());
        let error = run(&bin, &args).unwrap_err();
        let parsed: Value = serde_json::from_str(&error).unwrap();
        assert_eq!(parsed["code"], "vault_not_found");
        assert!(
            parsed["message"]
                .as_str()
                .unwrap_or("")
                .starts_with("vault not found"),
            "{error}"
        );
    }

    #[test]
    fn real_cli_init_takes_the_registry_init_arguments() {
        let Some(bin) = real_habits() else {
            eprintln!("skipped: no habits binary on this machine");
            return;
        };
        let vault = temp_vault();
        let state = tempfile::tempdir().unwrap();
        let config = state.path().join("config.toml");
        let out = command(&bin)
            .args(habits().init_args(vault.path().to_str().unwrap()))
            .env("LULL_HABITS_CONFIG", &config)
            .env("LULL_HABITS_JOURNAL_DIR", state.path().join("journal"))
            .output()
            .unwrap();

        let init = parse_output("habits", out.status.code(), &out.stdout, &out.stderr).unwrap();
        assert_eq!(init["vault"], vault.path().to_str().unwrap());
        assert!(vault.path().join("Habits.md").is_file());
        let written = std::fs::read_to_string(&config).unwrap();
        assert!(
            written.contains(vault.path().to_str().unwrap()),
            "{written}"
        );
    }

    fn next_event(rx: &mpsc::Receiver<(&'static str, Value)>) -> (&'static str, Value) {
        rx.recv_timeout(Duration::from_secs(10))
            .expect("no event from habits watch")
    }

    #[test]
    fn real_watch_streams_status_and_dies_with_its_handle() {
        let Some(bin) = real_habits() else {
            eprintln!("skipped: no habits binary on this machine");
            return;
        };
        let vault = temp_vault();
        let (tx, rx) = mpsc::channel();
        let args = with_vault(strings(&["watch"]), vault.path().to_str());
        let handle = spawn_watch(&bin, &args, move |event, payload| {
            let _ = tx.send((event, payload));
        })
        .unwrap();

        let (event, status) = next_event(&rx);
        assert_eq!(event, "habits-status");
        assert_eq!(status["vaultPath"], vault.path().to_str().unwrap());

        let pid = handle.child.id();
        drop(handle);
        let mut after_stop = Vec::new();
        loop {
            match rx.recv_timeout(Duration::from_secs(10)) {
                Ok(event) => after_stop.push(event),
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => panic!("habits watch outlived its handle"),
            }
        }
        assert!(
            after_stop.iter().all(|(_, p)| p["code"] != "watch_exited"),
            "{after_stop:?}"
        );
        #[cfg(target_os = "linux")]
        assert!(
            !Path::new(&format!("/proc/{pid}")).exists(),
            "habits watch {pid} still runs"
        );
        let _ = pid;
    }

    #[test]
    fn real_watch_reports_its_error_and_an_unexpected_exit() {
        let Some(bin) = real_habits() else {
            eprintln!("skipped: no habits binary on this machine");
            return;
        };
        let missing = tempfile::tempdir().unwrap().path().join("missing");
        let (tx, rx) = mpsc::channel();
        let args = with_vault(strings(&["watch"]), missing.to_str());
        let _handle = spawn_watch(&bin, &args, move |event, payload| {
            let _ = tx.send((event, payload));
        })
        .unwrap();

        let (event, error) = next_event(&rx);
        assert_eq!(event, "habits-watch-error");
        assert_eq!(error["code"], "vault_not_found");
        let (event, exited) = next_event(&rx);
        assert_eq!(event, "habits-watch-error");
        assert_eq!(exited["code"], "watch_exited");
    }
}
