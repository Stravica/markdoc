import { expect, test } from '@playwright/test';

const THEMES = ['default', 'cobalt', 'sage', 'amber', 'slate'] as const;

test.describe('Viewer theme', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });

  test('cycles through all five themes via the toolbar select', async ({ page }) => {
    const select = page.getByTestId('viewer-theme-select');
    const screen = page.getByTestId('viewer-screen');

    for (const theme of THEMES) {
      await select.selectOption(theme);
      await expect(select).toHaveValue(theme);
      await expect(screen).toHaveClass(new RegExp(`(^|\\s)theme-${theme}(\\s|$)`));
    }
  });

  test('persists the theme across a reload', async ({ page }) => {
    await page.getByTestId('viewer-theme-select').selectOption('amber');
    await expect(page.getByTestId('viewer-screen')).toHaveClass(/theme-amber/);

    // Reload the page — the Welcome window is re-shown (no ?path= yet), so
    // reopen the file and confirm the persisted theme survived.
    await page.reload();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
    await expect(page.getByTestId('viewer-theme-select')).toHaveValue('amber');
    await expect(page.getByTestId('viewer-screen')).toHaveClass(/theme-amber/);
  });
});
