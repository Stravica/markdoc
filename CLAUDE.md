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
│   │   ├── Viewer.tsx       # Markdown preview with themes
│   │   ├── Editor.tsx       # Split-pane editor with sync scroll
│   │   ├── TabBar.tsx       # Multi-tab interface
│   │   ├── TabScrollControls.tsx  # Tab overflow handling
│   │   ├── OpenTabsDropdown.tsx   # Quick tab navigation
│   │   ├── DocumentSidebar.tsx    # Document outline
│   │   ├── PerTabToolbar.tsx      # Per-document controls
│   │   ├── DetachedWindow.tsx     # Detached window support
│   │   └── Footer.tsx       # Word count & stats display
│   ├── hooks/
│   │   ├── useTheme.ts      # OS theme detection
│   │   ├── useMarkdownTheme.ts    # Markdown theme management
│   │   ├── useSyncScrollSimple.ts # Editor-preview sync
│   │   ├── useSidebarState.ts     # Sidebar state management
│   │   └── useDocumentOutline.ts  # Document structure parsing
│   ├── utils/
│   │   ├── fileOpening.ts  # Centralized file opening
│   │   ├── pdfExport.ts     # PDF export functionality
│   │   └── linkHandler.ts   # External link handling
│   ├── types/
│   │   └── index.ts         # TypeScript interfaces
│   ├── App.tsx              # Main app with multi-tab support
│   ├── App.css              # Vanilla CSS with system fonts
│   └── main.tsx             # React entry point
├── src-tauri/               # Rust backend
│   ├── src/
│   │   ├── lib.rs          # Native menus and event handling
│   │   ├── document.rs      # Document state management
│   │   └── export.rs        # Export functionality
│   ├── wix/                 # Windows installer customization
│   │   └── file-associations.wxs  # WiX fragment for registry entries
│   ├── build.rs            # Build script for version tracking
│   ├── icons/              # App icons (Stravica branding)
│   ├── Cargo.toml          # Rust dependencies
│   └── tauri.conf.json     # Tauri configuration
├── public/
│   └── themes/             # Markdown theme CSS files
├── docs/
│   └── techspecs/          # Technical specifications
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

### Multi-Tab Support

The application supports multiple document tabs with intelligent tab management:

- **Tab Bar**: Horizontal tabs with overflow handling
- **Tab Scrolling**: Automatic scroll buttons when tabs overflow
- **Open Tabs Dropdown**: Quick access to all open documents (Cmd/Ctrl+Shift+T)
- **Tab Switching**: Keyboard shortcuts (Cmd/Ctrl+1-9, Tab/Shift+Tab)
- **Duplicate Prevention**: Files checked before opening to prevent duplicates
- **Session Restoration**: Automatically reopens documents from previous session
- **Detached Windows**: Support for floating document windows

### Markdown Themes (public/themes/)

Five built-in themes for rendered markdown:

- **Default**: Clean, minimal styling
- **Sage**: Green-tinted professional theme
- **Cobalt**: Blue-tinted dark theme
- **Amber**: Warm, golden theme
- **Slate**: Modern gray theme

Each theme provides custom styling for:

- Headers with colored accents
- Code blocks with syntax-appropriate backgrounds
- Blockquotes with themed borders
- Tables with alternating row colors

### Synchronized Scrolling (src/hooks/useSyncScrollSimple.ts)

Editor mode features percentage-based synchronized scrolling:

- Calculates scroll position as percentage (0-1)
- Applies same percentage to opposite pane
- Prevents feedback loops with source tracking
- Position preserved when switching modes
- See `docs/techspecs/editor-sync-scrolling.md` for details

### Document Outline (src/components/DocumentSidebar.tsx)

Collapsible sidebar showing document structure:

- Extracts headers from markdown
- Click to navigate to section
- Auto-hides on small screens
- Toggle with sidebar button

### Export Features (src/utils/pdfExport.ts)

PDF export with custom styling:

- Preserves markdown formatting
- Applies selected theme to export
- Optimized page breaks
- Print-friendly layout

### Theme Detection (src/hooks/useTheme.ts)

Uses `window.matchMedia('(prefers-color-scheme: dark)')` to detect OS theme preference.
CSS applies theme via `@media (prefers-color-scheme: dark)` queries.

### Styling Approach (src/App.css)

Vanilla CSS with:

