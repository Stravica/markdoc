# Development Notes for Claude Sessions

## Project Overview

MarkDoc is a lightweight, cross-platform desktop application for **viewing** Markdown files. Each opened file lives in its own native window — there are no tabs and no editing capabilities. Built with Tauri v2, React 19, and TypeScript. By Stravica.

## Technology Stack

- **Framework**: Tauri v2.10 (Rust + Web)
- **Frontend**: React 19 + TypeScript 5.9
- **Build Tool**: Vite 7
- **Markdown Rendering**: markdown-it (CommonMark compliant) + Prism syntax highlighting
- **Styling**: Vanilla CSS (no frameworks)
- **Testing**: Vitest + Testing Library (unit), Playwright (e2e), `cargo test` (Rust)
- **Plugins**:
  - `tauri-plugin-dialog` — File dialogs
  - `tauri-plugin-fs` — File system access (read-only surface — see capabilities)
  - `tauri-plugin-opener` — External links
  - `tauri-plugin-os` — OS/theme detection
  - `tauri-plugin-single-instance` — Routes second-instance file-open requests into the live process
  - `tauri-plugin-clipboard-manager` — Clipboard read (New from Clipboard); accessed Rust-side only, no frontend capability

## Versioning and Build Numbers

MarkDoc uses a **semantic version + git commit hash** system to ensure exact build traceability.

- **Version**: Defined in 3 locations — keep in sync:
  - `package.json` → `"version"`
  - `src-tauri/Cargo.toml` → `version`
  - `src-tauri/tauri.conf.json` → `"version"`

- **Build Hash**: Captured at compile time
  - `src-tauri/build.rs` runs `git rev-parse --short=7 HEAD` and sets the `GIT_COMMIT_HASH` env var.
  - Falls back to `unknown` when git is unavailable (e.g., source archive).

- **Version API**: `invoke('get_app_version')` returns `{ version, build_hash, full_version }`. Used by `WelcomeWindow` to render `full_version` in the header.

## Architecture

### Multi-window model

MarkDoc is a **one-window-per-file** application.

- **`main` window** — created by Tauri at launch. Initially renders the `WelcomeWindow` (recents grid + Open/Help actions). When a file is opened from the welcome screen, the same window transitions in-place to `ViewerWindow` — the window label remains `main`.
- **`viewer-<N>` windows** — spawned by the Rust backend for any _additional_ file opened while the `main` window already hosts a file. URL: `/?path=<encoded>`. The React tree detects the `path` query param and renders `ViewerWindow` directly.

The React entry is a single HTML page; `WindowRouter` picks between Welcome and Viewer based on the URL and a small in-memory state machine.

### File-open routing (single source of truth)

All file opens — dialog-driven, recents, OS "Open With", second-instance args — route through the Rust command `open_file_in_window(path)`. The routing logic:

1. Canonicalise the path (handles `..`, symlinks).
2. If the canonical path is already registered to a live window → focus that window and return its label.
3. Else, if the `main` window exists and is in welcome mode (empty), emit `viewer://open-path` to main and register it under label `main`.
4. Else, allocate a new `viewer-<N>` label, spawn the webview via `WebviewWindowBuilder`, and register.

The frontend utility `src/utils/openFileInWindow.ts` is the only caller. It also updates recents.

### State / preferences

- **Recents** — `localStorage['markdoc-recent-files']`. Up to 20 entries of `{ path, title, openedAt }`. See `src/utils/recentFiles.ts`.
- **Preferences** — `localStorage['markdoc-preferences']`. Global defaults for theme, zoom, sidebarOpen, sidebarWidth, autosize. See `src/hooks/usePreferences.ts`. Prefs do **not** propagate live between open windows; each new window reads them as its _starting_ values and mutations are local until the window is reopened.

When recents change, the frontend calls `invoke('refresh_menus', { recents })` so the native _File → Open Recent_ submenu stays in sync. The Rust side stores the list in `State<RecentsState>` and rebuilds the menu.

### Native menus

Built in `src-tauri/src/lib.rs::build_menu()` using Tauri's MenuBuilder API.

