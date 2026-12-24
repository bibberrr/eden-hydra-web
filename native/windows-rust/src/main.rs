#![cfg_attr(windows, windows_subsystem = "windows")]

mod assets;
mod server;
mod window;

use std::env;
use std::io::{self, Write};
use std::process;
use std::thread;
use std::time::Duration;

use assets::AssetStore;
use server::HttpServer;

const DEFAULT_PORT: u16 = 41877;

#[derive(Debug, Clone, PartialEq, Eq)]
struct CliConfig {
    port: u16,
    vr: bool,
    webgl: bool,
    server_only: bool,
    help: bool,
}

impl Default for CliConfig {
    fn default() -> Self {
        Self {
            port: DEFAULT_PORT,
            vr: false,
            webgl: false,
            server_only: false,
            help: false,
        }
    }
}

fn parse_args<I, S>(args: I) -> Result<CliConfig, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut cfg = CliConfig::default();
    let mut iter = args.into_iter();
    while let Some(raw) = iter.next() {
        let arg = raw.as_ref();
        if arg == "--vr" {
            cfg.vr = true;
        } else if arg == "--webgl" {
            cfg.webgl = true;
        } else if arg == "--server-only" {
            cfg.server_only = true;
        } else if arg == "--help" || arg == "-h" {
            cfg.help = true;
        } else if arg == "--port" {
            let val = iter
                .next()
                .ok_or_else(|| "Missing port number after --port".to_string())?;
            cfg.port = val
                .as_ref()
                .parse::<u16>()
                .map_err(|_| format!("Invalid port number: {}", val.as_ref()))?;
        } else if let Some(val) = arg.strip_prefix("--port=") {
            cfg.port = val
                .parse::<u16>()
                .map_err(|_| format!("Invalid port number: {}", val))?;
        } else {
            return Err(format!("Unknown argument: {}", arg));
        }
    }
    Ok(cfg)
}

fn usage_text() -> &'static str {
    "EDEN // HYDRA v7.0.0 — Windows Standalone Host\n\n\
     Usage:\n  EDEN-HYDRA-Windows-x64.exe [OPTIONS]\n\n\
     Options:\n  \
       --port <N>      Preferred localhost port (default: 41877; falls back to free port)\n  \
       --vr            Open in Quest 3 / VR preset (?quest3=1)\n  \
       --webgl         Force Three.js r187 WebGL 2 backend (?webgl=1)\n  \
       --server-only   Run headless HTTP server only and print URL to stdout\n  \
       -h, --help      Show this help text\n"
}

