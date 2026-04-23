import { expect, test } from '@playwright/test';

test.describe('Viewer export', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });

  test('exporting to HTML invokes the backend with plausible args', async ({ page }) => {
    // Clear mock backend's call history so our assertion is precise.
    await page.evaluate(() => {
      (window as any).__MARKDOC_MOCK__.backend.calls = [];
    });

    await page.getByTestId('viewer-export-menu').selectOption('html');

    // Wait for the backend to record the export call (it happens after the
    // save-dialog resolves and theme CSS files are fetched).
    await expect
      .poll(async () => {
        return await page.evaluate(() => {
          const backend = (window as any).__MARKDOC_MOCK__.backend;
          return backend.calls.some((c: { cmd: string }) => c.cmd === 'export_html_command');
        });
      })
      .toBe(true);

    const call = await page.evaluate(() => {
      const backend = (window as any).__MARKDOC_MOCK__.backend;
      return backend.calls.find((c: { cmd: string }) => c.cmd === 'export_html_command');
    });

    expect(call).toBeTruthy();
    expect(call.args.theme).toBe('default');
    expect(typeof call.args.content).toBe('string');
    expect(call.args.content).toContain('Sample One');
    expect(call.args.title).toBe('sample-one');
    expect(typeof call.args.themeCss).toBe('object');
  });
});
