import { useEffect } from 'react';
import { getCurrentWindow, listen, type UnlistenFn } from './platform';
import { WindowRouter } from './windows/WindowRouter';
import { useTheme } from './hooks/useTheme';
import './App.css';

/**
 * App root for all MarkDoc windows.
 *
 * Renders the `WindowRouter`, which decides between the Welcome landing
 * screen and the per-file Viewer based on the window's URL (`?path=<encoded>`)
 * and runtime state. `WindowRouter` also owns the pending-files drain so that
 * an OS "Open With" hand-off can transition its own state directly, without a
 * lossy `viewer://open-path` event round-trip.
 *
 * Global listeners that apply regardless of window mode live here:
 *   - OS theme subscription (through `useTheme`).
 *   - `menu://file/close-window` to destroy the current window on demand.
 *
 * Detailed menu handlers (zoom/theme/sidebar/autosize/export) live in
 * `ViewerWindow` since they only apply when a file is loaded.
 */
function App() {
  // Subscribe to OS theme purely for side-effects (html[data-theme] etc).
  useTheme();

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
