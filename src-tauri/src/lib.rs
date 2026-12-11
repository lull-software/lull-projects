use tauri::Manager;

mod habits;
mod plugins;
mod workspace;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(habits::WatchState::default())
        .manage(workspace::ActiveWorkspace::default())
        .invoke_handler(tauri::generate_handler![
            workspace::allow_vault,
            workspace::default_workspace_dir,
            workspace::create_workspace,
            workspace::open_workspace_folder,
            plugins::plugin_status,
            plugins::plugin_install,
            plugins::plugin_uninstall,
            habits::plugin_run,
            habits::habits_run,
            habits::habits_watch_start,
            habits::habits_watch_stop
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                app.state::<habits::WatchState>().stop();
            }
        });
}
