use std::path::Path;

pub fn build_target_url(port: u16, vr: bool, webgl: bool) -> String {
    let mut query_parts = Vec::new();
    if vr {
        query_parts.push("quest3=1");
    }
    if webgl {
        query_parts.push("webgl=1");
    }
    if query_parts.is_empty() {
        format!("http://127.0.0.1:{}/", port)
    } else {
        format!("http://127.0.0.1:{}/?{}", port, query_parts.join("&"))
    }
}

#[allow(dead_code)]
pub fn chromium_args(url: &str, profile_dir: &Path) -> Vec<String> {
    vec![
        format!("--app={}", url),
        format!("--user-data-dir={}", profile_dir.display()),
        "--no-first-run".to_string(),
        "--no-default-browser-check".to_string(),
        "--autoplay-policy=no-user-gesture-required".to_string(),
        "--enable-unsafe-webgpu".to_string(),
        "--window-size=1440,900".to_string(),
        "--disable-features=msWebOOUI,msPdfOOUI".to_string(),
    ]
}

#[cfg(windows)]
mod imp {
    use super::chromium_args;
    use std::env;
    use std::fs;
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::process::CommandExt;
    use std::path::PathBuf;
    use std::process::Command;
    use std::ptr;
    use std::time::{Duration, Instant};

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const MB_OK: u32 = 0x0000_0000;
    const MB_ICONINFORMATION: u32 = 0x0000_0040;
    const MB_ICONERROR: u32 = 0x0000_0010;
    const SW_SHOWNORMAL: i32 = 1;
    const ATTACH_PARENT_PROCESS: u32 = 0xFFFF_FFFF;

    #[link(name = "user32")]
    extern "system" {
        fn MessageBoxW(hwnd: *mut core::ffi::c_void, text: *const u16, caption: *const u16, u_type: u32) -> i32;
    }

    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(
            hwnd: *mut core::ffi::c_void,
            operation: *const u16,
            file: *const u16,
            parameters: *const u16,
            directory: *const u16,
            show_cmd: i32,
        ) -> isize;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn AttachConsole(dw_process_id: u32) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        std::ffi::OsStr::new(s)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    }

    pub fn attach_parent_console() {
        unsafe {
            let _ = AttachConsole(ATTACH_PARENT_PROCESS);
        }
    }

    pub fn show_info(title: &str, message: &str) {
        let t = to_wide(title);
        let m = to_wide(message);
        unsafe {
            MessageBoxW(ptr::null_mut(), m.as_ptr(), t.as_ptr(), MB_OK | MB_ICONINFORMATION);
        }
    }

    pub fn show_error(title: &str, message: &str) {
        let t = to_wide(title);
        let m = to_wide(message);
        unsafe {
            MessageBoxW(ptr::null_mut(), m.as_ptr(), t.as_ptr(), MB_OK | MB_ICONERROR);
        }
    }

    fn profile_dir() -> PathBuf {
        let base = env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(env::temp_dir);
        let dir = base.join("EDEN-HYDRA").join("profile");
        let _ = fs::create_dir_all(&dir);
        dir
    }

    fn detect_chromium_browser() -> Option<PathBuf> {
        let pf = env::var_os("ProgramFiles").map(PathBuf::from);
        let pf86 = env::var_os("ProgramFiles(x86)").map(PathBuf::from);
        let local = env::var_os("LOCALAPPDATA").map(PathBuf::from);

        let relative_candidates = [
            // Edge
            "Microsoft\\Edge\\Application\\msedge.exe",
            // Chrome
            "Google\\Chrome\\Application\\chrome.exe",
            // Brave
            "BraveSoftware\\Brave-Browser\\Application\\brave.exe",
        ];

        for rel in relative_candidates {
            for base in [&pf86, &pf, &local] {
                if let Some(root) = base {
                    let candidate = root.join(rel);
                    if candidate.is_file() {
                        return Some(candidate);
                    }
                }
            }
        }

        // Fallback: query PATH via `where` without flashing a console window.
        for exe in ["msedge.exe", "chrome.exe", "brave.exe"] {
            if let Ok(output) = Command::new("where")
                .arg(exe)
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                if output.status.success() {
                    let stdout = String::from_utf8_lossy(&output.stdout);
                    for line in stdout.lines() {
                        let p = PathBuf::from(line.trim());
                        if p.is_file() {
                            return Some(p);
                        }
                    }
                }
            }
        }

        None
    }

    fn open_default_browser(url: &str) -> bool {
        let op = to_wide("open");
        let target = to_wide(url);
        let res = unsafe {
            ShellExecuteW(
                ptr::null_mut(),
                op.as_ptr(),
                target.as_ptr(),
                ptr::null(),
                ptr::null(),
                SW_SHOWNORMAL,
            )
        };
        if res > 32 {
            return true;
        }
        Command::new("cmd")
            .args(["/c", "start", "", url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .is_ok()
    }

    pub fn launch_and_wait(url: &str) {
        if let Some(browser) = detect_chromium_browser() {
            let profile = profile_dir();
            let args = chromium_args(url, &profile);
            let started = Instant::now();

            match Command::new(&browser).args(&args).spawn() {
                Ok(mut child) => {
                    let _ = child.wait();
                    // Edge/Chrome can hand off to an already-running process with the same profile
                    // and exit quickly; keep the local HTTP server alive until the user dismisses.
                    if started.elapsed() < Duration::from_secs(3) {
                        show_info(
                            "EDEN // HYDRA",
                            &format!(
                                "EDEN // HYDRA is running at:\n{}\n\nClick OK to stop the local server when you are done.",
                                url
                            ),
                        );
                    }
                    return;
                }
                Err(_) => {
                    // Fall through to default browser fallback.
                }
            }
        }

        let _ = open_default_browser(url);
        show_info(
            "EDEN // HYDRA",
            &format!(
                "No Edge/Chrome/Brave app host was found, so your default browser was opened at:\n{}\n\nClick OK to stop the local server when you are done.",
                url
            ),
        );
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn attach_parent_console() {}

    pub fn show_info(title: &str, message: &str) {
        println!("[{}] {}", title, message);
    }

    pub fn show_error(title: &str, message: &str) {
        eprintln!("[{}] {}", title, message);
    }

    pub fn launch_and_wait(url: &str) {
        println!("EDEN // HYDRA serving at {}", url);
        println!("(Non-Windows host: browser launch skipped; press Ctrl+C to stop.)");
        loop {
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
    }
}

pub use imp::{attach_parent_console, launch_and_wait, show_error, show_info};
