# Contributing to MarkDoc

Thank you for considering contributing to MarkDoc! This document outlines the process and guidelines for contributing.

## Code of Conduct

By participating in this project, you agree to maintain a respectful and inclusive environment for everyone.

## How to Contribute

### Reporting Bugs

If you find a bug, please create an issue with:

- A clear, descriptive title
- Steps to reproduce the issue
- Expected behavior vs actual behavior
- Screenshots if applicable
- Your OS version and app version (the Welcome screen shows the full build hash)
- Any error messages from the console

### Suggesting Features

Feature suggestions are welcome. MarkDoc is intentionally a **view-only** markdown reader with a one-window-per-file model, so please keep that scope in mind. Suggestions that would reintroduce in-app editing, tabs, or multi-document windows are out of scope.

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

   # Desktop dev with hot reload (requires Rust toolchain)
   npm run tauri:dev

   # Or — fast UI loop without Tauri, using the mock backend
   npm run dev:web
   ```

3. **Make your changes**
   - Write clear, commented code
   - Follow the existing code style
   - Keep commits atomic and well-described
   - Update documentation (`README.md`, `CLAUDE.md`, `docs/`) when behavior changes

4. **Run the quality gates locally**

   ```bash
   npm run typecheck       # tsc --noEmit
   npm run lint            # eslint .
   npm run format:check    # prettier --check .
   npm run test:unit       # Vitest
   npm run test:e2e        # Playwright (auto-starts dev:web)
   npm run test:all        # typecheck + lint + unit + e2e
   ```

   Rust-side checks live under `src-tauri/`:

   ```bash
   cd src-tauri
   cargo check --locked
   cargo clippy --locked -- -D warnings
   cargo test --locked
   ```

5. **Build the app** (optional, but recommended for PRs touching native code)

   ```bash
   npm run tauri:build
   ```

6. **Submit your pull request**
   - Provide a clear description of the changes
   - Reference any related issues
   - Include screenshots for UI changes

CI (`.github/workflows/ci.yml`) re-runs typecheck, lint, `format:check`, Vitest, Playwright (headless chromium), `cargo check --locked`, `cargo clippy --locked -- -D warnings`, and `cargo test --locked` on every PR. Keeping those green locally will save review round-trips.

## Development Guidelines

### Code Style

- **TypeScript**: all frontend code is TS. `npm run typecheck` must pass with no errors.
- **React**: functional components with hooks. The top level is split into per-window entry points (`src/windows/WelcomeWindow.tsx`, `src/windows/ViewerWindow.tsx`) wired up by `WindowRouter.tsx`.
- **Naming**: descriptive variable and function names; match existing patterns in sibling files.
- **Formatting**: prettier owns formatting for `.ts`, `.tsx`, `.css`, `.md`, `.json`. Run `npm run format` before pushing; CI runs `format:check`.
- **Linting**: `npm run lint` (eslint with `typescript-eslint`, `react`, `react-hooks`, `jsx-a11y`, and `prettier` configs).

### Commit Messages

Use clear, descriptive commit messages:

```
feat: Add export to PDF functionality
fix: Resolve dark mode code block styling
docs: Update README with new keyboard shortcuts
refactor: Simplify window registry key lookup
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
├── windows/          # Per-window React entry points
│   ├── WelcomeWindow.tsx
│   ├── ViewerWindow.tsx
│   └── WindowRouter.tsx   # Picks the right window based on the Tauri label
├── components/       # Shared UI (Viewer, DocumentSidebar, Footer, ExportOverlay, …)
├── hooks/            # useZoom, useTheme, useMarkdownTheme, useSidebarState, …
│   └── __tests__/    # Colocated Vitest specs
├── utils/            # openFileInWindow, recentFiles, pdfExport, fileUtils, …
│   └── __tests__/
├── platform/         # Platform bridge: tauri.ts (native) + web.ts (mock)
├── fixtures/         # sample-one.md, sample-two.md (seeded by the web mock)
└── types/            # Shared TypeScript types

src-tauri/
└── src/
    ├── lib.rs              # Native menus, event emission, Tauri commands
    ├── window_registry.rs  # PathBuf ↔ WindowLabel registry, cargo-tested
    └── export.rs           # HTML + PDF export helpers
