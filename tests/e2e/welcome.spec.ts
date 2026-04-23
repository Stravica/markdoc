import { expect, test } from '@playwright/test';

test.describe('Welcome window', () => {
  test.beforeEach(async ({ page }) => {
    // Visit once to get an origin, then clear storage and reload.
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('empty state is shown when recents are empty', async ({ page }) => {
    await expect(page.getByTestId('welcome-root')).toBeVisible();
    await expect(page.getByTestId('welcome-empty-state')).toBeVisible();
    await expect(page.getByTestId('welcome-recent-item')).toHaveCount(0);
  });

  test('Open File button transitions to the viewer', async ({ page }) => {
    await expect(page.getByTestId('welcome-open-button')).toBeVisible();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
    // sample-one.md renders its heading
    await expect(
      page.getByTestId('markdown-preview').getByRole('heading', { level: 1 }),
    ).toContainText('Sample One');
  });

  test('Clear all empties the recents list and restores the empty state', async ({ page }) => {
    // Seed a recent directly via localStorage so we don't have to round-trip
    // through window routing (opening and coming back is not trivial in web mode).
    await page.evaluate(() => {
      const entry = {
        path: '/virtual/sample-one.md',
        title: 'sample-one.md',
        openedAt: Date.now(),
      };
      localStorage.setItem('markdoc-recent-files', JSON.stringify([entry]));
    });
    await page.reload();

    await expect(page.getByTestId('welcome-recent-item')).toHaveCount(1);
    await page.getByTestId('welcome-clear-recents').click();
    await expect(page.getByTestId('welcome-empty-state')).toBeVisible();
    await expect(page.getByTestId('welcome-recent-item')).toHaveCount(0);
  });
});
