use tauri::{Manager, Emitter, menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder, PredefinedMenuItem}};

#[tauri::command]
fn set_toggle_mode_enabled(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    println!("set_toggle_mode_enabled called with enabled={}", enabled);

    let window = app.get_webview_window("main").ok_or("Window not found")?;

    if let Some(menu) = window.menu() {
        if let Some(item) = menu.get("toggle_mode") {
            if let Some(menu_item) = item.as_menuitem() {
                menu_item.set_enabled(enabled).map_err(|e| e.to_string())?;
                println!("Toggle mode menu item enabled state set to: {}", enabled);
            }
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![set_toggle_mode_enabled])
        .setup(|app| {
            // Build the native menus
            let app_menu = MenuBuilder::new(app);

            // FILE menu
            let file_submenu = SubmenuBuilder::new(app, "File")
                .item(&MenuItemBuilder::with_id("file_new", "New").accelerator("CmdOrCtrl+N").build(app)?)
                .item(&MenuItemBuilder::with_id("file_open", "Open...").accelerator("CmdOrCtrl+O").build(app)?)
                .item(&MenuItemBuilder::with_id("file_close", "Close").accelerator("CmdOrCtrl+W").build(app)?)
                .separator()
                .item(&MenuItemBuilder::with_id("file_save", "Save").accelerator("CmdOrCtrl+S").build(app)?)
                .item(&MenuItemBuilder::with_id("file_save_as", "Save As...").accelerator("CmdOrCtrl+Shift+S").build(app)?)
                .separator()
                .item(&MenuItemBuilder::with_id("toggle_mode", "Toggle Edit/View Mode")
                    .accelerator("CmdOrCtrl+E")
                    .enabled(false)
                    .build(app)?)
                .separator()
                .item(&SubmenuBuilder::new(app, "Recent Files")
                    .item(&MenuItemBuilder::with_id("recent_1", "No recent files").enabled(false).build(app)?)
                    .build()?)
                .build()?;

            // Build the final menu
            let menu = app_menu
                .item(&file_submenu)
                .build()?;

            // Set the menu for the main window
            app.set_menu(menu)?;

            // Handle menu events
            app.on_menu_event(move |app, event| {
                println!("Menu event received: {}", event.id().as_ref());
                let window = app.get_webview_window("main").unwrap();
                match event.id().as_ref() {
                    "file_new" => {
                        println!("Emitting menu-file-new");
                        let _ = window.emit("menu-file-new", ());
                    },
                    "file_open" => {
                        println!("Emitting menu-file-open");
                        let _ = window.emit("menu-file-open", ());
                    },
                    "file_close" => {
                        println!("Emitting menu-file-close");
                        let _ = window.emit("menu-file-close", ());
                    },
                    "file_save" => {
                        println!("Emitting menu-file-save");
                        let _ = window.emit("menu-file-save", ());
                    },
                    "file_save_as" => {
                        println!("Emitting menu-file-save-as");
                        let _ = window.emit("menu-file-save-as", ());
                    },
                    "toggle_mode" => {
                        println!("Emitting menu-toggle-mode");
                        let _ = window.emit("menu-toggle-mode", ());
                    },
                    _ => {
                        println!("Unknown menu event: {}", event.id().as_ref());
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
