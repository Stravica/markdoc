mod document;
mod export;

use document::{broadcast_document_update, broadcast_registry_state, Document, DocumentId, ManagedDocumentRegistry, WindowLabel};
use serde::Serialize;
use std::{collections::{HashMap, HashSet}, fs, path::Path, sync::{Arc, Mutex, atomic::AtomicBool}, time::UNIX_EPOCH};
use tauri::{
    menu::{MenuBuilder, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu, SubmenuBuilder},
    AppHandle, Emitter, Manager, State, Wry,
};

// State for storing files opened via "Open With" before frontend is ready
// Also tracks processed files to prevent duplicates from multiple RunEvent::Opened calls
#[derive(Default)]
struct OpenedFilesState {
    pending_files: Mutex<Vec<String>>,
    processed_files: Mutex<HashSet<String>>,
}

#[derive(Clone)]
struct MenuHandles {
    app_settings: MenuItem<Wry>,
    file_close: MenuItem<Wry>,
    file_save: MenuItem<Wry>,
    file_save_as: MenuItem<Wry>,
    file_export_html: MenuItem<Wry>,
    file_export_pdf: MenuItem<Wry>,
    toggle_mode: MenuItem<Wry>,
    zoom_in: MenuItem<Wry>,
    zoom_out: MenuItem<Wry>,
    zoom_reset: MenuItem<Wry>,
    theme_default: MenuItem<Wry>,
    theme_cobalt: MenuItem<Wry>,
    theme_sage: MenuItem<Wry>,
    help_user_guide: MenuItem<Wry>,
    recent_files: Submenu<Wry>,
    window_list: Submenu<Wry>,
    app_menu: Submenu<Wry>,
    file_menu: Submenu<Wry>,
    edit_menu: Submenu<Wry>,
    view_menu: Submenu<Wry>,
    window_menu: Submenu<Wry>,
    help_menu: Submenu<Wry>,
}

#[derive(Default)]
struct MenuState {
    handles: Option<MenuHandles>,
    recent_mapping: HashMap<String, String>,
    window_mapping: HashMap<String, String>,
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

// State for managing window close requests
// Provides a Rust-side backup for window close handling, which is more reliable
// on Windows than JavaScript-only handlers (addresses Tauri bugs #12334, #9504)
#[derive(Default)]
struct CloseRequestState {
    // Track if a close request is being processed to prevent duplicate dialogs
    in_progress: Mutex<bool>,
}

#[derive(Serialize)]
struct VersionInfo {
    version: String,
    build_hash: String,
    full_version: String,
}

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

#[allow(non_snake_case)]
#[tauri::command]
fn update_menu_state(
    app: AppHandle,
    state: State<ManagedMenuState>,
    itemId: String,
    enabled: bool,
) -> Result<(), String> {
    let target = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?;
        match itemId.as_str() {
            "app_settings" => handles.app_settings.clone(),
            "file_close" => handles.file_close.clone(),
            "file_save" => handles.file_save.clone(),
            "file_save_as" => handles.file_save_as.clone(),
            "file_export_html" => handles.file_export_html.clone(),
            "file_export_pdf" => handles.file_export_pdf.clone(),
            "toggle_mode" => handles.toggle_mode.clone(),
            "zoom_in" => handles.zoom_in.clone(),
            "zoom_out" => handles.zoom_out.clone(),
            "zoom_reset" => handles.zoom_reset.clone(),
            "theme_default" => handles.theme_default.clone(),
            "theme_cobalt" => handles.theme_cobalt.clone(),
            "theme_sage" => handles.theme_sage.clone(),
            "help_user_guide" => handles.help_user_guide.clone(),
            _ => return Err(format!("Unknown menu item id {}", itemId)),
        }
    };

    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = target.set_enabled(enabled).map_err(|e| e.to_string());
        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    rx.recv().map_err(|e| e.to_string())?
}

