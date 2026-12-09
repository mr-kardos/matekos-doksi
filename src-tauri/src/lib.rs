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
struct OpenedFiles(Mutex<Vec<String>>);

static TMP_COUNTER: AtomicU64 = AtomicU64::new(0);
static NEXT_WIN: AtomicU64 = AtomicU64::new(1);

#[tauri::command]
fn take_opened_files(state: tauri::State<OpenedFiles>) -> Vec<String> {
    let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
    std::mem::take(&mut *guard)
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

/// Save a document or template file – only a file the user chose (save / open dialog, double-click) may be written.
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
    if has_parent_dir(t) || f.parent() != t.parent() || ext(f) != ext(t) || t.file_name().is_none() {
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
#[tauri::command]
fn open_new_window(app: tauri::AppHandle) -> Result<String, String> {
    let label = format!("win-{}", NEXT_WIN.fetch_add(1, Ordering::Relaxed));
    tauri::WebviewWindowBuilder::new(&app, &label, tauri::WebviewUrl::App("index.html".into()))
        .title("Matekos Doksi")
        .inner_size(1440.0, 900.0)
        .min_inner_size(600.0, 480.0)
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
        .filter(|a| !a.starts_with('-') && Path::new(a).exists())
        .collect();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        // the files the user chose stay usable after a restart (recent documents, the document being edited)
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init())
        .manage(OpenedFiles(Mutex::new(files.clone())))
        .invoke_handler(tauri::generate_handler![
            take_opened_files,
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
                .map(|p| p.to_string_lossy().to_string())
                .collect();
            for p in &paths {
                let _ = handle.fs_scope().allow_file(p);
            }
            if let Some(state) = handle.try_state::<OpenedFiles>() {
                let mut guard = state.0.lock().unwrap_or_else(|e| e.into_inner());
                guard.extend(paths.iter().cloned());
                // Keep queue bounded in case the frontend already consumes live "open-files" events
                if guard.len() > 32 {
                    let drain = guard.len() - 32;
                    guard.drain(..drain);
                }
            }
            let _ = handle.emit("open-files", paths);
        }
        let _ = (&handle, &event);
    });
}

#[cfg(test)]
mod tests {
    use super::{is_reserved_filename, rename_document_inner, write_atomic};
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
}
