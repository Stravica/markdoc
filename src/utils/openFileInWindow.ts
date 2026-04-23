import { invoke } from '../platform';
import type { WindowLabel } from '../types';
import { addRecentFile } from './recentFiles';

export interface OpenFileInWindowOptions {
  /**
   * Whether the caller has just opened the file from the Welcome screen
   * (i.e. the current `main` window is empty and should claim this file).
   *
   * The Rust backend makes the final routing decision — this hint simply
   * matches the frontend's intent so callers can log / react correctly.
   */
  fromWelcome?: boolean;
}

/**
 * Centralised file-open routing helper.
 *
 * Delegates the routing decision to the Rust command `open_file_in_window`
 * (see Phase 3). The command returns the window label that now owns the file,
 * which may be:
 *   - An existing window if the file is already open (focus it).
 *   - `main` if the welcome window was empty and adopted the file.
 *   - A freshly allocated `viewer-<N>` for an additional file.
 *
 * Updates the recent files list on success.
 */
export async function openFileInWindow(
  path: string,
  _opts: OpenFileInWindowOptions = {},
): Promise<WindowLabel> {
  const label = await invoke<WindowLabel>('open_file_in_window', { path });
  addRecentFile(path);
  return label;
}
