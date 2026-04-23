import { useCallback, useState } from 'react';
import type { Preferences, ThemeName } from '../types';

const STORAGE_KEY = 'markdoc-preferences';

const DEFAULT_PREFS: Preferences = {
  theme: 'default',
  zoom: 1,
  sidebarOpen: false,
  sidebarWidth: 240,
  autosize: false,
};

const VALID_THEMES: readonly ThemeName[] = ['default', 'cobalt', 'sage', 'amber', 'slate'];

function isValidTheme(value: unknown): value is ThemeName {
  return typeof value === 'string' && (VALID_THEMES as readonly string[]).includes(value);
}

function loadPreferences(): Preferences {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(stored) as Partial<Preferences>;
    return {
      theme: isValidTheme(parsed.theme) ? parsed.theme : DEFAULT_PREFS.theme,
      zoom:
        typeof parsed.zoom === 'number' && Number.isFinite(parsed.zoom)
          ? parsed.zoom
          : DEFAULT_PREFS.zoom,
      sidebarOpen:
        typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : DEFAULT_PREFS.sidebarOpen,
      sidebarWidth:
        typeof parsed.sidebarWidth === 'number' && Number.isFinite(parsed.sidebarWidth)
          ? parsed.sidebarWidth
          : DEFAULT_PREFS.sidebarWidth,
      autosize: typeof parsed.autosize === 'boolean' ? parsed.autosize : DEFAULT_PREFS.autosize,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePreferences(prefs: Preferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch (error) {
    console.error('Failed to persist markdoc preferences:', error);
  }
}

/**
 * Hook that exposes the global MarkDoc preferences (theme, zoom, sidebar, autosize).
 *
 * The preferences are read from localStorage at mount. Setting a value updates
 * localStorage synchronously; per design, changes do NOT propagate live to other
 * open windows — each window reads the starting values when it opens.
 */
export function usePreferences() {
  const [prefs, setPrefs] = useState<Preferences>(() => loadPreferences());

  const setPref = useCallback(<K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      savePreferences(next);
      return next;
    });
  }, []);

  return { prefs, setPref };
}

// Exported for tests / direct consumers that want a one-shot read.
export { DEFAULT_PREFS, STORAGE_KEY as PREFERENCES_STORAGE_KEY, loadPreferences };
