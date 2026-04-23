import { expect, test } from '@playwright/test';

test.describe('Viewer sidebar', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });

  test('toolbar button toggles the sidebar visible / hidden', async ({ page }) => {
    // Default prefs: sidebarOpen = false.
    await expect(page.getByTestId('document-sidebar')).toHaveCount(0);

    await page.getByTestId('viewer-sidebar-toggle').click();
    await expect(page.getByTestId('document-sidebar')).toBeVisible();

    await page.getByTestId('viewer-sidebar-toggle').click();
    await expect(page.getByTestId('document-sidebar')).toHaveCount(0);
  });

  test('Cmd/Ctrl+\\ toggles the sidebar', async ({ page }) => {
    await expect(page.getByTestId('document-sidebar')).toHaveCount(0);

    // Use Meta on macOS, Control elsewhere. Playwright maps `ControlOrMeta`.
    await page.keyboard.press('ControlOrMeta+\\');
    await expect(page.getByTestId('document-sidebar')).toBeVisible();

    await page.keyboard.press('ControlOrMeta+\\');
    await expect(page.getByTestId('document-sidebar')).toHaveCount(0);
  });
});