#[tauri::command]
fn update_recent_files_menu(
    app: AppHandle,
    state: State<ManagedMenuState>,
    files: Vec<String>,
) -> Result<(), String> {
    let recent_submenu = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?;
        handles.recent_files.clone()
    };

    let app_handle = app.clone();
    let files_for_menu = files.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<HashMap<String, String>, String> {
            let existing_items = recent_submenu.items().map_err(|e| e.to_string())?;
            for index in (0..existing_items.len()).rev() {
                recent_submenu.remove_at(index).map_err(|e| e.to_string())?;
            }

            let mut mapping = HashMap::new();

            if files_for_menu.is_empty() {
                let placeholder = MenuItemBuilder::with_id("recent_placeholder", "No recent files")
                    .enabled(false)
                    .build(&app_handle)
                    .map_err(|e| e.to_string())?;
                recent_submenu
                    .append(&placeholder)
                    .map_err(|e| e.to_string())?;
                recent_submenu
                    .set_enabled(false)
                    .map_err(|e| e.to_string())?;
            } else {
                recent_submenu
                    .set_enabled(true)
                    .map_err(|e| e.to_string())?;

                for (index, file_path) in files_for_menu.iter().enumerate() {
                    let item_id = format!("recent_file_{index}");
                    let display_name = Path::new(file_path)
                        .file_name()
                        .and_then(|name| name.to_str())
                        .map(|name| name.to_string())
                        .unwrap_or_else(|| file_path.clone());

                    let menu_item = MenuItemBuilder::with_id(&item_id, display_name)
                        .build(&app_handle)
                        .map_err(|e| e.to_string())?;

                    recent_submenu
                        .append(&menu_item)
                        .map_err(|e| e.to_string())?;

                    mapping.insert(item_id, file_path.clone());
                }
            }

            Ok(mapping)
        })();

        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    let mapping = rx.recv().map_err(|e| e.to_string())??;

    {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        guard.recent_mapping = mapping;
    }

    Ok(())
}

#[tauri::command]
fn update_window_list_menu(
    app: AppHandle,
    state: State<ManagedMenuState>,
    windows: Vec<(String, String)>, // Vec of (window_label, title)
) -> Result<(), String> {
    let window_list_submenu = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?;
        handles.window_list.clone()
    };

    let app_handle = app.clone();
    let windows_for_menu = windows.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<HashMap<String, String>, String> {
            let existing_items = window_list_submenu.items().map_err(|e| e.to_string())?;
            for index in (0..existing_items.len()).rev() {
                window_list_submenu.remove_at(index).map_err(|e| e.to_string())?;
            }

            let mut mapping = HashMap::new();

            if windows_for_menu.is_empty() {
                let placeholder = MenuItemBuilder::with_id("window_placeholder", "No open windows")
                    .enabled(false)
                    .build(&app_handle)
                    .map_err(|e| e.to_string())?;
                window_list_submenu
                    .append(&placeholder)
                    .map_err(|e| e.to_string())?;
            } else {
                for (index, (window_label, title)) in windows_for_menu.iter().enumerate() {
                    let item_id = format!("window_{index}");

                    let menu_item = MenuItemBuilder::with_id(&item_id, title)
                        .build(&app_handle)
                        .map_err(|e| e.to_string())?;

                    window_list_submenu
                        .append(&menu_item)
                        .map_err(|e| e.to_string())?;

                    mapping.insert(item_id, window_label.clone());
                }
            }

            Ok(mapping)
        })();

        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    let mapping = rx.recv().map_err(|e| e.to_string())??;

    {
        let mut guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        guard.window_mapping = mapping;
    }

    Ok(())
}

#[tauri::command]
fn is_menu_ready(state: State<ManagedMenuState>) -> Result<bool, String> {
    let guard = state
        .0
        .lock()
        .map_err(|_| "Failed to lock menu state".to_string())?;
    Ok(guard.handles.is_some())
}

