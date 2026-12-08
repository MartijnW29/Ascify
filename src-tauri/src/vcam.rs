//! "Ascify Camera": install/uninstall the camera DLL and hand frames to it.
//! Shared-memory layout must match vcam/src/shared.h.

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering, fence};
use tauri::{AppHandle, Manager, State};
use windows::Win32::Foundation::{CloseHandle, HANDLE};
use windows::Win32::Media::MediaFoundation::{
    MFCreateVirtualCamera, MFVirtualCameraAccess_CurrentUser, MFVirtualCameraLifetime_System,
    MFVirtualCameraType_SoftwareCameraSource,
};
use windows::Win32::System::Com::{COINIT_MULTITHREADED, CoInitializeEx, CoUninitialize};
use windows::Win32::System::Memory::{
    FILE_MAP_READ, FILE_MAP_WRITE, MEMORY_MAPPED_VIEW_ADDRESS, MapViewOfFile, OpenFileMappingW, UnmapViewOfFile,
};
use windows::Win32::System::Registry::{HKEY_LOCAL_MACHINE, RRF_RT_REG_SZ, RegGetValueW};
use windows::Win32::System::SystemInformation::GetTickCount64;
use windows::Win32::System::Threading::{GetExitCodeProcess, INFINITE, WaitForSingleObject};
use windows::Win32::UI::Shell::{SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW};
use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;
use windows::core::{HSTRING, PCWSTR, w};

const CLSID: &str = "{7A3F1C52-9B4E-4E8D-A6C1-3D5B2E9F0A47}";
const FRIENDLY_NAME: &str = "Ascify Camera";
const MAPPING: &str = "Global\\AscifyVirtualCamera";
const MAGIC: u32 = 0x4D41_4356;
const MAX_W: u32 = 1920;
const MAX_H: u32 = 1080;
const PIXELS_OFFSET: usize = 256;
const MAPPING_SIZE: usize = PIXELS_OFFSET + (MAX_W * MAX_H * 4) as usize;

// Byte offsets in AscifySharedHeader.
const OFF_MAGIC: usize = 0;
const OFF_WIDTH: usize = 8;
const OFF_HEIGHT: usize = 12;
const OFF_COUNTER: usize = 16;
const OFF_WRITE_MS: usize = 24;
const OFF_CONSUMERS: usize = 32;
const OFF_OUT_W: usize = 36;
const OFF_OUT_H: usize = 40;

struct Mapping {
    handle: HANDLE,
    base: *mut u8,
}

// The view is only touched while holding the Mutex in `Vcam`.
unsafe impl Send for Mapping {}

impl Mapping {
    fn open() -> Option<Self> {
        unsafe {
            // Only read/write: the camera grants normal users no more than that (see vcam/src/frames.cpp).
            let handle = OpenFileMappingW((FILE_MAP_READ | FILE_MAP_WRITE).0, false, &HSTRING::from(MAPPING)).ok()?;
            let view = MapViewOfFile(handle, FILE_MAP_READ | FILE_MAP_WRITE, 0, 0, MAPPING_SIZE);
            if view.Value.is_null() {
                let _ = CloseHandle(handle);
                return None;
            }
            let m = Mapping { handle, base: view.Value as *mut u8 };
            if m.u32(OFF_MAGIC).load(Ordering::Acquire) != MAGIC {
                return None; // dropped: unmaps
            }
            Some(m)
        }
    }

    fn u32(&self, off: usize) -> &AtomicU32 {
        unsafe { &*(self.base.add(off) as *const AtomicU32) }
    }

    fn u64(&self, off: usize) -> &AtomicU64 {
        unsafe { &*(self.base.add(off) as *const AtomicU64) }
    }

    fn info(&self) -> Link {
        Link {
            consumers: self.u32(OFF_CONSUMERS).load(Ordering::Relaxed),
            out_w: self.u32(OFF_OUT_W).load(Ordering::Relaxed),
            out_h: self.u32(OFF_OUT_H).load(Ordering::Relaxed),
        }
    }

    /// Seqlock write: counter odd while copying, even when done.
    fn write(&self, w: u32, h: u32, rgba: &[u8]) {
        let counter = self.u64(OFF_COUNTER);
        let c = counter.load(Ordering::Relaxed);
        counter.store(c | 1, Ordering::Relaxed);
        fence(Ordering::Release);
        self.u32(OFF_WIDTH).store(w, Ordering::Relaxed);
        self.u32(OFF_HEIGHT).store(h, Ordering::Relaxed);
        unsafe { std::ptr::copy_nonoverlapping(rgba.as_ptr(), self.base.add(PIXELS_OFFSET), rgba.len()) };
        fence(Ordering::Release);
        counter.store((c | 1) + 1, Ordering::Release);
        self.u64(OFF_WRITE_MS).store(unsafe { GetTickCount64() }, Ordering::Release);
    }
}

