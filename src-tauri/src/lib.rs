use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
#[cfg(any(target_os = "macos", target_os = "ios"))]
use tauri::{Emitter, Manager};
use tauri_plugin_fs::FsExt;

/// Files the app was asked to open (double-clicked .mdoksi files), waiting for the window to pick them up.
struct OpenedFilesState {
    queue: Vec<String>,
    #[cfg_attr(not(any(target_os = "macos", target_os = "ios")), allow(dead_code))]
    listener_ready: bool,
}

impl OpenedFilesState {
    fn new(initial: Vec<String>) -> Self {
        Self {
            queue: initial,
            listener_ready: false,
        }
    }

    fn take(&mut self) -> Vec<String> {
        self.listener_ready = true;
        std::mem::take(&mut self.queue)
    }

    #[cfg_attr(not(any(target_os = "macos", target_os = "ios")), allow(dead_code))]
    fn enqueue(&mut self, paths: &[String]) {
        self.queue.extend(paths.iter().cloned());
        if self.queue.len() > 32 {
            let drain = self.queue.len() - 32;
            self.queue.drain(..drain);
        }
    }
}

struct OpenedFiles(Mutex<OpenedFilesState>);

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);
static NEXT_WIN: AtomicU64 = AtomicU64::new(1);

#[tauri::command]
fn take_opened_files(state: tauri::State<OpenedFiles>) -> Vec<String> {
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    guard.take()
}

/// Rename with short Windows retry/backoff for transient OneDrive/antivirus locks (os error 5 / 32).
fn rename_with_retry(from: &Path, to: &Path) -> io::Result<()> {
    #[cfg(windows)]
    {
        for attempt in 0..5u64 {
            match fs::rename(from, to) {
                Ok(()) => return Ok(()),
                Err(e)
                    if attempt < 4
                        && (e.kind() == io::ErrorKind::PermissionDenied
                            || matches!(e.raw_os_error(), Some(5) | Some(32))) =>
                {
                    std::thread::sleep(Duration::from_millis(20 * (attempt + 1)));
                }
                Err(e) => return Err(e),
            }
        }
        unreachable!()
    }
    #[cfg(not(windows))]
    {
        fs::rename(from, to)
    }
}

/// Creates a uniquely named temporary file in `dir` using `create_new(true)` (never clobbering another save).
fn create_unique_tmp(dir: &Path, prefix: &str) -> io::Result<(PathBuf, fs::File)> {
    let pid = std::process::id();
    for _ in 0..64 {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let tmp = dir.join(format!(".{prefix}.{pid}.{stamp}.{seq}.tmp"));
        match OpenOptions::new().write(true).create_new(true).open(&tmp) {
            Ok(f) => return Ok((tmp, f)),
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(io::Error::new(
        io::ErrorKind::AlreadyExists,
        "nem sikerült egyedi ideiglenes fájlt létrehozni",
    ))
}

/// Writes a file so that a crash, a power cut or a full disk in the middle of saving can never ruin the previous
/// version: the new content goes into a temporary file next to it, is flushed to the disk, and then takes the
/// place of the old file in one step (on Windows too: `rename` replaces an existing file).
fn write_atomic(path: &Path, data: &[u8]) -> io::Result<()> {
    let dir = match path.parent() {
        Some(d) if !d.as_os_str().is_empty() => d.to_path_buf(),
        _ => PathBuf::from("."),
    };
    let name = path
        .file_name()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "hiányzó fájlnév"))?
        .to_string_lossy()
        .to_string();
    let (tmp, mut f) = create_unique_tmp(&dir, &name)?;
    let result = (|| {
        f.write_all(data)?;
        f.sync_all()?;
        drop(f);
        rename_with_retry(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result?;
    #[cfg(unix)]
    if let Ok(d) = fs::File::open(&dir) {
        let _ = d.sync_all(); // the new directory entry is on the disk too
    }
    Ok(())
}

/// The clipboard as RTF (empty when there is none). Word puts MathType equations on the clipboard only as embedded
/// objects: their data is in the RTF version of the copied text, which the webview does not show to the page on the
/// Mac (and not always on Windows). Pasting reads it from here and turns the equations into formulas.
#[tauri::command]
async fn clipboard_rtf() -> String {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "macos")]
        {
            if let Ok(o) = std::process::Command::new("pbpaste")
                .args(["-Prefer", "rtf"])
                .output()
            {
                let s = String::from_utf8_lossy(&o.stdout).to_string();
                if s.starts_with("{\\rtf") {
                    return s;
                }
            }
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            if let Ok(o) = std::process::Command::new("powershell")
                .args([
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "Get-Clipboard -Format Text -TextFormatType Rtf -Raw",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                let s = String::from_utf8_lossy(&o.stdout).to_string();
                if s.starts_with("{\\rtf") {
                    return s;
                }
            }
        }
        String::new()
    })
    .await
    .unwrap_or_default()
}