#[tauri::command]
fn set_edit_menu_visible(
    app: AppHandle,
    state: State<ManagedMenuState>,
    visible: bool,
) -> Result<(), String> {
    let (app_submenu, file_submenu, edit_submenu, view_submenu, window_submenu, help_submenu) = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?;

        (
            handles.app_menu.clone(),
            handles.file_menu.clone(),
            handles.edit_menu.clone(),
            handles.view_menu.clone(),
            handles.window_menu.clone(),
            handles.help_menu.clone(),
        )
    };

    let app_clone = app.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(), String> {
            let mut menu_builder = MenuBuilder::new(&app_clone);

            // Add app menu (on macOS, first submenu becomes app menu)
            menu_builder = menu_builder.item(&app_submenu);
            menu_builder = menu_builder.item(&file_submenu);

            if visible {
                menu_builder = menu_builder.item(&edit_submenu);
            }

            menu_builder = menu_builder
                .item(&view_submenu)
                .item(&window_submenu)
                .item(&help_submenu);

            let menu = menu_builder.build().map_err(|e| e.to_string())?;
            app_clone.set_menu(menu).map_err(|e| e.to_string())?;
            Ok(())
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| e.to_string())?;

    rx.recv().map_err(|e| e.to_string())?
}

// ==================== DOCUMENT MANAGEMENT COMMANDS ====================

#[tauri::command]
fn create_document(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    content: String,
    file_path: Option<String>,
) -> Result<DocumentId, String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    let doc_id = registry.create_document(content, file_path)?;

    // Broadcast updated state
    broadcast_registry_state(&app, &registry);

    Ok(doc_id)
}

#[tauri::command]
fn get_document(
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
) -> Result<Document, String> {
    let registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry
        .get_document(&doc_id)
        .cloned()
        .ok_or_else(|| format!("Document {} not found", doc_id))
}

#[tauri::command]
fn get_all_documents(state: State<ManagedDocumentRegistry>) -> Result<Vec<Document>, String> {
    let registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    Ok(registry.get_main_window_documents())
}

#[tauri::command]
fn get_active_document_id(state: State<ManagedDocumentRegistry>) -> Result<Option<String>, String> {
    let registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    Ok(registry.get_active_document_id())
}

#[tauri::command]
fn update_document_content(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
    content: String,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.update_document(&doc_id, content)?;

    // Broadcast update
    if let Some(document) = registry.get_document(&doc_id) {
        broadcast_document_update(&app, &doc_id, document);
    }

    Ok(())
}

#[tauri::command]
fn mark_document_saved(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
    timestamp: i64,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.mark_saved(&doc_id, timestamp)?;

    // Broadcast update
    if let Some(document) = registry.get_document(&doc_id) {
        broadcast_document_update(&app, &doc_id, document);
    }

    Ok(())
}

#[tauri::command]
fn update_document_file_path(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
    file_path: String,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.update_file_path(&doc_id, file_path)?;

    // Broadcast update
    if let Some(document) = registry.get_document(&doc_id) {
        broadcast_document_update(&app, &doc_id, document);
    }

    Ok(())
}

#[tauri::command]
fn close_document(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.close_document(&doc_id)?;

    // Broadcast updated state
    broadcast_registry_state(&app, &registry);

    Ok(())
}

#[tauri::command]
fn set_active_document(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.set_active_document(&doc_id)?;

    // Broadcast updated state
    broadcast_registry_state(&app, &registry);

    Ok(())
}

#[tauri::command]
fn reorder_tabs(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    from_index: usize,
    to_index: usize,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.reorder_tabs(from_index, to_index)?;

    // Broadcast updated state
    broadcast_registry_state(&app, &registry);

    Ok(())
}

#[tauri::command]
fn detach_document(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
    window_label: WindowLabel,
) -> Result<(), String> {
    let mut registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    registry.detach_document(&doc_id, window_label)?;

    // Broadcast updated state
    broadcast_registry_state(&app, &registry);

    Ok(())
}

#[tauri::command]
fn reattach_document(
    app: AppHandle,
    state: State<ManagedDocumentRegistry>,
    doc_id: String,
) -> Result<(), String> {
    let window_label = {
        let mut registry = state
            .0
            .lock()
            .map_err(|_| "Failed to lock document registry".to_string())?;

        let window_label = registry.reattach_document(&doc_id)?;

        // Broadcast updated state
        broadcast_registry_state(&app, &registry);

        window_label
    };

    // Close the detached window if one was returned
    if let Some(label) = window_label {
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.close();
        }
    }

    Ok(())
}

