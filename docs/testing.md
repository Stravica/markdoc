# Testing Guide (web mode)

Web-mode provides a fast loop for agents and Playwright to exercise the UI without running the Tauri shell. It swaps Tauri APIs for deterministic mocks, seeds two sample markdown files, and exposes stable `data-testid` hooks across the UI.

## The three layers of testing

1. **Vitest** (`npm run test:unit`) — pure TypeScript / React unit tests, colocated in `src/**/__tests__/`. Fast; no browser or Tauri needed.
2. **Playwright + web-mode harness** (`npm run test:e2e`) — full UI e2e against the in-memory `MockBackend` at `http://localhost:5173`. No native Tauri shell involved.
3. **Tauri / native** — for real OS-level behaviour (native menus, real dialogs, file associations, second-instance handling) use `tauri-driver` / WebDriver against a built binary. The web-mode harness deliberately cannot cover those.

## Quickstart

- Install deps: `npm install`
- Unit tests: `npm run test:unit` (watch mode: `npm run test:unit:watch`, coverage: `npm run test:coverage`)
- Start mock-backed dev server: `npm run dev:web` (uses `--mode web`, sets `VITE_TARGET=web`)
- Playwright: `npm run test:e2e` (auto-starts `dev:web`) or `npm run test:e2e:headed` for debugging

Open `http://localhost:5173` in any browser for manual exploration; the in-memory backend handles all `invoke` / dialog / fs calls, so no Tauri runtime is required.

## Mock backend behaviour

Everything lives in `src/platform/web.ts`. The bridge is selected by `src/platform/index.ts` based on `VITE_TARGET`.

- **Filesystem**: backed by an in-memory map seeded with `src/fixtures/sample-one.md` and `src/fixtures/sample-two.md` mounted under `/virtual/`.
- **File dialogs**: `open` returns `/virtual/sample-one.md` by default; `open` with `multiple` returns both sample files.
- **`open_file_in_window`**: mimics the Rust window registry. If the path is already open, emits `window://focus` with the existing label. Otherwise claims `main` first, then allocates `viewer-1`, `viewer-2`, … (monotonic).
- **Exports**: `export_html_command` returns inline HTML immediately. `export_pdf_command` simulates progress by emitting `export://progress` events and completes with `export://complete`; `cancel_export` emits `export://cancelled`.
- **Menus**: `is_menu_ready` resolves `true` immediately. `menu://ready` fires as soon as a listener registers. `refresh_menus` is a no-op (recorded in `backend.calls` for assertions).
- **Version**: `get_app_version` returns a stable mock (`0.1.5 (mock)`).
- **Call recorder**: every `invoke` is appended to `backend.calls` (`{ cmd, args }`) so tests can assert the frontend dispatched the right commands.

## Test helpers — `window.__MARKDOC_MOCK__`

The mock exposes a minimal hook for Playwright / manual driving:

```ts
window.__MARKDOC_MOCK__ = {
  emit: (event: string, payload?: unknown) => void, // fire events as if from Rust
  backend: MockBackend,                              // inspect backend state + calls
};
```

Use `emit` to fire menu events (`menu://file/open`, `menu://view/zoom-in`, etc.) without needing native menus. Use `backend.calls` / `backend.state` to assert side effects.

## Stable selectors (`data-testid`)

Welcome window (`src/windows/WelcomeWindow.tsx`):

- `welcome-root`
- `welcome-version`
- `welcome-open-button`
- `welcome-help-button`
- `welcome-recents`
- `welcome-clear-recents`
- `welcome-empty-state`
- `welcome-recent-item`
- `welcome-recent-remove`

Viewer window (`src/windows/ViewerWindow.tsx`):

- `viewer-root`
- `viewer-toolbar`
- `viewer-export-menu`
- `viewer-zoom-out`, `viewer-zoom-reset`, `viewer-zoom-display`, `viewer-zoom-in`
- `viewer-autosize-toggle`
- `viewer-sidebar-toggle`
- `viewer-theme-select`
- `viewer-help-button`
- `viewer-content`

Shared components:

- `viewer-screen`, `viewer-scroll`, `markdown-preview` (`src/components/Viewer.tsx`)
- `document-sidebar`, `sidebar-item` (`src/components/DocumentSidebar.tsx`)
- `viewer-footer` (`src/components/Footer.tsx`)
- `export-overlay`, `export-cancel-button` (`src/components/ExportOverlay.tsx`)

## Example Playwright flow

```ts
import { test, expect } from '@playwright/test';

test('open a file from Welcome and switch theme', async ({ page }) => {
  await page.goto('http://localhost:5173');

  // Welcome screen renders first.
  await page.getByTestId('welcome-root').waitFor();

  // Fire the File → Open menu event through the mock event bus.
  await page.evaluate(() => {
    window.__MARKDOC_MOCK__?.emit('menu://file/open');
  });

  // Viewer window takes over the `main` window label.
  await page.getByTestId('viewer-root').waitFor();
  await expect(page.getByTestId('markdown-preview')).toBeVisible();

  // Switch theme via the native-style toolbar dropdown.
  await page.getByTestId('viewer-theme-select').selectOption('cobalt');

  // Assert the frontend forwarded the call to the (mocked) backend.
  const calls = await page.evaluate(() => window.__MARKDOC_MOCK__?.backend.calls ?? []);
  expect(calls.some((c) => c.cmd === 'open_file_in_window')).toBe(true);
});
```

## Notes + gotchas

- The mock always confirms dialogs (`ask`), so any confirmation-style prompts in web mode proceed without user interaction.
- `main` is the Welcome window at launch. The first file opens reuses `main`; subsequent files spawn `viewer-<N>`. Reset state between tests with `backend.reset()` if you're orchestrating multi-test scenarios in a single page.
- Native menus do not exist in web mode. If a feature depends on real menu state (disabled items, dynamic Window menu), cover it with a native Tauri test instead.
