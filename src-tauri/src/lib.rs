use std::{collections::HashMap, path::Path, sync::Mutex};
use tauri::{
    menu::{MenuBuilder, MenuItem, MenuItemBuilder, PredefinedMenuItem, Submenu, SubmenuBuilder},
    AppHandle, Emitter, Manager, State, Wry,
};

#[derive(Clone)]
struct MenuHandles {
    file_close: MenuItem<Wry>,
    file_save: MenuItem<Wry>,
    file_save_as: MenuItem<Wry>,
    toggle_mode: MenuItem<Wry>,
    recent_files: Submenu<Wry>,
    edit_menu: Submenu<Wry>,
}

#[derive(Default)]
struct MenuState {
    handles: Option<MenuHandles>,
    recent_mapping: HashMap<String, String>,
}

#[derive(Default)]
struct ManagedMenuState(Mutex<MenuState>);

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
    let (file_submenu, edit_submenu) = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "Failed to lock menu state".to_string())?;
        let handles = guard
            .handles
            .as_ref()
            .ok_or_else(|| "Menu handles not initialised".to_string())?;

        // Get current menu and submenus
        let menu = app.menu().ok_or_else(|| "No menu found".to_string())?;
        let file_submenu = menu.get("File").ok_or_else(|| "File menu not found".to_string())?;
        (file_submenu, handles.edit_menu.clone())
    };

    let app_clone = app.clone();
    let (tx, rx) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let result = (|| -> Result<(), String> {
            let menu = if visible {
                MenuBuilder::new(&app_clone)
                    .item(&file_submenu)
                    .item(&edit_submenu)
                    .build()
                    .map_err(|e| e.to_string())?
            } else {
                MenuBuilder::new(&app_clone)
                    .item(&file_submenu)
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(ManagedMenuState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .invoke_handler(tauri::generate_handler![
            update_menu_state,
            update_recent_files_menu,
            is_menu_ready,
            set_edit_menu_visible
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

            // Build and set the menu
            let menu = MenuBuilder::new(app)
                .item(&file_submenu)
                .item(&edit_submenu)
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
                    toggle_mode: toggle_mode.clone(),
                    recent_files: recent_files_submenu.clone(),
                    edit_menu: edit_submenu.clone(),
                });
                guard.recent_mapping.clear();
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