/// Basic path hygiene: non-empty, no NUL bytes, no `..` parent traversal.
fn validate_path_basics(path: &str) -> Result<PathBuf, String> {
    if path.is_empty() || path.contains('\0') {
        return Err("Érvénytelen fájlútvonal.".into());
    }
    let p = PathBuf::from(path);
    if p.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("Érvénytelen fájlútvonal.".into());
    }
    Ok(p)
}

fn is_matekos_extension(p: &Path) -> bool {
    let ext = p
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase());
    matches!(ext.as_deref(), Some("mdoksi" | "mdsab" | "kiadvany"))
}

fn is_legacy_extension(p: &Path) -> bool {
    let ext = p
        .extension()
        .map(|e| e.to_string_lossy().to_ascii_lowercase());
    matches!(ext.as_deref(), Some("html" | "htm" | "json"))
}

/// Validate that `path` refers to a Matekos Doksi document or template file (no NUL bytes, no `..`, Matekos Doksi extension).
fn validate_document_path(path: &str) -> Result<PathBuf, String> {
    validate_document_path_with_scope(path, false)
}

/// Validate `path`, allowing generic legacy extensions (`.html`/`.htm`/`.json`) ONLY when already granted in `fs_scope`.
fn validate_document_path_with_scope(path: &str, in_scope: bool) -> Result<PathBuf, String> {
    let p = validate_path_basics(path)?;
    if is_matekos_extension(&p) || (in_scope && is_legacy_extension(&p)) {
        Ok(p)
    } else {
        Err("Csak Matekos Doksi dokumentum- vagy sablonfájl nyitható meg.".into())
    }
}

/// Verify that `text` carries a Matekos Doksi document/template magic header before returning unscoped
/// content or granting `fs_scope` access.
fn has_matekos_magic_header(text: &str) -> bool {
    let clean = text.trim_start_matches('\u{FEFF}').trim_start();
    if clean.starts_with('{') {
        if let Ok(serde_json::Value::Object(map)) = serde_json::from_str::<serde_json::Value>(clean)
        {
            return matches!(
                map.get("app").and_then(|v| v.as_str()),
                Some("matekos-doksi" | "matekos-doksi-sablon")
            );
        }
        return false;
    }
    clean.contains("id=\"mdoksi-data\"")
        || clean.contains("id='mdoksi-data'")
        || clean.contains("id=\"kiadvany-data\"")
        || clean.contains("id='kiadvany-data'")
}

/// Core validated document read (unit-tested independently of Tauri AppHandle).
/// When `in_scope` is false, requires a Matekos Doksi extension AND a verified Matekos Doksi magic header.
fn read_document_file_checked(path: &str, in_scope: bool) -> Result<(PathBuf, String, bool), String> {
    let p = validate_document_path_with_scope(path, in_scope)?;
    let meta = fs::metadata(&p).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("A megadott útvonal nem fájl.".into());
    }
    let text = fs::read_to_string(&p).map_err(|e| e.to_string())?;
    let valid_magic = has_matekos_magic_header(&text);
    if !in_scope && !valid_magic {
        return Err("Ez a fájl nem Matekos Doksi dokumentum.".into());
    }
    Ok((p, text, valid_magic))
}

/// Core validated unscoped document read (unit-tested independently of Tauri AppHandle).
#[cfg(test)]
fn read_document_file_inner(path: &str) -> Result<(PathBuf, String), String> {
    let (p, text, _) = read_document_file_checked(path, false)?;
    Ok((p, text))
}