fn main() {
    let config = match parse_args(env::args().skip(1)) {
        Ok(c) => c,
        Err(msg) => {
            window::attach_parent_console();
            window::show_error("EDEN // HYDRA — Invalid Argument", &format!("{}\n\n{}", msg, usage_text()));
            process::exit(2);
        }
    };

    if config.help {
        window::attach_parent_console();
        if cfg!(windows) {
            let _ = writeln!(io::stdout(), "{}", usage_text());
            let _ = io::stdout().flush();
            window::show_info("EDEN // HYDRA — Help", usage_text());
        } else {
            print!("{}", usage_text());
        }
        return;
    }

    if config.server_only {
        window::attach_parent_console();
    }

    let store = match AssetStore::open_default() {
        Ok(s) => s,
        Err(e) => {
            window::show_error(
                "EDEN // HYDRA — Asset Error",
                &format!("Failed to open embedded web assets:\n{}", e),
            );
            process::exit(1);
        }
    };

    let server = match HttpServer::start(config.port, store.clone()) {
        Ok(s) => s,
        Err(e) => {
            window::show_error(
                "EDEN // HYDRA — Server Error",
                &format!("Failed to start local HTTP server:\n{}", e),
            );
            process::exit(1);
        }
    };

    let url = window::build_target_url(server.port(), config.vr, config.webgl);

    if config.server_only {
        let count_note = store
            .file_count()
            .map(|n| format!(" ({} files from {})", n, store.source_label()))
            .unwrap_or_default();
        println!("{}", url);
        let _ = io::stdout().flush();
        eprintln!("EDEN // HYDRA server ready at {}{}", url, count_note);
        loop {
            thread::sleep(Duration::from_millis(250));
        }
    }

    window::launch_and_wait(&url);
    server.shutdown();
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Cursor, Read as IoRead, Write as IoWrite};
    use std::net::TcpStream;
    use zip::write::SimpleFileOptions;
    use zip::{CompressionMethod, ZipWriter};

    fn make_fake_pe_with_zip() -> Vec<u8> {
        // Fake PE header prefix followed by a real in-memory ZIP archive.
        let mut buf = Vec::new();
        buf.extend_from_slice(b"MZ\x90\x00FAKE_PE_HEADER_PADDING_");
        buf.resize(512, 0xCC);

        let mut zip_bytes = Vec::new();
        {
            let mut writer = ZipWriter::new(Cursor::new(&mut zip_bytes));
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

            writer.start_file("index.html", opts).unwrap();
            writer
                .write_all(b"<!doctype html><title>EDEN // HYDRA</title>")
                .unwrap();

            writer.start_file("wasm/planet-eden.wasm", opts).unwrap();
            writer.write_all(b"\0asm\x01\x00\x00\x00").unwrap();

            writer.start_file("portals/embed.html", opts).unwrap();
            writer.write_all(b"<html><body>Portals</body></html>").unwrap();

            writer.start_file("assets/app.js", opts).unwrap();
            writer.write_all(b"export const ok = true;").unwrap();

            writer.finish().unwrap();
        }

        buf.extend_from_slice(&zip_bytes);
        buf
    }

    fn http_request(port: u16, method: &str, target: &str) -> (String, Vec<u8>) {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        let req = format!(
            "{} {} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
            method, target, port
        );
        stream.write_all(req.as_bytes()).unwrap();
        stream.flush().unwrap();

        let mut raw = Vec::new();
        stream.read_to_end(&mut raw).unwrap();
        let sep = raw
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .expect("HTTP response missing header terminator");
        let headers = String::from_utf8_lossy(&raw[..sep]).to_string();
        let body = raw[sep + 4..].to_vec();
        (headers, body)
    }

    #[test]
    fn cli_args_parse_flags() {
        let cfg = parse_args(["--port", "42000", "--vr", "--webgl", "--server-only"]).unwrap();
        assert_eq!(cfg.port, 42000);
        assert!(cfg.vr);
        assert!(cfg.webgl);
        assert!(cfg.server_only);
        assert_eq!(
            window::build_target_url(cfg.port, cfg.vr, cfg.webgl),
            "http://127.0.0.1:42000/?quest3=1&webgl=1"
        );
        assert_eq!(
            window::build_target_url(41877, false, false),
            "http://127.0.0.1:41877/"
        );
        assert_eq!(
            window::build_target_url(41877, true, false),
            "http://127.0.0.1:41877/?quest3=1"
        );
        assert_eq!(
            window::build_target_url(41877, false, true),
            "http://127.0.0.1:41877/?webgl=1"
        );
    }

    #[test]
    fn chromium_args_include_required_flags() {
        let args = window::chromium_args("http://127.0.0.1:41877/?quest3=1", std::path::Path::new("C:\\profile"));
        assert!(args.contains(&"--app=http://127.0.0.1:41877/?quest3=1".to_string()));
        assert!(args.contains(&"--user-data-dir=C:\\profile".to_string()));
        assert!(args.contains(&"--autoplay-policy=no-user-gesture-required".to_string()));
        assert!(args.contains(&"--enable-unsafe-webgpu".to_string()));
        assert!(args.contains(&"--window-size=1440,900".to_string()));
        assert!(args.contains(&"--disable-features=msWebOOUI,msPdfOOUI".to_string()));
    }

    #[test]
    fn asset_store_reads_zip_appended_to_fake_pe_and_blocks_traversal() {
        let data = make_fake_pe_with_zip();
        let store = AssetStore::from_zip_reader(Cursor::new(data), "fake.exe".to_string()).unwrap();

        assert_eq!(store.file_count(), Some(4));

        let idx = store.get("/").unwrap();
        assert_eq!(idx.content_type, "text/html; charset=utf-8");
        assert!(idx.bytes.starts_with(b"<!doctype html>"));

        let wasm = store.get("/wasm/planet-eden.wasm?v=7").unwrap();
        assert_eq!(wasm.content_type, "application/wasm");
        assert_eq!(wasm.bytes, b"\0asm\x01\x00\x00\x00");

        let portals = store.get("/portals/").unwrap();
        assert_eq!(portals.content_type, "text/html; charset=utf-8");
        assert_eq!(portals.bytes, b"<html><body>Portals</body></html>");

        let js = store.get("/assets/app.js").unwrap();
        assert_eq!(js.content_type, "application/javascript; charset=utf-8");

        assert!(store.get("/../secret").is_none());
        assert!(store.get("/%2e%2e/secret").is_none());
        assert!(store.get("/wasm\\planet-eden.wasm").is_none());
        assert!(store.get("/index.html%00.png").is_none());
    }

    #[test]
    fn live_http_server_serves_assets_head_and_blocks_traversal() {
        let data = make_fake_pe_with_zip();
        let store = AssetStore::from_zip_reader(Cursor::new(data), "fake.exe".to_string()).unwrap();
        let server = HttpServer::start(0, store).unwrap();
        let port = server.port();

        let (h_root, b_root) = http_request(port, "GET", "/");
        assert!(h_root.starts_with("HTTP/1.1 200 OK"), "headers: {}", h_root);
        assert!(h_root.contains("Content-Type: text/html; charset=utf-8"));
        assert!(h_root.contains("Access-Control-Allow-Origin: *"));
        assert!(h_root.contains("Connection: close"));
        assert!(b_root.starts_with(b"<!doctype html>"));

        let (h_vr, b_vr) = http_request(port, "GET", "/?quest3=1");
        assert!(h_vr.starts_with("HTTP/1.1 200 OK"));
        assert_eq!(b_vr, b_root);

        let (h_wasm, b_wasm) = http_request(port, "GET", "/wasm/planet-eden.wasm");
        assert!(h_wasm.starts_with("HTTP/1.1 200 OK"));
        assert!(h_wasm.contains("Content-Type: application/wasm"));
        assert_eq!(b_wasm, b"\0asm\x01\x00\x00\x00");

        let (h_head, b_head) = http_request(port, "HEAD", "/index.html");
        assert!(h_head.starts_with("HTTP/1.1 200 OK"));
        assert!(h_head.contains(&format!("Content-Length: {}", b_root.len())));
        assert!(b_head.is_empty());

        let (h_404, _) = http_request(port, "GET", "/../secret");
        assert!(h_404.starts_with("HTTP/1.1 404 Not Found"));

        let (h_405, _) = http_request(port, "POST", "/");
        assert!(h_405.starts_with("HTTP/1.1 405 Method Not Allowed"));

        server.shutdown();
    }
}
