mod document;
mod export;

use document::{broadcast_document_update, broadcast_registry_state, Document, DocumentId, ManagedDocumentRegistry, WindowLabel};
use std::{collections::HashMap, fs, path::Path, sync::{Arc, Mutex, atomic::AtomicBool}, time::UNIX_EPOCH};
use tauri::{
    menu::{MenuBuilder, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu, SubmenuBuilder},
    AppHandle, Emitter, Manager, State, Wry,
};

#[derive(Clone)]
struct MenuHandles {
    file_close: MenuItem<Wry>,
    file_save: MenuItem<Wry>,
    file_save_as: MenuItem<Wry>,
    file_export_html: MenuItem<Wry>,
    file_export_pdf: MenuItem<Wry>,
    toggle_mode: MenuItem<Wry>,
    recent_files: Submenu<Wry>,
    window_list: Submenu<Wry>,
    file_menu: Submenu<Wry>,
    edit_menu: Submenu<Wry>,
    window_menu: Submenu<Wry>,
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
            "file_close" => handles.file_close.clone(),
            "file_save" => handles.file_save.clone(),
            "file_save_as" => handles.file_save_as.clone(),
            "file_export_html" => handles.file_export_html.clone(),
            "file_export_pdf" => handles.file_export_pdf.clone(),
            "toggle_mode" => handles.toggle_mode.clone(),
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
    let (file_submenu, edit_submenu, window_submenu) = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?;

        (
            handles.file_menu.clone(),
            handles.edit_menu.clone(),
            handles.window_menu.clone(),
        )
    };

    let app_clone = app.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(), String> {
            let menu = if visible {
                MenuBuilder::new(&app_clone)
                    .item(&file_submenu)
                    .item(&edit_submenu)
                    .item(&window_submenu)
                    .build()
                    .map_err(|e| e.to_string())?
            } else {
                MenuBuilder::new(&app_clone)
                    .item(&file_submenu)
                    .item(&window_submenu)
                    .build()
                    .map_err(|e| e.to_string())?
            };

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
        "default" | "cobalt" | "sage" => &theme,
        _ => "default",
    };

    // Validate that all required CSS files were provided
    if !theme_css.contains_key("base") ||
       !theme_css.contains_key("default") ||
       !theme_css.contains_key("cobalt") ||
       !theme_css.contains_key("sage") {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ManagedMenuState::default())
        .manage(ManagedDocumentRegistry::new())
        .manage(ExportState::new())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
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
            export_html_command,
            export_pdf_command,
            cancel_export
        ])
        .setup(|app| {
            // MENU ITEMS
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
            let file_export_html = MenuItemBuilder::with_id("file_export_html", "Export as HTML...")
                .accelerator("CmdOrCtrl+Shift+H")
                .enabled(false)
                .build(app)?;
            let file_export_pdf = MenuItemBuilder::with_id("file_export_pdf", "Export as PDF...")
                .accelerator("CmdOrCtrl+Shift+P")
                .enabled(false)
                .build(app)?;
            let toggle_mode = MenuItemBuilder::with_id("toggle_mode", "Toggle Edit/View Mode")
                .accelerator("CmdOrCtrl+E")
                .enabled(false)
                .build(app)?;

            let recent_placeholder =
                MenuItemBuilder::with_id("recent_placeholder", "No recent files")
                    .enabled(false)
                    .build(app)?;

            let recent_files_submenu = SubmenuBuilder::with_id(app, "recent_files", "Recent Files")
                .item(&recent_placeholder)
                .build()?;

            // FILE menu
            let file_submenu = SubmenuBuilder::new(app, "File")
                .item(&file_new)
                .item(&file_open)
                .item(&file_close)
                .separator()
                .item(&file_save)
                .item(&file_save_as)
                .separator()
                .item(&file_export_html)
                .item(&file_export_pdf)
                .separator()
                .item(&toggle_mode)
                .separator()
                .item(&recent_files_submenu)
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
                .separator()
                .item(&window_list_submenu)
                .build()?;

            // Build and set the menu
            let menu = MenuBuilder::new(app)
                .item(&file_submenu)
                .item(&edit_submenu)
                .item(&window_submenu)
                .build()?;

            app.set_menu(menu)?;

            // Record handles for later updates
            {
                let state = app.state::<ManagedMenuState>();
                let mut guard = state.0.lock().expect("menu state lock poisoned");
                guard.handles = Some(MenuHandles {
                    file_close: file_close.clone(),
                    file_save: file_save.clone(),
                    file_save_as: file_save_as.clone(),
                    file_export_html: file_export_html.clone(),
                    file_export_pdf: file_export_pdf.clone(),
                    toggle_mode: toggle_mode.clone(),
                    recent_files: recent_files_submenu.clone(),
                    window_list: window_list_submenu.clone(),
                    file_menu: file_submenu.clone(),
                    edit_menu: edit_submenu.clone(),
                    window_menu: window_submenu.clone(),
                });
                guard.recent_mapping.clear();
                guard.window_mapping.clear();
            }

            // Handle menu events and emit to frontend
            app.on_menu_event(move |app, event| {
                let window = app.get_webview_window("main").unwrap();
                let menu_id = event.id().as_ref();
                match menu_id {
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
                    "toggle_mode" => {
                        let _ = window.emit("menu://toggle_mode", ());
                    }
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
                    _ if menu_id.starts_with("window_") => {
                        let window_label = app
                            .state::<ManagedMenuState>()
                            .0
                            .lock()
                            .ok()
                            .and_then(|state| state.window_mapping.get(menu_id).cloned());
                        if let Some(label) = window_label {
                            // Focus the detached window
                            if let Some(target_window) = app.get_webview_window(&label) {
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
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
