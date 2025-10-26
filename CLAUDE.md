# Development Notes for Claude Sessions

## Project Overview

MarkDoc is a lightweight, cross-platform desktop application for viewing and editing Markdown files. Built with Tauri v2, React, and TypeScript, it provides a native-looking UI with minimal dependencies. By Stravica.

## Technology Stack

- **Framework**: Tauri v2.4 (Rust + Web)
- **Frontend**: React 18 + TypeScript
- **Build Tool**: Vite 7
- **Markdown Rendering**: markdown-it (CommonMark compliant)
- **Code Editor**: CodeMirror 6
- **Styling**: Vanilla CSS (no frameworks)
- **Plugins**:
  - `tauri-plugin-dialog` - File dialogs
  - `tauri-plugin-fs` - File system access
  - `tauri-plugin-opener` - External links

## Versioning and Build Numbers

MarkDoc uses a **semantic version + git commit hash** system to ensure exact build traceability:

- **Version**: Defined in 3 locations (must be kept in sync):
  - `package.json` (line 4): `"version": "0.1.0"`
  - `src-tauri/Cargo.toml` (line 3): `version = "0.1.0"`
  - `src-tauri/tauri.conf.json` (line 4): `"version": "0.1.0"`

- **Build Hash**: Automatically captured during compilation
  - Captured in `src-tauri/build.rs` using `git rev-parse --short=7 HEAD`
  - Stored as compile-time environment variable `GIT_COMMIT_HASH`
  - Falls back to "unknown" if git is unavailable (e.g., built from source archive)
  - Displayed during `npm run tauri:build` as: `warning: Building MarkDoc version 0.1.0 (commit: d729697)`

- **About Dialog**: Shows full version with build hash (e.g., "0.1.0 (build d729697)")
  - Location: MarkDoc menu → About MarkDoc (macOS) or Help → About (Windows/Linux)
  - Implementation: `src-tauri/src/lib.rs` line ~917

- **Version API**: Frontend can query version info programmatically
  - Command: `invoke('get_app_version')`
  - Returns: `{ version: "0.1.0", build_hash: "d729697", full_version: "0.1.0 (build d729697)" }`
  - Useful for displaying version in help dialogs, footer, or debugging

**Why Git Commit Hash?**
The git commit hash ties each build to exact source code, allowing you to:
1. Verify you're working with the correct build
2. Reproduce bugs by checking out the exact commit
3. Track which features/fixes are in a given build
4. Ensure consistency across development, testing, and production

## Project Structure

```
markdoc/
├── src/                      # React frontend
│   ├── components/
│   │   ├── Viewer.tsx       # Markdown preview component
│   │   └── Editor.tsx       # Split-pane editor with live preview
│   ├── hooks/
│   │   └── useTheme.ts      # OS theme detection hook
│   ├── types/
│   │   └── index.ts         # TypeScript interfaces
│   ├── App.tsx              # Main app component with file operations
│   ├── App.css              # Vanilla CSS with system fonts
│   └── main.tsx             # React entry point
├── src-tauri/               # Rust backend
│   ├── src/
│   │   └── lib.rs          # Native menus and event handling
│   ├── icons/              # App icons
│   ├── Cargo.toml          # Rust dependencies
│   └── tauri.conf.json     # Tauri configuration
└── dist/                   # Vite build output
```

## Key Implementation Details

### Native Menus (src-tauri/src/lib.rs)

Menus are built using Tauri's MenuBuilder API and emit events to the React frontend:

- **FILE Menu**: NEW, OPEN, CLOSE, SAVE, SAVE AS, RECENT FILES
- **EDIT Menu**: Standard actions (undo, redo, cut, copy, paste) + EDIT MODE toggle

Events emitted:
- `menu-file-new`
- `menu-file-open`
- `menu-file-close`
- `menu-file-save`
- `menu-file-save-as`
- `menu-edit-mode-toggle`

### File Operations (src/App.tsx & src/utils/fileOpening.ts)

**CRITICAL: Centralized File Opening Architecture**

All file opening operations MUST use the centralized utility in `src/utils/fileOpening.ts`. This ensures:
1. **No duplicate tabs**: Files are checked against existing documents before opening
2. **Main window only**: Files from OS (Finder/Explorer, "Open With", drag-and-drop) ALWAYS open as tabs in the main window, never in detached windows
3. **Consistent behavior**: Manual File > Open, OS file actions, session restore, and recent files all use the same logic

**Key Functions:**
- `openFileInMainWindow(filePath, content, timestamp, activeDoc)` - Core function with duplicate detection
- `openFileByPath(filePath, activeDoc)` - Convenience wrapper that reads file content

**Usage Locations:**
- Manual file opening: `openFile()` callback in App.tsx
- OS file opening (runtime): `file://open-request` event listener in App.tsx
- OS file opening (startup): Pending files handler in initialization
- Session restore: Session restoration loop
- Single-instance plugin: Emits `file://open-request` when second instance attempted

**Backend Integration:**
- `RunEvent::Opened` in lib.rs: Handles OS file associations, emits `file://open-request`
- `tauri-plugin-single-instance`: Prevents multiple instances, emits `file://open-request` for second instance file opens

