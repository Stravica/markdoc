// ===== Theme =====

export type ThemeName = 'default' | 'cobalt' | 'sage' | 'amber' | 'slate';

// ===== Global preferences =====

export interface WindowSize {
  width: number;
  height: number;
}

export interface Preferences {
  theme: ThemeName;
  zoom: number;
  sidebarOpen: boolean;
  sidebarWidth: number;
  autosize: boolean;
}

// ===== Recent files =====

export interface RecentFileEntry {
  path: string;
  title: string;
  openedAt: number;
}

// ===== Window labels =====

// Opaque window-label type. `main` is the always-present launch window;
// additional windows use `viewer-<N>`.
export type WindowLabel = string;

export interface OpenFileWindow {
  label: WindowLabel;
  path: string;
  title: string;
}