- System font stack: `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI"`
- Dark mode support via CSS media queries
- No CSS framework dependencies (Tailwind was removed due to v4 PostCSS compatibility issues)

### Windows File Associations (src-tauri/wix/file-associations.wxs)

MarkDoc uses a custom WiX fragment to register as a recommended app on Windows:

**Basic File Association:**

- Configured in `tauri.conf.json` under `bundle.fileAssociations`
- Tauri automatically creates basic ProgId entries (`MarkDoc.md`, `MarkDoc.markdown`)
- Allows double-clicking .md/.markdown files to open in MarkDoc

**Windows "Recommended Apps" Integration:**

- Custom WiX fragment adds registry entries for proper Windows integration
- Registers under `HKLM\SOFTWARE\RegisteredApplications` pointing to Capabilities
- Creates `Capabilities` keys with application metadata:
  - `ApplicationName`: "MarkDoc"
  - `ApplicationDescription`: "MarkDoc - A simple markdown viewer and editor by Stravica"
  - `ApplicationIcon`: Path to MarkDoc.exe
  - `FileAssociations`: Maps .md and .markdown to their ProgIds
- Adds `FriendlyAppName` to ProgId keys for proper display in "Open With" dialog
- Adds entries to `OpenWithProgids` for existing file type associations

**Configuration:**

- Fragment path: `src-tauri/wix/file-associations.wxs`
- Referenced in `tauri.conf.json` under `bundle.windows.wix`
- Component ID: `FileAssociationRegistryEntries`
- GUID: `8F9C4A5B-2D3E-4C1F-9A8B-7E6D5C4B3A21`

**Result:**
After installing the MSI, MarkDoc appears:

- In Windows "Recommended Apps" when right-clicking .md/.markdown files
- In "Open With" → "Choose another app" with proper branding
- In Windows Settings → Default Apps

**Platform Notes:**

- macOS: File associations work through `CFBundleDocumentTypes` in Info.plist (handled by Tauri)
- Linux: File associations work through .desktop files (handled by Tauri)
- Windows: Requires additional registry entries (custom WiX fragment)

### Window Close Handling (Cross-Platform)

MarkDoc implements unsaved changes protection when closing windows, with special consideration for Windows-specific issues:

**Implementation:**

- JavaScript close handlers in `App.tsx` (main window) and `DetachedWindow.tsx` (detached windows)
- Uses `getCurrentWindow().onCloseRequested()` to intercept close events
- Shows async `ask()` dialog if unsaved changes exist
- Calls `event.preventDefault()` to prevent close, then `window.destroy()` if user confirms

**Known Windows Issues:**

Several Tauri v2 bugs affect window closing on Windows:

1. **Issue #12334**: `prevent_close()` / `event.preventDefault()` doesn't work reliably in some scenarios
2. **Issue #9504**: Close handler loses scope after minimize/maximize operations
3. **Async dialog race conditions**: Timing issues between `preventDefault()` and async dialog completion

**Current Status:**

- Works reliably on macOS and Linux
- May experience issues on Windows in edge cases (minimize/maximize sequences, rapid close attempts)
- Rust-side utility command `respond_to_close_request` available as backup mechanism
- Known issues are upstream Tauri bugs being tracked by the Tauri team

**Recommendations:**

- Keep Tauri dependencies updated as bugs are fixed upstream
- Test on Windows after Tauri updates to verify if issues are resolved
- For Windows-specific testing, verify close behavior after:
  - Normal close (X button)
  - Close after minimize/maximize sequences
  - Close with multiple windows open
  - Close with/without unsaved changes

**Code Locations:**

- Main window handler: `src/App.tsx:1364-1407`
- Detached window handler: `src/components/DetachedWindow.tsx:101-142`
- Utility command: `src-tauri/src/lib.rs:776-800`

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

## CI/CD Pipeline

### GitHub Actions Release Workflow (.github/workflows/release.yml)

Automated release process triggered by version tags (e.g., `v0.1.4`):

1. **Version Update**: Script updates version in all 3 locations
2. **Multi-Platform Build**: Builds for macOS (x64 & ARM64), Windows, Linux
3. **Asset Generation**: Creates DMG, MSI, DEB, AppImage installers
4. **Release Notes**: Auto-generates from commit messages
5. **GitHub Release**: Creates release with all artifacts

### Release Process