/// Read a Matekos Doksi document or template file by path (e.g. Home screen recent files after an app update)
/// and grant `plugin-fs` scope ONLY after verifying Matekos Doksi magic headers.
#[tauri::command]
fn read_document_file(app: tauri::AppHandle, path: String) -> Result<String, String> {
    let basic = validate_path_basics(&path)?;
    let in_scope = app.fs_scope().is_allowed(&basic);
    let (p, text, valid_magic) = read_document_file_checked(&path, in_scope)?;
    if !in_scope && valid_magic {
        let _ = app.fs_scope().allow_file(&p);
    }
    Ok(text)
}

/// Check whether a Matekos Doksi document or template file still exists at `path` (even when `plugin-fs` scope was reset by an update).
#[tauri::command]
fn document_file_exists(app: tauri::AppHandle, path: String) -> Result<bool, String> {
    let basic = validate_path_basics(&path)?;
    let in_scope = app.fs_scope().is_allowed(&basic);
    let p = validate_document_path_with_scope(&path, in_scope)?;
    Ok(p.is_file())
}

/// Save a document or template file – only a file the user chose (save / open dialog, double-click, or recent list) may be written.
#[tauri::command]
fn save_text_file(app: tauri::AppHandle, path: String, text: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !app.fs_scope().is_allowed(&p) {
        return Err(
            "Ehhez a fájlhoz a programnak nincs hozzáférése. Mentsd a „Mentés másként” paranccsal."
                .into(),
        );
    }
    write_atomic(&p, text.as_bytes()).map_err(|e| e.to_string())
}

/// Returns true if `name` is a Windows reserved device name (CON, PRN, AUX, NUL, COM1-9, LPT1-9) or invalid.
fn is_reserved_filename(name: &str) -> bool {
    if name.is_empty() || name.ends_with('.') || name.ends_with(' ') {
        return true;
    }
    if name.contains(['\\', '/', ':', '*', '?', '"', '<', '>', '|'])
        || name.chars().any(|c| c.is_control())
    {
        return true;
    }
    let stem = name.split('.').next().unwrap_or("").trim().to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn is_same_existing_file(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(ca), Ok(cb)) => ca == cb,
        _ => false,
    }
}

/// Core rename validation and execution (unit-tested independently of Tauri AppHandle).
fn rename_document_inner(f: &Path, t: &Path) -> Result<(), String> {
    let ext = |p: &Path| p.extension().map(|e| e.to_string_lossy().to_lowercase());
    let has_parent_dir = |p: &Path| p.components().any(|c| matches!(c, Component::ParentDir));
    if has_parent_dir(f) || has_parent_dir(t) || f.parent() != t.parent() || ext(f) != ext(t) || t.file_name().is_none() {
        return Err("A fájl csak ugyanabban a mappában nevezhető át.".into());
    }
    let new_name = t.file_name().unwrap().to_string_lossy();
    if is_reserved_filename(&new_name) {
        return Err(format!("Érvénytelen fájlnév: „{new_name}”."));
    }
    if f == t {
        return Ok(());
    }
    let same_file = t.exists() && is_same_existing_file(f, t);
    if t.exists() && !same_file {
        return Err(format!("Ebben a mappában már van „{new_name}” nevű fájl."));
    }
    if same_file {
        // Case-only rename on Windows/macOS (e.g. dolgozat.mdoksi -> Dolgozat.mdoksi): two-step rename via a temp name
        let dir = f.parent().unwrap_or_else(|| Path::new("."));
        let pid = std::process::id();
        let seq = TMP_COUNTER.fetch_add(1, Ordering::Relaxed);
        let tmp = dir.join(format!(".mdoksi-rename-{pid}-{seq}.tmp"));
        rename_with_retry(f, &tmp).map_err(|e| e.to_string())?;
        if let Err(e) = rename_with_retry(&tmp, t) {
            let _ = rename_with_retry(&tmp, f);
            return Err(e.to_string());
        }
        return Ok(());
    }
    rename_with_retry(f, t).map_err(|e| e.to_string())
}

