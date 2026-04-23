# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] - 2026-04-23

### Changed

- **View-only refactor.** The editor, split-pane, synchronized scrolling, tabs, save / save-as, unsaved-changes dialogs, detached windows, and session restoration have all been removed. MarkDoc is now a dedicated markdown viewer.
- **One window per file.** The app now runs on a multi-window model: a single `main` window renders the Welcome screen, and additional files open as their own `viewer-<N>` windows. All file-open entry points (File menu, recents, OS "Open With…", `tauri-plugin-single-instance`) route through the Rust command `open_file_in_window`, which canonicalises the path and focuses the existing window if the file is already open.
- **Welcome screen.** New recents-driven landing page (up to 20 entries) with Open / Help actions and the current version + build hash.
- **File associations.** `.md` / `.markdown` now advertise MarkDoc with `role: "Viewer"` across macOS, Windows (WiX fragment), and Linux (`.desktop`).
- **Menus.** Trimmed to View-only: File (Open, Open Recent, Close Window, Export ▸ HTML / PDF), Edit (Copy, Select All), View (Zoom, Theme, Toggle Sidebar, Toggle Auto-resize), Window (dynamic list of open file windows), Help.

### Removed

- Editor (CodeMirror), split-pane, synchronized scrolling, edit-mode toggle.
- Multi-tab UI: TabBar, tab scroll controls, open-tabs dropdown, detached windows, per-tab toolbar.
- Save / Save As, unsaved-changes dialogs, `prevent_close` plumbing.
- Rust commands: `update_document_content`, `mark_document_saved`, `detach_document`, and associated types (`Document`, `DocumentId`, `TabInfo`).
- Tailwind toolchain (migrated fully to vanilla CSS during the earlier refactor; residual dependencies now removed).
- Session restoration of open tabs.

### Added

- Export to HTML (standalone, theme CSS inlined).
- Export to PDF via `headless_chrome` with progress overlay + cancel.
- Rust window registry (`src-tauri/src/window_registry.rs`) with bidirectional `PathBuf ↔ WindowLabel` mapping, monotonic viewer labels, and canonicalised-path collision handling. Unit-tested with `cargo test`.
- Test harness:
  - **Vitest** unit tests (`src/**/__tests__/`), currently 96%+ line coverage on `src/hooks` and `src/utils`.
  - **Playwright** e2e via the new `web-mode` harness (`npm run dev:web`) — the Tauri platform bridge is swapped for an in-memory `MockBackend`, with fixtures under `src/fixtures/` and stable `data-testid` selectors on Welcome and Viewer.
  - `cargo test` for the Rust window registry.
- CI workflow `.github/workflows/ci.yml`: typecheck, lint, format:check, Vitest, Playwright (headless chromium) + cargo check / clippy `-D warnings` / cargo test.
- New npm scripts: `typecheck`, `format`, `format:check`, `test:unit`, `test:unit:watch`, `test:coverage`, `test:e2e`, `test:e2e:headed`, `test:all`, `dev:web`.

### Dependency cleanup

- Removed CodeMirror 6 packages.
- Removed Tailwind / PostCSS toolchain.
- Bumped to Tauri 2.10, React 19, TypeScript 5.9.
- Added Vitest + Testing Library, Playwright, and prettier.

## [0.1.0] - 2024-10-17

### Added

- Initial release of MarkDoc
- Dual mode interface (viewer and editor modes)
- Native menu integration with keyboard shortcuts
- File operations (NEW, OPEN, CLOSE, SAVE, SAVE AS)
- Recent files tracking (last 10 files)
- CommonMark compliant markdown rendering
- Split-pane editor with live preview
- CodeMirror 6 integration with syntax highlighting
- Automatic dark/light theme detection
- System font integration for native look
- Cross-platform support (macOS, Windows, Linux)
- Minimal bundle size (3.6 MB DMG for macOS)

### Features in Detail

#### Viewer Mode

- Clean, centered layout for reading
- Renders all CommonMark elements
- Supports tables, code blocks, blockquotes
- Clickable links
- Responsive to OS theme changes

#### Editor Mode

- Split-pane layout with live preview
- Full markdown syntax highlighting
- Line numbers and active line highlighting
- Search and replace functionality
- Undo/redo history
- Auto-completion
- Line wrapping

#### Menus

- FILE menu: NEW, OPEN, CLOSE, SAVE, SAVE AS, RECENT FILES
- EDIT menu: Standard actions + EDIT MODE toggle
- All menu items have keyboard shortcuts

#### Technical

- Built with Tauri v2.4 for minimal size and native performance
- React 18 + TypeScript frontend
- Vite 7 build system
- markdown-it for CommonMark rendering
- CodeMirror 6 for code editing
- Vanilla CSS for styling (no framework overhead)

### Known Issues

- Recent Files menu shows placeholder (tracking works, menu needs implementation)
- Bundle identifier ends with `.app` (harmless warning on macOS)
- Main JavaScript bundle is ~1MB (consider code-splitting in future)

---

## Version History

- **0.1.0** - Initial release (2024-10-17)

---

For more details on each release, see the [Releases](../../releases) page.
