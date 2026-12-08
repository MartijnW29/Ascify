mod vcam;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(vcam::Vcam::default())
        .invoke_handler(tauri::generate_handler![
            vcam::vcam_status,
            vcam::vcam_install,
            vcam::vcam_uninstall,
            vcam::vcam_set_resolution,
            vcam::vcam_frame,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
