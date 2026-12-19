use std::fs;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_fs::FsExt;
use tauri_plugin_opener::OpenerExt;

use crate::places::{home_of, obsidian_lists};

pub(crate) const CONFIG_PATH: &str = ".lull/config.json";

const FOLDERS: [&str; 7] = [
    "Tasks",
    "Projects",
    "Notes/Goals",
    "Buckets",
    "Daily Notes",
    "Templates",
    ".lull",
];

const CONFIG: &str = r#"{
	"version": 1,
	"folders": {
		"tasks": "Tasks",
		"projects": "Projects",
		"goals": "Notes/Goals",
		"buckets": "Buckets",
		"inbox": "_Inbox Notes"
	}
}
"#;

const TASK_TEMPLATE: &str = r#"---
categories:
  - "[[Tasks]]"
status: Inbox
priority: Medium
buckets:
projects:
due:
do:
created: <% tp.date.now("YYYY-MM-DD") %>
date: "[[<% tp.date.now('YYYY-MM-DD') %>]]"
done:
---
## Steps
-  [ ]

## Notes
"#;

const PROJECT_TEMPLATE: &str = r#"---
categories:
  - "[[Projects]]"
buckets:
clients:
status:
created: <% tp.date.now("YYYY-MM-DD") %>
date: "[[<% tp.date.now('YYYY-MM-DD') %>]]"
start:
end:
---

## Tasks
"#;

const PERSONAL_BUCKET: &str = "---\ntags:\n  - buckets\n---\n";

const STARTER_FILES: [(&str, &str); 4] = [
    (CONFIG_PATH, CONFIG),
    ("Templates/Task Template.md", TASK_TEMPLATE),
    ("Templates/Project Template.md", PROJECT_TEMPLATE),
    ("Buckets/Personal.md", PERSONAL_BUCKET),
];

#[derive(Default)]
pub struct ActiveWorkspace(Mutex<Option<PathBuf>>);

impl ActiveWorkspace {
    fn set(&self, root: PathBuf) {
        *self.0.lock().unwrap_or_else(PoisonError::into_inner) = Some(root);
    }

    fn root(&self) -> Option<PathBuf> {
        self.0
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .clone()
    }
}

fn grant(app: &AppHandle, active: &ActiveWorkspace, root: &Path) -> Result<(), String> {
    let shown = root.display();
    let scope = app.fs_scope();
    scope
        .allow_directory(root, true)
        .map_err(|e| format!("Could not grant access to {shown}: {e}"))?;

    // The scope widened at runtime matches a leading dot literally whatever `requireLiteralLeadingDot`
    // says, so `**` never reaches `.lull` or `.obsidian`. Each dot-entry at the root is allowed by
    // its exact path instead.
    if let Ok(entries) = fs::read_dir(root) {
        for entry in entries.flatten() {
            if !entry.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            let entry_path = entry.path();
            let is_dir = entry.file_type().map(|t| t.is_dir()).unwrap_or(false);
            let allowed = if is_dir {
                scope.allow_directory(&entry_path, true)
            } else {
                scope.allow_file(&entry_path)
            };
            if let Err(e) = allowed {
                log::warn!("Could not widen scope for {}: {e}", entry_path.display());
            }
        }
    }

    let canonical = fs::canonicalize(root).map_err(|e| format!("Could not open {shown}: {e}"))?;
    active.set(canonical);
    Ok(())
}

#[tauri::command]
pub fn allow_vault(
    app: AppHandle,
    active: State<'_, ActiveWorkspace>,
    path: String,
) -> Result<(), String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return Err(format!("{path} is not a folder"));
    }
    grant(&app, &active, &root)
}

const WORKSPACES: &str = "lull";

#[derive(Serialize)]
pub struct Workspaces {
    dir: PathBuf,
    found: Vec<PathBuf>,
}

fn workspaces_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .home_dir()
        .map(|home| home.join(WORKSPACES))
        .map_err(|e| format!("Could not find your home folder: {e}"))
}

fn workspaces_in(dir: &Path) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| path.join(".lull").is_dir() || path.join(".obsidian").is_dir())
        .collect();
    found.sort_by_key(|path| path.to_string_lossy().to_lowercase());
    found
}

/// The folder for a workspace called `name`. Names that differ only in case share one folder, as
/// they do on macOS and Windows.
fn workspace_path(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("Give the workspace a name".to_owned());
    }
    if name.starts_with('.')
        || name.ends_with('.')
        || name.contains(|c: char| c.is_control() || r#"/\:*?"<>|"#.contains(c))
    {
        return Err(
            r#"A name can't start or end with a dot, or have any of these: / \ : * ? " < > |"#
                .to_owned(),
        );
    }
    let taken = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .find(|entry| entry.file_name().to_string_lossy().to_lowercase() == name.to_lowercase());
    Ok(taken.map_or_else(|| dir.join(name), |entry| entry.path()))
}

#[tauri::command(async)]
pub fn workspaces(app: AppHandle) -> Result<Workspaces, String> {
    let dir = workspaces_dir(&app)?;
    Ok(Workspaces {
        found: workspaces_in(&dir),
        dir,
    })
}