#[tauri::command]
fn get_detached_windows(
    state: State<ManagedDocumentRegistry>,
) -> Result<Vec<(String, String, String)>, String> {
    let registry = state
        .0
        .lock()
        .map_err(|_| "Failed to lock document registry".to_string())?;

    Ok(registry.get_detached_windows())
}

#[tauri::command]
fn get_file_modified_time(file_path: String) -> Result<i64, String> {
    let metadata = fs::metadata(&file_path)
        .map_err(|e| format!("Failed to read file metadata: {}", e))?;

    let modified_time = metadata
        .modified()
        .map_err(|e| format!("Failed to get modified time: {}", e))?;

    let duration = modified_time
        .duration_since(UNIX_EPOCH)
        .map_err(|e| format!("Failed to convert time: {}", e))?;

    // Return as milliseconds (i64) to match JavaScript Date.now()
    Ok(duration.as_millis() as i64)
}

#[tauri::command]
fn get_pending_opened_files(state: State<OpenedFilesState>) -> Result<Vec<String>, String> {
    let mut files = state
        .pending_files
        .lock()
        .map_err(|_| "Failed to lock opened files state".to_string())?;

    // Return and clear the stored files
    let result = files.clone();
    files.clear();
    Ok(result)
}

// ==================== END DOCUMENT MANAGEMENT COMMANDS ====================

// ==================== EXPORT COMMANDS ====================

