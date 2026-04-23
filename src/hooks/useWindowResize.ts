import { useCallback, useEffect, useRef } from 'react';
import { getCurrentWindow, LogicalSize } from '../platform';
import type { WindowSize } from '../types';

// Default viewer window size (viewer-only app; no editor dimensions).
const DEFAULT_VIEWER_SIZE: WindowSize = { width: 850, height: 1100 };

// Minimum height threshold to prevent collapse from dev tools.
const MIN_WINDOW_HEIGHT = 500;

interface UseWindowResizeOptions {
  autosize: boolean;
  onToggleAutosize: () => void;
}

/**
 * Hook that resizes the current window to a default viewer size whenever
 * `autosize` is enabled, and exposes the toggle handler. Tracking of
 * per-window manual sizes is intentionally omitted now that preferences
 * are global.
 */
export function useWindowResize({ autosize, onToggleAutosize }: UseWindowResizeOptions) {
  const resizeTimeoutRef = useRef<number | null>(null);

  const applyWindowSize = useCallback(async (size: WindowSize) => {
    try {
      const win = getCurrentWindow();
      const logicalSize = new LogicalSize(size.width, size.height);
      await win.setSize(logicalSize);
    } catch (error) {
      console.error('Error setting window size:', error);
    }
  }, []);

  // Apply the default viewer size when autosize is enabled.
  useEffect(() => {
    if (!autosize) return;

    const resize = async () => {
      try {
        const tauriWindow = getCurrentWindow();
        const isMaximized = await tauriWindow.isMaximized();
        if (isMaximized) return;

        const current = await tauriWindow.innerSize();
        const reliable = current.height >= MIN_WINDOW_HEIGHT;

        const targetHeight = reliable ? DEFAULT_VIEWER_SIZE.height : DEFAULT_VIEWER_SIZE.height;
        await applyWindowSize({ width: DEFAULT_VIEWER_SIZE.width, height: targetHeight });
      } catch (error) {
        console.error('Error resizing window:', error);
      }
    };

    void resize();
  }, [autosize, applyWindowSize]);

  // Cleanup any pending debounced resize on unmount.
  useEffect(() => {
    return () => {
      if (resizeTimeoutRef.current !== null) {
        clearTimeout(resizeTimeoutRef.current);
      }
    };
  }, []);

  return { handleToggleAutosize: onToggleAutosize };
}