impl Drop for Mapping {
    fn drop(&mut self) {
        unsafe {
            let _ = UnmapViewOfFile(MEMORY_MAPPED_VIEW_ADDRESS { Value: self.base as _ });
            let _ = CloseHandle(self.handle);
        }
    }
}

#[derive(Default)]
pub struct Vcam {
    mapping: Mutex<Option<Mapping>>,
}

#[derive(Serialize, Clone, Copy, Default)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    /// Apps showing Ascify Camera right now (Teams, Camera app, ...).
    consumers: u32,
    /// Size the camera streams at, so the app can render exactly that.
    out_w: u32,
    out_h: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    installed: bool,
    height: u32,
    #[serde(flatten)]
    link: Link,
}

impl Vcam {
    fn with_mapping<T>(&self, f: impl FnOnce(&Mapping) -> T) -> Option<T> {
        let mut guard = self.mapping.lock().unwrap();
        if guard.is_none() {
            *guard = Mapping::open();
        }
        guard.as_ref().map(f)
    }
}

fn install_dir() -> PathBuf {
    let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
    PathBuf::from(pf).join("Ascify").join("VCam")
}

fn config_path() -> PathBuf {
    let pd = std::env::var("ProgramData").unwrap_or_else(|_| "C:\\ProgramData".into());
    PathBuf::from(pd).join("Ascify").join("vcam.ini")
}

fn configured_height() -> u32 {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|s| s.lines().find_map(|l| l.trim().strip_prefix("height=").map(|v| v.trim().to_owned())))
        .and_then(|v| v.parse().ok())
        .filter(|h| *h == 720 || *h == 1080)
        .unwrap_or(720)
}

/// The DLL is registered and present on disk.
fn is_installed() -> bool {
    let key = HSTRING::from(format!("Software\\Classes\\CLSID\\{CLSID}\\InprocServer32"));
    let mut buf = [0u16; 520];
    let mut len = (buf.len() * 2) as u32;
    let ok = unsafe {
        RegGetValueW(HKEY_LOCAL_MACHINE, &key, PCWSTR::null(), RRF_RT_REG_SZ, None, Some(buf.as_mut_ptr() as _), Some(&mut len))
    };
    if ok.is_err() {
        return false;
    }
    let path = String::from_utf16_lossy(&buf[..(len as usize / 2).saturating_sub(1)]);
    Path::new(&path).exists()
}

/// The DLL shipped with the app, or the freshly built one in development.
fn bundled_dll(app: &AppHandle) -> Option<PathBuf> {
    let bundled = app.path().resource_dir().ok().map(|d| d.join("vcam").join("AscifyVCam.dll"));
    let dev = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("vcam").join("build").join("AscifyVCam.dll");
    bundled.into_iter().chain([dev]).find(|p| p.exists())
}

/// Runs a PowerShell script elevated (one UAC prompt) and waits for it.
fn run_elevated(script: &str) -> Result<(), String> {
    let file = std::env::temp_dir().join(format!("ascify-vcam-{}.ps1", std::process::id()));
    // BOM so Windows PowerShell reads non-ASCII paths correctly.
    std::fs::write(&file, format!("\u{feff}{script}")).map_err(|e| e.to_string())?;
    let params = HSTRING::from(format!(
        "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"{}\"",
        file.display()
    ));
    let mut info = SHELLEXECUTEINFOW {
        cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
        fMask: SEE_MASK_NOCLOSEPROCESS,
        lpVerb: w!("runas"),
        lpFile: w!("powershell.exe"),
        lpParameters: PCWSTR(params.as_ptr()),
        nShow: SW_HIDE.0,
        ..Default::default()
    };
    let result = unsafe { ShellExecuteExW(&mut info) };
    if result.is_err() {
        let _ = std::fs::remove_file(&file);
        return Err("cancelled".into()); // UAC declined
    }
    let mut code = 1u32;
    unsafe {
        WaitForSingleObject(info.hProcess, INFINITE);
        let _ = GetExitCodeProcess(info.hProcess, &mut code);
        let _ = CloseHandle(info.hProcess);
    }
    let _ = std::fs::remove_file(&file);
    if code == 0 { Ok(()) } else { Err(format!("setup failed ({code})")) }
}

fn ps_quote(p: &Path) -> String {
    format!("'{}'", p.display().to_string().replace('\'', "''"))
}