```bash
# 1. Update version in package.json, Cargo.toml, tauri.conf.json
# 2. Commit changes
git add -A && git commit -m "chore: bump version to v0.1.4"

# 3. Create and push tag
git tag v0.1.4
git push origin main --tags

# 4. GitHub Actions automatically builds and releases
```

## Build Output Locations

- **macOS App**: `src-tauri/target/release/bundle/macos/MarkDoc.app`
- **macOS DMG**: `src-tauri/target/release/bundle/dmg/MarkDoc_0.1.4_aarch64.dmg`
- **Windows MSI**: `src-tauri/target/release/bundle/msi/MarkDoc_0.1.4_x64_en-US.msi`
- **Linux DEB**: `src-tauri/target/release/bundle/deb/markdoc_0.1.4_amd64.deb`
- **Linux AppImage**: `src-tauri/target/release/bundle/appimage/markdoc_0.1.4_amd64.AppImage`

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
};
```

## Testing Checklist

Before releases, verify:

- [ ] All menu items work (FILE, EDIT, VIEW menus)
- [ ] File operations (NEW, OPEN, CLOSE, SAVE, SAVE AS)
- [ ] Recent files tracking and persistence
- [ ] Edit mode toggle (Cmd+E / Ctrl+E) with synchronized scrolling
- [ ] Split-pane editor with live preview
- [ ] Markdown rendering (headers, lists, code blocks, links, tables, blockquotes)
- [ ] All 5 markdown themes render correctly
- [ ] Document outline sidebar navigation
- [ ] Multi-tab interface with overflow handling
- [ ] Tab switching keyboard shortcuts (Cmd/Ctrl+1-9, Tab navigation)
- [ ] Open tabs dropdown functionality
- [ ] Session restoration on app restart
- [ ] PDF export with theme preservation
- [ ] Word count and reading time display
- [ ] Zoom controls (in/out/reset)
- [ ] Dark mode switches with OS preference
- [ ] Native unsaved changes dialogs
- [ ] Detached window support
- [ ] File duplicate prevention
- [ ] OS file associations ("Open With" functionality)
- [ ] Windows: MarkDoc appears in "Recommended Apps" list
- [ ] Windows: MarkDoc shows proper name (not .exe) in "Open With" dialog
- [ ] Cross-platform compatibility (macOS, Windows, Linux)

### Agent/UI testing workflow (recommended)

- **Web-mode harness for fast UI e2e**: Run `npm run dev:web` (uses `.env.web` to set `VITE_TARGET=web`) to swap in the mock platform bridge. Dialogs, FS, and backend commands are mocked with deterministic fixtures (`src/fixtures/sample-one.md`, `src/fixtures/sample-two.md`). Use Playwright MCP against `http://localhost:5173` and drive stable selectors (`data-testid` across tabs, toolbar, editor/viewer, sidebar, export overlay). You can trigger menu events via `window.__MARKDOC_MOCK__?.emit('menu://file_open')` in the page context to open fixtures without native dialogs.
- **Native desktop coverage**: For Tauri-specific behavior (native menus, real dialogs, file associations), use `tauri-driver`/WebDriver after the fast web-mode pass.

## Recent Features (v0.1.4)

Successfully implemented:

- ✅ Export to PDF with custom styling
- ✅ Multiple document tabs with intelligent management
- ✅ Custom CSS themes (5 built-in themes)
- ✅ Word count and reading time statistics
- ✅ Document outline sidebar
- ✅ Session restoration
- ✅ Synchronized scrolling in edit mode
- ✅ Zoom controls
- ✅ Tab overflow handling
- ✅ Open tabs dropdown
- ✅ Native unsaved changes dialogs
- ✅ Centralized file opening (prevents duplicates)
- ✅ Detached window support

## Future Enhancements

Potential features to consider:

- Export to HTML
- Custom user-defined themes
- Markdown table editor
- Syntax highlighting for code blocks in preview
- Search within document (Cmd/Ctrl+F)
- Vim/Emacs keybindings option
- Drag-and-drop file opening
- Plugin system for extensions
- Markdown extensions (mermaid diagrams, math equations)
- Split view for comparing documents
- Version control integration
- Live collaboration features

## Dependencies to Monitor

Key dependencies that should be kept up-to-date:

- `tauri` and all `tauri-plugin-*` packages
- `@codemirror/*` packages
- `markdown-it`
- `react` and `react-dom`
- `vite`

Check for updates regularly: `npm outdated`
