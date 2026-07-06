import { expect, test } from '@playwright/test';

interface MockCall {
  cmd: string;
  args: Record<string, unknown>;
}

function getCalls(page: import('@playwright/test').Page): Promise<MockCall[]> {
  return page.evaluate(
    () => (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__.backend.calls,
  );
}

test.describe('New from Clipboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('welcome button saves clipboard content and transitions into the viewer', async ({
    page,
  }) => {
    await page.evaluate(() => {
      const mock = (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__;
      mock.backend.clipboardText = '# Hello Clipboard\n\nSome pasted text.';
    });

    await page.getByTestId('welcome-new-from-clipboard').click();

    await expect(page.getByTestId('viewer-root')).toBeVisible();
    const preview = page.getByTestId('markdown-preview');
    await expect(preview.getByRole('heading', { level: 1 })).toContainText('Hello Clipboard');

    // The file was written where the (mock) save dialog pointed, using the
    // filename suggested from the first heading.
    const calls = await getCalls(page);
    const write = calls.find((c) => c.cmd === 'write_text_file');
    expect(write?.args.path).toBe('/virtual/Hello Clipboard.md');
    expect(write?.args.contents).toContain('# Hello Clipboard');
  });

  test('menu://file/new-from-clipboard drives the same flow', async ({ page }) => {
    await page.evaluate(() => {
      const mock = (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__;
      mock.backend.clipboardText = '# Menu Driven\n\nvia native menu';
      mock.emit('menu://file/new-from-clipboard');
    });

    await expect(page.getByTestId('viewer-root')).toBeVisible();
    await expect(
      page.getByTestId('markdown-preview').getByRole('heading', { level: 1 }),
    ).toContainText('Menu Driven');
  });

  test('empty clipboard shows a notice and stays on the welcome screen', async ({ page }) => {
    await page.getByTestId('welcome-new-from-clipboard').click();

    await expect(page.getByTestId('welcome-root')).toBeVisible();
    const calls = await getCalls(page);
    expect(calls.some((c) => c.cmd === 'message_dialog')).toBe(true);
    expect(calls.some((c) => c.cmd === 'write_text_file')).toBe(false);
  });
});
