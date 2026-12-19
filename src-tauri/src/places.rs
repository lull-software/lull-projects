use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::workspace::CONFIG_PATH;

const KIND: &str = "tasks";

#[derive(Deserialize)]
struct Config {
    obsidian: Option<Connection>,
}

#[derive(Deserialize)]
struct Connection {
    vault: String,
    #[serde(default)]
    keeps: Vec<String>,
}

#[derive(Deserialize)]
struct ObsidianList {
    vaults: HashMap<String, ListedVault>,
}

#[derive(Deserialize)]
struct ListedVault {
    path: PathBuf,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct TasksHome {
    path: PathBuf,
    pub(crate) vault: Option<String>,
}

pub(crate) fn home_of(workspace: &Path, lists: &[PathBuf]) -> Result<TasksHome, String> {
    let connection = fs::read_to_string(workspace.join(CONFIG_PATH))
        .ok()
        .and_then(|text| serde_json::from_str::<Config>(&text).ok())
        .and_then(|config| config.obsidian)
        .filter(|connection| connection.keeps.iter().any(|kind| kind == KIND));
    let Some(Connection { vault, .. }) = connection else {
        return Ok(TasksHome {
            path: workspace.to_owned(),
            vault: None,
        });
    };

    let mut paths: Vec<PathBuf> = lists
        .iter()
        .filter_map(|list| fs::read_to_string(list).ok())
        .filter_map(|text| serde_json::from_str::<ObsidianList>(&text).ok())
        .flat_map(|list| list.vaults.into_values())
        .map(|listed| listed.path)
        .filter(|path| path.file_name().is_some_and(|name| *name == *vault))
        .filter(|path| path.join(".obsidian").is_dir())
        .collect();
    paths.sort();
    paths.dedup();
    match paths.len() {
        1 => Ok(TasksHome {
            path: paths.remove(0),
            vault: Some(vault),
        }),
        0 => Err(format!(
            "This workspace keeps tasks in the Obsidian vault {vault}, which is not on this device yet. Open it in Obsidian here once."
        )),
        _ => Err(format!(
            "This workspace keeps tasks in the Obsidian vault {vault}, and this device has two with that name. Rename one of them in Obsidian."
        )),
    }
}

pub(crate) fn obsidian_lists(app: &AppHandle) -> Vec<PathBuf> {
    let paths = app.path();
    let home = |below: &str| paths.home_dir().ok().map(|home| home.join(below));
    [
        paths.config_dir().ok(),
        home(".var/app/md.obsidian.Obsidian/config"),
        home("snap/obsidian/current/.config"),
    ]
    .into_iter()
    .flatten()
    .map(|dir| dir.join("obsidian/obsidian.json"))
    .collect()
}

/// Where the workspace keeps tasks, projects, goals, and buckets: in itself, or in the Obsidian
/// vault that the user chose in Lull.
#[tauri::command(async)]
pub fn tasks_home(app: AppHandle, path: PathBuf) -> Result<TasksHome, String> {
    home_of(&path, &obsidian_lists(&app))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    struct Device {
        _dir: tempfile::TempDir,
        root: PathBuf,
    }

    impl Device {
        fn new(vaults: &[&str], config: &str) -> Self {
            let dir = tempfile::tempdir().unwrap();
            let root = dir.path().to_owned();
            fs::create_dir_all(root.join("Lull/.lull")).unwrap();
            fs::write(root.join("Lull").join(CONFIG_PATH), config).unwrap();
            let listed: HashMap<_, _> = vaults
                .iter()
                .map(|name| {
                    fs::create_dir_all(root.join(name).join(".obsidian")).unwrap();
                    (*name, json!({ "path": root.join(name) }))
                })
                .collect();
            let list = json!({ "vaults": listed }).to_string();
            fs::write(root.join("obsidian.json"), list).unwrap();
            Self { _dir: dir, root }
        }

        fn home(&self) -> Result<TasksHome, String> {
            home_of(&self.root.join("Lull"), &[self.root.join("obsidian.json")])
        }

        fn own(&self) -> Result<TasksHome, String> {
            Ok(TasksHome {
                path: self.root.join("Lull"),
                vault: None,
            })
        }
    }

    const IN_OBSIDIAN: &str = r#"{"obsidian":{"vault":"Notes","keeps":["ideas","tasks"]}}"#;

    #[test]
    fn tasks_go_to_the_vault_only_when_the_workspace_says_so() {
        let device = Device::new(&["Notes", "Other"], IN_OBSIDIAN);
        assert_eq!(
            device.home(),
            Ok(TasksHome {
                path: device.root.join("Notes"),
                vault: Some("Notes".into())
            })
        );
        for config in [
            r#"{"version":1}"#,
            r#"{"obsidian":{"vault":"Notes","keeps":["ideas"]}}"#,
            r#"{"obsidian":"#,
        ] {
            let device = Device::new(&["Notes"], config);
            assert_eq!(device.home(), device.own(), "{config}");
        }
    }

    #[test]
    fn a_vault_that_is_missing_or_ambiguous_is_an_error() {
        let missing = Device::new(&["Other"], IN_OBSIDIAN).home().unwrap_err();
        assert!(missing.contains("not on this device"), "{missing}");
        let two = Device::new(&["a/Notes", "b/Notes"], IN_OBSIDIAN);
        assert!(two.home().unwrap_err().contains("two with that name"));
    }
}
