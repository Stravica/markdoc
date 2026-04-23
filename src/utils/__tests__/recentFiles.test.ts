import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock the platform module so we can spy on `invoke`.
vi.mock('../../platform', () => {
  return {
    invoke: vi.fn().mockResolvedValue(undefined),
  };
});

import { invoke } from '../../platform';
import {
  MAX_RECENT_FILES,
  RECENT_FILES_KEY,
  addRecentFile,
  clearRecentFiles,
  getRecentFiles,
  removeRecentFile,
  syncRecentFilesMenu,
} from '../recentFiles';

const invokeMock = invoke as unknown as ReturnType<typeof vi.fn>;

function readStored(): unknown {
  const raw = localStorage.getItem(RECENT_FILES_KEY);
  return raw ? JSON.parse(raw) : null;
}

describe('recentFiles', () => {
  beforeEach(() => {
    localStorage.clear();
    invokeMock.mockClear();
    invokeMock.mockResolvedValue(undefined);
  });

  describe('getRecentFiles', () => {
    it('returns empty list when storage is empty', () => {
      expect(getRecentFiles()).toEqual([]);
    });

    it('returns stored entries', () => {
      const entries = [{ path: '/a.md', title: 'a.md', openedAt: 100 }];
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(entries));
      expect(getRecentFiles()).toEqual(entries);
    });

    it('accepts legacy bare-string entries and upgrades them in memory', () => {
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(['/tmp/foo.md', '/tmp/bar.markdown']));
      const entries = getRecentFiles();
      expect(entries).toEqual([
        { path: '/tmp/foo.md', title: 'foo.md', openedAt: 0 },
        { path: '/tmp/bar.markdown', title: 'bar.markdown', openedAt: 0 },
      ]);
    });

    it('returns [] when stored JSON is corrupt', () => {
      localStorage.setItem(RECENT_FILES_KEY, '{{not json');
      expect(getRecentFiles()).toEqual([]);
    });

    it('returns [] when stored JSON is not an array', () => {
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify({ foo: 'bar' }));
      expect(getRecentFiles()).toEqual([]);
    });
  });

  describe('addRecentFile', () => {
    it('adds an entry at the front of the list', () => {
      const result = addRecentFile('/tmp/new.md');
      expect(result).toHaveLength(1);
      expect(result[0].path).toBe('/tmp/new.md');
      expect(result[0].title).toBe('new.md');
      expect(typeof result[0].openedAt).toBe('number');
      expect(result[0].openedAt).toBeGreaterThan(0);
    });

    it('uses the supplied title when provided', () => {
      const result = addRecentFile('/tmp/foo.md', 'Custom');
      expect(result[0].title).toBe('Custom');
    });

    it('dedupes by path, moving an existing entry to the front', () => {
      addRecentFile('/tmp/a.md');
      addRecentFile('/tmp/b.md');
      addRecentFile('/tmp/c.md');
      const next = addRecentFile('/tmp/a.md');
      expect(next.map((e) => e.path)).toEqual(['/tmp/a.md', '/tmp/c.md', '/tmp/b.md']);
    });

    it('updates openedAt when a path is re-added', async () => {
      const first = addRecentFile('/tmp/x.md');
      const firstTime = first[0].openedAt;
      // Wait at least a millisecond so timestamps differ.
      await new Promise((resolve) => setTimeout(resolve, 2));
      const second = addRecentFile('/tmp/x.md');
      expect(second[0].openedAt).toBeGreaterThanOrEqual(firstTime);
    });

    it('caps the list at MAX_RECENT_FILES entries', () => {
      for (let i = 0; i < MAX_RECENT_FILES + 5; i++) {
        addRecentFile(`/tmp/file-${i}.md`);
      }
      const final = getRecentFiles();
      expect(final).toHaveLength(MAX_RECENT_FILES);
      // Most recent entry should be first.
      expect(final[0].path).toBe(`/tmp/file-${MAX_RECENT_FILES + 4}.md`);
    });

    it('persists to localStorage', () => {
      addRecentFile('/tmp/persist.md', 'Persist');
      const stored = readStored() as { path: string }[];
      expect(stored).toHaveLength(1);
      expect(stored[0].path).toBe('/tmp/persist.md');
    });

    it('calls invoke("refresh_menus") with the updated recents payload', () => {
      addRecentFile('/tmp/foo.md', 'Foo');
      expect(invokeMock).toHaveBeenCalledWith('refresh_menus', {
        recents: [{ path: '/tmp/foo.md', title: 'Foo' }],
      });
    });
  });

  describe('removeRecentFile', () => {
    it('removes the matching entry and leaves the rest untouched', () => {
      addRecentFile('/tmp/a.md');
      addRecentFile('/tmp/b.md');
      invokeMock.mockClear();

      const next = removeRecentFile('/tmp/a.md');
      expect(next.map((e) => e.path)).toEqual(['/tmp/b.md']);
      expect(getRecentFiles().map((e) => e.path)).toEqual(['/tmp/b.md']);
    });

    it('is a no-op for an unknown path but still syncs the menu', () => {
      addRecentFile('/tmp/a.md');
      invokeMock.mockClear();
      const next = removeRecentFile('/tmp/unknown.md');
      expect(next.map((e) => e.path)).toEqual(['/tmp/a.md']);
      expect(invokeMock).toHaveBeenCalledWith('refresh_menus', {
        recents: [{ path: '/tmp/a.md', title: 'a.md' }],
      });
    });

    it('fires invoke refresh_menus with the remaining entries', () => {
      addRecentFile('/tmp/a.md');
      addRecentFile('/tmp/b.md');
      invokeMock.mockClear();
      removeRecentFile('/tmp/a.md');
      expect(invokeMock).toHaveBeenCalledWith('refresh_menus', {
        recents: [{ path: '/tmp/b.md', title: 'b.md' }],
      });
    });
  });

  describe('clearRecentFiles', () => {
    it('empties storage and fires invoke refresh_menus with []', () => {
      addRecentFile('/tmp/a.md');
      addRecentFile('/tmp/b.md');
      invokeMock.mockClear();

      clearRecentFiles();
      expect(getRecentFiles()).toEqual([]);
      expect(invokeMock).toHaveBeenCalledWith('refresh_menus', { recents: [] });
    });
  });

  describe('syncRecentFilesMenu', () => {
    it('invokes refresh_menus with the currently stored entries (no mutation)', () => {
      addRecentFile('/tmp/a.md', 'A');
      addRecentFile('/tmp/b.md', 'B');
      const before = getRecentFiles();
      invokeMock.mockClear();

      syncRecentFilesMenu();

      expect(invokeMock).toHaveBeenCalledTimes(1);
      expect(invokeMock).toHaveBeenCalledWith('refresh_menus', {
        recents: [
          { path: '/tmp/b.md', title: 'B' },
          { path: '/tmp/a.md', title: 'A' },
        ],
      });
      expect(getRecentFiles()).toEqual(before);
    });
  });

  it('swallows invoke rejections silently', async () => {
    invokeMock.mockRejectedValueOnce(new Error('backend down'));
    // Should not throw.
    expect(() => addRecentFile('/tmp/ok.md')).not.toThrow();
    // Let the microtask queue drain so the `.catch` runs without warnings.
    await Promise.resolve();
  });
});
