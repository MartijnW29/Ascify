mod export;
mod rec;
mod vcam;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(vcam::Vcam::default())
        .manage(export::Export::default())
        .manage(rec::Rec::default())
        .invoke_handler(tauri::generate_handler![
            export::export_pick,
            export::export_write,
            export::export_cancel,
            rec::rec_open,
            rec::rec_write,
            rec::rec_close,
            rec::rec_abort,
            vcam::vcam_status,
            vcam::vcam_install,
            vcam::vcam_uninstall,
            vcam::vcam_set_resolution,
            vcam::vcam_frame,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