fn scaffold(root: &Path) -> Result<bool, String> {
    let failed =
        |path: &Path, e: std::io::Error| format!("Could not create {}: {e}", path.display());
    let created = !root.join(CONFIG_PATH).exists();

    for folder in FOLDERS {
        let dir = root.join(folder);
        fs::create_dir_all(&dir).map_err(|e| failed(&dir, e))?;
    }

    for (relative, contents) in STARTER_FILES {
        let path = root.join(relative);
        let mut file = match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)
        {
            Ok(file) => file,
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(failed(&path, e)),
        };
        if let Err(e) = file.write_all(contents.as_bytes()) {
            drop(file);
            let _ = fs::remove_file(&path);
            return Err(failed(&path, e));
        }
    }

    Ok(created)
}

/// A workspace that keeps tasks in an Obsidian vault gets no starter notes, because the vault has
/// its own.
fn create(dir: &Path, name: &str, vaults: &[PathBuf]) -> Result<PathBuf, String> {
    let root = workspace_path(dir, name)?;
    if home_of(&root, vaults)?.vault.is_none() {
        scaffold(&root)?;
    }
    Ok(root)
}

#[tauri::command(async)]
pub fn create_workspace(app: AppHandle, name: String) -> Result<PathBuf, String> {
    create(&workspaces_dir(&app)?, &name, &obsidian_lists(&app))
}

/// Canonicalizes `path` and refuses anything outside `root`, including symlinks and `..`.
fn path_within_workspace(root: &Path, path: &Path) -> Result<PathBuf, String> {
    let shown = path.display();
    let resolved = fs::canonicalize(path).map_err(|e| format!("Could not find {shown}: {e}"))?;
    if resolved.starts_with(root) {
        Ok(resolved)
    } else {
        Err(format!("{shown} is outside the open workspace"))
    }
}