/// Rename the document's own file (the title box): only to a new name in the same folder, with the same extension.
#[tauri::command]
fn rename_document(app: tauri::AppHandle, from: String, to: String) -> Result<(), String> {
    let (f, t) = (PathBuf::from(&from), PathBuf::from(&to));
    if !app.fs_scope().is_allowed(&f) {
        return Err("Ehhez a fájlhoz a programnak nincs hozzáférése.".into());
    }
    rename_document_inner(&f, &t)?;
    app.fs_scope().allow_file(&t).map_err(|e| e.to_string())?;
    Ok(())
}

/// Open a fresh editor window so teachers can view a workbook alongside a worksheet they are writing.
/// Must be `async` so Tauri runs it off the Windows WebView2 main UI thread (a sync command deadlocks `build()`).
#[tauri::command]
async fn open_new_window(app: tauri::AppHandle, query: Option<String>) -> Result<String, String> {
    let label = format!("win-{}", NEXT_WIN.fetch_add(1, Ordering::Relaxed));
    let url = match query {
        Some(q) if !q.is_empty() => format!("index.html{}", q),
        _ => "index.html".to_string(),
    };
    tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::App(url.into()))
        .title("Matekos Doksi")
        .inner_size(1440.0, 900.0)
        .min_inner_size(600.0, 480.0)
        .theme(Some(tauri::Theme::Dark))
        .visible(true)
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(label)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Windows / Linux: double-clicked documents arrive as command-line arguments
    let files: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .filter(|a| validate_document_path(a).map(|p| p.is_file()).unwrap_or(false))
        .collect();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // the files the user chose stay usable after a restart (recent documents, the document being edited)
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init())
        .manage(OpenedFiles(Mutex::new(OpenedFilesState::new(files.clone()))))
        .invoke_handler(tauri::generate_handler![
            take_opened_files,
            read_document_file,
            document_file_exists,
            save_text_file,
            rename_document,
            clipboard_rtf,
            open_new_window
        ])
        .build(tauri::generate_context!())
        .expect("error while running Matekos Doksi");

    // the program may read (and save) exactly the files it was asked to open – nothing else on the disk
    for f in &files {
        let _ = app.fs_scope().allow_file(f);
    }

    app.run(|handle, event| {
        // macOS: documents arrive as an "open files" event (also while the app is already running)
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = &event {
            let paths: Vec<String> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .filter_map(|p| {
                    let s = p.to_string_lossy().to_string();
                    validate_document_path(&s)
                        .ok()
                        .filter(|vp| vp.is_file())
                        .map(|_| s)
                })
                .collect();
            if !paths.is_empty() {
                for p in &paths {
                    let _ = handle.fs_scope().allow_file(p);
                }
                let listener_ready = handle
                    .try_state::<OpenedFiles>()
                    .map(|st| {
                        st.0.lock()
                            .unwrap_or_else(|e| e.into_inner())
                            .listener_ready
                    })
                    .unwrap_or(false);
                // Target only the focused (or main) window rather than broadcasting to every window.
                let target_win = if listener_ready {
                    let wins = handle.webview_windows();
                    wins.values()
                        .find(|w| w.is_focused().unwrap_or(false))
                        .cloned()
                        .or_else(|| handle.get_webview_window("main"))
                        .or_else(|| wins.values().next().cloned())
                } else {
                    None
                };
                if let Some(win) = target_win {
                    let _ = win.set_focus();
                    let _ = handle.emit_to(win.label(), "open-files", paths);
                } else if let Some(state) = handle.try_state::<OpenedFiles>() {
                    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
                    guard.enqueue(&paths);
                }
            }
        }
        let _ = (&handle, &event);
    });
}