#[tauri::command]
async fn export_html_command(
    _app: AppHandle,
    content: String,
    theme: String,
    title: String,
    theme_css: HashMap<String, String>,
) -> Result<String, String> {
    // Validate inputs
    if content.is_empty() {
        return Err("Content cannot be empty".to_string());
    }

    // Validate theme
    let valid_theme = match theme.as_str() {
        "default" | "cobalt" | "sage" | "amber" | "slate" => &theme,
        _ => "default",
    };

    // Validate that all required CSS files were provided
    if !theme_css.contains_key("base") ||
       !theme_css.contains_key("default") ||
       !theme_css.contains_key("cobalt") ||
       !theme_css.contains_key("sage") ||
       !theme_css.contains_key("amber") ||
       !theme_css.contains_key("slate") {
        return Err("Missing required theme CSS files".to_string());
    }

    // Generate HTML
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
    // Check if export already in progress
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

    // Create cancel token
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

    // Spawn async task
    tauri::async_runtime::spawn(async move {
        let result = export::export_pdf_from_html(
            &rendered_html,
            Path::new(&output_path),
            app_clone.clone(),
            cancel_token,
        );

        // Clear in_progress flag
        {
            if let Ok(mut in_progress) = state_clone.in_progress.lock() {
                *in_progress = false;
            }
            if let Ok(mut token) = state_clone.cancel_token.lock() {
                *token = None;
            }
        }

        // Emit result
        match result {
            Ok(_) => {
                let _ = app_clone.emit(
                    "export://complete",
                    (),
                );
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

// ==================== END EXPORT COMMANDS ====================

// ==================== WINDOW CLOSE COMMANDS ====================

#[tauri::command]
fn respond_to_close_request(
    app: AppHandle,
    state: State<CloseRequestState>,
    window_label: String,
    should_close: bool,
) -> Result<(), String> {
    // Reset in_progress flag
    {
        let mut in_progress = state
            .in_progress
            .lock()
            .map_err(|_| "Failed to lock close request state".to_string())?;
        *in_progress = false;
    }

    // If user confirmed close, destroy the window
    if should_close {
        if let Some(window) = app.get_webview_window(&window_label) {
            window.destroy().map_err(|e| e.to_string())?;
        }
    }

    Ok(())
}

// ==================== END WINDOW CLOSE COMMANDS ====================

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ManagedMenuState::default())
        .manage(ManagedDocumentRegistry::new())
        .manage(ExportState::new())
        .manage(CloseRequestState::default())
        .manage(OpenedFilesState::default())
        // Single-instance plugin: Ensures only one app instance runs at a time.
        // When user tries to open files while app is already running, this
        // callback is triggered. It emits file://open-request to the frontend,
        // which uses the centralized file opening utility to ensure:
        // 1. No duplicate tabs are created
        // 2. Files are ALWAYS opened in the main window (never detached)
        // 3. Proper interaction with existing tabs and session state
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            // When a second instance is attempted, focus the main window
            println!("[Tauri] Single-instance callback triggered with {} args", args.len());
            for (i, arg) in args.iter().enumerate() {
                println!("[Tauri] arg[{}]: {}", i, arg);
            }

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();

                // Extract file paths from command-line args
                // On macOS/Windows, file paths come via args when double-clicking
                let file_paths: Vec<String> = args.iter()
                    .filter(|arg| {
                        // Filter for file paths (skip app executable and flags)
                        !arg.starts_with('-') &&
                        (arg.ends_with(".md") || arg.ends_with(".markdown") || arg.ends_with(".txt"))
                    })
                    .map(|s| s.clone())
                    .collect();

                println!("[Tauri] Filtered {} file paths from args", file_paths.len());

                // If we have file paths, emit event to frontend
                // Frontend will use centralized file opening utility to handle them
                if !file_paths.is_empty() {
                    println!("[Tauri] Emitting file://open-request from single-instance with {} paths", file_paths.len());
                    let _ = window.emit("file://open-request", file_paths);
                }
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            get_app_version,
            update_menu_state,
            update_recent_files_menu,
            update_window_list_menu,
            is_menu_ready,
            set_edit_menu_visible,
            create_document,
            get_document,
            get_all_documents,
            get_active_document_id,
            update_document_content,
            mark_document_saved,
            update_document_file_path,
            close_document,
            set_active_document,
            reorder_tabs,
            detach_document,
            reattach_document,
            get_detached_windows,
            get_file_modified_time,
            get_pending_opened_files,
            export_html_command,
            export_pdf_command,
            cancel_export,
            respond_to_close_request
        ])
        .setup(|app| {
            // MENU ITEMS

            // Settings (disabled for now, will be implemented in future release)
            let app_settings = MenuItemBuilder::with_id("app_settings", "Settings...")
                .accelerator("CmdOrCtrl+,")
                .enabled(false)
                .build(app)?;

            // FILE menu items
            let file_new = MenuItemBuilder::with_id("file_new", "New")
                .accelerator("CmdOrCtrl+N")
                .build(app)?;
            let file_open = MenuItemBuilder::with_id("file_open", "Open...")
                .accelerator("CmdOrCtrl+O")
                .build(app)?;
            let file_close = MenuItemBuilder::with_id("file_close", "Close")
                .accelerator("CmdOrCtrl+W")
                .enabled(false)
                .build(app)?;
            let file_save = MenuItemBuilder::with_id("file_save", "Save")
                .accelerator("CmdOrCtrl+S")
                .enabled(false)
                .build(app)?;
            let file_save_as = MenuItemBuilder::with_id("file_save_as", "Save As...")
                .accelerator("CmdOrCtrl+Shift+S")
                .enabled(false)
                .build(app)?;

            // Export menu items
            let file_export_html = MenuItemBuilder::with_id("file_export_html", "HTML...")
                .accelerator("CmdOrCtrl+Shift+H")
                .enabled(false)
                .build(app)?;
            let file_export_pdf = MenuItemBuilder::with_id("file_export_pdf", "PDF...")
                .accelerator("CmdOrCtrl+Shift+P")
                .enabled(false)
                .build(app)?;

            // VIEW menu items
            let toggle_mode = MenuItemBuilder::with_id("toggle_mode", "Toggle Edit/View Mode")
                .accelerator("CmdOrCtrl+E")
                .enabled(false)
                .build(app)?;
            let zoom_in = MenuItemBuilder::with_id("zoom_in", "Zoom In")
                .accelerator("CmdOrCtrl+Plus")
                .enabled(false)
                .build(app)?;
            let zoom_out = MenuItemBuilder::with_id("zoom_out", "Zoom Out")
                .accelerator("CmdOrCtrl+Minus")
                .enabled(false)
                .build(app)?;
            let zoom_reset = MenuItemBuilder::with_id("zoom_reset", "Actual Size")
                .accelerator("CmdOrCtrl+0")
                .enabled(false)
                .build(app)?;

            // Theme menu items
            let theme_default = MenuItemBuilder::with_id("theme_default", "Default")
                .build(app)?;
            let theme_cobalt = MenuItemBuilder::with_id("theme_cobalt", "Cobalt")
                .build(app)?;
            let theme_sage = MenuItemBuilder::with_id("theme_sage", "Sage")
                .build(app)?;

            // HELP menu items
            let help_user_guide = MenuItemBuilder::with_id("help_user_guide", "User Guide")
                .build(app)?;

            // WINDOW menu items
            let window_show_all = MenuItemBuilder::with_id("window_show_all", "Show All")
                .build(app)?;

            // SUBMENUS

            // Recent Files submenu
            let recent_placeholder =
                MenuItemBuilder::with_id("recent_placeholder", "No recent files")
                    .enabled(false)
                    .build(app)?;
            let recent_files_submenu = SubmenuBuilder::with_id(app, "recent_files", "Recent Files")
                .item(&recent_placeholder)
                .build()?;

            // Export submenu
            let export_submenu = SubmenuBuilder::with_id(app, "export", "Export")
                .item(&file_export_html)
                .item(&file_export_pdf)
                .build()?;

            // Theme submenu
            let theme_submenu = SubmenuBuilder::with_id(app, "theme", "Theme")
                .item(&theme_default)
                .item(&theme_cobalt)
                .item(&theme_sage)
                .build()?;

            // APP menu (macOS only - first submenu becomes app menu)
            // On Windows/Linux, this creates a "MarkDoc" menu which is appropriate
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
                .item(&app_settings)
                .separator()
                .item(&PredefinedMenuItem::services(app, None)?)
                .separator()
                .item(&PredefinedMenuItem::hide(app, None)?)
                .item(&PredefinedMenuItem::hide_others(app, None)?)
                .item(&window_show_all)
                .separator()
                .item(&PredefinedMenuItem::quit(app, None)?)
                .build()?;

            // FILE menu
            let file_submenu = SubmenuBuilder::new(app, "File")
                .item(&file_new)
                .item(&file_open)
                .item(&recent_files_submenu)
                .item(&file_close)
                .separator()
                .item(&file_save)
                .item(&file_save_as)
                .separator()
                .item(&export_submenu)
                .separator()
                .item(&app_settings)
                .build()?;

            // EDIT menu with standard items
            let edit_submenu = SubmenuBuilder::new(app, "Edit")
                .item(&PredefinedMenuItem::undo(app, None)?)
                .item(&PredefinedMenuItem::redo(app, None)?)
                .separator()
                .item(&PredefinedMenuItem::cut(app, None)?)
                .item(&PredefinedMenuItem::copy(app, None)?)
                .item(&PredefinedMenuItem::paste(app, None)?)
                .item(&PredefinedMenuItem::select_all(app, None)?)
                .build()?;

            // VIEW menu
            let view_submenu = SubmenuBuilder::new(app, "View")
                .item(&toggle_mode)
                .separator()
                .item(&zoom_in)
                .item(&zoom_out)
                .item(&zoom_reset)
                .separator()
                .item(&theme_submenu)
                .build()?;

            // WINDOW menu
            let window_placeholder = MenuItemBuilder::with_id("window_placeholder", "No open windows")
                .enabled(false)
                .build(app)?;

            let window_list_submenu = SubmenuBuilder::with_id(app, "window_list", "Open Windows")
                .item(&window_placeholder)
                .build()?;

            let window_submenu = SubmenuBuilder::new(app, "Window")
                .item(&PredefinedMenuItem::minimize(app, None)?)
                .item(&PredefinedMenuItem::maximize(app, None)?)
                .item(&window_show_all)
                .separator()
                .item(&window_list_submenu)
                .build()?;

            // HELP menu
            let help_submenu = SubmenuBuilder::new(app, "Help")
                .item(&help_user_guide)
                .build()?;

            // Build and set the menu
            // On macOS, the first submenu becomes the app menu
            let menu = MenuBuilder::new(app)
                .item(&app_submenu)
                .item(&file_submenu)
                .item(&edit_submenu)
                .item(&view_submenu)
                .item(&window_submenu)
                .item(&help_submenu)
                .build()?;

            app.set_menu(menu)?;

            // Record handles for later updates
            {
                let state = app.state::<ManagedMenuState>();
                let mut guard = state.0.lock().expect("menu state lock poisoned");
                guard.handles = Some(MenuHandles {
                    app_settings: app_settings.clone(),
                    file_close: file_close.clone(),
                    file_save: file_save.clone(),
                    file_save_as: file_save_as.clone(),
                    file_export_html: file_export_html.clone(),
                    file_export_pdf: file_export_pdf.clone(),
                    toggle_mode: toggle_mode.clone(),
                    zoom_in: zoom_in.clone(),
                    zoom_out: zoom_out.clone(),
                    zoom_reset: zoom_reset.clone(),
                    theme_default: theme_default.clone(),
                    theme_cobalt: theme_cobalt.clone(),
                    theme_sage: theme_sage.clone(),
                    help_user_guide: help_user_guide.clone(),
                    recent_files: recent_files_submenu.clone(),
                    window_list: window_list_submenu.clone(),
                    app_menu: app_submenu.clone(),
                    file_menu: file_submenu.clone(),
                    edit_menu: edit_submenu.clone(),
                    view_menu: view_submenu.clone(),
                    window_menu: window_submenu.clone(),
                    help_menu: help_submenu.clone(),
                });
                guard.recent_mapping.clear();
                guard.window_mapping.clear();
            }

            // Handle menu events and emit to frontend
            app.on_menu_event(move |app, event| {
                let window = app.get_webview_window("main").unwrap();
                let menu_id = event.id().as_ref();
                match menu_id {
                    // App menu items
                    "app_settings" => {
                        let _ = window.emit("menu://settings", ());
                    }

                    // FILE menu items
                    "file_new" => {
                        let _ = window.emit("menu://file_new", ());
                    }
                    "file_open" => {
                        let _ = window.emit("menu://file_open", ());
                    }
                    "file_close" => {
                        let _ = window.emit("menu://file_close", ());
                    }
                    "file_save" => {
                        let _ = window.emit("menu://file_save", ());
                    }
                    "file_save_as" => {
                        let _ = window.emit("menu://file_save_as", ());
                    }
                    "file_export_html" => {
                        let _ = window.emit("menu://export_html", ());
                    }
                    "file_export_pdf" => {
                        let _ = window.emit("menu://export_pdf", ());
                    }

                    // VIEW menu items
                    "toggle_mode" => {
                        let _ = window.emit("menu://toggle_mode", ());
                    }
                    "zoom_in" => {
                        let _ = window.emit("menu://zoom_in", ());
                    }
                    "zoom_out" => {
                        let _ = window.emit("menu://zoom_out", ());
                    }
                    "zoom_reset" => {
                        let _ = window.emit("menu://zoom_reset", ());
                    }
                    "theme_default" => {
                        let _ = window.emit("menu://theme_default", ());
                    }
                    "theme_cobalt" => {
                        let _ = window.emit("menu://theme_cobalt", ());
                    }
                    "theme_sage" => {
                        let _ = window.emit("menu://theme_sage", ());
                    }

                    // HELP menu items
                    "help_user_guide" => {
                        let _ = window.emit("menu://help_user_guide", ());
                    }

                    // WINDOW menu items
                    "window_show_all" => {
                        // Get all windows and show/unminimize them
                        let windows = app.webview_windows();
                        for (_label, window) in windows {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }

                    // Dynamic menu items
                    _ if menu_id.starts_with("recent_file_") => {
                        let path = app
                            .state::<ManagedMenuState>()
                            .0
                            .lock()
                            .ok()
                            .and_then(|state| state.recent_mapping.get(menu_id).cloned());
                        if let Some(path) = path {
                            let _ = window.emit("menu://recent_file_selected", path);
                        }
                    }
                    _ if menu_id.starts_with("window_") && menu_id != "window_placeholder" => {
                        let window_label = app
                            .state::<ManagedMenuState>()
                            .0
                            .lock()
                            .ok()
                            .and_then(|state| state.window_mapping.get(menu_id).cloned());
                        if let Some(label) = window_label {
                            // Focus the window (main or detached)
                            if let Some(target_window) = app.get_webview_window(&label) {
                                // Show the window if it's hidden/minimized
                                let _ = target_window.show();
                                let _ = target_window.unminimize();
                                // Bring to front and focus
                                let _ = target_window.set_focus();
                            }
                        }
                    }
                    _ => {}
                }
            });

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.emit("menu://ready", ());
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            match event {
                #[cfg(any(target_os = "macos", target_os = "ios"))]
                tauri::RunEvent::Opened { urls } => {
                    // Handle files opened via "Open With", drag-and-drop, or OS file associations
                    // IMPORTANT: Files from OS are ALWAYS opened in the main window as tabs.
                    // This handler emits file://open-request to the frontend, which uses the
                    // centralized file opening utility to ensure:
                    // 1. No duplicate tabs are created
                    // 2. Files are ALWAYS opened in the main window (never detached)
                    // 3. Proper interaction with existing tabs and session state
                    println!("[Tauri] RunEvent::Opened triggered with {} URLs", urls.len());

                    let file_paths: Vec<String> = urls.iter()
                        .map(|url| {
                            let path = url.path().to_string();
                            println!("[Tauri] URL: {:?}", url);
                            println!("[Tauri] Raw path from url.path(): '{}'", path);

                            // URL decode the path to handle spaces and special characters
                            let decoded = urlencoding::decode(&path)
                                .unwrap_or_else(|_| std::borrow::Cow::Borrowed(&path))
                                .to_string();
                            println!("[Tauri] Decoded path: '{}'", decoded);

                            decoded
                        })
                        .collect();

                    println!("[Tauri] Extracted {} file paths", file_paths.len());

                    let opened_state = app_handle.state::<OpenedFilesState>();

                    // Filter out files that have already been processed (deduplication)
                    let mut processed_files = opened_state.processed_files.lock().expect("Failed to lock processed files");
                    let new_files: Vec<String> = file_paths.into_iter()
                        .filter(|path| {
                            if processed_files.contains(path) {
                                println!("[Tauri] Skipping already processed file: {}", path);
                                false
                            } else {
                                println!("[Tauri] Marking file as processed: {}", path);
                                processed_files.insert(path.clone());
                                true
                            }
                        })
                        .collect();

                    if new_files.is_empty() {
                        println!("[Tauri] All files already processed, ignoring duplicate RunEvent::Opened");
                        return;
                    }

                    println!("[Tauri] Processing {} new files (filtered from duplicates)", new_files.len());

                    // Check if main window exists (app is already initialized)
                    if let Some(window) = app_handle.get_webview_window("main") {
                        // App is running - emit event to frontend
                        // Check if there are pending files to merge
                        let mut pending_files = opened_state.pending_files.lock().expect("Failed to lock pending files");

                        let mut all_files = new_files.clone();
                        if !pending_files.is_empty() {
                            println!("[Tauri] Found {} pending files, merging with {} new files",
                                pending_files.len(), new_files.len());
                            all_files.extend(pending_files.drain(..));
                        }

                        println!("[Tauri] App is running, emitting file://open-request with {} total paths", all_files.len());
                        if let Err(e) = window.emit("file://open-request", &all_files) {
                            println!("[Tauri] Failed to emit file://open-request: {:?}", e);
                        } else {
                            println!("[Tauri] Successfully emitted file://open-request");
                        }
                    } else {
                        // App is starting - store files for initialization pickup
                        println!("[Tauri] App is starting, storing {} files in OpenedFilesState", new_files.len());
                        let mut pending_files = opened_state.pending_files.lock().expect("Failed to lock pending files");
                        pending_files.extend(new_files);
                    }
                }
                _ => {}
            }
        });
}