| Menu                | Items                                                                                                                                                 |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MarkDoc** (macOS) | About, Services, Hide / Hide Others / Show All, Quit                                                                                                  |
| **File**            | New from Clipboard… (⌘N), Open… (⌘O), Open Recent ▸ _(dynamic)_, Reveal in Finder _(platform label)_, Close Window (⌘W), Export ▸ (HTML ⌘⇧H, PDF ⌘⇧P) |
| **Edit**            | Copy, Select All (native roles only)                                                                                                                  |
| **View**            | Zoom In / Out / Actual Size, Theme ▸ (Default / Cobalt / Sage / Amber / Slate), Toggle Sidebar (⌘\\), Toggle Auto-resize                              |
| **Window**          | Minimize, Maximize, _(dynamic list of open file windows)_                                                                                             |
| **Help**            | User Guide                                                                                                                                            |

Menu items emit `menu://<area>/<action>` events that the React windows subscribe to. Window-menu clicks call `set_focus()` directly on the target window.

Dynamic menu items (Open Recent list, Window list) are rebuilt:

- On startup (via `refresh_menus`).
- On `WindowEvent::Destroyed` when any file window closes.
- On every recents mutation (frontend calls `refresh_menus` from `src/utils/recentFiles.ts`).

### Rust commands

Kept minimal. See `src-tauri/src/lib.rs`.

- `get_app_version()` — version + build hash.
- `get_pending_opened_files()` — drain files queued by `RunEvent::Opened` before the frontend was ready.
- `open_file_in_window(path)` — central routing (see above).
- `list_open_file_windows()` — used by the Window menu rebuild.
- `close_file_window(label)` — destroy a window by label.
- `refresh_menus(recents)` — frontend→backend sync for Open Recent submenu.
- `get_file_modified_time(path)` — millis since epoch; used for external-change detection.
- `read_clipboard_text()` — OS clipboard as plain text (`""` when empty/non-text). Backs the New-from-Clipboard flow.
- `write_text_file(path, contents)` — Rust-side write mirroring `read_file_as_text` (paths are user-authorised via the save dialog, so no fs-plugin write scopes are advertised).
- `reveal_in_dir(path)` — reveal a file in Finder / Explorer / file manager via the opener plugin.
- `export_html_command`, `export_pdf_command`, `cancel_export` — export flow driven by `src-tauri/src/export.rs` (PDF goes through `headless_chrome`).

### Window registry (Rust)

`src-tauri/src/window_registry.rs` — a small `Mutex<WindowRegistry>` behind a Tauri `State`. Bidirectional `HashMap<PathBuf, String>` with a monotonic `viewer-<N>` allocator. Unit tests (`cargo test`) cover register/lookup/release round-trips and canonical-path collapsing (including symlinks).

### Tauri Menu State Caveats (macOS)

When manipulating native menus on macOS with Tauri 2:

- `AppHandle::menu().get("id")` only searches direct children (top-level items). Submenu entries are not reachable through this API; attempts to `set_enabled` on them will silently fail with _"Item … not found"_.
- The reliable pattern is to clone the `MenuItem`/`Submenu` handles at creation time and retain them in shared state (`State<MenuHandles>`). Use those handles later for `set_enabled`, `append`, `remove_at`, etc.
- All menu mutations must occur on the main thread. Wrap in `app.run_on_main_thread`.
- `PredefinedMenuItem::bring_all_to_front` is not yet re-exported in Tauri 2.10 (the upstream muda 0.17 has it). Omitted from the Window menu until Tauri bumps.

### Themes

Five themes under `public/themes/`: `default`, `cobalt`, `sage`, `amber`, `slate`. Each ships as a standalone CSS file plus `base.css`. `useMarkdownTheme` (hook) and `Viewer` (component) apply the theme class; user preference persists in `markdoc-preferences`.

Export bundles the theme CSS inline so exported HTML renders standalone.

### Windows File Associations

Configured in three places:

