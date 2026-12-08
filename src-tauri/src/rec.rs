//! Saving recordings (REC). They go straight to Videos\Ascify, no dialog. The page only
//! gives a file stem and an extension; the folder and the final name are decided here.
//! MP4 is streamed to disk while recording, so long takes do not pile up in memory.

use std::fs::File;
use std::io::{Seek, SeekFrom, Write};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct Rec {
    file: Mutex<Option<(File, PathBuf)>>,
}

fn valid_stem(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Creates a new file in Videos\Ascify and returns its full path.
#[tauri::command]
pub fn rec_open(app: AppHandle, state: State<Rec>, stem: String, ext: String) -> Result<String, String> {
    if !valid_stem(&stem) || !matches!(ext.as_str(), "mp4" | "gif") {
        return Err("bad file name".into());
    }
    let dir = app.path().video_dir().map_err(|e| e.to_string())?.join("Ascify");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut path = dir.join(format!("{stem}.{ext}"));
    let mut n = 2;
    while path.exists() {
        path = dir.join(format!("{stem}-{n}.{ext}"));
        n += 1;
    }
    let file = File::create(&path).map_err(|e| e.to_string())?;
    let shown = path.to_string_lossy().into_owned();
    // A previous take that was never closed: keep what it wrote.
    *state.file.lock().unwrap() = Some((file, path));
    Ok(shown)
}

/// Body: bytes. Header `x-pos`: byte offset to write them at.
#[tauri::command]
pub fn rec_write(request: tauri::ipc::Request, state: State<Rec>) -> Result<(), String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err("expected raw body".into());
    };
    let pos: u64 = request
        .headers()
        .get("x-pos")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or("missing x-pos")?;
    let mut guard = state.file.lock().unwrap();
    let (file, _) = guard.as_mut().ok_or("no recording open")?;
    file.seek(SeekFrom::Start(pos)).map_err(|e| e.to_string())?;
    file.write_all(body).map_err(|e| e.to_string())
}

/// Finishes the file.
#[tauri::command]
pub fn rec_close(state: State<Rec>) -> Result<(), String> {
    if let Some((mut file, _)) = state.file.lock().unwrap().take() {
        file.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Throws the unfinished file away (recording failed).
#[tauri::command]
pub fn rec_abort(state: State<Rec>) {
    if let Some((file, path)) = state.file.lock().unwrap().take() {
        drop(file);
        let _ = std::fs::remove_file(path);
    }
}
