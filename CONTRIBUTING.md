# Contributing to Markdown Viewer

Thank you for considering contributing to Markdown Viewer! This document outlines the process and guidelines for contributing.

## Code of Conduct

By participating in this project, you agree to maintain a respectful and inclusive environment for everyone.

## How to Contribute

### Reporting Bugs

If you find a bug, please create an issue with:
- A clear, descriptive title
- Steps to reproduce the issue
- Expected behavior vs actual behavior
- Screenshots if applicable
- Your OS version and app version
- Any error messages from the console

### Suggesting Features

Feature suggestions are welcome! Please:
- Check existing issues to avoid duplicates
- Clearly describe the feature and its use case
- Explain why this feature would be useful to most users

### Pull Requests

1. **Fork the repository** and create your branch from `main`
   ```bash
   git checkout -b feature/my-new-feature
   ```

2. **Set up your development environment**
   ```bash
   npm install
   npm run tauri dev
   ```

3. **Make your changes**
   - Write clear, commented code
   - Follow the existing code style
   - Keep commits atomic and well-described
   - Update documentation if needed

4. **Test your changes**
   - Test in both viewer and editor modes
   - Verify all menu items work
   - Test file operations (open, save, close)
   - Check both light and dark themes
   - Test on your target platform (macOS/Windows/Linux)

5. **Run the linter**
   ```bash
   npm run lint
   ```

6. **Build the app**
   ```bash
   npm run tauri build
   ```

7. **Submit your pull request**
   - Provide a clear description of the changes
   - Reference any related issues
   - Include screenshots for UI changes

## Development Guidelines

### Code Style

- **TypeScript**: Use TypeScript for all frontend code
- **React**: Use functional components with hooks
- **Naming**: Use descriptive variable and function names
- **Comments**: Add comments for complex logic
- **Formatting**: Code will be auto-formatted (consider running `npm run lint --fix`)

### Commit Messages

Use clear, descriptive commit messages:
```
feat: Add export to PDF functionality
fix: Resolve dark mode code block styling
docs: Update README with new keyboard shortcuts
refactor: Simplify file state management
```

Prefixes:
- `feat:` - New features
- `fix:` - Bug fixes
- `docs:` - Documentation changes
- `style:` - Code style/formatting (not UI)
- `refactor:` - Code refactoring
- `test:` - Adding/updating tests
- `chore:` - Maintenance tasks

### Project Structure

```
src/
├── components/     # React components
├── hooks/         # Custom React hooks
├── types/         # TypeScript type definitions
└── App.tsx        # Main application component

src-tauri/
└── src/
    └── lib.rs     # Rust backend with native menus
```

### Key Files

- `src/App.tsx` - Main app logic, file operations, menu event handlers
- `src/components/Viewer.tsx` - Markdown rendering component
- `src/components/Editor.tsx` - Split-pane editor with CodeMirror
- `src-tauri/src/lib.rs` - Native menu definitions and event emission
- `src-tauri/tauri.conf.json` - Tauri configuration
- `CLAUDE.md` - Development notes (update when making significant changes)

### Adding Dependencies

Before adding new dependencies:
1. Check if the functionality can be implemented without a new dependency
2. Verify the package is actively maintained
3. Check the package size (keep the bundle small)
4. Ensure it's compatible with Tauri
5. Update `package.json` with `npm install <package>`
6. Document the dependency in `CLAUDE.md` if significant

### Testing Checklist

Before submitting a PR, verify:
- [ ] App runs in dev mode: `npm run tauri dev`
- [ ] App builds successfully: `npm run tauri build`
- [ ] All menu items work correctly
- [ ] File operations work (NEW, OPEN, SAVE, SAVE AS, CLOSE)
- [ ] Edit mode toggle works (Cmd/Ctrl+E)
- [ ] Markdown renders correctly in viewer mode
- [ ] Split-pane editor shows live preview
- [ ] Dark/light theme detection works
- [ ] Recent files tracking works
- [ ] No console errors or warnings
- [ ] Linter passes: `npm run lint`

## Areas for Contribution

Looking for where to start? Here are some areas that need help:

### High Priority
- Export to HTML/PDF functionality
- Syntax highlighting for code blocks in rendered view
- Search within document
- Comprehensive test coverage

### Medium Priority
- Custom CSS themes
- Word count and reading time statistics
- Drag-and-drop file opening
- Multiple document tabs

### Low Priority
- Vim/Emacs keybindings
- Plugin system for extensions
- Custom keyboard shortcuts
- Table editor

## Questions?

If you have questions about contributing:
- Check existing [issues](../../issues) and [discussions](../../discussions)
- Open a new discussion for general questions
- Create an issue for specific bugs or features

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

Thank you for contributing to Markdown Viewer!
