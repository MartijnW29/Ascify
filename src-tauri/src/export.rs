//! Saving exports. The page never names a path itself: it asks for a save dialog,
//! the chosen path stays here, and the next write goes to exactly that file.

use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
pub struct Export {
    target: Mutex<Option<PathBuf>>,
}

/// Opens the Windows save dialog. Returns the chosen path, or None when cancelled.
#[tauri::command]
pub async fn export_pick(
    app: AppHandle,
    state: State<'_, Export>,
    name: String,
    label: String,
    ext: String,
) -> Result<Option<String>, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_file_name(&name)
        .add_filter(&label, &[ext.as_str()])
        .save_file(move |p| {
            let _ = tx.send(p);
        });
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten())
        .await
        .map_err(|e| e.to_string())?;
    let path = match picked {
        Some(p) => p.into_path().map_err(|e| e.to_string())?,
        None => return Ok(None),
    };
    let shown = path.to_string_lossy().into_owned();
    *state.target.lock().unwrap() = Some(path);
    Ok(Some(shown))
}

/// Body: the file's bytes. Writes them to the path picked last, once.
#[tauri::command]
pub fn export_write(request: tauri::ipc::Request, state: State<Export>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err("expected raw body".into());
    };
    let path = state.target.lock().unwrap().take().ok_or("no file chosen")?;
    std::fs::write(&path, body).map_err(|e| e.to_string())
}

/// Forget the picked path (export cancelled or failed).
#[tauri::command]
pub fn export_cancel(state: State<Export>) {
    *state.target.lock().unwrap() = None;
}
