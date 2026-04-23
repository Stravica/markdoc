import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../platform', () => ({
  openUrl: vi.fn().mockResolvedValue(undefined),
}));

import { openUrl } from '../../platform';
import { classifyLink, handleLink, interceptLinksInContainer } from '../linkHandler';

const openUrlMock = openUrl as unknown as ReturnType<typeof vi.fn>;

describe('classifyLink', () => {
  it('marks empty / whitespace hrefs as invalid', () => {
    expect(classifyLink('').type).toBe('invalid');
    expect(classifyLink('   ').type).toBe('invalid');
  });

  it('classifies http/https as external', () => {
    const info = classifyLink('https://example.com/path');
    expect(info.type).toBe('external');
    expect(info.protocol).toBe('https:');

    const http = classifyLink('http://foo.test/');
    expect(http.type).toBe('external');
    expect(http.protocol).toBe('http:');
  });

  it('classifies javascript: / data: / vbscript: / file: / about: as dangerous', () => {
    for (const scheme of [
      'javascript:alert(1)',
      'data:text/html,bad',
      'vbscript:msgbox',
      'file:///etc/passwd',
      'about:blank',
    ]) {
      const info = classifyLink(scheme);
      expect(info.type).toBe('dangerous');
    }
  });

  it('detects a dangerous scheme even when URL parsing fails', () => {
    // `javascript:` URLs often fail URL parsing in jsdom; the fallback branch
    // should still flag them as dangerous.
    const info = classifyLink('JavaScript:void(0)');
    expect(info.type).toBe('dangerous');
  });

  it('classifies custom / unknown protocols as dangerous', () => {
    const info = classifyLink('chrome://extensions');
    expect(info.type).toBe('dangerous');
  });

  it('classifies hash-only links as hash', () => {
    expect(classifyLink('#section').type).toBe('hash');
    expect(classifyLink('#').type).toBe('hash');
  });

  it('classifies relative links as relative', () => {
    expect(classifyLink('./foo.md').type).toBe('relative');
    expect(classifyLink('../bar.markdown').type).toBe('relative');
    expect(classifyLink('some/thing.txt').type).toBe('relative');
  });

  it('trims whitespace before classifying', () => {
    const info = classifyLink('   https://example.com  ');
    expect(info.type).toBe('external');
    expect(info.href).toBe('https://example.com');
  });
});

describe('handleLink', () => {
  beforeEach(() => {
    openUrlMock.mockClear();
    openUrlMock.mockResolvedValue(undefined);
    // Silence alert noise in the jsdom environment.
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  it('opens external links via the platform openUrl', async () => {
    const handled = await handleLink('https://example.com/hello');
    expect(handled).toBe(true);
    expect(openUrlMock).toHaveBeenCalledWith('https://example.com/hello');
  });

  it('blocks dangerous links (no openUrl call, alert fired)', async () => {
    const handled = await handleLink('javascript:alert(1)');
    expect(handled).toBe(false);
    expect(openUrlMock).not.toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalled();
  });

  it('returns false for hash links (lets the browser handle them)', async () => {
    const handled = await handleLink('#anchor');
    expect(handled).toBe(false);
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it('blocks invalid links', async () => {
    const handled = await handleLink('');
    expect(handled).toBe(false);
    expect(openUrlMock).not.toHaveBeenCalled();
    expect(window.alert).toHaveBeenCalled();
  });

  it('alerts + returns true for markdown relative links (placeholder behaviour)', async () => {
    const handled = await handleLink('./sibling.md');
    expect(handled).toBe(true);
    expect(window.alert).toHaveBeenCalled();
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it('returns false for non-markdown relative links', async () => {
    const handled = await handleLink('./image.png');
    expect(handled).toBe(false);
    expect(openUrlMock).not.toHaveBeenCalled();
  });

  it('reports failure when openUrl rejects', async () => {
    openUrlMock.mockRejectedValueOnce(new Error('kaboom'));
    const handled = await handleLink('https://example.com');
    expect(handled).toBe(false);
    expect(window.alert).toHaveBeenCalled();
  });
});

describe('interceptLinksInContainer', () => {
  beforeEach(() => {
    openUrlMock.mockClear();
    openUrlMock.mockResolvedValue(undefined);
    vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  it('routes anchor clicks through handleLink', async () => {
    const container = document.createElement('div');
    container.innerHTML = '<a href="https://example.com/foo"><span>click me</span></a>';
    document.body.appendChild(container);

    const cleanup = interceptLinksInContainer(container);
    const inner = container.querySelector('span') as HTMLElement;
    inner.click();

    // Await the microtask queue since handleLink is async.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openUrlMock).toHaveBeenCalledWith('https://example.com/foo');

    cleanup();
    document.body.removeChild(container);
  });

  it('cleanup unsubscribes the click handler', async () => {
    const container = document.createElement('div');
    container.innerHTML = '<a href="https://example.com/bar">x</a>';
    document.body.appendChild(container);

    const cleanup = interceptLinksInContainer(container);
    cleanup();

    const anchor = container.querySelector('a') as HTMLElement;
    anchor.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openUrlMock).not.toHaveBeenCalled();

    document.body.removeChild(container);
  });

  it('ignores clicks that are not on an anchor', () => {
    const container = document.createElement('div');
    container.innerHTML = '<p>no link here</p>';
    document.body.appendChild(container);

    const cleanup = interceptLinksInContainer(container);
    (container.querySelector('p') as HTMLElement).click();

    expect(openUrlMock).not.toHaveBeenCalled();
    cleanup();
    document.body.removeChild(container);
  });
});
