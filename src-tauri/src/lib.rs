mod export;
mod window_registry;

use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{atomic::AtomicBool, Arc, Mutex},
    time::UNIX_EPOCH,
};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, Submenu, SubmenuBuilder},
    webview::WebviewWindowBuilder,
    AppHandle, Emitter, Manager, State, WebviewUrl, WindowEvent, Wry,
};
use window_registry::{ManagedWindowRegistry, OpenFileWindow};

// =============================================================================
// State types
// =============================================================================

/// Files received via `RunEvent::Opened` or single-instance before the frontend
/// has had a chance to listen. Drained by the frontend via
/// `get_pending_opened_files` on startup.
#[derive(Default)]
struct PendingOpenedFiles(Mutex<Vec<String>>);

/// Mirror of the frontend's `markdoc-recent-files` list. Populated via
/// `refresh_menus` so the native Open Recent submenu stays in sync.
#[derive(Clone, Debug, Deserialize, Serialize)]
struct RecentEntry {
    path: String,
    #[serde(default)]
    title: Option<String>,
}

#[derive(Default)]
struct RecentsState(Mutex<Vec<RecentEntry>>);

/// Menu item handles retained so we can mutate dynamic submenus (Open Recent,
/// Window list) on the main thread. Top-level `Menu::get()` can only search
/// direct children so we keep explicit handles for everything we mutate.
#[derive(Clone)]
struct MenuHandles {
    recent_files: Submenu<Wry>,
    // The Window submenu's built-in separator index is fixed by setup(). We
    // rebuild only the entries after it, so we need a handle to the submenu
    // itself to append/remove dynamic items.
    window_menu: Submenu<Wry>,
}

#[derive(Default)]
struct MenuState {
    handles: Option<MenuHandles>,
    /// Map from dynamic menu item id → path for Open Recent items.
    recent_mapping: HashMap<String, String>,
    /// Map from dynamic menu item id → window label for Window menu items.
    window_mapping: HashMap<String, String>,
    /// Track how many dynamic items we've appended to the Window submenu so we
    /// can slice them off when rebuilding.
    window_dynamic_count: usize,
}

#[derive(Default)]
struct ManagedMenuState(Mutex<MenuState>);

#[derive(Clone)]
struct ExportState {
    in_progress: Arc<Mutex<bool>>,
    cancel_token: Arc<Mutex<Option<Arc<AtomicBool>>>>,
}

impl ExportState {
    fn new() -> Self {
        Self {
            in_progress: Arc::new(Mutex::new(false)),
            cancel_token: Arc::new(Mutex::new(None)),
        }
    }
}

#[derive(Serialize)]
struct VersionInfo {
    version: String,
    build_hash: String,
    full_version: String,
}

// =============================================================================
// Path helpers
// =============================================================================

/// Canonicalise a path so registry lookups are consistent across symlinks,
/// `..`, `~` and case-insensitive filesystems. Falls back to the input path
/// when canonicalisation fails (e.g. the file does not exist on disk yet —
/// which should not happen for opens, but we degrade gracefully).
fn canonicalise(path: &str) -> PathBuf {
    let p = PathBuf::from(path);
    fs::canonicalize(&p).unwrap_or(p)
}

fn basename(path: &Path) -> String {
    path.file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| path.display().to_string())
}

// =============================================================================
// Commands
// =============================================================================

#[tauri::command]
fn get_app_version() -> VersionInfo {
    let version = env!("CARGO_PKG_VERSION");
    let build_hash = option_env!("GIT_COMMIT_HASH").unwrap_or("unknown");
    let full_version = format!("{} (build {})", version, build_hash);

    VersionInfo {
        version: version.to_string(),
        build_hash: build_hash.to_string(),
        full_version,
    }
}

#[tauri::command]
fn get_pending_opened_files(state: State<PendingOpenedFiles>) -> Result<Vec<String>, String> {
    let mut files = state
        .0
        .lock()
        .map_err(|_| "Failed to lock pending opened files".to_string())?;
    let result = files.clone();
    files.clear();
    Ok(result)
}

