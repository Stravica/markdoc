import { invoke } from '../platform';
import type { RecentFileEntry } from '../types';

export const RECENT_FILES_KEY = 'markdoc-recent-files';
export const MAX_RECENT_FILES = 20;

/**
 * Sync the native Open Recent menu with the current recents. Fire-and-forget —
 * web mode, tests, or environments without the backend simply ignore failures.
 */
function syncNativeMenus(entries: RecentFileEntry[]): void {
  const payload = entries.map(({ path, title }) => ({ path, title }));
  void invoke('refresh_menus', { recents: payload }).catch(() => {
    // Backend may not be ready (startup race) or may not expose the command
    // in web mode — degrade silently.
  });
}

function isEntry(value: unknown): value is RecentFileEntry {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.path === 'string' &&
    typeof v.title === 'string' &&
    typeof v.openedAt === 'number' &&
    Number.isFinite(v.openedAt)
  );
}

function read(): RecentFileEntry[] {
  try {
    const raw = localStorage.getItem(RECENT_FILES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) return [];

    // Normalise: accept either full entries (new format) or bare path strings
    // (legacy format) to keep existing users' recents around.
    const entries: RecentFileEntry[] = [];
    for (const item of parsed) {
      if (typeof item === 'string') {
        entries.push({ path: item, title: basename(item), openedAt: 0 });
      } else if (isEntry(item)) {
        entries.push(item);
      }
    }
    return entries;
  } catch (error) {
    console.error('Failed to read recent files:', error);
    return [];
  }
}

function write(entries: RecentFileEntry[]): void {
  try {
    localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(entries));
  } catch (error) {
    console.error('Failed to persist recent files:', error);
  }
}

function basename(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

export function getRecentFiles(): RecentFileEntry[] {
  return read();
}

export function addRecentFile(path: string, title?: string): RecentFileEntry[] {
  const entries = read().filter((e) => e.path !== path);
  entries.unshift({
    path,
    title: title ?? basename(path),
    openedAt: Date.now(),
  });
  const capped = entries.slice(0, MAX_RECENT_FILES);
  write(capped);
  syncNativeMenus(capped);
  return capped;
}

export function removeRecentFile(path: string): RecentFileEntry[] {
  const entries = read().filter((e) => e.path !== path);
  write(entries);
  syncNativeMenus(entries);
  return entries;
}

export function clearRecentFiles(): void {
  write([]);
  syncNativeMenus([]);
}

/**
 * Push the current recents list to the native menu without mutating storage.
 * Used on startup so the OS-level "Open Recent" submenu is populated before
 * any add/remove/clear action fires.
 */
export function syncRecentFilesMenu(): void {
  syncNativeMenus(read());
}
