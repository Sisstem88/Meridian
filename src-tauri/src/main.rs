// Prevents additional console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn is_webview_or_launcher_flag(arg: &str) -> bool {
    arg.starts_with("--") || arg.starts_with("-psn_")
}

fn should_launch_gui(args: &[String]) -> bool {
    args.len() <= 1
        || args[1..]
            .iter()
            .all(|a| is_webview_or_launcher_flag(a) || meridian_lib::is_supported_workflow_file(a))
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if !should_launch_gui(&args) {
        eprintln!(
            "Unsupported argument: \"{}\". Pass a .meridian, .json, .mmd, .bpmn, or .vsdx file.",
            args[1]
        );
        std::process::exit(1);
    }

    #[cfg(target_os = "linux")]
    {
        // Work around WebKitWebProcess Mesa DMABUF crashes on Linux drivers.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }

    let initial_file = meridian_lib::extract_launch_file_arg(&args);
    meridian_lib::run(initial_file);
}

#[cfg(test)]
mod tests {
    use super::should_launch_gui;

    #[test]
    fn allows_webview_flags_and_workflow_files() {
        assert!(should_launch_gui(&["meridian".to_string()]));
        assert!(should_launch_gui(&[
            "meridian".to_string(),
            "ops.meridian".to_string()
        ]));
        assert!(should_launch_gui(&[
            "meridian".to_string(),
            "--ozone-platform=wayland".to_string()
        ]));
        assert!(should_launch_gui(&[
            "meridian".to_string(),
            "-psn_0_12345".to_string()
        ]));
        assert!(!should_launch_gui(&[
            "meridian".to_string(),
            "unknown-flag".to_string()
        ]));
    }
}