#[tauri::command]
fn get_file_modified_time(file_path: String) -> Result<i64, String> {
    let metadata =
        fs::metadata(&file_path).map_err(|e| format!("Failed to read file metadata: {}", e))?;

    let modified_time = metadata
        .modified()
        .map_err(|e| format!("Failed to get modified time: {}", e))?;

    let duration = modified_time
        .duration_since(UNIX_EPOCH)
        .map_err(|e| format!("Failed to convert time: {}", e))?;

    Ok(duration.as_millis() as i64)
}

/// Read a UTF-8 text file into a string.
///
/// Exists alongside `@tauri-apps/plugin-fs`'s `readTextFile` because the
/// plugin enforces capability-defined path globs which don't cover every
/// place a user may pick from (hidden dirs, drives outside $HOME on macOS,
/// etc.). The paths we hit this command with have already been
/// user-authorised — either chosen via the native open dialog or supplied
/// by the OS through a file association / "Open With" flow.
#[tauri::command]
fn read_file_as_text(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))
}

/// Read the OS clipboard as plain text. Returns an empty string when the
/// clipboard is empty or holds non-text content (e.g. an image) — the
/// frontend treats "" as "nothing to paste" rather than an error.
#[tauri::command]
fn read_clipboard_text(app: AppHandle) -> String {
    use tauri_plugin_clipboard_manager::ClipboardExt;
    app.clipboard().read_text().unwrap_or_default()
}

/// Write UTF-8 text to a file. Rust-side counterpart of `read_file_as_text`:
/// the fs plugin's scope globs don't cover every location a user may pick in
/// the native save dialog, and every path reaching this command has been
/// user-authorised through that dialog.
#[tauri::command]
fn write_text_file(path: String, contents: String) -> Result<(), String> {
    fs::write(&path, contents).map_err(|e| format!("Failed to write file: {}", e))
}

/// Reveal a file in the OS file manager (Finder / Explorer / etc.),
/// selecting it where the platform supports selection.
#[tauri::command]
fn reveal_in_dir(app: AppHandle, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|e| format!("Failed to reveal file: {}", e))
}

#[tauri::command]
fn open_file_in_window(app: AppHandle, path: String) -> Result<String, String> {
    open_file_in_window_internal(&app, &path)
}

#[tauri::command]
fn list_open_file_windows(
    app: AppHandle,
    state: State<ManagedWindowRegistry>,
) -> Result<Vec<OpenFileWindow>, String> {
    let registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock window registry".to_string())?;

    let mut out: Vec<OpenFileWindow> = registry
        .list()
        .into_iter()
        .filter_map(|(label, path)| {
            // Skip labels whose webview no longer exists (defensive; we also
            // listen for WindowEvent::Destroyed to prune).
            app.get_webview_window(&label)?;
            let title = basename(&path);
            Some(OpenFileWindow {
                label,
                path: path.display().to_string(),
                title,
            })
        })
        .collect();

    out.sort_by(|a, b| {
        // Keep `main` first, then natural label order.
        if a.label == "main" {
            std::cmp::Ordering::Less
        } else if b.label == "main" {
            std::cmp::Ordering::Greater
        } else {
            a.label.cmp(&b.label)
        }
    });

    Ok(out)
}

