// Welcome document content embedded as a constant
// This avoids file path and permission issues with bundled resources

export const WELCOME_CONTENT = `# Welcome to MarkDoc

A lightweight, elegant Markdown editor with live preview and powerful features.

## Getting Started

### Opening Files

- **New Document**: \`Cmd+N\` (Mac) / \`Ctrl+N\` (Windows)
- **Open File**: \`Cmd+O\` (Mac) / \`Ctrl+O\` (Windows)
- **Recent Files**: Click the list icon in the tab bar to access recently opened files

### Editing Documents

- **Toggle Edit/View Mode**: \`Cmd+E\` (Mac) / \`Ctrl+E\` (Windows)
- **Edit Mode**: Split-pane view with live preview
- **View Mode**: Full-screen preview, perfect for presentations

### Saving Files

- **Save**: \`Cmd+S\` (Mac) / \`Ctrl+S\` (Windows)
- **Save As**: \`Cmd+Shift+S\` (Mac) / \`Ctrl+Shift+S\` (Windows)
- Unsaved changes are indicated by a dot (•) next to the file name

### Exporting

- **Export as HTML**: \`Cmd+Shift+H\` (Mac) / \`Ctrl+Shift+H\` (Windows)
  - Self-contained HTML file with theme switcher
  - Perfect for sharing on the web
- **Export as PDF**: \`Cmd+Shift+P\` (Mac) / \`Ctrl+Shift+P\` (Windows)
  - Professional PDF output with your chosen theme

## Features

### 📝 Markdown Support

MarkDoc supports full CommonMark syntax including:

- Headers, lists, and blockquotes
- **Bold**, *italic*, and ~~strikethrough~~ text
- Inline \`code\` and fenced code blocks
- Tables and horizontal rules
- Links and images
- Automatic link detection

### 🎨 Themes

Choose from three beautiful themes:

- **Default**: Clean and professional
- **Cobalt**: Cool blue tones
- **Sage**: Natural green palette

All themes support both light and dark modes based on your system preferences.

### 💻 Code Highlighting

Syntax highlighting for popular languages:

- JavaScript, TypeScript, JSX, TSX
- Python, Rust, Go, Java
- CSS, HTML, JSON, YAML
- Bash, Markdown, and more

Each code block includes:
- Language indicator
- One-click copy button
- Professional syntax highlighting

### 🪟 Multiple Tabs & Windows

- **Multiple Tabs**: Work on several documents simultaneously
- **Drag & Drop**: Reorder tabs by dragging
- **Detach Windows**: Drag a tab down to open it in a separate window
- **Reattach**: Close detached windows to return them to the main window

### ⚙️ Editor Controls

- **Zoom In/Out**: Adjust text size for comfortable reading and editing
- **Auto-Resize**: Automatically adjust window height based on content
- **Synchronized Scrolling**: Editor and preview scroll together (toggle on/off)
- **Split-Pane Resize**: Drag the divider to adjust editor/preview width

### ⌨️ Keyboard Shortcuts

| Action | Mac | Windows |
|--------|-----|---------|
| New Document | \`Cmd+N\` | \`Ctrl+N\` |
| Open File | \`Cmd+O\` | \`Ctrl+O\` |
| Close Tab | \`Cmd+W\` | \`Ctrl+W\` |
| Save | \`Cmd+S\` | \`Ctrl+S\` |
| Save As | \`Cmd+Shift+S\` | \`Ctrl+Shift+S\` |
| Toggle Edit/View | \`Cmd+E\` | \`Ctrl+E\` |
| Export as HTML | \`Cmd+Shift+H\` | \`Ctrl+Shift+H\` |
| Export as PDF | \`Cmd+Shift+P\` | \`Ctrl+Shift+P\` |

### Standard Editing

All standard text editing shortcuts work as expected:

- **Undo/Redo**: \`Cmd+Z\` / \`Cmd+Shift+Z\` (Mac) or \`Ctrl+Z\` / \`Ctrl+Y\` (Windows)
- **Cut/Copy/Paste**: \`Cmd+X\` / \`Cmd+C\` / \`Cmd+V\` (Mac) or \`Ctrl+X\` / \`Ctrl+C\` / \`Ctrl+V\` (Windows)
- **Select All**: \`Cmd+A\` (Mac) / \`Ctrl+A\` (Windows)

## Tips & Tricks

### Quick Preview

Switch to view mode (\`Cmd+E\`) to see your document in full-screen preview mode, perfect for reading or presenting.

### Export for Web

HTML exports include a theme switcher, allowing readers to choose their preferred color scheme.

### Distraction-Free Writing

Close the preview pane by maximizing the editor split, or use view mode for distraction-free reading.

### Recent Files

Your 10 most recent files are always accessible via the recent files dropdown in the tab bar.

### Detached Windows

Drag a tab downward to create a separate window - perfect for working with multiple documents side-by-side on large displays.

---

**Need more help?** Click the help icon (❓) in the tab bar anytime to return to this guide.

**Built with** Tauri, React, and TypeScript by [Stravica](https://stravica.com) <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAADR0lEQVR42u1XXUgUURT+7szO/u/mavQjVJQZZVSWRYX2B2lCRUH4EAUlRW/lS+VDYEoERQ9FL9FzPVkPCWHUg4EvQn8kCJqWUJqF1pq6u+7fzHTPnZ2kInZ2XRHCC8MsM8M93/3Od75z1lZ8akTHLC4bZnnNAcgKAGOAxIy7rk/d6dL0GQYgS8BkTEcoqv8WnO5uB4PTzmYGgBno+7iGNUttqC5zYGWhDLeTIZEE+j4n8bwzju4BFUoGx5IsBYdBbTyh48ZpHx43BVBWrOD9kIqO7gSGf2io3uxA65UArp70YmJSF0zljAHGNwuFdNw560fFWgX7G0bR9TH5Sweaxk/Cv9nHWVkyX4YiG2zlBABtHOInosCHtzuwuz6InkEVhfky1JTiBAj+k1JAy+tilsWYHgDfPBrXsXOdHcEJDQMjGvK9DPHk3xF8bkOAxEhuNcD3JaHl+yT4eZCEagD7c1HgTIJbAkBUOhWG9i6D3tpKF0bGNAHKqtCmlQI6kYfn9EVvAvfbojh3yI1JnpJbjyIChJ+/o7uqZQdALth0sTHtV5wFu43h2ZsYPE4JdRzEwa0OfBrW0PtZ5cZksESM6Bk6IbPajk0jGovoKC9R0HjMi/XLbXg3mBRsPHkVEzohjWTCBst0HqBTktFQavZssOPCEQ9Ki2z48EVFw70Q2ngpEgirTLBsBhIpJb6JiAGkqsyOm2d8okquPwjjdksEPotekJWOzXKjk+ZxT3j6Oo6K80F09idRX+MRtjxu0Y6nVUiUa7oK/AxjYR11d8fF86O7nJb9wDIA0XL/8c4UH+mgjzeoRQHJckVYBmCTDVOSpHTlCgwFNWHVjOUAgKn6E3tdKFos836gi35Pz82LPOJbak5YtkBGc3uUd0SWu3ZMea7caEdtlQsHLo8KqqXUWKalxrDSFQoeXspDS0cMrS9jlv0gbRlSELLemh1ONB33cick1cfwliuehDfPw4QhbVmliJNfaw6LsYwZGcmND1AuKQ15PFh5iR3bVitYGDCyRyB6BpLcpuPo/5oUXmCKNqdGRLmmNhzmwyiNZqbA9JQwvS6J94PMm5Itk5onEMQCY1NWa/YI0kE2HTGjsZwCqfrcP6P/DMBPOiZjKseZ9KsAAAAASUVORK5CYII=" width="16" height="16" style="vertical-align: text-bottom; margin-left: 3px;">
`;
