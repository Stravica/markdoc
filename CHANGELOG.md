# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Export to HTML/PDF
- Syntax highlighting for code blocks
- Search within document
- Word count and reading time statistics
- Custom CSS themes
- Multiple document tabs
- Drag-and-drop file opening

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

## Future Roadmap

### v0.2.0 (Planned)

- Export functionality (HTML, PDF)
- Enhanced syntax highlighting for code blocks
- Search within document
- Performance optimizations

### v0.3.0 (Planned)

- Custom themes and styling
- Word count and statistics
- Multiple document tabs
- Improved recent files menu

### v1.0.0 (Planned)

- All core features complete and stable
- Comprehensive test coverage
- Full documentation
- Windows and Linux builds verified

---

For more details on each release, see the [Releases](../../releases) page.
