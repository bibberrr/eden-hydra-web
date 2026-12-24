use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, BufReader, Read, Seek};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use zip::ZipArchive;

pub struct Asset {
    pub bytes: Vec<u8>,
    pub content_type: &'static str,
    pub cache_control: &'static str,
}

pub struct AssetHead {
    pub len: u64,
    pub content_type: &'static str,
    pub cache_control: &'static str,
}

trait ReadSeek: Read + Seek + Send {}
impl<T: Read + Seek + Send> ReadSeek for T {}

enum AssetBackend {
    Zip {
        entries: HashMap<String, usize>,
        archive: Mutex<ZipArchive<Box<dyn ReadSeek>>>,
    },
    Dir {
        root: PathBuf,
    },
}

#[derive(Clone)]
pub struct AssetStore {
    backend: Arc<AssetBackend>,
    source_label: Arc<String>,
}

impl AssetStore {
    /// Open the embedded ZIP appended to the running executable, falling back to
    /// sibling `eden-www.zip`, sibling `www/`, or `./www/` for development.
    pub fn open_default() -> io::Result<Self> {
        if let Ok(exe_path) = std::env::current_exe() {
            if let Ok(store) = Self::from_zip_path(&exe_path) {
                return Ok(store);
            }
            if let Some(dir) = exe_path.parent() {
                let sibling_zip = dir.join("eden-www.zip");
                if sibling_zip.is_file() {
                    if let Ok(store) = Self::from_zip_path(&sibling_zip) {
                        return Ok(store);
                    }
                }
                let sibling_www = dir.join("www");
                if sibling_www.is_dir() {
                    if let Ok(store) = Self::from_dir(&sibling_www) {
                        return Ok(store);
                    }
                }
            }
        }

        let cwd_www = PathBuf::from("www");
        if cwd_www.is_dir() {
            return Self::from_dir(&cwd_www);
        }

        Err(io::Error::new(
            io::ErrorKind::NotFound,
            "Could not locate embedded web bundle in executable, eden-www.zip, or www/ directory",
        ))
    }

    pub fn from_zip_path(path: &Path) -> io::Result<Self> {
        let file = File::open(path)?;
        let reader = BufReader::new(file);
        let store = Self::from_zip_reader(reader, path.display().to_string())?;
        Ok(store)
    }

    pub fn from_zip_reader<R: Read + Seek + Send + 'static>(
        reader: R,
        label: String,
    ) -> io::Result<Self> {
        let mut archive = ZipArchive::new(Box::new(reader) as Box<dyn ReadSeek>)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))?;

        let mut entries = HashMap::with_capacity(archive.len());
        for i in 0..archive.len() {
            let raw_name = match archive.by_index(i) {
                Ok(entry) => {
                    if entry.is_dir() {
                        continue;
                    }
                    entry.name().to_string()
                }
                Err(_) => continue,
            };
            let normalized = normalize_archive_entry_name(&raw_name);
            if !normalized.is_empty() {
                entries.insert(normalized, i);
            }
        }

        if entries.is_empty() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "ZIP archive contains no readable file entries",
            ));
        }

        Ok(Self {
            backend: Arc::new(AssetBackend::Zip {
                entries,
                archive: Mutex::new(archive),
            }),
            source_label: Arc::new(label),
        })
    }

    pub fn from_dir(root: &Path) -> io::Result<Self> {
        let canonical = fs::canonicalize(root)?;
        if !canonical.is_dir() {
            return Err(io::Error::new(
                io::ErrorKind::NotFound,
                format!("Asset directory does not exist: {}", root.display()),
            ));
        }
        let label = canonical.display().to_string();
        Ok(Self {
            backend: Arc::new(AssetBackend::Dir { root: canonical }),
            source_label: Arc::new(label),
        })
    }

    pub fn source_label(&self) -> &str {
        self.source_label.as_str()
    }

    #[allow(dead_code)]
    pub fn file_count(&self) -> Option<usize> {
        match self.backend.as_ref() {
            AssetBackend::Zip { entries, .. } => Some(entries.len()),
            AssetBackend::Dir { .. } => None,
        }
    }

    pub fn get(&self, raw_target: &str) -> Option<Asset> {
        let rel = normalize_request_path(raw_target)?;
        match self.backend.as_ref() {
            AssetBackend::Zip { entries, archive } => {
                let (key, &index) = resolve_zip_entry(entries, &rel)?;
                let mut guard = archive.lock().ok()?;
                let mut entry = guard.by_index(index).ok()?;
                let mut bytes = Vec::with_capacity(entry.size() as usize);
                entry.read_to_end(&mut bytes).ok()?;
                Some(Asset {
                    bytes,
                    content_type: mime_type_for(&key),
                    cache_control: cache_control_for(&key),
                })
            }
            AssetBackend::Dir { root } => {
                let (key, full_path) = resolve_dir_entry(root, &rel)?;
                let bytes = fs::read(full_path).ok()?;
                Some(Asset {
                    bytes,
                    content_type: mime_type_for(&key),
                    cache_control: cache_control_for(&key),
                })
            }
        }
    }

    pub fn head(&self, raw_target: &str) -> Option<AssetHead> {
        let rel = normalize_request_path(raw_target)?;
        match self.backend.as_ref() {
            AssetBackend::Zip { entries, archive } => {
                let (key, &index) = resolve_zip_entry(entries, &rel)?;
                let mut guard = archive.lock().ok()?;
                let entry = guard.by_index(index).ok()?;
                Some(AssetHead {
                    len: entry.size(),
                    content_type: mime_type_for(&key),
                    cache_control: cache_control_for(&key),
                })
            }
            AssetBackend::Dir { root } => {
                let (key, full_path) = resolve_dir_entry(root, &rel)?;
                let meta = fs::metadata(full_path).ok()?;
                Some(AssetHead {
                    len: meta.len(),
                    content_type: mime_type_for(&key),
                    cache_control: cache_control_for(&key),
                })
            }
        }
    }
}