```

### Architecture notes

MarkDoc is view-only and one-window-per-file. When adding features, keep the following in mind:

- **All file opens go through `open_file_in_window(path)`** (Rust command in `src-tauri/src/lib.rs`, frontend wrapper in `src/utils/openFileInWindow.ts`). This covers the File menu, recents, OS "Open With…", and second-instance forwarding via `tauri-plugin-single-instance`. Do not bypass it — path canonicalisation and duplicate-window detection live inside the registry.
- **`src-tauri/src/window_registry.rs`** keeps the bidirectional `PathBuf ↔ WindowLabel` mapping and allocates monotonic `viewer-<N>` labels. Any new command that creates or destroys file windows must update the registry.
- **Menu events use the `menu://<area>/<action>` namespace.** Native menu items emit events; React windows subscribe via `listen('menu://…')`. When adding a menu item, update the Rust menu definition in `lib.rs`, the mock in `src/platform/web.ts` if e2e needs it, and the listener in the target window component.
- **The platform bridge (`src/platform/index.ts`)** selects `tauri.ts` or `web.ts` based on `VITE_TARGET`. New `invoke` commands must be added to both the Rust command list and the `MockBackend` in `web.ts`; otherwise the web-mode harness and Playwright runs will break.

### Key Files

- `src/windows/WelcomeWindow.tsx` - Welcome screen with recent files
- `src/windows/ViewerWindow.tsx` - Viewer chrome + toolbar + outline
- `src/components/Viewer.tsx` - Markdown rendering (markdown-it + Prism + DOMPurify)
- `src/utils/openFileInWindow.ts` - Frontend entry point that wraps the Rust command
- `src-tauri/src/lib.rs` - Native menus, Tauri commands, RunEvent handling
- `src-tauri/src/window_registry.rs` - Path-keyed window registry (with cargo tests)
- `src-tauri/tauri.conf.json` - Tauri configuration and file associations
- `CLAUDE.md` - Architecture notes (update when making significant changes)

### Adding Dependencies

Before adding new dependencies:

1. Check if the functionality can be implemented without a new dependency
2. Verify the package is actively maintained
3. Check the package size (keep the bundle small)
4. Ensure it's compatible with Tauri and React 19
5. Update `package.json` with `npm install <package>`
6. Document the dependency in `CLAUDE.md` if significant

### Testing Guidance

- **Unit tests** — [Vitest](https://vitest.dev/) with jsdom + `@testing-library/react`. Colocate specs in `__tests__/` next to the module under test (see `src/hooks/__tests__/` and `src/utils/__tests__/` for the pattern). `npm run test:unit` runs them all; `npm run test:coverage` produces a v8 coverage report.
- **Coverage targets** — `src/hooks` and `src/utils` should stay above 70% line coverage; current coverage is 96%+. New hooks/utils should ship with specs.
- **E2E tests** — [Playwright](https://playwright.dev/) driven by the web-mode harness. `npm run test:e2e` boots `npm run dev:web` under the hood. Use stable `data-testid` selectors; avoid text-based selectors where the string may change. See `docs/testing.md` for the full list.
- **Rust tests** — `cd src-tauri && cargo test --locked`. The window registry ships with integration tests; any new shared Rust logic should be covered similarly.

### Pre-PR Checklist

Before submitting a PR, verify:

- [ ] App runs in dev mode: `npm run tauri:dev`
- [ ] Mock-backed UI runs: `npm run dev:web` and the app renders at `http://localhost:5173`
- [ ] `npm run test:all` passes (typecheck + lint + Vitest + Playwright)
- [ ] `cargo check --locked`, `cargo clippy --locked -- -D warnings`, and `cargo test --locked` pass inside `src-tauri/`
- [ ] `npm run format:check` is clean
- [ ] All menu items emit/handle the right `menu://…` events
- [ ] Opening the same file twice focuses the existing window (duplicate detection)
- [ ] Light/dark themes both render correctly
- [ ] Recent files update and persist across relaunches
- [ ] No console errors or warnings

## Areas for Contribution

Looking for where to start? Here are some areas that need help:

### High Priority

- Search within document
- Drag-and-drop file opening
- Richer syntax highlighting (languages beyond the current Prism bundle)
- Additional Playwright coverage around export flows

### Medium Priority

- User-defined custom themes
- Mermaid diagrams / math equations in rendered markdown
- Print support beyond PDF export
- Accessibility polish (focus trapping, screen-reader verification)

### Low Priority

- Additional keyboard shortcut customisation
- Further documentation / tutorials

## Questions?

If you have questions about contributing:

- Check existing [issues](../../issues) and [discussions](../../discussions)
- Open a new discussion for general questions
- Create an issue for specific bugs or features

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

---

Thank you for contributing to MarkDoc!
