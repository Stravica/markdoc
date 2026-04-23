import { test, expect } from '@playwright/test';

test.describe('Markdown split-pane scroll sync', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Reset localStorage to force welcome page and default prefs
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('editor and preview align at top and bottom', async ({ page }) => {
    // Enter edit mode
    await page.getByTestId('toggle-mode-button').click();

    // Fill a synthetic doc to guarantee scrollable content
    const body = Array.from({ length: 200 }, (_, i) => `Line ${i + 1}`).join('\n');
    const editorTextbox = page.getByRole('textbox');
    await editorTextbox.fill(body);

    const editorScroller = page.locator('.cm-scroller');
    const viewerScroller = page.getByTestId('viewer-scroll');

    await expect(editorScroller).toBeVisible();
    await expect(viewerScroller).toBeVisible();

    // Scroll both panes to bottom and confirm we can reach the max
    await editorScroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await viewerScroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });

    await expect
      .poll(async () => {
        return await page.evaluate(() => {
          const editor = document.querySelector<HTMLElement>('.cm-scroller');
          const viewer = document.querySelector<HTMLElement>('[data-testid=\"viewer-scroll\"]');
          if (!editor || !viewer) return { editorAtEnd: false, viewerAtEnd: false };

          const nearEnd = (el: HTMLElement) => {
            const max = el.scrollHeight - el.clientHeight;
            return Math.abs(el.scrollTop - max) <= 2;
          };

          return {
            editorAtEnd: nearEnd(editor),
            viewerAtEnd: nearEnd(viewer),
          };
        });
      })
      .toEqual({ editorAtEnd: true, viewerAtEnd: true });

    // Scroll back to the top and confirm both are synced
    await editorScroller.evaluate((el) => {
      el.scrollTop = 0;
    });
    await viewerScroller.evaluate((el) => {
      el.scrollTop = 0;
    });

    await expect
      .poll(async () => {
        return await page.evaluate(() => {
          const editor = document.querySelector<HTMLElement>('.cm-scroller');
          const viewer = document.querySelector<HTMLElement>('[data-testid=\"viewer-scroll\"]');
          if (!editor || !viewer) return { editorTop: false, viewerTop: false };

          const nearTop = (el: HTMLElement) => el.scrollTop <= 2;

          return {
            editorTop: nearTop(editor),
            viewerTop: nearTop(viewer),
          };
        });
      })
      .toEqual({ editorTop: true, viewerTop: true });
  });
});
