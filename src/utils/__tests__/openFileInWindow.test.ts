import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../platform', () => {
  return {
    invoke: vi.fn(),
  };
});

import { invoke } from '../../platform';
import { openFileInWindow } from '../openFileInWindow';
import { RECENT_FILES_KEY, getRecentFiles } from '../recentFiles';

const invokeMock = invoke as unknown as ReturnType<typeof vi.fn>;

describe('openFileInWindow', () => {
  beforeEach(() => {
    localStorage.clear();
    invokeMock.mockReset();
  });

  // Default mock: first call (open_file_in_window) returns `label`, any other
  // command (e.g. refresh_menus) resolves to undefined.
  function setupOpenMock(label: string) {
    invokeMock.mockResolvedValueOnce(label).mockResolvedValue(undefined);
  }

  it('calls invoke("open_file_in_window", { path }) with the supplied path', async () => {
    setupOpenMock('main');
    await openFileInWindow('/tmp/foo.md');
    expect(invokeMock).toHaveBeenCalledWith('open_file_in_window', { path: '/tmp/foo.md' });
  });

  it('returns the label from the backend', async () => {
    setupOpenMock('viewer-3');
    await expect(openFileInWindow('/tmp/other.md')).resolves.toBe('viewer-3');
  });

  it('adds the path to recents on success', async () => {
    setupOpenMock('main');
    await openFileInWindow('/tmp/new.md');
    const recents = getRecentFiles();
    expect(recents.map((e) => e.path)).toContain('/tmp/new.md');
  });

  it('propagates backend errors and does NOT add to recents', async () => {
    invokeMock.mockRejectedValueOnce(new Error('route failed')).mockResolvedValue(undefined);
    await expect(openFileInWindow('/tmp/bad.md')).rejects.toThrow('route failed');
    expect(localStorage.getItem(RECENT_FILES_KEY)).toBeNull();
  });
});
