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

test.describe('Reveal in file manager', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    // Open a file so we are in viewer mode.
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });

  test('toolbar button invokes reveal_in_dir with the open file path', async ({ page }) => {
    await page.getByTestId('viewer-reveal-button').click();

    const calls = await getCalls(page);
    const reveal = calls.find((c) => c.cmd === 'reveal_in_dir');
    expect(reveal?.args.path).toBe('/virtual/sample-one.md');
  });

  test('menu://file/reveal invokes reveal_in_dir with the open file path', async ({ page }) => {
    await page.evaluate(() => {
      (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__.emit('menu://file/reveal');
    });

    await expect
      .poll(async () => (await getCalls(page)).some((c) => c.cmd === 'reveal_in_dir'))
      .toBe(true);
    const calls = await getCalls(page);
    expect(calls.find((c) => c.cmd === 'reveal_in_dir')?.args.path).toBe('/virtual/sample-one.md');
  });

  test('the user guide (virtual document) offers no reveal affordance', async ({ page }) => {
    await page.getByTestId('viewer-help-button').click();
    await expect(page.getByTestId('viewer-reveal-button')).toHaveCount(0);

    // The menu event is also a no-op for virtual documents.
    await page.evaluate(() => {
      (window as unknown as { __MARKDOC_MOCK__: any }).__MARKDOC_MOCK__.emit('menu://file/reveal');
    });
    const calls = await getCalls(page);
    expect(calls.some((c) => c.cmd === 'reveal_in_dir')).toBe(false);
  });
});
