use std::ffi::OsString;
use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager};

use crate::workspace::{scaffold, CONFIG_PATH};

const MARK: &str = "{\n\t\"version\": 1\n}\n";

/// What decides where the Lull database is on this computer. The database spec in lull-app gives
/// the order.
struct Computer {
    /// `LULL_DATABASE`, for tests and development.
    named: Option<OsString>,
    /// The computer's `lull/config.json`.
    config: PathBuf,
    home: PathBuf,
}

impl Computer {
    fn of(app: &AppHandle) -> Result<Self, String> {
        let paths = app.path();
        Ok(Self {
            named: std::env::var_os("LULL_DATABASE").filter(|path| !path.is_empty()),
            config: paths
                .config_dir()
                .map_err(|e| format!("Could not find your config folder: {e}"))?
                .join("lull/config.json"),
            home: paths
                .home_dir()
                .map_err(|e| format!("Could not find your home folder: {e}"))?,
        })
    }

    fn settings(&self) -> Result<Map<String, Value>, String> {
        let text = match fs::read_to_string(&self.config) {
            Ok(text) => text,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Map::new()),
            Err(e) => return Err(format!("Could not read {}: {e}", self.config.display())),
        };
        serde_json::from_str(&text).map_err(|_| {
            format!(
                "{} is not a JSON object, so Lull does not know where your database is.",
                self.config.display()
            )
        })
    }

    /// The folder a new database goes in when the user picks none.
    fn fresh(&self) -> PathBuf {
        self.named
            .as_ref()
            .map_or_else(|| self.home.join("lull"), PathBuf::from)
    }

    fn database(&self) -> Result<PathBuf, String> {
        let absolute = |path: PathBuf, from: &str| {
            if path.is_absolute() {
                Ok(path)
            } else {
                Err(format!("{from} must be an absolute path."))
            }
        };
        if let Some(named) = &self.named {
            return absolute(PathBuf::from(named), "LULL_DATABASE");
        }
        match self.settings()?.get("database") {
            None => Ok(self.fresh()),
            Some(chosen) => absolute(
                chosen.as_str().map(PathBuf::from).unwrap_or_default(),
                &format!("\"database\" in {}", self.config.display()),
            ),
        }
    }

    /// Points every Lull app at `chosen`, or back at `~/lull` for `None`. Keeps every other key.
    fn choose(&self, chosen: Option<&Path>) -> Result<(), String> {
        let mut settings = self.settings()?;
        match chosen {
            Some(path) => settings.insert("database".to_owned(), path.to_string_lossy().into()),
            None => settings.remove("database"),
        };
        if chosen.is_none() && !self.config.exists() {
            return Ok(());
        }
        let failed = |e: std::io::Error| format!("Could not write {}: {e}", self.config.display());
        if let Some(dir) = self.config.parent() {
            fs::create_dir_all(dir).map_err(failed)?;
        }
        let text = serde_json::to_string_pretty(&Value::Object(settings))
            .map_err(|e| format!("Could not write {}: {e}", self.config.display()))?;
        fs::write(&self.config, text + "\n").map_err(failed)
    }

    fn start(&self) -> Result<PathBuf, String> {
        let root = self.fresh();
        scaffold(&root)?;
        if self.named.is_none() {
            self.choose(None)?;
        }
        Ok(root)
    }

    fn adopt(&self, folder: &Path) -> Result<PathBuf, String> {
        if self.named.is_some() {
            return Err(
                "LULL_DATABASE is set, so Lull uses that folder. Unset it to choose another."
                    .into(),
            );
        }
        let root = fs::canonicalize(folder)
            .map_err(|e| format!("Could not open {}: {e}", folder.display()))?;
        if !root.is_dir() {
            return Err(format!("{} is not a folder", folder.display()));
        }
        mark(&root)?;
        self.choose(Some(&root))?;
        Ok(root)
    }
}

