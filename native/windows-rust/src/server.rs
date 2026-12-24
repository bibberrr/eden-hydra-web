use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use crate::assets::AssetStore;

const MAX_HEADER_BYTES: usize = 16 * 1024;
const ACCEPT_POLL_MS: u64 = 40;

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

        let shutdown = Arc::new(AtomicBool::new(false));
        let stop_flag = Arc::clone(&shutdown);

        let handle = thread::Builder::new()
            .name("eden-http-accept".to_string())
            .spawn(move || accept_loop(listener, store, stop_flag))?;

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

fn accept_loop(listener: TcpListener, store: AssetStore, shutdown: Arc<AtomicBool>) {
    while !shutdown.load(Ordering::Relaxed) {
        match listener.accept() {
            Ok((stream, _addr)) => {
                let store_clone = store.clone();
                let _ = thread::spawn(move || {
                    let _ = handle_connection(stream, &store_clone);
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

fn handle_connection(mut stream: TcpStream, store: &AssetStore) -> io::Result<()> {
    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let request_line = match read_request_line(&mut stream)? {
        Some(line) => line,
        None => return Ok(()),
    };

    let mut parts = request_line.split_whitespace();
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

fn read_request_line(stream: &mut TcpStream) -> io::Result<Option<String>> {
    let mut buf = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];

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
        if buf.windows(4).any(|w| w == b"\r\n\r\n") || buf.windows(2).any(|w| w == b"\n\n") {
            break;
        }
        if buf.len() >= MAX_HEADER_BYTES {
            break;
        }
    }

    let text = String::from_utf8_lossy(&buf);
    let first_line = text.lines().next().unwrap_or("").trim().to_string();
    if first_line.is_empty() {
        Ok(None)
    } else {
        Ok(Some(first_line))
    }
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
         X-Content-Type-Options: nosniff\r\n\
         {extra}\
         Connection: close\r\n\r\n"
    );
    stream.write_all(header.as_bytes())?;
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
