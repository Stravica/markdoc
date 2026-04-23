import { useCallback, useEffect, useState } from 'react';
import { listen, type UnlistenFn } from '../platform';
import { WelcomeWindow } from './WelcomeWindow';
import { ViewerWindow } from './ViewerWindow';
import { openFileInWindow } from '../utils/openFileInWindow';
import { clearRecentFiles, syncRecentFilesMenu } from '../utils/recentFiles';
import { USERGUIDE_CONTENT } from '../constants/userguide';

interface ActiveFile {
  path: string;
  /** Optional inline content (used for the bundled user guide). */
  content?: string;
  /** Window title override. */
  title?: string;
}

/**
 * Decides whether to render the Welcome UI or the Viewer UI based on:
 *   1. URL param `?path=<encoded>` (set when Tauri spawns a viewer-<N> window).
 *   2. Runtime opens that transition the `main` window from Welcome to Viewer.
 */
export function WindowRouter() {
  const [activeFile, setActiveFile] = useState<ActiveFile | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('path');
    if (!raw) return null;
    try {
      return { path: decodeURIComponent(raw) };
    } catch {
      return { path: raw };
    }
  });

  // Handler used by WelcomeWindow to open a file.
  // Delegates routing to Rust via `openFileInWindow`. If Rust returns the
  // current window's label (i.e. `main`), we transition this window into
  // viewer mode in-place. Otherwise a separate viewer-<N> window will have
  // been spawned by the backend.
  const handleOpenFile = useCallback(async (path: string) => {
    try {
      const label = await openFileInWindow(path, { fromWelcome: true });
      // When routing says this window should host the file, transition inline.
      if (label === 'main') {
        setActiveFile({ path });
      }
    } catch (error) {
      console.error('Failed to open file from welcome:', error);
    }
  }, []);

  // User guide: render the bundled markdown content in-place without hitting
  // the filesystem. Treat it like any other opened file. When triggered from
  // viewer mode, the current file view is replaced.
  const handleOpenUserGuide = useCallback(() => {
    setActiveFile({
      path: 'markdoc://user-guide',
      content: USERGUIDE_CONTENT,
      title: 'User Guide - MarkDoc',
    });
  }, []);

  // Listen for Rust-driven viewer transitions (main window going from welcome
  // to viewer when the backend routes a file here via `open_file_in_window`).
  useEffect(() => {
    let disposed = false;
    const unlisteners: UnlistenFn[] = [];

    const setup = async () => {
      const registrations: Promise<UnlistenFn>[] = [
        listen<{ path: string; title?: string; content?: string }>(
          'viewer://open-path',
          ({ payload }) => {
            if (!payload?.path) return;
            setActiveFile({
              path: payload.path,
              title: payload.title,
              content: payload.content,
            });
          },
        ),
        listen('menu://help/user-guide', () => {
          handleOpenUserGuide();
        }),
        listen('menu://file/clear-recent', () => {
          clearRecentFiles();
        }),
      ];

      const resolved = await Promise.all(registrations);
      if (disposed) {
        resolved.forEach((fn) => fn());
        return;
      }
      unlisteners.push(...resolved);
    };

    void setup();
    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [handleOpenUserGuide]);

  // On first mount, push the current recents list to the native menu so the
  // OS-level "Open Recent" submenu is populated from the persisted store.
  useEffect(() => {
    syncRecentFilesMenu();
  }, []);

  if (activeFile) {
    return (
      <ViewerWindow
        initialPath={activeFile.path}
        initialContent={activeFile.content}
        initialTitle={activeFile.title}
        onOpenUserGuide={handleOpenUserGuide}
      />
    );
  }

  return <WelcomeWindow onOpenFile={handleOpenFile} onOpenUserGuide={handleOpenUserGuide} />;
}