/// Creates (or refreshes) the system-wide camera entry that points at our CLSID.
fn register_camera(remove: bool) -> Result<(), String> {
    std::thread::spawn(move || unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let result = MFCreateVirtualCamera(
            MFVirtualCameraType_SoftwareCameraSource,
            MFVirtualCameraLifetime_System,
            MFVirtualCameraAccess_CurrentUser,
            &HSTRING::from(FRIENDLY_NAME),
            &HSTRING::from(CLSID),
            None,
        )
        .and_then(|cam| {
            let r = if remove { cam.Remove() } else { cam.Start(None) };
            let _ = cam.Shutdown();
            r
        });
        CoUninitialize();
        result.map_err(|e| e.message().to_string())
    })
    .join()
    .map_err(|_| "camera thread panicked".to_string())?
}

#[tauri::command]
pub fn vcam_status(state: State<Vcam>) -> Status {
    Status {
        installed: is_installed(),
        height: configured_height(),
        link: state.with_mapping(|m| m.info()).unwrap_or_default(),
    }
}

#[tauri::command]
pub async fn vcam_install(app: AppHandle) -> Result<(), String> {
    let dll = bundled_dll(&app).ok_or("camera driver missing from this build")?;
    let height = configured_height();
    tauri::async_runtime::spawn_blocking(move || {
        let dir = install_dir();
        let script = format!(
            r#"$ErrorActionPreference = 'Stop'
$dir = {dir}
$dst = Join-Path $dir 'AscifyVCam.dll'
New-Item -ItemType Directory -Force $dir | Out-Null
# Frame Server may still hold an older copy: move it aside instead of stopping the service.
Get-ChildItem $dir -Filter '*.old' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
if (Test-Path $dst) {{ Move-Item -Force $dst (Join-Path $dir ("AscifyVCam.{{0}}.old" -f [guid]::NewGuid())) }}
Copy-Item -Force {src} $dst
$p = Start-Process regsvr32.exe -ArgumentList '/s', "`"$dst`"" -Wait -PassThru
if ($p.ExitCode -ne 0) {{ exit 2 }}
$cfg = Join-Path $env:ProgramData 'Ascify'
New-Item -ItemType Directory -Force $cfg | Out-Null
icacls $cfg /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null
exit 0
"#,
            dir = ps_quote(&dir),
            src = ps_quote(&dll),
        );
        run_elevated(&script)?;
        write_height(height)?;
        register_camera(false)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn vcam_uninstall(state: State<'_, Vcam>) -> Result<(), String> {
    *state.mapping.lock().unwrap() = None;
    tauri::async_runtime::spawn_blocking(|| {
        let _ = register_camera(true);
        let dir = install_dir();
        let script = format!(
            r#"$dir = {dir}
$dst = Join-Path $dir 'AscifyVCam.dll'
if (Test-Path $dst) {{
  Start-Process regsvr32.exe -ArgumentList '/u', '/s', "`"$dst`"" -Wait | Out-Null
  Move-Item -Force $dst (Join-Path $dir ("AscifyVCam.{{0}}.old" -f [guid]::NewGuid()))
}}
Get-ChildItem $dir -Filter '*.old' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
exit 0
"#,
            dir = ps_quote(&dir),
        );
        run_elevated(&script)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn write_height(height: u32) -> Result<(), String> {
    let path = config_path();
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&path, format!("[camera]\r\nheight={height}\r\n")).map_err(|e| e.to_string())
}

/// 720 or 1080. Takes effect the next time an app opens the camera.
#[tauri::command]
pub fn vcam_set_resolution(height: u32) -> Result<(), String> {
    if height != 720 && height != 1080 {
        return Err("unsupported resolution".into());
    }
    write_height(height)
}

/// Body: width and height as little-endian u32, then RGBA pixels, bottom-up (as WebGL readPixels).
#[tauri::command]
pub fn vcam_frame(request: tauri::ipc::Request, state: State<Vcam>) -> Result<Link, String> {
    let tauri::ipc::InvokeBody::Raw(body) = request.body() else {
        return Err("expected raw body".into());
    };
    if body.len() < 8 {
        return Err("short frame".into());
    }
    let w = u32::from_le_bytes(body[0..4].try_into().unwrap());
    let h = u32::from_le_bytes(body[4..8].try_into().unwrap());
    let pixels = &body[8..];
    if w == 0 || h == 0 || w > MAX_W || h > MAX_H || pixels.len() != (w * h * 4) as usize {
        return Err("bad frame size".into());
    }
    Ok(state
        .with_mapping(|m| {
            m.write(w, h, pixels);
            m.info()
        })
        .unwrap_or_default())
}
