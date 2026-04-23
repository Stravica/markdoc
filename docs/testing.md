# Testing Guide (web mode)

Web-mode provides a fast loop for agents and Playwright to exercise the UI without running the Tauri shell. It swaps Tauri APIs for deterministic mocks, seeds two sample markdown files, and exposes stable `data-testid` hooks across the UI.

## Quickstart

- Install deps: `npm install`
- Start mock-backed dev server: `npm run dev:web` (uses `.env.web` to set `VITE_TARGET=web`)
- Open `http://localhost:5173` with Playwright/browser. The in-memory backend handles all `invoke`/dialog/fs calls; no Tauri runtime required.

## Mock backend behavior

- File dialogs: `open` returns `/virtual/sample-one.md`; `open` with `multiple` returns both sample files. `save` returns `/virtual/<defaultPath>` if provided.
- Filesystem: backed by an in-memory map seeded with `src/fixtures/sample-one.md` and `src/fixtures/sample-two.md`.
- Backend commands: document CRUD, tab reorder/close, detach/reattach, exports, and menu readiness are simulated; export emits progress/complete events.
- Windows: mocked `getCurrentWindow`, `onCloseRequested`, `innerSize`, and `setSize` to keep resize logic working.
- Test helpers: `window.__MARKDOC_MOCK__` exposes `{ emit, backend }` so you can fire menu events (e.g., `menu://file_open`) or inspect backend state during Playwright runs.

## Stable selectors (`data-testid`)

- `app-shell`, `tab-bar`, `tab-list`, `tab-item`, `tab-close-button`, `tab-scroll-left/right`, `open-tabs-button`, `open-tabs-dropdown`, `open-tabs-item`, `recent-files-button`, `recent-file-item`, `new-document-button`, `help-button`
- Toolbar: `per-tab-toolbar`, `save-button`, `save-as-button`, `export-select`, `zoom-out-button`, `zoom-reset-button`, `zoom-in-button`, `toggle-autosize`, `toggle-autoscroll`, `toggle-mode-button`, `toggle-sidebar-button`, `theme-select`
- Editor/Viewer: `editor-screen`, `editor-pane`, `preview-pane`, `viewer-screen`, `viewer-scroll`, `markdown-preview`, `document-sidebar`, `sidebar-item`
- Export overlay: `export-overlay`, `export-cancel-button`

## Example Playwright flow (pseudo)

```ts
import { test, expect } from '@playwright/test';

test('open, edit, switch theme', async ({ page }) => {
  await page.goto('http://localhost:5173');

  // Open seeded file via mock menu event
  await page.waitForSelector('[data-testid="tab-bar"]');
  await page.evaluate(() => {
    window.__MARKDOC_MOCK__?.emit('menu://file_open', undefined);
  });

  // Toggle edit mode, type, and verify preview
  await page.getByTestId('toggle-mode-button').click();
  await page.getByTestId('editor-pane').click();
  await page.keyboard.type('\nNew line');
  await page.getByTestId('markdown-preview').waitFor();

  // Switch theme and check tab state
  await page.getByTestId('theme-select').selectOption('cobalt');
  await expect(page.getByTestId('tab-item').first()).toBeVisible();
});
```

Note: The mock backend always confirms dialogs (`ask`), so destructive actions proceed without prompts during web-mode runs.
