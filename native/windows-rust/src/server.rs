use std::collections::VecDeque;
use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::assets::AssetStore;

const MAX_HEADER_BYTES: usize = 16 * 1024;
const ACCEPT_POLL_MS: u64 = 40;
const MAX_LOG_LINES: usize = 64;
const MAX_SCENE_PUSH_BYTES: usize = 262_144; // 256 KB

#[derive(Default)]
struct ScenePushState {
    payload: Option<String>,
    bytes: usize,
    seq: u64,
}

struct ServerState {
    logs: Mutex<VecDeque<String>>,
    scene_push: Mutex<ScenePushState>,
}

impl ServerState {
    fn new() -> Self {
        Self {
            logs: Mutex::new(VecDeque::with_capacity(MAX_LOG_LINES)),
            scene_push: Mutex::new(ScenePushState::default()),
        }
    }

    fn record_log(&self, message: &str) {
        if message.is_empty() {
            return;
        }
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let entry = format!("{ts} {message}");
        if let Ok(mut logs) = self.logs.lock() {
            if logs.len() >= MAX_LOG_LINES {
                logs.pop_front();
            }
            logs.push_back(entry);
        }
    }

    fn logs_json(&self) -> String {
        let mut out = String::with_capacity(512);
        let guard = match self.logs.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        out.push_str(&format!(r#"{{"ok":true,"count":{},"logs":["#, guard.len()));
        for (i, line) in guard.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            out.push('"');
            json_escape_into(line, &mut out);
            out.push('"');
        }
        out.push_str("]}");
        out
    }

    fn scene_push_get_json(&self) -> String {
        let guard = match self.scene_push.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        match guard.payload {
            Some(ref payload) => {
                let mut out = String::with_capacity(payload.len() + 96);
                out.push_str(&format!(
                    r#"{{"ok":true,"hasPayload":true,"bytes":{},"seq":{},"payload":""#,
                    guard.bytes, guard.seq
                ));
                json_escape_into(payload, &mut out);
                out.push_str(r#""}"#);
                out
            }
            None => r#"{"ok":true,"hasPayload":false,"bytes":0,"seq":0,"payload":null}"#.to_string(),
        }
    }

    fn scene_push_store(&self, payload: String, bytes: usize) -> u64 {
        let mut guard = match self.scene_push.lock() {
            Ok(g) => g,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.payload = Some(payload);
        guard.bytes = bytes;
        guard.seq += 1;
        let seq = guard.seq;
        drop(guard);
        self.record_log(&format!("scene-push stored ({bytes} bytes, seq={seq})"));
        seq
    }
}

pub struct HttpServer {
    port: u16,
    shutdown: Arc<AtomicBool>,
    handle: Option<JoinHandle<()>>,
}

impl HttpServer {
    /// Binds strictly to `127.0.0.1:<preferred_port>`, falling back to `127.0.0.1:0`
    /// if the preferred port is already occupied.
    pub fn start(preferred_port: u16, store: AssetStore) -> io::Result<Self> {
        let listener = match TcpListener::bind(("127.0.0.1", preferred_port)) {
            Ok(l) => l,
            Err(_) if preferred_port != 0 => TcpListener::bind(("127.0.0.1", 0))?,
            Err(e) => return Err(e),
        };
        listener.set_nonblocking(true)?;
        let port = listener.local_addr()?.port();

        let state = Arc::new(ServerState::new());
        state.record_log(&format!(
            "Offline Windows loopback server listening on http://127.0.0.1:{port}/"
        ));

        let shutdown = Arc::new(AtomicBool::new(false));
        let stop_flag = Arc::clone(&shutdown);

        let handle = thread::Builder::new()
            .name("eden-http-accept".to_string())
            .spawn(move || accept_loop(listener, store, state, stop_flag))?;

        Ok(Self {
            port,
            shutdown,
            handle: Some(handle),
        })
    }

    pub fn port(&self) -> u16 {
        self.port
    }

    pub fn shutdown(mut self) {
        self.shutdown.store(true, Ordering::SeqCst);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

impl Drop for HttpServer {
    fn drop(&mut self) {
        self.shutdown.store(true, Ordering::SeqCst);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn accept_loop(
    listener: TcpListener,
    store: AssetStore,
    state: Arc<ServerState>,
    shutdown: Arc<AtomicBool>,
) {
    while !shutdown.load(Ordering::Relaxed) {
        match listener.accept() {
            Ok((stream, _addr)) => {
                let store_clone = store.clone();
                let state_clone = Arc::clone(&state);
                let _ = thread::spawn(move || {
                    let _ = handle_connection(stream, &store_clone, &state_clone);
                });
            }
            Err(ref e) if e.kind() == io::ErrorKind::WouldBlock => {
                thread::sleep(Duration::from_millis(ACCEPT_POLL_MS));
            }
            Err(ref e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(_) => {
                if shutdown.load(Ordering::Relaxed) {
                    break;
                }
                thread::sleep(Duration::from_millis(ACCEPT_POLL_MS));
            }
        }
    }
}

struct ParsedRequest {
    request_line: String,
    content_length: Option<usize>,
    body_prefix: Vec<u8>,
}

fn handle_connection(
    mut stream: TcpStream,
    store: &AssetStore,
    state: &ServerState,
) -> io::Result<()> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let req = match read_request_head(&mut stream) {
        Ok(Some(req)) => req,
        Ok(None) => return Ok(()),
        Err(e) if e.kind() == io::ErrorKind::InvalidData => {
            return write_json_response(
                &mut stream,
                400,
                "Bad Request",
                r#"{"ok":false,"error":"invalid content-length"}"#,
                false,
            );
        }
        Err(e) => return Err(e),
    };

    let mut parts = req.request_line.split_whitespace();
    let method = match parts.next() {
        Some(m) => m,
        None => {
            return write_simple_response(
                &mut stream,
                400,
                "Bad Request",
                "400 Bad Request\n",
                false,
                None,
            );
        }
    };
    let target = match parts.next() {
        Some(t) => t,
        None => {
            return write_simple_response(
                &mut stream,
                400,
                "Bad Request",
                "400 Bad Request\n",
                false,
                None,
            );
        }
    };

    if method == "OPTIONS" {
        return write_options_response(&mut stream);
    }

    let route_path = strip_query_and_fragment(target);

    // Loopback diagnostic API: GET /api/logs
    if route_path == "/api/logs" {
        return match method {
            "GET" => write_json_response(&mut stream, 200, "OK", &state.logs_json(), false),
            "HEAD" => write_json_response(&mut stream, 200, "OK", &state.logs_json(), true),
            _ => write_simple_response(
                &mut stream,
                405,
                "Method Not Allowed",
                "405 Method Not Allowed\n",
                false,
                Some("Allow: GET, HEAD\r\n"),
            ),
        };
    }

    // Loopback scene-push API: GET / POST /api/scene-push
    if route_path == "/api/scene-push" {
        return match method {
            "GET" => {
                write_json_response(&mut stream, 200, "OK", &state.scene_push_get_json(), false)
            }
            "HEAD" => {
                write_json_response(&mut stream, 200, "OK", &state.scene_push_get_json(), true)
            }
            "POST" => handle_scene_push_post(&mut stream, state, req.content_length, req.body_prefix),
            _ => write_simple_response(
                &mut stream,
                405,
                "Method Not Allowed",
                "405 Method Not Allowed\n",
                false,
                Some("Allow: GET, POST, HEAD\r\n"),
            ),
        };
    }

    let is_head = match method {
        "GET" => false,
        "HEAD" => true,
        _ => {
            return write_simple_response(
                &mut stream,
                405,
                "Method Not Allowed",
                "405 Method Not Allowed\n",
                false,
                Some("Allow: GET, HEAD\r\n"),
            );
        }
    };

    if is_head {
        match store.head(target) {
            Some(head) => write_headers(
                &mut stream,
                200,
                "OK",
                head.content_type,
                head.len,
                head.cache_control,
                None,
            ),
            None => write_simple_response(
                &mut stream,
                404,
                "Not Found",
                "404 Not Found\n",
                true,
                None,
            ),
        }
    } else {
        match store.get(target) {
            Some(asset) => {
                write_headers(
                    &mut stream,
                    200,
                    "OK",
                    asset.content_type,
                    asset.bytes.len() as u64,
                    asset.cache_control,
                    None,
                )?;
                stream.write_all(&asset.bytes)?;
                stream.flush()
            }
            None => write_simple_response(
                &mut stream,
                404,
                "Not Found",
                "404 Not Found\n",
                false,
                None,
            ),
        }
    }
}

fn handle_scene_push_post(
    stream: &mut TcpStream,
    state: &ServerState,
    content_length: Option<usize>,
    body_prefix: Vec<u8>,
) -> io::Result<()> {
    let expected = match content_length {
        Some(len) => len,
        None => {
            return write_json_response(
                stream,
                400,
                "Bad Request",
                r#"{"ok":false,"error":"empty payload"}"#,
                false,
            );
        }
    };

    if expected == 0 {
        return write_json_response(
            stream,
            400,
            "Bad Request",
            r#"{"ok":false,"error":"empty payload"}"#,
            false,
        );
    }

    if expected > MAX_SCENE_PUSH_BYTES {
        state.record_log(&format!(
            "scene-push rejected: oversized ({expected} > {MAX_SCENE_PUSH_BYTES})"
        ));
        let res = write_json_response(
            stream,
            413,
            "Payload Too Large",
            r#"{"ok":false,"error":"payload exceeds 256KB"}"#,
            false,
        );
        let _ = stream.shutdown(std::net::Shutdown::Write);
        return res;
    }

    let mut body = body_prefix;
    if body.len() > expected {
        body.truncate(expected);
    }
    while body.len() < expected {
        let remaining = expected - body.len();
        let mut buf = vec![0u8; remaining.min(16 * 1024)];
        let n = match stream.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => n,
            Err(ref e)
                if e.kind() == io::ErrorKind::WouldBlock || e.kind() == io::ErrorKind::TimedOut =>
            {
                break;
            }
            Err(e) => return Err(e),
        };
        body.extend_from_slice(&buf[..n]);
    }

    if body.is_empty() {
        return write_json_response(
            stream,
            400,
            "Bad Request",
            r#"{"ok":false,"error":"empty payload"}"#,
            false,
        );
    }

    let payload = match String::from_utf8(body) {
        Ok(s) => s,
        Err(_) => {
            return write_json_response(
                stream,
                400,
                "Bad Request",
                r#"{"ok":false,"error":"invalid utf-8 payload"}"#,
                false,
            );
        }
    };

    if payload.trim().is_empty() {
        return write_json_response(
            stream,
            400,
            "Bad Request",
            r#"{"ok":false,"error":"empty payload"}"#,
            false,
        );
    }

    let bytes = payload.len();
    let seq = state.scene_push_store(payload, bytes);
    let resp = format!(r#"{{"ok":true,"bytes":{bytes},"seq":{seq}}}"#);
    write_json_response(stream, 200, "OK", &resp, false)
}

fn read_request_head(stream: &mut TcpStream) -> io::Result<Option<ParsedRequest>> {
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    let mut header_end: Option<(usize, usize)> = None;

    loop {
        let n = match stream.read(&mut chunk) {
            Ok(0) => return Ok(None),
            Ok(n) => n,
            Err(ref e)
                if e.kind() == io::ErrorKind::WouldBlock || e.kind() == io::ErrorKind::TimedOut =>
            {
                return Ok(None);
            }
            Err(e) => return Err(e),
        };
        buf.extend_from_slice(&chunk[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = Some((pos, pos + 4));
            break;
        }
        if let Some(pos) = buf.windows(2).position(|w| w == b"\n\n") {
            header_end = Some((pos, pos + 2));
            break;
        }
        if buf.len() >= MAX_HEADER_BYTES {
            break;
        }
    }

    let (head_slice, body_prefix) = match header_end {
        Some((end, body_start)) => (&buf[..end], buf[body_start..].to_vec()),
        None => (&buf[..], Vec::new()),
    };

    let head_text = String::from_utf8_lossy(head_slice);
    let mut lines = head_text.lines();
    let first_line = lines.next().unwrap_or("").trim().to_string();
    if first_line.is_empty() {
        return Ok(None);
    }

    let mut content_length: Option<usize> = None;
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                let parsed = value
                    .trim()
                    .parse::<usize>()
                    .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "bad content-length"))?;
                content_length = Some(parsed);
            }
        }
    }

    Ok(Some(ParsedRequest {
        request_line: first_line,
        content_length,
        body_prefix,
    }))
}

fn strip_query_and_fragment(target: &str) -> &str {
    let no_frag = target.split('#').next().unwrap_or(target);
    no_frag.split('?').next().unwrap_or(no_frag)
}

fn json_escape_into(input: &str, out: &mut String) {
    for ch in input.chars() {
        match ch {
            '"' => out.push_str(r#"\""#),
            '\\' => out.push_str(r#"\\"#),
            '\x08' => out.push_str(r#"\b"#),
            '\x0c' => out.push_str(r#"\f"#),
            '\n' => out.push_str(r#"\n"#),
            '\r' => out.push_str(r#"\r"#),
            '\t' => out.push_str(r#"\t"#),
            c if (c as u32) < 0x20 => {
                out.push_str(&format!(r#"\u{:04x}"#, c as u32));
            }
            c => out.push(c),
        }
    }
}

fn write_options_response(stream: &mut TcpStream) -> io::Result<()> {
    let header = "HTTP/1.1 204 No Content\r\n\
                  Access-Control-Allow-Origin: *\r\n\
                  Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS\r\n\
                  Access-Control-Allow-Headers: *\r\n\
                  Content-Length: 0\r\n\
                  Connection: close\r\n\r\n";
    stream.write_all(header.as_bytes())?;
    stream.flush()
}

fn write_headers(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    content_type: &str,
    content_length: u64,
    cache_control: &str,
    extra_headers: Option<&str>,
) -> io::Result<()> {
    let extra = extra_headers.unwrap_or("");
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\n\
         Content-Type: {content_type}\r\n\
         Content-Length: {content_length}\r\n\
         Cache-Control: {cache_control}\r\n\
         Access-Control-Allow-Origin: *\r\n\
         Access-Control-Allow-Methods: GET, POST, HEAD, OPTIONS\r\n\
         Access-Control-Allow-Headers: *\r\n\
         X-Content-Type-Options: nosniff\r\n\
         {extra}\
         Connection: close\r\n\r\n"
    );
    stream.write_all(header.as_bytes())?;
    stream.flush()
}

fn write_json_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    json_body: &str,
    is_head: bool,
) -> io::Result<()> {
    write_headers(
        stream,
        status,
        reason,
        "application/json; charset=utf-8",
        json_body.len() as u64,
        "no-store",
        None,
    )?;
    if !is_head {
        stream.write_all(json_body.as_bytes())?;
    }
    stream.flush()
}

fn write_simple_response(
    stream: &mut TcpStream,
    status: u16,
    reason: &str,
    body: &str,
    is_head: bool,
    extra_headers: Option<&str>,
) -> io::Result<()> {
    write_headers(
        stream,
        status,
        reason,
        "text/plain; charset=utf-8",
        body.len() as u64,
        "no-store",
        extra_headers,
    )?;
    if !is_head {
        stream.write_all(body.as_bytes())?;
    }
    stream.flush()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn raw_http(port: u16, req: &[u8]) -> (u16, String) {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).expect("connect loopback");
        stream.set_read_timeout(Some(Duration::from_secs(5))).ok();
        if let Err(e) = stream.write_all(req) {
            if e.kind() != io::ErrorKind::BrokenPipe
                && e.kind() != io::ErrorKind::ConnectionReset
            {
                panic!("write request failed: {e}");
            }
        }
        stream.flush().ok();
        let mut resp = Vec::new();
        let mut buf = [0u8; 4096];
        loop {
            match stream.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => resp.extend_from_slice(&buf[..n]),
                Err(ref e)
                    if !resp.is_empty()
                        && (e.kind() == io::ErrorKind::ConnectionReset
                            || e.kind() == io::ErrorKind::ConnectionAborted) =>
                {
                    break;
                }
                Err(e) => panic!("read response: {e}"),
            }
        }
        let text = String::from_utf8_lossy(&resp).into_owned();
        let status = text
            .lines()
            .next()
            .and_then(|l| l.split_whitespace().nth(1))
            .and_then(|s| s.parse::<u16>().ok())
            .unwrap_or(0);
        let body = text
            .split_once("\r\n\r\n")
            .map(|(_, b)| b.to_string())
            .unwrap_or_default();
        (status, body)
    }

    fn temp_asset_store(label: &str) -> (std::path::PathBuf, AssetStore) {
        let dir = std::env::temp_dir().join(format!(
            "eden_server_test_{}_{}_{}",
            label,
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).expect("create temp dir");
        fs::write(dir.join("index.html"), b"<html>eden</html>").expect("write index.html");
        let store = AssetStore::from_dir(&dir).expect("AssetStore::from_dir");
        (dir, store)
    }

    #[test]
    fn api_logs_and_scene_push_round_trip_and_256kb_guard() {
        let (dir, store) = temp_asset_store("parity");
        let server = HttpServer::start(0, store).expect("start server");
        let port = server.port();

        // Static asset still served
        let (st_idx, body_idx) = raw_http(port, b"GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(st_idx, 200);
        assert!(body_idx.contains("eden"));

        // Initial GET /api/logs
        let (st_logs0, body_logs0) =
            raw_http(port, b"GET /api/logs HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(st_logs0, 200);
        assert!(body_logs0.contains(r#""ok":true"#));
        assert!(body_logs0.contains("listening on http://127.0.0.1:"));

        // Initial GET /api/scene-push is empty
        let (st_sp0, body_sp0) =
            raw_http(port, b"GET /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(st_sp0, 200);
        assert!(body_sp0.contains(r#""hasPayload":false"#));

        // Empty POST returns 400
        let (st_empty, body_empty) = raw_http(
            port,
            b"POST /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 0\r\n\r\n",
        );
        assert_eq!(st_empty, 400);
        assert!(body_empty.contains(r#""ok":false"#));

        // Valid #build=v1: payload round-trips
        let bp = "#build=v1:RUIAAgICAg";
        let req_bp = format!(
            "POST /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: text/plain\r\nContent-Length: {}\r\n\r\n{}",
            bp.len(),
            bp
        );
        let (st_post1, body_post1) = raw_http(port, req_bp.as_bytes());
        assert_eq!(st_post1, 200);
        assert!(body_post1.contains(r#""ok":true"#));
        assert!(body_post1.contains(r#""seq":1"#));

        let (st_get1, body_get1) =
            raw_http(port, b"GET /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(st_get1, 200);
        assert!(body_get1.contains(r#""hasPayload":true"#));
        assert!(body_get1.contains(bp));

        // JSON payload with quotes escapes properly
        let json_payload = r#"{"scene":"citadel","note":"line1"}"#;
        let req_json = format!(
            "POST /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
            json_payload.len(),
            json_payload
        );
        let (st_post2, body_post2) = raw_http(port, req_json.as_bytes());
        assert_eq!(st_post2, 200);
        assert!(body_post2.contains(r#""seq":2"#));

        let (st_get2, body_get2) =
            raw_http(port, b"GET /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(st_get2, 200);
        assert!(body_get2.contains(r#"\"scene\":\"citadel\""#));

        // Oversized > 256 KB (262145 bytes) rejected with 413
        let oversized = vec![b'A'; MAX_SCENE_PUSH_BYTES + 1];
        let mut req_big = format!(
            "POST /api/scene-push HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: {}\r\n\r\n",
            oversized.len()
        )
        .into_bytes();
        req_big.extend_from_slice(&oversized);
        let (st_big, body_big) = raw_http(port, &req_big);
        assert_eq!(st_big, 413);
        assert!(body_big.contains("256KB"));

        // Logs ring buffer recorded scene-push events
        let (st_logs1, body_logs1) =
            raw_http(port, b"GET /api/logs HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n");
        assert_eq!(st_logs1, 200);
        assert!(body_logs1.contains("scene-push stored"));
        assert!(body_logs1.contains("scene-push rejected: oversized"));

        server.shutdown();
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn log_ring_buffer_caps_at_64() {
        let state = ServerState::new();
        for i in 0..80 {
            state.record_log(&format!("entry-{i}"));
        }
        let json = state.logs_json();
        assert!(json.contains(r#""count":64"#));
        assert!(!json.contains("entry-0\""));
        assert!(json.contains("entry-79"));
    }
}
