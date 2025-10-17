use tauri::{Manager, Emitter, menu::{MenuBuilder, MenuItemBuilder, SubmenuBuilder, PredefinedMenuItem}};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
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
                .item(&SubmenuBuilder::new(app, "Recent Files")
                    .item(&MenuItemBuilder::with_id("recent_1", "No recent files").enabled(false).build(app)?)
                    .build()?)
                .build()?;

            // EDIT menu
            let edit_submenu = SubmenuBuilder::new(app, "Edit")
                .item(&PredefinedMenuItem::undo(app, None)?)
                .item(&PredefinedMenuItem::redo(app, None)?)
                .separator()
                .item(&PredefinedMenuItem::cut(app, None)?)
                .item(&PredefinedMenuItem::copy(app, None)?)
                .item(&PredefinedMenuItem::paste(app, None)?)
                .item(&PredefinedMenuItem::select_all(app, None)?)
                .separator()
                .item(&MenuItemBuilder::with_id("edit_mode", "Edit Mode").accelerator("CmdOrCtrl+E").build(app)?)
                .build()?;

            // Build the final menu
            let menu = app_menu
                .item(&file_submenu)
                .item(&edit_submenu)
                .build()?;

            // Set the menu for the main window
            app.set_menu(menu)?;

            // Handle menu events
            app.on_menu_event(move |app, event| {
                let window = app.get_webview_window("main").unwrap();
                match event.id().as_ref() {
                    "file_new" => {
                        let _ = window.emit("menu-file-new", ());
                    },
                    "file_open" => {
                        let _ = window.emit("menu-file-open", ());
                    },
                    "file_close" => {
                        let _ = window.emit("menu-file-close", ());
                    },
                    "file_save" => {
                        let _ = window.emit("menu-file-save", ());
                    },
                    "file_save_as" => {
                        let _ = window.emit("menu-file-save-as", ());
                    },
                    "edit_mode" => {
                        let _ = window.emit("menu-edit-mode-toggle", ());
                    },
                    _ => {}
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
