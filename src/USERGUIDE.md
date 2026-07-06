# Welcome to MarkDoc

A lightweight, elegant Markdown viewer. One window per file — no tabs, no editing, just beautifully rendered Markdown.

## Getting Started

### Opening Files

- **Open File**: `Cmd+O` (Mac) / `Ctrl+O` (Windows) — or the "Open File…" button on the Welcome screen
- **New from Clipboard**: `Cmd+N` (Mac) / `Ctrl+N` (Windows) — save whatever text is on your clipboard as a new Markdown file and open it immediately. MarkDoc suggests a filename from the first heading (or first line) of the content
- **Recent Files**: File → Open Recent lists your last 20 files; the Welcome screen shows them as a click-to-open list
- **From your file manager**: double-click a `.md` / `.markdown` file, or right-click → "Open With" → MarkDoc

Each file opens in its own window. Opening a file that is already open simply focuses its existing window.

### Finding Your Files

- **Reveal in Finder** (Mac) / **Show in File Explorer** (Windows): File menu, or the folder icon in the viewer toolbar — jumps to the open file in your file manager with the file selected

### Exporting

- **Export as HTML**: `Cmd+Shift+H` (Mac) / `Ctrl+Shift+H` (Windows)
  - Self-contained HTML file with the theme CSS inlined
  - Perfect for sharing on the web
- **Export as PDF**: `Cmd+Shift+P` (Mac) / `Ctrl+Shift+P` (Windows)
  - Professional PDF output with your chosen theme

## Features

### 📝 Markdown Support

MarkDoc renders full CommonMark syntax including:

- Headers, lists, and blockquotes
- **Bold**, _italic_, and ~~strikethrough~~ text
- Inline `code` and fenced code blocks
- Tables and horizontal rules
- Links and images
- Automatic link detection — external links open in your browser

### 🎨 Themes

Choose from five beautiful themes via the View menu or the toolbar selector:

- **Default**: Clean and professional
- **Cobalt**: Cool blue tones
- **Sage**: Natural green palette
- **Amber**: Warm golden accents
- **Slate**: Refined grayscale

All themes support both light and dark modes based on your system preferences, and your choice persists across sessions.

### 💻 Code Highlighting

Syntax highlighting for popular languages:

- JavaScript, TypeScript, JSX, TSX
- Python, Rust, Go, Java
- CSS, HTML, JSON, YAML
- Bash, Markdown, and more

### 🪟 Multiple Windows

- Every file lives in its own native window
- The Window menu lists all open documents — click one to focus it
- Opening an already-open file focuses its window instead of duplicating it
- `Cmd/Ctrl+W` closes the current window; on macOS the app stays running and a dock click brings back the Welcome screen

### ⚙️ Viewer Controls

- **Zoom In/Out**: `Cmd/Ctrl + Plus/Minus` — adjust text size for comfortable reading
- **Reset Zoom**: `Cmd/Ctrl + 0` — return to 100%
- **Document Outline**: `Cmd/Ctrl + \` — toggle the collapsible sidebar of document headings; click a heading to jump to it
- **Auto-Resize**: automatically fit the window to the document

### ⌨️ Keyboard Shortcuts

| Action             | Mac           | Windows        |
| ------------------ | ------------- | -------------- |
| New from Clipboard | `Cmd+N`       | `Ctrl+N`       |
| Open File          | `Cmd+O`       | `Ctrl+O`       |
| Close Window       | `Cmd+W`       | `Ctrl+W`       |
| Toggle Sidebar     | `Cmd+\`       | `Ctrl+\`       |
| Zoom In            | `Cmd++`       | `Ctrl++`       |
| Zoom Out           | `Cmd+-`       | `Ctrl+-`       |
| Reset Zoom         | `Cmd+0`       | `Ctrl+0`       |
| Export as HTML     | `Cmd+Shift+H` | `Ctrl+Shift+H` |
| Export as PDF      | `Cmd+Shift+P` | `Ctrl+Shift+P` |

Copy (`Cmd/Ctrl+C`) and Select All (`Cmd/Ctrl+A`) work on the rendered document as expected.

## Tips & Tricks

### Save a Snippet Fast

Copied a chunk of Markdown from a chat, a wiki, or an AI assistant? Hit `Cmd/Ctrl+N` — MarkDoc suggests a filename from the content, saves it where you choose, and opens it in a window. Any plain text works; it doesn't have to be Markdown.

### Document Navigation

Enable the outline sidebar (`Cmd/Ctrl+\`) to see every heading in your document. Click any heading to jump directly to that section. The sidebar remembers your preferred state.

### Reading Side by Side

Open several files and arrange their windows however you like — the Window menu keeps track of them all.

---

**Need more help?** Click the help icon (❓) in the toolbar anytime to return to this guide.

**Built with** Tauri, React, and TypeScript by [Stravica](https://stravica.com)
