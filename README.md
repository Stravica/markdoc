# Markdown Viewer

A lightweight, cross-platform desktop application for viewing and editing Markdown files with a clean, native-looking interface.

## Features

- **Dual Mode Interface**
  - Default viewer mode for distraction-free reading
  - Split-pane editor mode with live preview
  - Toggle between modes with `Cmd/Ctrl+E`

- **Native Experience**
  - True native menus (not web-based)
  - System fonts (San Francisco on macOS, Segoe UI on Windows)
  - Automatic dark/light theme based on OS preference
  - Tiny bundle size (3.6 MB DMG vs 80-120 MB for Electron apps)

- **Full Markdown Support**
  - CommonMark compliant rendering
  - GitHub Flavored Markdown features
  - Syntax highlighting in editor
  - Tables, code blocks, blockquotes, and more

- **File Management**
  - Open and save Markdown files
  - Recent files tracking (last 10 files)
  - Auto-save support
  - Unsaved changes warnings

## Screenshots

### Viewer Mode
Clean, centered layout for reading rendered Markdown.

### Editor Mode
Split-pane with live preview for editing and writing.

## Installation

### macOS

Download the latest `.dmg` from the [Releases](../../releases) page, open it, and drag Markdown Viewer to your Applications folder.

### Windows

Download the latest `.msi` installer from the [Releases](../../releases) page and run it.

### Linux

Download the `.AppImage` from the [Releases](../../releases) page, make it executable, and run:

```bash
chmod +x Markdown_Viewer_*.AppImage
./Markdown_Viewer_*.AppImage
```

## Usage

### Keyboard Shortcuts

- `Cmd/Ctrl+N` - New document
- `Cmd/Ctrl+O` - Open file
- `Cmd/Ctrl+W` - Close file
- `Cmd/Ctrl+S` - Save
- `Cmd/Ctrl+Shift+S` - Save As
- `Cmd/Ctrl+E` - Toggle Edit Mode

### Menu Options

**File Menu**
- NEW - Create a new document
- OPEN - Open an existing Markdown file
- CLOSE - Close the current document
- SAVE - Save changes
- SAVE AS - Save with a new filename
- RECENT FILES - Quick access to recently opened files

**Edit Menu**
- Standard editing commands (Undo, Redo, Cut, Copy, Paste, Select All)
- EDIT MODE - Toggle between viewer and editor modes

## Building from Source

### Prerequisites

- [Node.js](https://nodejs.org/) 18+ and npm
- [Rust](https://rustup.rs/) stable toolchain

### Setup

```bash
# Clone the repository
git clone https://github.com/yourusername/markdown-viewer.git
cd markdown-viewer

# Install dependencies
npm install

# Run in development mode
npm run tauri dev

# Build for production
npm run tauri build
```

### Build Output

After building, you'll find the installers in:
- **macOS**: `src-tauri/target/release/bundle/dmg/`
- **Windows**: `src-tauri/target/release/bundle/msi/`
- **Linux**: `src-tauri/target/release/bundle/appimage/`

## Technology Stack

- **[Tauri](https://tauri.app/)** - Rust-based desktop framework
- **[React](https://react.dev/)** - UI library
- **[TypeScript](https://www.typescriptlang.org/)** - Type-safe JavaScript
- **[Vite](https://vite.dev/)** - Build tool
- **[markdown-it](https://github.com/markdown-it/markdown-it)** - Markdown parser
- **[CodeMirror 6](https://codemirror.net/)** - Code editor

## Why Tauri?

Tauri was chosen over Electron for several key advantages:

- **Smaller Bundle Size**: 3.6 MB vs 80-120 MB
- **Better Performance**: Uses OS native WebView instead of bundling Chromium
- **Native Menus**: True OS-native menu bars, not HTML/CSS approximations
- **Lower Memory Usage**: Significantly less RAM consumption
- **Security**: Rust backend with minimal attack surface

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) for details on our code of conduct and the process for submitting pull requests.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Roadmap

Planned features for future releases:

- [ ] Export to HTML/PDF
- [ ] Custom CSS themes
- [ ] Syntax highlighting for code blocks
- [ ] Search within document
- [ ] Word count and reading time statistics
- [ ] Multiple document tabs
- [ ] Drag-and-drop file opening
- [ ] Vim/Emacs keybindings option

## Acknowledgments

- Built with [Tauri](https://tauri.app/)
- Markdown rendering by [markdown-it](https://github.com/markdown-it/markdown-it)
- Editor powered by [CodeMirror](https://codemirror.net/)

## Support

If you encounter any issues or have questions:
- Open an [issue](../../issues)
- Check existing [discussions](../../discussions)

---

Made with care for the Markdown community.