fn resolve_zip_entry<'a>(
    entries: &'a HashMap<String, usize>,
    rel: &str,
) -> Option<(String, &'a usize)> {
    if let Some(idx) = entries.get(rel) {
        return Some((rel.to_string(), idx));
    }
    let fallback = format!("{}/index.html", rel.trim_end_matches('/'));
    if let Some(idx) = entries.get(&fallback) {
        return Some((fallback, idx));
    }
    None
}

fn resolve_dir_entry(root: &Path, rel: &str) -> Option<(String, PathBuf)> {
    let candidate = root.join(rel);
    if let Ok(canon) = fs::canonicalize(&candidate) {
        if canon.starts_with(root) && canon.is_file() {
            return Some((rel.to_string(), canon));
        }
    }
    let idx_rel = format!("{}/index.html", rel.trim_end_matches('/'));
    let idx_candidate = root.join(&idx_rel);
    if let Ok(canon) = fs::canonicalize(&idx_candidate) {
        if canon.starts_with(root) && canon.is_file() {
            return Some((idx_rel, canon));
        }
    }
    None
}

fn normalize_archive_entry_name(name: &str) -> String {
    let replaced = name.replace('\\', "/");
    replaced
        .trim_start_matches("./")
        .trim_start_matches('/')
        .to_string()
}

/// Safely normalizes an HTTP request target into a relative forward-slash asset path.
/// Returns `None` for any traversal, backslash, null-byte, or malformed encoding attempt.
pub fn normalize_request_path(raw_target: &str) -> Option<String> {
    // Strip query string and fragment first.
    let without_query = raw_target
        .split('?')
        .next()
        .unwrap_or("")
        .split('#')
        .next()
        .unwrap_or("");

    // Reject obvious raw traversal / backslash / null bytes before decoding.
    if without_query.contains('\0') || without_query.contains('\\') {
        return None;
    }

    let decoded = percent_decode_strict(without_query)?;

    if decoded.contains('\0') || decoded.contains('\\') {
        return None;
    }

    let had_trailing_slash = decoded.ends_with('/');
    let trimmed = decoded.trim_start_matches('/');

    if trimmed.is_empty() {
        return Some("index.html".to_string());
    }

    let mut clean_segments = Vec::new();
    for seg in trimmed.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." || seg.contains(':') {
            return None;
        }
        clean_segments.push(seg);
    }

    if clean_segments.is_empty() {
        return Some("index.html".to_string());
    }

    let mut path = clean_segments.join("/");
    if path == "portals" {
        return Some("portals/embed.html".to_string());
    }
    if had_trailing_slash {
        path.push_str("/index.html");
    }
    Some(path)
}

fn percent_decode_strict(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return None;
            }
            let hi = hex_val(bytes[i + 1])?;
            let lo = hex_val(bytes[i + 2])?;
            let byte = (hi << 4) | lo;
            if byte == 0 {
                return None;
            }
            out.push(byte);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

pub fn mime_type_for(path: &str) -> &'static str {
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    match ext.as_str() {
        "wasm" => "application/wasm",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "webmanifest" => "application/manifest+json; charset=utf-8",
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "txt" | "md" => "text/plain; charset=utf-8",
        "ico" => "image/x-icon",
        _ => "application/octet-stream",
    }
}

pub fn cache_control_for(path: &str) -> &'static str {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".html") || lower.ends_with(".htm") || lower.ends_with(".webmanifest") {
        "no-cache"
    } else if lower.starts_with("assets/") || lower.starts_with("wasm/") {
        "public, max-age=3600"
    } else {
        "public, max-age=600"
    }
}
