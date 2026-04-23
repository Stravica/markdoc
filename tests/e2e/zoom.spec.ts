import { expect, test } from '@playwright/test';

test.describe('Viewer zoom', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.getByTestId('welcome-open-button').click();
    await expect(page.getByTestId('viewer-root')).toBeVisible();
  });

  test('clicking zoom-in three times reaches 130% and clamps at max', async ({ page }) => {
    const display = page.getByTestId('viewer-zoom-display');
    await expect(display).toHaveText('100%');

    const zoomIn = page.getByTestId('viewer-zoom-in');
    for (let i = 0; i < 3; i++) {
      await zoomIn.click();
    }
    await expect(display).toHaveText('130%');

    // Click until the button disables at the ceiling. Stop as soon as disabled
    // so we don't race Playwright's stability checks.
    for (let i = 0; i < 25; i++) {
      if (await zoomIn.isDisabled()) break;
      await zoomIn.click();
    }
    await expect(display).toHaveText('300%');
    await expect(zoomIn).toBeDisabled();
  });

  test('menu-driven zoom in / out / reset updates the display', async ({ page }) => {
    const display = page.getByTestId('viewer-zoom-display');
    await expect(display).toHaveText('100%');

    await page.evaluate(() => (window as any).__MARKDOC_MOCK__.emit('menu://view/zoom-in'));
    await expect(display).toHaveText('110%');

    await page.evaluate(() => (window as any).__MARKDOC_MOCK__.emit('menu://view/zoom-out'));
    await expect(display).toHaveText('100%');

    await page.evaluate(() => (window as any).__MARKDOC_MOCK__.emit('menu://view/zoom-in'));
    await page.evaluate(() => (window as any).__MARKDOC_MOCK__.emit('menu://view/zoom-in'));
    await expect(display).toHaveText('120%');

    await page.evaluate(() => (window as any).__MARKDOC_MOCK__.emit('menu://view/zoom-reset'));
    await expect(display).toHaveText('100%');
  });
});
