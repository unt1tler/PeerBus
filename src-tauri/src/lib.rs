mod commands;
mod discord_rpc;
mod state;

use state::PeerBusState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(PeerBusState::load())
        .setup(|app| {
            let (discord_rx, discord_status) = {
                let st = app.state::<PeerBusState>();
                let guard = st.0.blocking_lock();
                #[cfg(target_os = "windows")]
                if let Some(window) = app.get_webview_window("main") {
                    apply_native_frosted_backdrop(&window, &guard.settings.backdrop_style);
                }
                (guard.discord_tx.subscribe(), guard.discord_status.clone())
            };
            discord_rpc::spawn_discord_rpc_worker(app.handle().clone(), discord_rx, discord_status);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let handle = window.app_handle().clone();
                tauri::async_runtime::spawn(async move {
                    let state = handle.state::<PeerBusState>();
                    let mut guard = state.0.lock().await;
                    guard.stop_active().await;
                    let _ = guard.discord_tx.send(Default::default());
                    drop(guard);
                    handle.exit(0);
                });
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_state,
            commands::update_display_name,
            commands::regenerate_identity,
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
            commands::save_hosted_room,
            commands::set_room_saved,
            commands::remove_recent_room,
            commands::clear_recent_rooms,
        ])
        .run(tauri::generate_context!())
        .expect("error while running PeerBus");
}

#[cfg(target_os = "windows")]
pub fn apply_native_frosted_backdrop(window: &tauri::WebviewWindow, style: &str) {
    use std::sync::atomic::{AtomicBool, Ordering};
    static USING_SWCA_BLUR: AtomicBool = AtomicBool::new(false);

    if let Ok(hwnd) = window.hwnd() {
        use windows_sys::Win32::Graphics::Dwm::{DwmExtendFrameIntoClientArea, DwmSetWindowAttribute};
        use windows_sys::Win32::UI::Controls::MARGINS;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER,
        };

        const DWMWA_USE_IMMERSIVE_DARK_MODE: u32 = 20;
        const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
        const DWMWA_SYSTEMBACKDROP_TYPE: u32 = 38;
        const DWMWCP_ROUND: u32 = 2;
        const DWMSBT_NONE: u32 = 1;
        const DWMSBT_MAINWINDOW: u32 = 2;
        const DWMSBT_TRANSIENTWINDOW: u32 = 3;

        let dark: u32 = 1;
        let corner: u32 = DWMWCP_ROUND;
        let margins = MARGINS {
            cxLeftWidth: -1,
            cxRightWidth: -1,
            cyTopHeight: -1,
            cyBottomHeight: -1,
        };

        if style != "blur" && USING_SWCA_BLUR.swap(false, Ordering::Relaxed) {
            let _ = window_vibrancy::clear_blur(window);
        }

        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd.0,
                DWMWA_USE_IMMERSIVE_DARK_MODE,
                &dark as *const _ as _,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd.0,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &corner as *const _ as _,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = DwmExtendFrameIntoClientArea(hwnd.0, &margins);
            if style == "blur" {
                let _ = DwmSetWindowAttribute(
                    hwnd.0,
                    DWMWA_SYSTEMBACKDROP_TYPE,
                    &DWMSBT_NONE as *const _ as _,
                    std::mem::size_of::<u32>() as u32,
                );
                if window_vibrancy::apply_blur(window, Some((28, 29, 34, 130))).is_ok() {
                    USING_SWCA_BLUR.store(true, Ordering::Relaxed);
                }
            } else {
                let backdrop = if style == "mica" {
                    DWMSBT_MAINWINDOW
                } else {
                    DWMSBT_TRANSIENTWINDOW
                };
                let hr = DwmSetWindowAttribute(
                    hwnd.0,
                    DWMWA_SYSTEMBACKDROP_TYPE,
                    &backdrop as *const _ as _,
                    std::mem::size_of::<u32>() as u32,
                );
                if hr != 0 {
                    if style == "mica" {
                        let _ = window_vibrancy::apply_mica(window, Some(true));
                    } else {
                        let _ = window_vibrancy::apply_acrylic(window, Some((36, 37, 42, 110)));
                    }
                }
            }
            let _ = SetWindowPos(
                hwnd.0,
                std::ptr::null_mut(),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED,
            );
        }
    }
}
