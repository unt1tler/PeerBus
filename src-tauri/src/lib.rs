mod commands;
mod state;

use state::PeerBusState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PeerBusState::load())
        .setup(|app| {
            #[cfg(target_os = "windows")]
            if let Some(window) = app.get_webview_window("main") {
                let _ = window_vibrancy::apply_acrylic(&window, Some((36, 37, 41, 115)));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_state,
            commands::update_display_name,
            commands::update_settings,
            commands::pick_wintun_dll,
            commands::download_wintun_driver,
            commands::relaunch_as_admin,
            commands::host_lobby,
            commands::join_lobby,
            commands::leave_network,
            commands::host_set_password,
            commands::host_set_locked,
            commands::host_set_whitelist_only,
            commands::host_add_whitelist,
            commands::host_remove_whitelist,
            commands::host_kick_peer,
            commands::host_block_peer,
            commands::host_unblock_peer,
            commands::remove_recent_room,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PeerBus");
}
