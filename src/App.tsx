import { useEffect } from 'react';
import { getCurrentWindow, invoke, listen, type UnlistenFn } from './platform';
import { WindowRouter } from './windows/WindowRouter';
import { useTheme } from './hooks/useTheme';
import { openFileInWindow } from './utils/openFileInWindow';
import './App.css';

/**
 * App root for all MarkDoc windows.
 *
 * This component renders the `WindowRouter`, which decides between the
 * Welcome landing screen and the per-file Viewer based on the window's URL
 * (`?path=<encoded>`) and runtime state.
 *
 * It also installs global listeners that apply regardless of window mode:
 *   - OS theme subscription (through `useTheme`).
 *   - `file://open-request` bridge for files the backend wants us to open.
 *   - One-time drain of `get_pending_opened_files` on startup.
 *   - `menu://file/close-window` to destroy the current window on demand.
 *
 * Detailed menu handlers (zoom/theme/sidebar/autosize/export) live in
 * `ViewerWindow` since they only apply when a file is loaded.
 */
function App() {
  // Subscribe to OS theme purely for side-effects (html[data-theme] etc).
  useTheme();

  // Drain any files the backend has stashed in PendingOpenedFiles. This is the
  // single mechanism for ingesting OS "Open With", `open -a` cold-starts, and
  // single-instance hand-offs — see src-tauri/src/lib.rs's RunEvent::Opened
  // and single-instance callback, which both push to the stash and emit a
  // `file://open-request` nudge rather than trying to deliver a payload
  // directly (that was racy when the JS listeners weren't yet registered).
  useEffect(() => {
    let cancelled = false;
    let unlistenNudge: UnlistenFn | null = null;

    const drain = async () => {
      try {
        const pending = await invoke<string[]>('get_pending_opened_files');
        if (cancelled || !pending || pending.length === 0) return;

        for (const path of pending) {
          try {
            await openFileInWindow(path);
          } catch (error) {
            console.error('[App] Failed to open pending file:', path, error);
          }
        }
      } catch (error) {
        console.warn('[App] Could not drain pending opened files:', error);
      }
    };

    // Drain once on mount (covers cold-start file args that arrived before
    // the webview was ready to listen).
    void drain();

    // Drain on every backend nudge (covers the "app already running, file
    // opened via Finder / `open -a` / single-instance" path).
    const setup = async () => {
      unlistenNudge = await listen('file://open-request', () => {
        void drain();
      });
      if (cancelled && unlistenNudge) {
        unlistenNudge();
        unlistenNudge = null;
      }
    };
    void setup();

    return () => {
      cancelled = true;
      if (unlistenNudge) unlistenNudge();
    };
  }, []);

  // Menu: Close Window (Cmd+W). Destroy the current window on request.
  useEffect(() => {
    let disposed = false;
    let unlisten: UnlistenFn | null = null;

    const setup = async () => {
      unlisten = await listen('menu://file/close-window', () => {
        void getCurrentWindow().destroy();
      });
      if (disposed && unlisten) {
        unlisten();
        unlisten = null;
      }
    };

    void setup();

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);

  return <WindowRouter />;
}

export default App;
