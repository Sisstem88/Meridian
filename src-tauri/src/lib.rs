use serde::Serialize;
use std::path::Path;
use std::sync::Mutex;
use tauri::{Emitter, Manager};

const MAX_IMPORT_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Clone, Serialize)]
pub struct LoadedWorkflowFile {
    pub name: String,
    pub bytes: Vec<u8>,
}

struct PendingLaunchFile(Mutex<Option<String>>);

pub fn is_supported_workflow_file(arg: &str) -> bool {
    if arg.starts_with('-') {
        return false;
    }
    let lower = arg.to_ascii_lowercase();
    lower.ends_with(".meridian")
        || lower.ends_with(".json")
        || lower.ends_with(".mmd")
        || lower.ends_with(".mermaid")
        || lower.ends_with(".bpmn")
        || lower.ends_with(".xml")
        || lower.ends_with(".vsdx")
}

pub fn extract_launch_file_arg(args: &[String]) -> Option<String> {
    args.iter()
        .skip(1)
        .find(|arg| is_supported_workflow_file(arg) && Path::new(arg.as_str()).is_file())
        .cloned()
}

fn read_workflow_file(path_str: &str) -> Result<LoadedWorkflowFile, String> {
    let path = Path::new(path_str);
    let meta = std::fs::metadata(path).map_err(|e| format!("Failed to inspect file: {e}"))?;
    if meta.len() > MAX_IMPORT_BYTES {
        return Err("File exceeds 25 MB import limit.".to_string());
    }
    let bytes = std::fs::read(path).map_err(|e| format!("Failed to read file: {e}"))?;
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("workspace.meridian")
        .to_string();
    Ok(LoadedWorkflowFile { name, bytes })
}

fn resolve_mcp_workspace_path() -> Result<std::path::PathBuf, String> {
    if let Ok(explicit) = std::env::var("MERIDIAN_WORKSPACE_FILE") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return Ok(std::path::PathBuf::from(trimmed));
        }
    }
    #[cfg(target_os = "windows")]
    if let Some(appdata) = std::env::var_os("APPDATA") {
        return Ok(std::path::PathBuf::from(appdata)
            .join("sisstem88")
            .join("meridian")
            .join("workspace.json"));
    }
    if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
        if !xdg.is_empty() {
            return Ok(std::path::PathBuf::from(xdg)
                .join("sisstem88")
                .join("meridian")
                .join("workspace.json"));
        }
    }
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(std::path::PathBuf::from)
        .ok_or_else(|| "Unable to determine user home directory for Meridian MCP sync".to_string())?;
    Ok(home
        .join(".local")
        .join("share")
        .join("sisstem88")
        .join("meridian")
        .join("workspace.json"))
}

#[tauri::command]
fn read_meridian_mcp_workspace() -> Result<Option<String>, String> {
    let path = resolve_mcp_workspace_path()?;
    if !path.is_file() {
        return Ok(None);
    }
    std::fs::read_to_string(&path)
        .map(Some)
        .map_err(|e| format!("Failed to read Meridian MCP workspace: {e}"))
}

#[tauri::command]
fn write_meridian_mcp_workspace(payload: String) -> Result<(), String> {
    let path = resolve_mcp_workspace_path()?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create Meridian MCP workspace dir: {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, payload.as_bytes())
        .map_err(|e| format!("Failed to write Meridian MCP workspace temp file: {e}"))?;
    std::fs::rename(&tmp, &path)
        .map_err(|e| format!("Failed to replace Meridian MCP workspace file: {e}"))
}

#[tauri::command]
fn take_launch_file(state: tauri::State<'_, PendingLaunchFile>) -> Option<LoadedWorkflowFile> {
    let pending_path = state.0.lock().ok().and_then(|mut guard| guard.take())?;
    read_workflow_file(&pending_path).ok()
}

fn write_startup_log(message: &str) {
    let base_dir = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("HOME"))
        .map(std::path::PathBuf::from);
    if let Some(dir) = base_dir {
        let log_dir = dir.join("Meridian");
        if std::fs::create_dir_all(&log_dir).is_ok() {
            let _ = std::fs::write(log_dir.join("startup.log"), message);
        }
    }
}

#[cfg(target_os = "windows")]
fn show_windows_error_dialog(title: &str, message: &str) {
    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(
            hwnd: *mut core::ffi::c_void,
            lp_text: *const u16,
            lp_caption: *const u16,
            u_type: u32,
        ) -> i32;
    }

    const MB_ICONERROR: u32 = 0x0000_0010;
    let title_w: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
    let msg_w: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY: title_w and msg_w are null-terminated UTF-16 buffers valid for the duration of the call.
    unsafe {
        MessageBoxW(std::ptr::null_mut(), msg_w.as_ptr(), title_w.as_ptr(), MB_ICONERROR);
    }
}

fn report_startup_failure(err: &dyn std::fmt::Display) -> ! {
    let detail = format!("Meridian failed to start:\n\n{err}");
    write_startup_log(&detail);
    #[cfg(target_os = "windows")]
    show_windows_error_dialog("Meridian — Startup Error", &detail);
    panic!("{detail}");
}

/// Starts the Tauri desktop runtime with single-instance window focus and file-open support.
pub fn run(initial_file: Option<String>) {
    let result = tauri::Builder::default()
        .manage(PendingLaunchFile(Mutex::new(initial_file)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(file_path) = extract_launch_file_arg(&args) {
                if let Ok(loaded) = read_workflow_file(&file_path) {
                    let _ = app.emit("meridian://open-file", loaded);
                }
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .invoke_handler(tauri::generate_handler![
            take_launch_file,
            read_meridian_mcp_workspace,
            write_meridian_mcp_workspace
        ])
        .run(tauri::generate_context!());

    if let Err(err) = result {
        report_startup_failure(&err);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_supported_workflow_extensions() {
        assert!(is_supported_workflow_file("ops.meridian"));
        assert!(is_supported_workflow_file("backup.meridian.json"));
        assert!(is_supported_workflow_file("diagram.bpmn"));
        assert!(is_supported_workflow_file("flow.mmd"));
        assert!(is_supported_workflow_file("legacy.vsdx"));
        assert!(!is_supported_workflow_file("--inspect"));
        assert!(!is_supported_workflow_file("notes.txt"));
    }

    #[test]
    fn reads_existing_workflow_file_and_rejects_missing_paths() {
        let missing = read_workflow_file("/tmp/does-not-exist-meridian-test.meridian");
        assert!(missing.is_err());

        let temp_path = std::env::temp_dir().join("meridian-rust-test.meridian");
        std::fs::write(&temp_path, br#"{"maps":[]}"#).expect("write test .meridian file");
        let loaded = read_workflow_file(temp_path.to_str().unwrap()).expect("read .meridian file");
        assert_eq!(loaded.name, "meridian-rust-test.meridian");
        assert_eq!(loaded.bytes, br#"{"maps":[]}"#);
        let _ = std::fs::remove_file(&temp_path);
    }
}
