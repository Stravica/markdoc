# MarkDoc

A lightweight, cross-platform desktop application for viewing and editing Markdown files with a clean, native-looking interface. By Stravica.

## Features

- **Multi-Tab Interface**
  - Multiple document tabs with easy switching
  - Tab overflow controls with scroll buttons
  - Open tabs dropdown for quick navigation
  - Detached window support for multi-monitor workflows
  - Automatic session restoration (reopens last open documents)

- **Dual Mode Interface**
  - Default viewer mode for distraction-free reading
  - Split-pane editor mode with live preview
  - Toggle between modes with `Cmd/Ctrl+E`
  - Synchronized scrolling between editor and preview

- **Native Experience**
  - True native menus (not web-based)
  - System fonts (San Francisco on macOS, Segoe UI on Windows)
  - Automatic dark/light theme based on OS preference
  - Tiny bundle size (3.6 MB DMG vs 80-120 MB for Electron apps)
  - OS-compliant menu structure for each platform

- **Markdown Themes**
  - Multiple built-in themes (Default, Sage, Cobalt, Amber, Slate)
  - Theme selector per document
  - Custom CSS styling for rendered markdown
  - Zoom controls for better readability

- **Full Markdown Support**
  - CommonMark compliant rendering
  - GitHub Flavored Markdown features
  - Syntax highlighting in editor
  - Tables, code blocks, blockquotes, and more
  - Collapsible document outline sidebar

- **File Management**
  - Open and save Markdown files
  - Recent files tracking (last 10 files)
  - Auto-save support
  - Native unsaved changes dialogs
  - Centralized file opening (prevents duplicates)
  - OS file associations ("Open With" support)

- **Export Options**
  - Export to PDF with custom styling
  - Print support with optimized layout
  - Copy formatted HTML to clipboard

- **Document Analysis**
  - Word count and character count
  - Reading time estimation
  - Document outline navigation

## Screenshots

### Viewer Mode

Clean, centered layout for reading rendered Markdown.

### Editor Mode

Split-pane with live preview for editing and writing.

## Installation

### Direct Downloads (v0.1.4)

#### macOS

- **[Download .app Bundle](https://github.com/Stravica/markdoc/releases/download/v0.1.4/MarkDoc_x86_64.app.zip)** (Intel/Apple Silicon Universal)
- **[Download DMG Installer](https://github.com/Stravica/markdoc/releases/download/v0.1.4/MarkDoc_0.1.4_x64_darwin.dmg)** (Intel x86_64)

#### Windows

- **[Download Installer](https://github.com/Stravica/markdoc/releases/download/v0.1.4/MarkDoc_0.1.4_x64_en-US_windows.msi)** (64-bit MSI)

#### Linux

- **[Download .deb Package](https://github.com/Stravica/markdoc/releases/download/v0.1.4/MarkDoc_0.1.4_amd64_linux.deb)** (Debian/Ubuntu)
- Also available: AppImage from the [Releases](../../releases) page

### Installation Instructions

#### macOS

**Option 1 - App Bundle (Recommended for quick access):**

1. Download the `.app.zip` file
2. Extract the zip file
3. Drag `MarkDoc.app` to your Applications folder
4. Right-click and select "Open" the first time (to bypass Gatekeeper)

**Option 2 - DMG Installer:**

1. Download the `.dmg` file
2. Open the DMG
3. Drag MarkDoc to your Applications folder

#### Windows

1. Download the `.msi` installer
2. Run the installer
3. Follow the installation wizard

#### Linux

**For Debian/Ubuntu (using .deb):**

```bash
sudo dpkg -i MarkDoc_0.1.4_amd64_linux.deb
```

**For other distributions (using AppImage):**

```bash
chmod +x MarkDoc_*.AppImage
./MarkDoc_*.AppImage
```

## Usage

### Keyboard Shortcuts

- `Cmd/Ctrl+N` - New document
- `Cmd/Ctrl+O` - Open file
- `Cmd/Ctrl+T` - New tab
- `Cmd/Ctrl+W` - Close tab
- `Cmd/Ctrl+S` - Save
- `Cmd/Ctrl+Shift+S` - Save As
- `Cmd/Ctrl+E` - Toggle Edit Mode
- `Cmd/Ctrl+P` - Print/Export to PDF
- `Cmd/Ctrl+Plus` - Zoom in
- `Cmd/Ctrl+Minus` - Zoom out
- `Cmd/Ctrl+0` - Reset zoom
- `Cmd/Ctrl+Shift+T` - Toggle open tabs dropdown
- `Cmd/Ctrl+1-9` - Switch to tab 1-9
- `Cmd/Ctrl+Tab` - Next tab
- `Cmd/Ctrl+Shift+Tab` - Previous tab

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
git clone https://github.com/Stravica/markdoc.git
cd markdoc

# Install dependencies
npm install

# Run in development mode
npm run tauri dev

# Build for production
npm run tauri build
```

### End-to-End Tests (Playwright)

```bash
# Install dev dependencies (adds Playwright) and its browsers once
npm install
npx playwright install --with-deps

# Run the suite (starts dev:web on port 1420 unless already running)
npm run test:e2e        # headless
npm run test:e2e:headed # headed/debug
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

### Recently Completed (v0.1.4)

- [x] Export to PDF
- [x] Multiple document tabs
- [x] Custom CSS themes (5 built-in themes)
- [x] Word count and reading time statistics
- [x] Document outline sidebar
- [x] Session restoration
- [x] Synchronized scrolling in edit mode
- [x] Zoom controls

### Planned Features

- [ ] Export to HTML
- [ ] Syntax highlighting for code blocks in preview
- [ ] Search within document
- [ ] Drag-and-drop file opening
- [ ] Vim/Emacs keybindings option
- [ ] Custom user themes
- [ ] Table editor
- [ ] Markdown extensions (mermaid diagrams, math equations)

## Acknowledgments

- Built with [Tauri](https://tauri.app/)
- Markdown rendering by [markdown-it](https://github.com/markdown-it/markdown-it)
- Editor powered by [CodeMirror](https://codemirror.net/)

## Support

If you encounter any issues or have questions:

- Open an [issue](../../issues)
- Check existing [discussions](../../discussions)

---

Made by [Stravica](https://github.com/Stravica) for the Markdown community.