Recent files (max 10) persist to localStorage using key: `markdoc-recent-files`

### Theme Detection (src/hooks/useTheme.ts)

Uses `window.matchMedia('(prefers-color-scheme: dark)')` to detect OS theme preference.
CSS applies theme via `@media (prefers-color-scheme: dark)` queries.

### Styling Approach (src/App.css)

Vanilla CSS with:
- System font stack: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI"`
- Dark mode support via CSS media queries
- No CSS framework dependencies (Tailwind was removed due to v4 PostCSS compatibility issues)

## Development Commands

```bash
# Install dependencies
npm install

# Development mode (hot reload)
npm run tauri dev

# Build frontend only
npm run build

# Build production app
npm run tauri build

# Lint
npm run lint
```

## Build Output Locations

- **macOS App**: `src-tauri/target/release/bundle/macos/MarkDoc.app`
- **macOS DMG**: `src-tauri/target/release/bundle/dmg/MarkDoc_0.1.0_aarch64.dmg`
- **Windows**: `src-tauri/target/release/bundle/msi/` (when built on Windows)

## Known Issues & Gotchas

### Bundle Identifier
The bundle identifier is `com.stravica.markdoc`. Avoid using identifiers that end with `.app`, as that conflicts with the macOS bundle extension.

### Chunk Size Warning
The main JS bundle is ~1MB due to CodeMirror and markdown-it. Consider code-splitting if this becomes an issue:
```javascript
// vite.config.ts
build: {
  rollupOptions: {
    output: {
      manualChunks: {
        'codemirror': ['@codemirror/view', '@codemirror/state', '@codemirror/lang-markdown'],
        'markdown': ['markdown-it']
      }
    }
  }
}
```

### Rust Toolchain Required
Development requires Rust stable toolchain. Install via:
```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup default stable
```

### Tailwind CSS Was Removed
Originally attempted to use Tailwind CSS v4, but PostCSS compatibility issues led to switching to vanilla CSS. Do not re-add Tailwind without careful consideration.

### Tauri Menu State Caveats (macOS)

When manipulating native menus on macOS with Tauri 2:

- `AppHandle::menu()` returns the top-level `Menu`, but calling `menu.get("item_id")` only searches direct children (top-level items). Submenu entries are not reachable through this API; attempts to enable/disable them will silently fail with "Item … not found".
- The reliable approach is to clone the `MenuItem`/`Submenu` handles returned at creation time and retain them in shared state (`State<T>`). Use these handles later when calling `set_enabled`, `append`, `remove_at`, etc. (See `src-tauri/src/lib.rs` for the pattern.)
- All menu mutations must occur on the main thread. Wrap calls in `app.run_on_main_thread` and propagate results back to the caller (otherwise macOS ignores the update).
- Guard frontend RPCs (`invoke`) until the backend has initialised the menu and populated the stored handles. The current app exposes an `is_menu_ready` command and emits a `menu://ready` event once setup completes—reuse this pattern when adding new commands.
- Keep recent-file mappings on the Rust side (we use a `HashMap` keyed by the generated menu item ids) so menu event handlers can map back to filesystem paths without recomputing or relying on frontend state.
- If you introduce new menu items, update the `MenuHandles` struct and the match arms inside `update_menu_state`; missing entries will yield "Unknown menu item" errors.

## Configuration Files

### tauri.conf.json
- Product name, version, bundle identifier
- Window settings (1200x800 default, 600x400 minimum)
- Build commands and paths
- Plugin configuration (must be empty object `{}`)

### Cargo.toml
- Rust dependencies (all version "2.4")
- Library name must be `markdoc_lib` to avoid Windows conflicts

### postcss.config.js
Currently configured for potential future needs:
```javascript
export default {
  plugins: {
    '@tailwindcss/postcss': {},
    autoprefixer: {},
  },
}
```

## Testing Checklist

Before releases, verify:
- [ ] All menu items work (FILE and EDIT menus)
- [ ] File operations (NEW, OPEN, CLOSE, SAVE, SAVE AS)
- [ ] Recent files tracking and persistence
- [ ] Edit mode toggle (Cmd+E / Ctrl+E)
- [ ] Split-pane editor with live preview
- [ ] Markdown rendering (headers, lists, code blocks, links, tables, blockquotes)
- [ ] Dark mode switches with OS preference
- [ ] Keyboard shortcuts work
- [ ] Unsaved changes warning
- [ ] Cross-platform compatibility (macOS and Windows)

## Future Enhancements

Potential features to consider:
- Export to HTML/PDF
- Custom CSS themes
- Markdown table editor
- Syntax highlighting for code blocks
- Search within document
- Word count and reading time
- Vim/Emacs keybindings
- Multiple document tabs
- Drag-and-drop file opening
- Recent files menu (currently just a placeholder)

## Dependencies to Monitor

Key dependencies that should be kept up-to-date:
- `tauri` and all `tauri-plugin-*` packages
- `@codemirror/*` packages
- `markdown-it`
- `react` and `react-dom`
- `vite`

Check for updates regularly: `npm outdated`
