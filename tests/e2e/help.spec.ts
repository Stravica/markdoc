import { expect, test } from '@playwright/test';

const USERGUIDE_HEADING = /Welcome to MarkDoc/;

test.describe('User Guide', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('opens from the Welcome window and renders the guide', async ({ page }) => {
    await page.getByTestId('welcome-help-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
    await expect(
      page.getByTestId('markdown-preview').getByRole('heading', { level: 1 }),
    ).toHaveText(USERGUIDE_HEADING);
  });

  test('replaces current viewer content when opened from the toolbar', async ({ page }) => {
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
    await expect(
      page.getByTestId('markdown-preview').getByRole('heading', { level: 1 }),
    ).toContainText('Sample One');

    await page.getByTestId('viewer-help-button').click();
    await expect(
      page.getByTestId('markdown-preview').getByRole('heading', { level: 1 }),
    ).toHaveText(USERGUIDE_HEADING);
  });
});