#[tauri::command]
fn close_file_window(app: AppHandle, label: String) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(&label) {
        window.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn refresh_menus(
    app: AppHandle,
    recents_state: State<RecentsState>,
    recents: Vec<RecentEntry>,
) -> Result<(), String> {
    {
        let mut guard = recents_state
            .0
            .lock()
            .map_err(|_| "Failed to lock recents state".to_string())?;
        *guard = recents;
    }
    rebuild_recent_files_menu(&app)?;
    Ok(())
}

#[tauri::command]
async fn export_html_command(
    _app: AppHandle,
    content: String,
    theme: String,
    title: String,
    theme_css: HashMap<String, String>,
) -> Result<String, String> {
    if content.is_empty() {
        return Err("Content cannot be empty".to_string());
    }

    let valid_theme = match theme.as_str() {
        "default" | "cobalt" | "sage" | "amber" | "slate" => &theme,
        _ => "default",
    };

    if !theme_css.contains_key("base")
        || !theme_css.contains_key("default")
        || !theme_css.contains_key("cobalt")
        || !theme_css.contains_key("sage")
        || !theme_css.contains_key("amber")
        || !theme_css.contains_key("slate")
    {
        return Err("Missing required theme CSS files".to_string());
    }

    export::export_html(&content, valid_theme, &title, theme_css)
        .map_err(|e| format!("Export failed: {}", e))
}

#[tauri::command]
async fn export_pdf_command(
    app: AppHandle,
    state: State<'_, ExportState>,
    rendered_html: String,
    output_path: String,
) -> Result<(), String> {
    {
        let mut in_progress = state
            .in_progress
            .lock()
            .map_err(|_| "Failed to lock export state".to_string())?;

        if *in_progress {
            return Err("Export already in progress".to_string());
        }

        *in_progress = true;
    }

    let cancel_token = Arc::new(AtomicBool::new(false));
    {
        let mut token = state
            .cancel_token
            .lock()
            .map_err(|_| "Failed to lock cancel token".to_string())?;
        *token = Some(cancel_token.clone());
    }

    let app_clone = app.clone();
    let state_clone = state.inner().clone();

    tauri::async_runtime::spawn(async move {
        let result = export::export_pdf_from_html(
            &rendered_html,
            Path::new(&output_path),
            app_clone.clone(),
            cancel_token,
        );

        {
            if let Ok(mut in_progress) = state_clone.in_progress.lock() {
                *in_progress = false;
            }
            if let Ok(mut token) = state_clone.cancel_token.lock() {
                *token = None;
            }
        }

        match result {
            Ok(_) => {
                let _ = app_clone.emit("export://complete", ());
            }
            Err(e) => {
                if e.contains("cancelled") {
                    let _ = app_clone.emit("export://cancelled", ());
                } else {
                    let _ = app_clone.emit("export://error", e);
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
fn cancel_export(state: State<ExportState>) -> Result<(), String> {
    let token = state
        .cancel_token
        .lock()
        .map_err(|_| "Failed to lock cancel token".to_string())?;

    if let Some(token) = token.as_ref() {
        token.store(true, std::sync::atomic::Ordering::Relaxed);
        Ok(())
    } else {
        Err("No export in progress".to_string())
    }
}

// =============================================================================
// Routing helper: open_file_in_window
// =============================================================================

#[derive(Clone, Serialize)]
struct OpenPathPayload {
    path: String,
    title: String,
}

fn open_file_in_window_internal(app: &AppHandle, raw_path: &str) -> Result<String, String> {
    let canonical = canonicalise(raw_path);
    let canonical_str = canonical.display().to_string();
    let title = basename(&canonical);

    // 1. If the file is already registered, focus the owning window and return.
    let existing_label = {
        let registry_state = app.state::<ManagedWindowRegistry>();
        let guard = registry_state
            .0
            .lock()
            .map_err(|_| "Failed to lock window registry".to_string())?;
        guard.lookup_by_path(&canonical).map(|s| s.to_string())
    };

    if let Some(label) = existing_label {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            return Ok(label);
        }
        // Stale entry — release and fall through to re-route.
        if let Ok(mut reg) = app.state::<ManagedWindowRegistry>().0.lock() {
            reg.release_label(&label);
        }
    }

    // 2. Decide whether to claim `main` or allocate a new viewer window.
    let main_exists = app.get_webview_window("main").is_some();
    let main_is_welcome = main_exists && {
        let registry_state = app.state::<ManagedWindowRegistry>();
        let guard = registry_state
            .0
            .lock()
            .map_err(|_| "Failed to lock window registry".to_string())?;
        guard.lookup_by_label("main").is_none()
    };

    if main_exists && main_is_welcome {
        let label = "main".to_string();
        {
            let registry_state = app.state::<ManagedWindowRegistry>();
            let mut guard = registry_state
                .0
                .lock()
                .map_err(|_| "Failed to lock window registry".to_string())?;
            guard.register(label.clone(), canonical.clone());
        }

        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.emit(
                "viewer://open-path",
                OpenPathPayload {
                    path: canonical_str.clone(),
                    title,
                },
            );
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }

        rebuild_window_list_menu(app)?;
        return Ok(label);
    }

    // 3. Spawn a fresh viewer window.
    let label = {
        let registry_state = app.state::<ManagedWindowRegistry>();
        let mut guard = registry_state
            .0
            .lock()
            .map_err(|_| "Failed to lock window registry".to_string())?;
        let label = guard.next_viewer_label();
        guard.register(label.clone(), canonical.clone());
        label
    };

    let encoded = urlencoding::encode(&canonical_str).to_string();
    let url_path = format!("/?path={}", encoded);
    let label_clone = label.clone();
    let title_clone = title.clone();
    let app_clone = app.clone();

    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(), String> {
            let builder = WebviewWindowBuilder::new(
                &app_clone,
                &label_clone,
                WebviewUrl::App(url_path.into()),
            )
            .title(&title_clone)
            .inner_size(1000.0, 800.0)
            .min_inner_size(600.0, 400.0)
            .decorations(true)
            .resizable(true)
            .center();

            let window = builder.build().map_err(|e| e.to_string())?;
            attach_window_event_listeners(&app_clone, &window);
            Ok(())
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    rx.recv().map_err(|e| e.to_string())??;

    rebuild_window_list_menu(app)?;

    Ok(label)
}

// =============================================================================
// Menu construction and dynamic submenus
// =============================================================================

/// Platform-appropriate label for the "reveal in file manager" action.
fn reveal_menu_label() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        "Reveal in Finder"
    }
    #[cfg(target_os = "windows")]
    {
        "Show in File Explorer"
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        "Show in File Manager"
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<()> {
    // ---- FILE menu ----
    let file_new_clipboard = MenuItemBuilder::with_id("file_new_clipboard", "New from Clipboard...")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;

    let file_open = MenuItemBuilder::with_id("file_open", "Open...")
        .accelerator("CmdOrCtrl+O")
        .build(app)?;

    let recent_placeholder = MenuItemBuilder::with_id("recent_placeholder", "No Recent Files")
        .enabled(false)
        .build(app)?;
    let recent_files_submenu = SubmenuBuilder::with_id(app, "recent_files", "Open Recent")
        .item(&recent_placeholder)
        .build()?;

    let file_reveal = MenuItemBuilder::with_id("file_reveal", reveal_menu_label()).build(app)?;

    let file_close = MenuItemBuilder::with_id("file_close", "Close Window")
        .accelerator("CmdOrCtrl+W")
        .build(app)?;

    let export_html = MenuItemBuilder::with_id("file_export_html", "Export HTML...")
        .accelerator("CmdOrCtrl+Shift+H")
        .build(app)?;
    let export_pdf = MenuItemBuilder::with_id("file_export_pdf", "Export PDF...")
        .accelerator("CmdOrCtrl+Shift+P")
        .build(app)?;
    let export_submenu = SubmenuBuilder::with_id(app, "export", "Export")
        .item(&export_html)
        .item(&export_pdf)
        .build()?;

    let file_submenu = SubmenuBuilder::new(app, "File")
        .item(&file_new_clipboard)
        .item(&file_open)
        .item(&recent_files_submenu)
        .separator()
        .item(&file_reveal)
        .item(&file_close)
        .separator()
        .item(&export_submenu)
        .build()?;

    // ---- EDIT menu (minimal, viewer-appropriate) ----
    let edit_submenu = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    // ---- VIEW menu ----
    let zoom_in = MenuItemBuilder::with_id("zoom_in", "Zoom In")
        .accelerator("CmdOrCtrl+=")
        .build(app)?;
    let zoom_out = MenuItemBuilder::with_id("zoom_out", "Zoom Out")
        .accelerator("CmdOrCtrl+-")
        .build(app)?;
    let zoom_reset = MenuItemBuilder::with_id("zoom_reset", "Actual Size")
        .accelerator("CmdOrCtrl+0")
        .build(app)?;

    let theme_default = MenuItemBuilder::with_id("theme_default", "Default").build(app)?;
    let theme_cobalt = MenuItemBuilder::with_id("theme_cobalt", "Cobalt").build(app)?;
    let theme_sage = MenuItemBuilder::with_id("theme_sage", "Sage").build(app)?;
    let theme_amber = MenuItemBuilder::with_id("theme_amber", "Amber").build(app)?;
    let theme_slate = MenuItemBuilder::with_id("theme_slate", "Slate").build(app)?;
    let theme_submenu = SubmenuBuilder::with_id(app, "theme", "Theme")
        .item(&theme_default)
        .item(&theme_cobalt)
        .item(&theme_sage)
        .item(&theme_amber)
        .item(&theme_slate)
        .build()?;

    let toggle_sidebar = MenuItemBuilder::with_id("toggle_sidebar", "Toggle Sidebar")
        .accelerator("CmdOrCtrl+\\")
        .build(app)?;
    let toggle_autosize =
        MenuItemBuilder::with_id("toggle_autosize", "Toggle Auto-resize").build(app)?;

    let view_submenu = SubmenuBuilder::new(app, "View")
        .item(&zoom_in)
        .item(&zoom_out)
        .item(&zoom_reset)
        .separator()
        .item(&theme_submenu)
        .separator()
        .item(&toggle_sidebar)
        .item(&toggle_autosize)
        .build()?;

    // ---- WINDOW menu ----
    // NOTE: "Bring All to Front" is not exposed as a predefined item in tauri
    // 2.8.5 (landed in muda but not re-exported yet). We rely on the dynamic
    // window list below for per-window focus instead.
    let window_submenu = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, None)?)
        .separator()
        .build()?;
    // Reserve the separator index: dynamic window items go after it. We track
    // the count so we can rebuild by removing only the tail.
    // (Nothing to append yet — populated via rebuild_window_list_menu.)

    // ---- HELP menu ----
    let help_user_guide = MenuItemBuilder::with_id("help_user_guide", "User Guide").build(app)?;
    let help_submenu = SubmenuBuilder::new(app, "Help")
        .item(&help_user_guide)
        .build()?;

    // ---- APP menu (macOS: first submenu becomes app menu) ----
    #[cfg(target_os = "macos")]
    let app_submenu = SubmenuBuilder::new(app, "MarkDoc")
        .item(&PredefinedMenuItem::about(
            app,
            None,
            Some(tauri::menu::AboutMetadata {
                name: Some("MarkDoc".to_string()),
                version: Some({
                    let version = env!("CARGO_PKG_VERSION");
                    let git_hash = option_env!("GIT_COMMIT_HASH").unwrap_or("unknown");
                    format!("{} (build {})", version, git_hash)
                }),
                copyright: Some("Copyright © 2025 Stravica".to_string()),
                ..Default::default()
            }),
        )?)
        .separator()
        .item(&PredefinedMenuItem::services(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::hide(app, None)?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, None)?)
        .build()?;

    #[cfg(target_os = "macos")]
    let menu = MenuBuilder::new(app)
        .item(&app_submenu)
        .item(&file_submenu)
        .item(&edit_submenu)
        .item(&view_submenu)
        .item(&window_submenu)
        .item(&help_submenu)
        .build()?;

    #[cfg(not(target_os = "macos"))]
    let menu = MenuBuilder::new(app)
        .item(&file_submenu)
        .item(&edit_submenu)
        .item(&view_submenu)
        .item(&window_submenu)
        .item(&help_submenu)
        .build()?;

    app.set_menu(menu)?;

    // Record handles for later dynamic rebuilds.
    {
        let menu_state = app.state::<ManagedMenuState>();
        let mut guard = menu_state.0.lock().expect("menu state lock poisoned");
        guard.handles = Some(MenuHandles {
            recent_files: recent_files_submenu,
            window_menu: window_submenu,
        });
        guard.recent_mapping.clear();
        guard.window_mapping.clear();
        guard.window_dynamic_count = 0;
    }

    Ok(())
}

fn rebuild_recent_files_menu(app: &AppHandle) -> Result<(), String> {
    let (recent_submenu, entries) = {
        let menu_state = app.state::<ManagedMenuState>();
        let guard = menu_state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?
            .clone();

        let recents_state = app.state::<RecentsState>();
        let recents_guard = recents_state
            .0
            .lock()
            .map_err(|_| "Failed to lock recents state".to_string())?;
        (handles.recent_files, recents_guard.clone())
    };

    let app_handle = app.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<HashMap<String, String>, String> {
            let existing = recent_submenu.items().map_err(|e| e.to_string())?;
            for index in (0..existing.len()).rev() {
                recent_submenu.remove_at(index).map_err(|e| e.to_string())?;
            }

            let mut mapping = HashMap::new();

            if entries.is_empty() {
                let placeholder = MenuItemBuilder::with_id("recent_placeholder", "No Recent Files")
                    .enabled(false)
                    .build(&app_handle)
                    .map_err(|e| e.to_string())?;
                recent_submenu
                    .append(&placeholder)
                    .map_err(|e| e.to_string())?;
            } else {
                for (index, entry) in entries.iter().take(20).enumerate() {
                    let item_id = format!("recent_file_{}", index);
                    let display = entry.title.clone().unwrap_or_else(|| {
                        Path::new(&entry.path)
                            .file_name()
                            .and_then(|n| n.to_str())
                            .map(|s| s.to_string())
                            .unwrap_or_else(|| entry.path.clone())
                    });

                    let item = MenuItemBuilder::with_id(&item_id, display)
                        .build(&app_handle)
                        .map_err(|e| e.to_string())?;
                    recent_submenu.append(&item).map_err(|e| e.to_string())?;
                    mapping.insert(item_id, entry.path.clone());
                }

                let separator =
                    PredefinedMenuItem::separator(&app_handle).map_err(|e| e.to_string())?;
                recent_submenu
                    .append(&separator)
                    .map_err(|e| e.to_string())?;

                let clear = MenuItemBuilder::with_id("recent_clear", "Clear Recent")
                    .build(&app_handle)
                    .map_err(|e| e.to_string())?;
                recent_submenu.append(&clear).map_err(|e| e.to_string())?;
            }

            Ok(mapping)
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    let mapping = rx.recv().map_err(|e| e.to_string())??;

    {
        let menu_state = app.state::<ManagedMenuState>();
        let mut guard = menu_state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        guard.recent_mapping = mapping;
    }

    Ok(())
}

fn rebuild_window_list_menu(app: &AppHandle) -> Result<(), String> {
    let (window_menu, previous_count) = {
        let menu_state = app.state::<ManagedMenuState>();
        let guard = menu_state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?
            .clone();
        (handles.window_menu, guard.window_dynamic_count)
    };

    // Snapshot the registry → viewable list.
    let windows: Vec<(String, PathBuf)> = {
        let registry_state = app.state::<ManagedWindowRegistry>();
        let guard = registry_state
            .0
            .lock()
            .map_err(|_| "Failed to lock window registry".to_string())?;
        let mut entries = guard.list();
        entries.sort_by(|a, b| {
            if a.0 == "main" {
                std::cmp::Ordering::Less
            } else if b.0 == "main" {
                std::cmp::Ordering::Greater
            } else {
                a.0.cmp(&b.0)
            }
        });
        entries
    };

    let app_handle = app.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(HashMap<String, String>, usize), String> {
            // Remove the previous dynamic items (they live at the tail of the
            // submenu, after the static Minimize/Maximize/separator prefix).
            for _ in 0..previous_count {
                let len = window_menu.items().map_err(|e| e.to_string())?.len();
                if len == 0 {
                    break;
                }
                window_menu.remove_at(len - 1).map_err(|e| e.to_string())?;
            }

            let mut mapping = HashMap::new();
            let mut appended = 0usize;

            if windows.is_empty() {
                let placeholder = MenuItemBuilder::with_id("window_placeholder", "No Open Windows")
                    .enabled(false)
                    .build(&app_handle)
                    .map_err(|e| e.to_string())?;
                window_menu
                    .append(&placeholder)
                    .map_err(|e| e.to_string())?;
                appended = 1;
            } else {
                for (index, (label, path)) in windows.iter().enumerate() {
                    let item_id = format!("window_entry_{}", index);
                    let title = Path::new(path)
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| path.display().to_string());

                    let item = MenuItemBuilder::with_id(&item_id, title)
                        .build(&app_handle)
                        .map_err(|e| e.to_string())?;
                    window_menu.append(&item).map_err(|e| e.to_string())?;
                    mapping.insert(item_id, label.clone());
                    appended += 1;
                }
            }

            Ok((mapping, appended))
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    let (mapping, appended) = rx.recv().map_err(|e| e.to_string())??;

    {
        let menu_state = app.state::<ManagedMenuState>();
        let mut guard = menu_state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        guard.window_mapping = mapping;
        guard.window_dynamic_count = appended;
    }

    Ok(())
}

// =============================================================================
// Window lifecycle wiring
// =============================================================================

fn attach_window_event_listeners(app: &AppHandle, window: &tauri::WebviewWindow) {
    let app_handle = app.clone();
    let label = window.label().to_string();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            // Release the registry entry and rebuild the Window menu.
            if let Ok(mut guard) = app_handle.state::<ManagedWindowRegistry>().0.lock() {
                guard.release_label(&label);
            }
            let rebuild_app = app_handle.clone();
            let label_for_thread = label.clone();
            let _ = app_handle.run_on_main_thread(move || {
                let _ = rebuild_window_list_menu(&rebuild_app);
                let _ = rebuild_app.emit(
                    "window://closed",
                    serde_json::json!({ "label": label_for_thread }),
                );
            });
        }
    });
}

// =============================================================================
// Menu event routing
// =============================================================================

fn emit_to_focused<S: Serialize + Clone>(app: &AppHandle, event: &str, payload: S) {
    if let Some(window) =
        app.webview_windows()
            .into_iter()
            .find_map(|(_, w)| match w.is_focused() {
                Ok(true) => Some(w),
                _ => None,
            })
    {
        let _ = window.emit(event, payload);
        return;
    }
    // Fallback: broadcast so at least something handles it.
    let _ = app.emit(event, payload);
}

fn handle_menu_event(app: &AppHandle, menu_id: &str) {
    match menu_id {
        // ----- File -----
        "file_open" => {
            let _ = app.emit("menu://file/open", ());
        }
        "file_new_clipboard" => {
            // Focused-window only: every window's router listens for this, and
            // a broadcast would pop one save dialog per open window.
            emit_to_focused(app, "menu://file/new-from-clipboard", ());
        }
        "file_reveal" => {
            emit_to_focused(app, "menu://file/reveal", ());
        }
        "file_close" => {
            emit_to_focused(app, "menu://file/close-window", ());
        }
        "file_export_html" => {
            emit_to_focused(app, "menu://file/export-html", ());
        }
        "file_export_pdf" => {
            emit_to_focused(app, "menu://file/export-pdf", ());
        }
        "recent_clear" => {
            let _ = app.emit("menu://file/clear-recent", ());
        }
        // ----- View -----
        "zoom_in" => emit_to_focused(app, "menu://view/zoom-in", ()),
        "zoom_out" => emit_to_focused(app, "menu://view/zoom-out", ()),
        "zoom_reset" => emit_to_focused(app, "menu://view/zoom-reset", ()),
        "toggle_sidebar" => emit_to_focused(app, "menu://view/toggle-sidebar", ()),
        "toggle_autosize" => emit_to_focused(app, "menu://view/toggle-autosize", ()),
        "theme_default" => emit_to_focused(app, "menu://view/theme", "default"),
        "theme_cobalt" => emit_to_focused(app, "menu://view/theme", "cobalt"),
        "theme_sage" => emit_to_focused(app, "menu://view/theme", "sage"),
        "theme_amber" => emit_to_focused(app, "menu://view/theme", "amber"),
        "theme_slate" => emit_to_focused(app, "menu://view/theme", "slate"),
        // ----- Help -----
        "help_user_guide" => {
            let _ = app.emit("menu://help/user-guide", ());
        }
        // ----- Dynamic: Recent -----
        _ if menu_id.starts_with("recent_file_") => {
            let path = app
                .state::<ManagedMenuState>()
                .0
                .lock()
                .ok()
                .and_then(|state| state.recent_mapping.get(menu_id).cloned());
            if let Some(path) = path {
                let app_for_open = app.clone();
                let path_for_open = path.clone();
                // Routing must hit the main thread for webview creation.
                let _ = app.run_on_main_thread(move || {
                    if let Err(e) = open_file_in_window_internal(&app_for_open, &path_for_open) {
                        eprintln!("[MarkDoc] open-recent routing failed: {}", e);
                    }
                });
            }
        }
        // ----- Dynamic: Window list -----
        _ if menu_id.starts_with("window_entry_") => {
            let label = app
                .state::<ManagedMenuState>()
                .0
                .lock()
                .ok()
                .and_then(|state| state.window_mapping.get(menu_id).cloned());
            if let Some(label) = label {
                if let Some(window) = app.get_webview_window(&label) {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        }
        _ => {}
    }
}

// =============================================================================
// Entry point
// =============================================================================

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ManagedMenuState::default())
        .manage(ManagedWindowRegistry::new())
        .manage(ExportState::new())
        .manage(PendingOpenedFiles::default())
        .manage(RecentsState::default())
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // Second-instance hand-off: parse any file paths out of argv and route
            // each through open_file_in_window. The first arg is the executable.
            let file_paths: Vec<String> = args
                .iter()
                .skip(1)
                .filter(|arg| {
                    if arg.starts_with('-') {
                        return false;
                    }
                    let p = Path::new(arg);
                    let has_md_ext = p
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|e| matches!(e.to_ascii_lowercase().as_str(), "md" | "markdown"))
                        .unwrap_or(false);
                    has_md_ext || p.is_file()
                })
                .cloned()
                .collect();

            if file_paths.is_empty() {
                // Nothing to route — just focus the main window if we have one.
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
                return;
            }

            // Stash + nudge. Frontend drains pending-files on mount AND on
            // `file://open-request`, which makes delivery robust to listener
            // timing (see the RunEvent::Opened handler for the same pattern).
            if let Ok(mut guard) = app.state::<PendingOpenedFiles>().0.lock() {
                guard.extend(file_paths);
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            let _ = app.emit("file://open-request", ());
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            get_app_version,
            get_pending_opened_files,
            get_file_modified_time,
            read_file_as_text,
            read_clipboard_text,
            write_text_file,
            reveal_in_dir,
            open_file_in_window,
            list_open_file_windows,
            close_file_window,
            refresh_menus,
            export_html_command,
            export_pdf_command,
            cancel_export,
        ])
        .setup(|app| {
            let app_handle = app.handle().clone();

            // Build native menus.
            build_menu(&app_handle)?;
            rebuild_recent_files_menu(&app_handle).ok();
            rebuild_window_list_menu(&app_handle).ok();

            // Hook menu events.
            app.on_menu_event(move |app, event| {
                handle_menu_event(app, event.id().as_ref());
            });

            // Attach destroyed-listeners to the main window so we can keep the
            // registry + Window menu in sync when the user closes it.
            if let Some(main_window) = app.get_webview_window("main") {
                attach_window_event_listeners(&app_handle, &main_window);
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // `app_handle` is only consumed inside the `#[cfg(target_os = "macos")]`
            // arms below. Reference it unconditionally so non-macOS builds don't
            // trip clippy's `-D unused-variables`.
            let _ = &app_handle;
            match event {
                #[cfg(any(target_os = "macos", target_os = "ios"))]
                tauri::RunEvent::Opened { urls } => {
                    let file_paths: Vec<String> = urls
                        .iter()
                        .map(|url| {
                            let raw = url.path().to_string();
                            urlencoding::decode(&raw)
                                .map(|c| c.into_owned())
                                .unwrap_or(raw)
                        })
                        .collect();

                    if file_paths.is_empty() {
                        return;
                    }

                    // Always stash into PendingOpenedFiles. The frontend drains this
                    // on mount AND on every `file://open-request` nudge, which makes
                    // the whole flow idempotent and avoids the historical race where
                    // a direct `viewer://open-path` emit fired before the JS
                    // listeners had finished registering.
                    if let Ok(mut guard) = app_handle.state::<PendingOpenedFiles>().0.lock() {
                        guard.extend(file_paths.clone());
                    }

                    // Nudge the frontend. No payload — the stash is the source of
                    // truth. The App-level listener reacts by draining pending
                    // files through `openFileInWindow`.
                    if app_handle.get_webview_window("main").is_some() {
                        let _ = app_handle.emit("file://open-request", ());
                    }
                }
                #[cfg(target_os = "macos")]
                tauri::RunEvent::Reopen {
                    has_visible_windows,
                    ..
                } => {
                    if !has_visible_windows {
                        // Dock icon click with no visible windows — spawn a fresh welcome.
                        let app_clone = app_handle.clone();
                        let _ = app_handle.run_on_main_thread(move || {
                            if app_clone.get_webview_window("main").is_none() {
                                let _ = WebviewWindowBuilder::new(
                                    &app_clone,
                                    "main",
                                    WebviewUrl::App("index.html".into()),
                                )
                                .title("MarkDoc")
                                .inner_size(1200.0, 800.0)
                                .min_inner_size(600.0, 400.0)
                                .decorations(true)
                                .resizable(true)
                                .center()
                                .build()
                                .map(|window| {
                                    attach_window_event_listeners(&app_clone, &window);
                                });
                            } else if let Some(w) = app_clone.get_webview_window("main") {
                                let _ = w.show();
                                let _ = w.unminimize();
                                let _ = w.set_focus();
                            }
                        });
                    }
                }
                _ => {}
            }
        });
}