#[tauri::command]
pub fn open_workspace_folder(
    app: AppHandle,
    active: State<'_, ActiveWorkspace>,
    path: String,
) -> Result<(), String> {
    let root = active.root().ok_or("No workspace is open")?;
    let resolved = path_within_workspace(&root, Path::new(&path))?;
    if !resolved.is_dir() {
        return Err(format!("{path} is not a folder"));
    }
    let resolved_str = resolved.to_string_lossy();
    app.opener()
        .open_path(resolved_str.as_ref(), None::<&str>)
        .map_err(|e| format!("Could not open {path}: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn read(root: &Path, relative: &str) -> String {
        fs::read_to_string(root.join(relative)).unwrap()
    }

    #[test]
    fn a_new_workspace_gets_every_folder_and_starter_file() {
        let parent = tempfile::tempdir().unwrap();
        let root = parent.path().join("Lull");

        assert_eq!(scaffold(&root), Ok(true));

        for folder in FOLDERS {
            assert!(root.join(folder).is_dir(), "{folder}");
        }
        for (relative, contents) in STARTER_FILES {
            assert_eq!(read(&root, relative), contents, "{relative}");
        }
        let config: serde_json::Value = serde_json::from_str(&read(&root, CONFIG_PATH)).unwrap();
        assert_eq!(
            config,
            serde_json::json!({
                "version": 1,
                "folders": {
                    "tasks": "Tasks",
                    "projects": "Projects",
                    "goals": "Notes/Goals",
                    "buckets": "Buckets",
                    "inbox": "_Inbox Notes"
                }
            })
        );
        assert!(read(&root, "Templates/Task Template.md").contains("  - \"[[Tasks]]\"\n"));
        assert!(read(&root, "Templates/Project Template.md").contains("  - \"[[Projects]]\"\n"));
        assert!(read(&root, "Buckets/Personal.md").contains("tags:\n  - buckets\n"));
    }

    #[test]
    fn scaffolding_twice_leaves_existing_notes_byte_identical() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        assert_eq!(scaffold(root), Ok(true));

        let edited = [
            (
                CONFIG_PATH,
                "{\"folders\":{\"tasks\":\"Todo\"},\"habits\":{\"x\":1}}",
            ),
            (
                "Buckets/Personal.md",
                "---\ntags:\n  - buckets\nsummary: Mine\n---\r\nBody\n",
            ),
            (
                "Templates/Task Template.md",
                "---\ncategories:\n  - \"[[Tasks]]\"\n---\n",
            ),
        ];
        for (relative, contents) in edited {
            fs::write(root.join(relative), contents).unwrap();
        }
        fs::remove_dir(root.join("Daily Notes")).unwrap();

        assert_eq!(scaffold(root), Ok(false));

        for (relative, contents) in edited {
            assert_eq!(read(root, relative), contents, "{relative}");
        }
        assert_eq!(
            read(root, "Templates/Project Template.md"),
            PROJECT_TEMPLATE
        );
        assert!(root.join("Daily Notes").is_dir());
    }

    #[test]
    fn an_existing_vault_keeps_its_notes_and_gains_only_what_is_missing() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::create_dir_all(root.join(".obsidian")).unwrap();
        fs::create_dir_all(root.join("Buckets")).unwrap();
        let personal = "---\ntags:\n  - buckets\ncategories:\n  - \"[[People]]\"\n---\n";
        fs::write(root.join("Buckets/Personal.md"), personal).unwrap();

        assert_eq!(scaffold(root), Ok(true));

        assert_eq!(read(root, "Buckets/Personal.md"), personal);
        assert_eq!(read(root, CONFIG_PATH), CONFIG);
        assert_eq!(read(root, "Templates/Task Template.md"), TASK_TEMPLATE);
        assert!(root.join(".obsidian").is_dir());
    }

    #[test]
    fn a_workspace_path_that_is_a_file_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("notes.txt");
        fs::write(&file, "x").unwrap();
        assert!(scaffold(&file).unwrap_err().starts_with("Could not create"));
        assert_eq!(fs::read_to_string(&file).unwrap(), "x");
    }

    #[test]
    fn the_root_and_its_children_are_within_the_workspace() {
        let dir = tempfile::tempdir().unwrap();
        let root = fs::canonicalize(dir.path()).unwrap().join("Lull");
        fs::create_dir_all(root.join("Notes/Goals")).unwrap();

        assert_eq!(path_within_workspace(&root, &root), Ok(root.clone()));
        assert_eq!(
            path_within_workspace(&root, &root.join("Notes/Goals")),
            Ok(root.join("Notes/Goals"))
        );
        assert_eq!(
            path_within_workspace(&root, &root.join("Notes/../Notes/Goals")),
            Ok(root.join("Notes/Goals"))
        );
    }

    #[test]
    fn escapes_and_sibling_folders_are_outside_the_workspace() {
        let dir = tempfile::tempdir().unwrap();
        let parent = fs::canonicalize(dir.path()).unwrap();
        let root = parent.join("Lull");
        fs::create_dir_all(root.join("Tasks")).unwrap();
        fs::create_dir_all(parent.join("Lull2")).unwrap();
        fs::create_dir_all(parent.join("Secrets")).unwrap();

        for outside in [
            parent.clone(),
            parent.join("Lull2"),
            root.join(".."),
            root.join("../Secrets"),
            root.join("Tasks/../../Secrets"),
            PathBuf::from("/"),
        ] {
            let error = path_within_workspace(&root, &outside).unwrap_err();
            assert!(error.ends_with("is outside the open workspace"), "{error}");
        }
        assert!(path_within_workspace(&root, &root.join("Missing")).is_err());
        assert!(path_within_workspace(&root, Path::new("Tasks")).is_err());

        #[cfg(unix)]
        {
            let link = root.join("Shortcut");
            std::os::unix::fs::symlink(parent.join("Secrets"), &link).unwrap();
            assert!(path_within_workspace(&root, &link).is_err());
        }
    }

    #[test]
    fn a_workspace_is_a_folder_with_its_name() {
        let dir = tempfile::tempdir().unwrap();
        let lull = dir.path().join("lull");
        assert_eq!(
            workspace_path(&lull, " Business "),
            Ok(lull.join("Business"))
        );
        scaffold(&lull.join("Business")).unwrap();
        assert_eq!(workspace_path(&lull, "BUSINESS"), Ok(lull.join("Business")));
        for name in ["", "  ", ".hidden", "..", "a/b", r"a\b", "what?", "a\nb"] {
            assert!(workspace_path(&lull, name).is_err(), "{name}");
        }
    }

    #[test]
    fn workspaces_are_the_lull_and_obsidian_folders_by_name() {
        let dir = tempfile::tempdir().unwrap();
        assert!(workspaces_in(&dir.path().join("missing")).is_empty());
        scaffold(&dir.path().join("Business")).unwrap();
        scaffold(&dir.path().join("Personal")).unwrap();
        fs::create_dir_all(dir.path().join("Vault/.obsidian")).unwrap();
        fs::create_dir(dir.path().join("Downloads")).unwrap();
        fs::write(dir.path().join("note.md"), "").unwrap();
        let expected = ["Business", "Personal", "Vault"].map(|name| dir.path().join(name));
        assert_eq!(workspaces_in(dir.path()), expected);
    }
    #[test]
    fn a_workspace_with_its_tasks_in_obsidian_gets_no_starter_notes() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("lull/Personal");
        fs::create_dir_all(root.join(".lull")).unwrap();
        let config = r#"{"obsidian":{"vault":"Notes","keeps":["tasks"]}}"#;
        fs::write(root.join(CONFIG_PATH), config).unwrap();
        let vault = dir.path().join("Notes");
        fs::create_dir_all(vault.join(".obsidian")).unwrap();
        let list = dir.path().join("obsidian.json");
        fs::write(
            &list,
            json!({ "vaults": { "a": { "path": vault } } }).to_string(),
        )
        .unwrap();

        let lull = dir.path().join("lull");
        assert_eq!(create(&lull, "Personal", &[list]), Ok(root.clone()));
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);

        assert!(create(&lull, "Personal", &[])
            .unwrap_err()
            .contains("not on this device"));
        let other = create(&lull, "Business", &[]).unwrap();
        assert!(other.join("Buckets/Personal.md").is_file());
    }
}