/// Marks a folder the user already has as the database, and adds nothing else to it.
fn mark(root: &Path) -> Result<(), String> {
    let path = root.join(CONFIG_PATH);
    let failed = |e: std::io::Error| format!("Could not create {}: {e}", path.display());
    fs::create_dir_all(root.join(".lull")).map_err(failed)?;
    match fs::File::create_new(&path) {
        Ok(mut file) => file.write_all(MARK.as_bytes()).map_err(|e| {
            let _ = fs::remove_file(&path);
            failed(e)
        }),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => Ok(()),
        Err(e) => Err(failed(e)),
    }
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Database {
    path: PathBuf,
    /// False when the folder has no `.lull/`, so the app shows the setup step.
    open: bool,
    /// Where **Start a new one** makes the database.
    fresh: PathBuf,
}

fn found(computer: &Computer, path: PathBuf) -> Database {
    Database {
        open: path.join(".lull").is_dir(),
        fresh: computer.fresh(),
        path,
    }
}

#[tauri::command(async)]
pub fn database(app: AppHandle) -> Result<Database, String> {
    let computer = Computer::of(&app)?;
    Ok(found(&computer, computer.database()?))
}

#[tauri::command(async)]
pub fn database_start(app: AppHandle) -> Result<Database, String> {
    let computer = Computer::of(&app)?;
    Ok(found(&computer, computer.start()?))
}

#[tauri::command(async)]
pub fn database_use(app: AppHandle, path: PathBuf) -> Result<Database, String> {
    let computer = Computer::of(&app)?;
    Ok(found(&computer, computer.adopt(&path)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn computer(dir: &Path) -> Computer {
        Computer {
            named: None,
            config: dir.join("config/lull/config.json"),
            home: dir.join("home"),
        }
    }

    fn settings(computer: &Computer, text: &str) {
        fs::create_dir_all(computer.config.parent().unwrap()).unwrap();
        fs::write(&computer.config, text).unwrap();
    }

    #[test]
    fn the_database_is_the_named_folder_then_the_chosen_one_then_lull_at_home() {
        let dir = tempfile::tempdir().unwrap();
        let mut computer = computer(dir.path());
        assert_eq!(computer.database(), Ok(dir.path().join("home/lull")));

        settings(&computer, r#"{"theme":"dark"}"#);
        assert_eq!(computer.database(), Ok(dir.path().join("home/lull")));

        settings(&computer, r#"{"database":"/srv/notes"}"#);
        assert_eq!(computer.database(), Ok(PathBuf::from("/srv/notes")));

        computer.named = Some("/srv/test".into());
        assert_eq!(computer.database(), Ok(PathBuf::from("/srv/test")));
    }

    #[test]
    fn settings_that_cannot_be_trusted_are_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let mut computer = computer(dir.path());
        for text in [
            "{broken",
            "[]",
            r#"{"database":"notes"}"#,
            r#"{"database":3}"#,
        ] {
            settings(&computer, text);
            assert!(computer.database().is_err(), "{text}");
        }
        fs::remove_file(&computer.config).unwrap();
        computer.named = Some("notes".into());
        assert!(computer.database().unwrap_err().contains("LULL_DATABASE"));
    }

    #[test]
    fn a_chosen_folder_that_is_missing_never_falls_back() {
        let dir = tempfile::tempdir().unwrap();
        let computer = computer(dir.path());
        scaffold(&dir.path().join("home/lull")).unwrap();
        let gone = dir.path().join("gone");
        settings(&computer, &format!(r#"{{"database":{gone:?}}}"#));

        let found = found(&computer, computer.database().unwrap());
        assert_eq!((found.path, found.open), (gone, false));
    }

    #[test]
    fn starting_makes_the_starter_files_and_writes_nothing_the_second_time() {
        let dir = tempfile::tempdir().unwrap();
        let computer = computer(dir.path());
        let root = computer.start().unwrap();
        assert_eq!(root, dir.path().join("home/lull"));
        assert!(root.join("Buckets/Personal.md").is_file());
        assert!(!computer.config.exists());

        let edited = r#"{"version":1,"habits":{"x":1}}"#;
        fs::write(root.join(CONFIG_PATH), edited).unwrap();
        computer.start().unwrap();
        assert_eq!(fs::read_to_string(root.join(CONFIG_PATH)).unwrap(), edited);
    }

    #[test]
    fn starting_points_the_computer_back_at_lull_at_home() {
        let dir = tempfile::tempdir().unwrap();
        let computer = computer(dir.path());
        settings(&computer, r#"{"database":"/gone","theme":"dark"}"#);
        computer.start().unwrap();
        assert_eq!(computer.database(), Ok(dir.path().join("home/lull")));
        assert_eq!(computer.settings().unwrap()["theme"], "dark");
    }

    #[test]
    fn a_named_folder_refuses_another_choice_and_writes_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let mut computer = computer(dir.path());
        computer.named = Some(dir.path().join("test").into());
        let other = dir.path().join("other");
        fs::create_dir_all(&other).unwrap();
        assert!(computer
            .adopt(&other)
            .unwrap_err()
            .contains("LULL_DATABASE"));
        assert!(!other.join(".lull").exists());
        assert!(!computer.config.exists());
    }

    #[test]
    fn starting_under_a_named_folder_makes_it_there() {
        let dir = tempfile::tempdir().unwrap();
        let mut computer = computer(dir.path());
        computer.named = Some(dir.path().join("test").into());
        assert_eq!(computer.start(), Ok(dir.path().join("test")));
        assert!(dir.path().join("test/.lull").is_dir());
        assert!(!dir.path().join("home").exists());
    }

    #[test]
    fn using_a_folder_adds_only_the_marker() {
        let dir = tempfile::tempdir().unwrap();
        let computer = computer(dir.path());
        settings(&computer, r#"{"theme":"dark"}"#);
        let vault = dir.path().join("Notes");
        fs::create_dir_all(vault.join(".obsidian")).unwrap();
        fs::write(vault.join("Idea.md"), "keep me").unwrap();

        let root = computer.adopt(&vault).unwrap();
        assert_eq!(computer.database(), Ok(root.clone()));
        assert_eq!(computer.settings().unwrap()["theme"], "dark");
        assert_eq!(fs::read_to_string(root.join(CONFIG_PATH)).unwrap(), MARK);
        assert_eq!(fs::read_to_string(root.join("Idea.md")).unwrap(), "keep me");
        let mut names: Vec<_> = fs::read_dir(&root)
            .unwrap()
            .map(|entry| entry.unwrap().file_name())
            .collect();
        names.sort();
        assert_eq!(names, [".lull", ".obsidian", "Idea.md"]);
        assert!(found(&computer, root).open);
    }

    #[test]
    fn using_a_folder_refuses_settings_it_cannot_keep() {
        let dir = tempfile::tempdir().unwrap();
        let computer = computer(dir.path());
        settings(&computer, "{broken");
        fs::create_dir_all(dir.path().join("Notes")).unwrap();
        assert!(computer.adopt(&dir.path().join("Notes")).is_err());
        assert_eq!(fs::read_to_string(&computer.config).unwrap(), "{broken");
    }
}
