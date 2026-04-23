import { expect, test } from '@playwright/test';

test.describe('Viewer autosize toggle', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });

  test('toggling autosize flips the active class on the toolbar button', async ({ page }) => {
    const button = page.getByTestId('viewer-autosize-toggle');

    // Off by default (prefs.autosize = false).
    await expect(button).not.toHaveClass(/toolbar-button-active/);

    await button.click();
    await expect(button).toHaveClass(/toolbar-button-active/);

    await button.click();
    await expect(button).not.toHaveClass(/toolbar-button-active/);
  });
});
