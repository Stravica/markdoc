import { expect, test } from '@playwright/test';

test.describe('Viewer open flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('welcome -> viewer transition renders the opened markdown', async ({ page }) => {
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
    const preview = page.getByTestId('markdown-preview');
    await expect(preview.getByRole('heading', { level: 1 })).toContainText('Sample One');
  });

  test('opening the same file twice does not create a second viewer in the backend', async ({
    page,
  }) => {
    // First open: picker returns sample-one.
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();

    // Ask the mock backend to open the same path again — the mock's routing
    // logic (mirroring the Rust registry) should return the existing window.
    const count = await page.evaluate(async () => {
      const mock = (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__;
      await mock.backend.invoke('open_file_in_window', { path: '/virtual/sample-one.md' });
      return (await mock.backend.invoke('list_open_file_windows')).length;
    });
    expect(count).toBe(1);
  });

  test('menu://file/open triggers the Open dialog and opens the file', async ({ page }) => {
    await expect(page.getByTestId('welcome-root')).toBeVisible();
    await page.evaluate(() => {
      const mock = (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__;
      mock.emit('menu://file/open');
    });
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });
});