- `src-tauri/tauri.conf.json` → `bundle.fileAssociations[0]` — registers `.md` / `.markdown`, `role: "Viewer"`, `mimeType: "text/markdown"`. This drives macOS `CFBundleTypeRole`, Linux `.desktop` file generation, and the base Windows ProgId setup.
- `src-tauri/wix/file-associations.wxs` — custom WiX fragment that adds Windows "Default Programs" integration (`HKLM\SOFTWARE\RegisteredApplications` → MarkDoc capability keys, FriendlyAppName entries, OpenWithProgIds). Component ID `FileAssociationRegistryEntries`.
- `src-tauri/tauri.conf.json` → `bundle.windows.wix.fragmentPaths` — references the fragment above.

The Windows installer declares MarkDoc as _"MarkDoc - A simple markdown viewer by Stravica"_.

### Window close handling

`getCurrentWindow().onCloseRequested` is _not_ used in the view-only app. There are no unsaved-changes dialogs — closing a window just destroys it. Known Tauri bugs affecting `prevent_close()` on Windows (issues #12334, #9504) are therefore not a concern for MarkDoc going forward.

## Project Structure

```
markdoc/
├── src/                          # React frontend
│   ├── components/
│   │   ├── Viewer.tsx            # Markdown preview (slimmed view-only props)
│   │   ├── DocumentSidebar.tsx   # Document outline
│   │   ├── Footer.tsx            # Word count / reading time
│   │   ├── ExportOverlay.tsx     # Export progress UI
│   │   └── Tooltip.tsx
│   ├── windows/
│   │   ├── WelcomeWindow.tsx     # Recents + Open/Help actions
│   │   ├── ViewerWindow.tsx      # Per-file viewer (toolbar + content + footer)
│   │   └── WindowRouter.tsx      # Picks Welcome vs Viewer
│   ├── hooks/
│   │   ├── useTheme.ts           # OS theme detection
│   │   ├── useMarkdownTheme.ts   # Markdown theme selection
│   │   ├── useSidebarState.ts
│   │   ├── useDocumentOutline.ts # Heading extraction from rendered HTML
│   │   ├── useWindowResize.ts    # Autosize behaviour
│   │   ├── useZoom.ts
│   │   └── usePreferences.ts     # Global prefs (localStorage-backed)
│   ├── utils/
│   │   ├── openFileInWindow.ts   # Central file-open router
│   │   ├── newFileFromClipboard.ts # Clipboard → save dialog → open flow
│   │   ├── recentFiles.ts        # Recents store + native-menu sync
│   │   ├── pdfExport.ts          # HTML generation for PDF export
│   │   ├── linkHandler.ts        # External link routing + XSS guards
│   │   └── fileUtils.ts
│   ├── platform/
│   │   ├── index.ts              # Selects tauri vs web target
│   │   ├── tauri.ts              # Real platform bridge
│   │   └── web.ts                # In-memory mock for web-mode tests
│   ├── fixtures/                 # sample-one.md / sample-two.md for tests
│   ├── constants/userguide.ts    # Inline user guide content
│   ├── types/index.ts            # Preferences, RecentFileEntry, ThemeName, etc.
│   ├── App.tsx                   # Small root — global listeners + WindowRouter
│   ├── App.css                   # Vanilla CSS
│   └── main.tsx                  # React entry point
├── src-tauri/                    # Rust backend
│   ├── src/
│   │   ├── lib.rs                # Commands, menus, event routing
│   │   ├── window_registry.rs    # PathBuf ↔ WindowLabel registry
│   │   └── export.rs             # PDF rendering via headless_chrome
│   ├── wix/file-associations.wxs # Windows installer registry entries
│   ├── build.rs                  # GIT_COMMIT_HASH at build time
│   ├── icons/                    # App icons
│   ├── Cargo.toml
│   └── tauri.conf.json
├── tests/e2e/                    # Playwright specs (web-mode harness)
├── public/themes/                # Markdown theme CSS (+ base.css)
├── docs/
└── .github/workflows/            # ci.yml + release.yml
```

## Development Commands

```bash
# Install
npm install

# Desktop dev (hot reload)
npm run tauri:dev

# Web-mode dev (for Playwright; no Tauri IPC — uses mock platform bridge)
npm run dev:web            # → http://localhost:1420

# Build
npm run build              # Frontend only (tsc + vite build)
npm run tauri:build        # Full desktop bundle

# Quality gates
npm run typecheck          # tsc --noEmit
npm run lint               # eslint .
npm run lint:fix
npm run format
npm run format:check
npm run test:unit          # Vitest (watch: test:unit:watch)
npm run test:coverage      # Vitest + v8 coverage
npm run test:e2e           # Playwright (web-mode)
npm run test:e2e:headed
npm run test:all           # typecheck + lint + unit + e2e
```

### Rust gates

```bash
cd src-tauri
cargo check --locked
cargo clippy --locked -- -D warnings
cargo test --locked
```

## CI/CD Pipeline

### PR CI (`.github/workflows/ci.yml`)

Triggered on every `pull_request` and `push` to `main`. Two jobs:

- **frontend** — typecheck, lint, format:check, Vitest, Playwright (headless chromium)
- **rust** — cargo check, cargo clippy `-D warnings`, cargo test

Both run on `ubuntu-latest` with `Swatinem/rust-cache@v2` + `actions/setup-node@v4` caching.

### Release workflow (`.github/workflows/release.yml`)

Triggered by `workflow_dispatch` with `version_type` input:

1. `prepare-release` — bumps version in all 3 sync locations, generates release notes, tags.
2. `verify` — runs all frontend + rust gates on Ubuntu (prevents shipping a broken release).
3. `build-tauri` — matrix (macOS arm64, macOS x86_64, Ubuntu, Windows). `needs: [prepare-release, verify]`.

Only user-facing installers are published: `.dmg` (macOS), `.msi` / `-setup.exe` (Windows), `.deb` / `.rpm` / `.AppImage` (Linux). The Tauri updater `.app.tar.gz` / `.sig` artifacts are suppressed via `bundle.createUpdaterArtifacts: false` — MarkDoc has no updater plugin, so those would only confuse users into downloading a non-installable bundle (see issue #10).

### Release Process

```bash
# Bump versions
# Commit
git commit -am "chore: bump version to v0.1.6"
# Tag + push — GitHub Actions will verify, build, and release
git tag v0.1.6 && git push origin main --tags
```

## Build Output Locations

- macOS App: `src-tauri/target/release/bundle/macos/MarkDoc.app`
- macOS DMG: `src-tauri/target/release/bundle/dmg/MarkDoc_<version>_aarch64.dmg`
- Windows MSI: `src-tauri/target/release/bundle/msi/MarkDoc_<version>_x64_en-US.msi`
- Linux DEB: `src-tauri/target/release/bundle/deb/markdoc_<version>_amd64.deb`
- Linux AppImage: `src-tauri/target/release/bundle/appimage/markdoc_<version>_amd64.AppImage`

## Testing

### Agent / UI testing workflow

The app ships a **web-mode** harness for fast UI e2e without Tauri. `npm run dev:web` swaps in `src/platform/web.ts` — a full in-memory `MockBackend` that records invoke calls and emits events. The mock handles `open_file_in_window`, `list_open_file_windows`, `get_app_version`, `export_html_command`, `refresh_menus`, `read_clipboard_text` (seed via `backend.clipboardText`), `write_text_file`, `reveal_in_dir`, and the theme/zoom/sidebar event bus. Message dialogs are recorded in `backend.calls` as `message_dialog` entries.

Stable `data-testid` selectors are present across Welcome (`welcome-root`, `welcome-open-button`, `welcome-new-from-clipboard`, `welcome-recent-item`, …) and Viewer (`viewer-root`, `viewer-toolbar`, `viewer-zoom-in`, `viewer-theme-select`, `viewer-reveal-button`, `viewer-help-button`, …).

Drive menu events from Playwright via:

```ts
await page.evaluate(() => window.__MARKDOC_MOCK__?.emit('menu://file/open'));
```

Inspect recorded invoke calls via:

```ts
const calls = await page.evaluate(() => window.__MARKDOC_MOCK__?.backend.calls);
```

### Test coverage

- **Unit (Vitest)** — 107 tests across 10 files. `src/hooks` 99% lines, `src/utils` 96% lines.
- **E2E (Playwright)** — 22 tests across 10 specs (welcome, viewer-open, theme, zoom, sidebar, export, help, autoresize, new-from-clipboard, reveal).
- **Rust** — 10 tests in `window_registry` covering register/lookup/release/canonical-path collapsing.

### Pre-release smoke checklist

- [ ] Fresh launch shows Welcome with empty or persisted recents
- [ ] Welcome "Open File…" transitions the same window into viewer mode
- [ ] "New from Clipboard" (⌘N / welcome button) suggests a filename from the content, saves, and opens the file; empty clipboard shows an info dialog
- [ ] File > Reveal in Finder (and the viewer toolbar folder icon) selects the open file in the OS file manager; hidden/no-op for the user guide
- [ ] Opening a second file spawns a new `viewer-<N>` window
- [ ] Opening an already-open file focuses the existing window
- [ ] File > Open via Cmd+O works from both Welcome and Viewer
- [ ] Export HTML + Export PDF produce correct output
- [ ] Theme switch cycles all 5 themes and persists after reload
- [ ] Zoom in/out/reset via toolbar + Cmd± / Cmd0
- [ ] Cmd+\\ toggles the outline sidebar
- [ ] Auto-resize toggle reflects in window sizing
- [ ] Help icon / Help menu > User Guide shows bundled markdown
- [ ] Window menu lists all open viewers; click focuses
- [ ] Cmd+W closes the current window; macOS keeps the app running with `RunEvent::Reopen` re-opening welcome on dock click
- [ ] Finder "Open With MarkDoc" (macOS) + Explorer "Open With" (Windows) route to the live process and open in a window
- [ ] About dialog shows version + short git commit hash
- [ ] Windows: installer shows MarkDoc as "Viewer" in Default Apps + Open With dialog

## Known Issues & Gotchas

### Bundle size

The main JS bundle is ~630 kB (gzipped 204 kB), dominated by `markdown-it` and `prismjs` (~300 language grammars). If chunk-size warnings become actionable, pull Prism + markdown-it into their own chunks via `vite.config.ts` `build.rollupOptions.output.manualChunks`.

### Tailwind is not used

Class names like `h-full`, `mx-auto` in components are **vanilla CSS** defined in `src/App.css`, not Tailwind. The Tailwind toolchain was removed in the view-only refactor (no `@apply` or `@tailwind` directives remain).

### Rust Toolchain

Dev requires Rust stable:

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup default stable
```

### Major version bumps pending

These were intentionally deferred in the last dependency sweep — review separately before accepting:

- TypeScript 5.9 → 6.0
- Vite 7 → 8 (+ `@vitejs/plugin-react` 5 → 6)
- ESLint 9 → 10 (held by `eslint-plugin-jsx-a11y` peer range)
- `isomorphic-dompurify` 2 → 3

### Single-instance plugin

`tauri-plugin-single-instance` is enabled. When a second copy of MarkDoc is launched, it forwards its argv to the first instance, which routes each argument through `open_file_in_window`. Do not remove the plugin — doing so would let duplicate processes coexist and break routing.

## Configuration Files

- `tauri.conf.json` — product name, identifiers, window config, capabilities, bundle settings.
- `Cargo.toml` — lib name must be `markdoc_lib` (avoids Windows binary conflict).
- `vite.config.ts` — dev server + build config; single HTML entry.
- `vitest.config.ts` — jsdom env + `tests/setup.ts` import.
- `eslint.config.js` — flat config, TypeScript strict + React + jsx-a11y; existing code has `warn`-level noise that should be cleaned up opportunistically.
- `playwright.config.ts` — launches `npm run dev:web` on port 1420.
- `.prettierrc.json` / `.prettierignore` — 100-col, single quotes, trailing commas.

## Dependencies to Monitor

Keep these current:

- `tauri` + `tauri-plugin-*` (currently 2.10.x)
- `react`, `react-dom`, `@types/react(-dom)` (19.x)
- `vite`, `@vitejs/plugin-react` (7.x / 5.x)
- `markdown-it`, `prismjs`, `isomorphic-dompurify`
- Vitest + Testing Library + Playwright — keep aligned

Run `npm outdated` and `cd src-tauri && cargo update --dry-run` periodically.