#[cfg(test)]
mod tests {
    use super::{
        has_matekos_magic_header, is_reserved_filename, read_document_file_checked,
        read_document_file_inner, rename_document_inner, validate_document_path,
        validate_document_path_with_scope, write_atomic, OpenedFilesState,
    };
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_DIR_SEQ: AtomicU64 = AtomicU64::new(0);
    fn temp_test_dir(tag: &str) -> PathBuf {
        let n = TEST_DIR_SEQ.fetch_add(1, Ordering::Relaxed);
        let dir = std::env::temp_dir().join(format!("mdoksi-{tag}-{}-{n}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn atomic_write_replaces_the_file_and_leaves_no_temporary_file() {
        let dir = temp_test_dir("atomic1");
        let p = dir.join("próba dokumentum.mdoksi");
        write_atomic(&p, b"first").unwrap();
        write_atomic(&p, "második – ő ű".as_bytes()).unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "második – ő ű");
        let left: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name())
            .collect();
        assert_eq!(left.len(), 1, "temporary files left behind: {left:?}");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_failed_write_keeps_the_old_file() {
        let dir = temp_test_dir("atomic2");
        let p = dir.join("a.mdoksi");
        fs::write(&p, "old").unwrap();
        // the target is a directory now: the swap fails, the old content (here: the directory) is untouched
        let bad = dir.join("folder.mdoksi");
        fs::create_dir_all(bad.join("inside")).unwrap();
        assert!(write_atomic(&bad, b"new").is_err());
        assert!(bad.join("inside").exists());
        assert_eq!(fs::read_to_string(&p).unwrap(), "old");
        let tmp: Vec<_> = fs::read_dir(&dir)
            .unwrap()
            .filter(|e| e.as_ref().unwrap().file_name().to_string_lossy().ends_with(".tmp"))
            .collect();
        assert!(tmp.is_empty());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn rename_document_supports_case_only_rename() {
        let dir = temp_test_dir("rename-case");
        let from = dir.join("dolgozat.mdoksi");
        let to = dir.join("Dolgozat.mdoksi");
        fs::write(&from, "tartalom").unwrap();
        rename_document_inner(&from, &to).unwrap();
        assert_eq!(fs::read_to_string(&to).unwrap(), "tartalom");
        let names: Vec<String> = fs::read_dir(&dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(names, vec!["Dolgozat.mdoksi"]);
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn rename_document_refuses_overwrite_traversal_ext_change_and_reserved_names() {
        let dir = temp_test_dir("rename-val");
        let sub = dir.join("sub");
        fs::create_dir_all(&sub).unwrap();
        let a = dir.join("a.mdoksi");
        let b = dir.join("b.mdoksi");
        fs::write(&a, "A").unwrap();
        fs::write(&b, "B").unwrap();

        // Refuses overwriting an existing distinct file
        assert!(rename_document_inner(&a, &b).is_err());
        assert_eq!(fs::read_to_string(&b).unwrap(), "B");

        // Refuses changing extension
        assert!(rename_document_inner(&a, &dir.join("a.txt")).is_err());

        // Refuses moving to another directory / traversal
        assert!(rename_document_inner(&a, &sub.join("a.mdoksi")).is_err());
        assert!(rename_document_inner(&a, &dir.join("..").join("a.mdoksi")).is_err());

        // Refuses Windows reserved filenames
        for bad in ["CON.mdoksi", "nul.mdoksi", "PRN.mdoksi", "COM1.mdoksi", "lpt9.mdoksi"] {
            assert!(is_reserved_filename(bad), "expected reserved: {bad}");
            assert!(rename_document_inner(&a, &dir.join(bad)).is_err());
        }
        assert!(!is_reserved_filename("dolgozat.mdoksi"));
        assert!(!is_reserved_filename("console.mdoksi"));

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn read_document_file_validates_extension_traversal_and_reads_utf8() {
        let dir = temp_test_dir("read-doc");
        let doc = dir.join("feladatsor.mdoksi");
        let tpl = dir.join("sablon.mdsab");
        let other = dir.join("secret.txt");
        let sub = dir.join("folder.mdoksi");
        fs::write(&doc, "{\"app\":\"matekos-doksi\",\"v\":2,\"title\":\"Próba őű\"}").unwrap();
        fs::write(&tpl, "{\"app\":\"matekos-doksi-sablon\",\"v\":1}").unwrap();
        fs::write(&other, "nope").unwrap();
        fs::create_dir_all(&sub).unwrap();

        let (p_doc, txt_doc) = read_document_file_inner(doc.to_str().unwrap()).unwrap();
        assert_eq!(p_doc, doc);
        assert!(txt_doc.contains("Próba őű"));

        let (_, txt_tpl) = read_document_file_inner(tpl.to_str().unwrap()).unwrap();
        assert!(txt_tpl.contains("matekos-doksi-sablon"));

        // Rejects non-document extensions, empty paths, NUL bytes, traversal, directories, and missing files
        assert!(read_document_file_inner(other.to_str().unwrap()).is_err());
        assert!(validate_document_path("").is_err());
        assert!(validate_document_path("a\0b.mdoksi").is_err());
        assert!(validate_document_path(dir.join("..").join("a.mdoksi").to_str().unwrap()).is_err());
        assert!(read_document_file_inner(sub.to_str().unwrap()).is_err());
        assert!(read_document_file_inner(dir.join("missing.mdoksi").to_str().unwrap()).is_err());

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn read_document_file_blocks_unscoped_generic_extensions_and_missing_magic_headers() {
        let dir = temp_test_dir("read-sec");
        let secret_json = dir.join("creds.json");
        let secret_html = dir.join("page.html");
        let fake_mdoksi = dir.join("spoofed.mdoksi");
        let legacy_html = dir.join("old.html");
        let bom_doc = dir.join("bom.mdoksi");
        let kiadvany_html = dir.join("regi.kiadvany");

        fs::write(&secret_json, "{\"apiKey\":\"top-secret\"}").unwrap();
        fs::write(&secret_html, "<html><body>private</body></html>").unwrap();
        fs::write(&fake_mdoksi, "{\"secret\":\"not-a-matekos-file\"}").unwrap();
        fs::write(
            &legacy_html,
            "<!doctype html><script id=\"mdoksi-data\">{\"app\":\"matekos-doksi\",\"v\":1}</script>",
        )
        .unwrap();
        fs::write(&bom_doc, "\u{FEFF}{\"app\":\"matekos-doksi\",\"v\":2}").unwrap();
        fs::write(
            &kiadvany_html,
            "<html><script id='kiadvany-data'>{}</script></html>",
        )
        .unwrap();

        // Generic .json/.html/.htm are rejected when NOT already in fs_scope
        assert!(validate_document_path(secret_json.to_str().unwrap()).is_err());
        assert!(validate_document_path(secret_html.to_str().unwrap()).is_err());
        assert!(read_document_file_inner(secret_json.to_str().unwrap()).is_err());
        assert!(read_document_file_inner(secret_html.to_str().unwrap()).is_err());
        assert!(read_document_file_inner(legacy_html.to_str().unwrap()).is_err());

        // Even with .mdoksi extension, missing Matekos Doksi magic header is rejected unscoped
        assert!(read_document_file_inner(fake_mdoksi.to_str().unwrap()).is_err());
        assert!(!has_matekos_magic_header("{\"secret\":\"nope\"}"));
        assert!(!has_matekos_magic_header("<html><body>hello</body></html>"));

        // Valid Matekos Doksi magic headers pass unscoped (including UTF-8 BOM & legacy .kiadvany)
        assert!(read_document_file_inner(bom_doc.to_str().unwrap()).is_ok());
        assert!(read_document_file_inner(kiadvany_html.to_str().unwrap()).is_ok());

        // When ALREADY in fs_scope (user explicitly picked via dialog), legacy .html/.json may be read
        assert!(validate_document_path_with_scope(legacy_html.to_str().unwrap(), true).is_ok());
        let (_, _, valid_legacy) =
            read_document_file_checked(legacy_html.to_str().unwrap(), true).unwrap();
        assert!(valid_legacy);
        let (_, _, valid_secret) =
            read_document_file_checked(secret_json.to_str().unwrap(), true).unwrap();
        assert!(!valid_secret);

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn opened_files_state_tracks_readiness_drains_and_caps_queue() {
        let mut st = OpenedFilesState::new(vec!["a.mdoksi".into()]);
        assert!(!st.listener_ready);
        st.enqueue(&["b.mdoksi".into(), "c.mdoksi".into()]);
        let taken = st.take();
        assert_eq!(taken, vec!["a.mdoksi", "b.mdoksi", "c.mdoksi"]);
        assert!(st.listener_ready);
        assert!(st.take().is_empty());

        let many: Vec<String> = (0..40).map(|i| format!("{i}.mdoksi")).collect();
        st.enqueue(&many);
        let capped = st.take();
        assert_eq!(capped.len(), 32);
        assert_eq!(capped[0], "8.mdoksi");
        assert_eq!(capped[31], "39.mdoksi");
    }
}
