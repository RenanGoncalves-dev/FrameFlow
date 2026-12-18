#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    eprintln!("[FrameFlow][lib] Initializing Tauri builder...");
    tauri::Builder::default()
        .setup(|_app| {
            eprintln!("[FrameFlow][lib] Tauri setup hook completed, webview ready.");
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
