import { useCallback, useEffect, useState } from 'react';
import { getCurrentWindow, invoke, listen, type UnlistenFn } from '../platform';
import { WelcomeWindow } from './WelcomeWindow';
import { ViewerWindow } from './ViewerWindow';
import { openFileInWindow } from '../utils/openFileInWindow';
import { newFileFromClipboard } from '../utils/newFileFromClipboard';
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

  // New from Clipboard (menu item or Welcome button). The flow saves the
  // clipboard to a user-chosen path and routes it like any other open; when
  // the backend assigns the file to *this* window (welcome adopting it), we
  // transition inline — same contract as `handleOpenFile`.
  const handleNewFromClipboard = useCallback(async () => {
    try {
      const result = await newFileFromClipboard();
      if (result && result.label === getCurrentWindow().label) {
        setActiveFile((prev) => prev ?? { path: result.path });
      }
    } catch (error) {
      console.error('Failed to create file from clipboard:', error);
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
        listen('menu://file/new-from-clipboard', () => {
          void handleNewFromClipboard();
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
  }, [handleOpenUserGuide, handleNewFromClipboard]);

  // Drain files the Rust backend has stashed in PendingOpenedFiles. This
  // covers OS "Open With", `open -a` cold-starts, single-instance hand-offs
  // — all paths where the OS asks MarkDoc to open a specific file.
  //
  // Two invariants matter here:
  //   1. The `file://open-request` listener is registered BEFORE the initial
  //      drain runs. Tauri events aren't replayed to late subscribers, so if
  //      Rust emits before we listen the nudge is lost forever.
  //   2. The Welcome→Viewer transition is driven by `openFileInWindow`'s
  //      returned label — not by waiting for a `viewer://open-path` echo. If
  //      Rust routed the file to *this* window, we already have all the
  //      information we need to setActiveFile inline. The event round-trip
  //      was racy in the wrong direction.
  useEffect(() => {
    let disposed = false;
    let unlistenNudge: UnlistenFn | null = null;

    const currentLabel = getCurrentWindow().label;

    const drain = async () => {
      try {
        const pending = await invoke<string[]>('get_pending_opened_files');
        if (disposed || !pending || pending.length === 0) return;

        for (const path of pending) {
          try {
            const label = await openFileInWindow(path);
            if (disposed) return;
            // Rust routed this file to us — transition welcome → viewer
            // synchronously instead of waiting on `viewer://open-path`.
            if (label === currentLabel) {
              setActiveFile((prev) => (prev ? prev : { path }));
            }
          } catch (error) {
            console.error('[WindowRouter] Failed to open pending file:', path, error);
          }
        }
      } catch (error) {
        console.warn('[WindowRouter] Could not drain pending opened files:', error);
      }
    };

    const setup = async () => {
      // Register the nudge listener FIRST so any later emit is caught.
      unlistenNudge = await listen('file://open-request', () => {
        void drain();
      });
      if (disposed) {
        unlistenNudge();
        unlistenNudge = null;
        return;
      }
      // Then drain whatever was already stashed before we mounted.
      await drain();
    };

    void setup();

    return () => {
      disposed = true;
      if (unlistenNudge) unlistenNudge();
    };
  }, []);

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

  return (
    <WelcomeWindow
      onOpenFile={handleOpenFile}
      onOpenUserGuide={handleOpenUserGuide}
      onNewFromClipboard={handleNewFromClipboard}
    />
  );
}
