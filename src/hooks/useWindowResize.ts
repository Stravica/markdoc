import { useState, useEffect, useCallback, useRef } from 'react';
import { getCurrentWindow, LogicalSize } from '@tauri-apps/api/window';
import { WindowSize, WindowPreferences } from '../types';

// Default window sizes
const DEFAULT_VIEWER_SIZE: WindowSize = { width: 850, height: 1100 };
const DEFAULT_EDITOR_SIZE: WindowSize = { width: 1400, height: 900 };

/**
 * Custom hook to handle automatic window resizing when switching between edit/view modes
 * @param editMode - Whether the window is in edit mode
 * @param storageKey - localStorage key for persisting preferences
 * @param initialAutosize - Initial autosize preference (default: true)
 * @param inheritAutosize - If true, don't load autosize from localStorage (default: false)
 * @returns Object with windowPrefs state and handleToggleAutosize function
 */
export function useWindowResize(
  editMode: boolean,
  storageKey: string,
  initialAutosize: boolean = true,
  inheritAutosize: boolean = false
) {
  const [windowPrefs, setWindowPrefs] = useState<WindowPreferences>({
    autosize: initialAutosize,
    viewerSize: null,
    editorSize: null,
  });
  const resizeTimeoutRef = useRef<number | null>(null);

  // Load window preferences from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      try {
        const prefs = JSON.parse(stored);
        setWindowPrefs((prev) => ({
          // If inheritAutosize is true, keep the initial autosize value (don't load from localStorage)
          autosize: inheritAutosize ? prev.autosize : (prefs.autosize !== undefined ? prefs.autosize : prev.autosize),
          viewerSize: prefs.viewerSize || null,
          editorSize: prefs.editorSize || null,
        }));
      } catch (e) {
        console.error(`Failed to parse window preferences for ${storageKey}:`, e);
      }
    }
  }, [storageKey, inheritAutosize]);

  // Save window preferences to localStorage when they change
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(windowPrefs));
  }, [windowPrefs, storageKey]);

  // Apply window size
  const applyWindowSize = useCallback(async (size: WindowSize) => {
    try {
      const window = getCurrentWindow();
      const logicalSize = new LogicalSize(size.width, size.height);
      await window.setSize(logicalSize);
    } catch (error) {
      console.error('Error setting window size:', error);
    }
  }, []);

  // Apply window size when switching modes (if autosize is enabled)
  useEffect(() => {
    const resizeWindow = async () => {
      const tauriWindow = getCurrentWindow();

      // Don't auto-resize if window is maximized
      const isMaximized = await tauriWindow.isMaximized();
      if (isMaximized) {
        return;
      }

      // Get current size
      const currentSize = await tauriWindow.innerSize();
      const currentHeight = currentSize.height;
      const currentWidth = currentSize.width;

      // Check if this is likely the initial window size from tauri.conf.json (1200x800)
      const isInitialSize = currentWidth === 1200 && currentHeight === 800;

      if (windowPrefs.autosize) {
        const defaultSize = editMode ? DEFAULT_EDITOR_SIZE : DEFAULT_VIEWER_SIZE;

        if (isInitialSize) {
          // On initial load, apply full default dimensions
          await applyWindowSize(defaultSize);
        } else {
          // After initial load, only change width to preserve user's height preference
          await applyWindowSize({ width: defaultSize.width, height: currentHeight });
        }
      } else {
        // When autosize is off, apply saved size for this mode
        const savedSize = editMode ? windowPrefs.editorSize : windowPrefs.viewerSize;
        if (savedSize) {
          // Use saved width, keep current height
          await applyWindowSize({ width: savedSize.width, height: currentHeight });
        } else {
          // First time in this mode without autosize, use default width with current height
          const defaultWidth = editMode ? DEFAULT_EDITOR_SIZE.width : DEFAULT_VIEWER_SIZE.width;
          await applyWindowSize({ width: defaultWidth, height: currentHeight });
        }
      }
    };

    void resizeWindow();
  }, [editMode, windowPrefs.autosize, windowPrefs.editorSize, windowPrefs.viewerSize, applyWindowSize]);

  // Track window resize events when autosize is off
  useEffect(() => {
    if (windowPrefs.autosize) {
      return; // Don't track resizes when autosize is on
    }

    const handleResize = async () => {
      // Debounce the resize event
      if (resizeTimeoutRef.current !== null) {
        clearTimeout(resizeTimeoutRef.current);
      }

      resizeTimeoutRef.current = setTimeout(async () => {
        try {
          const tauriWindow = getCurrentWindow();
          const size = await tauriWindow.innerSize();

          // Save the current size for the current mode
          setWindowPrefs((prev: WindowPreferences) => ({
            ...prev,
            ...(editMode
              ? { editorSize: { width: size.width, height: size.height } }
              : { viewerSize: { width: size.width, height: size.height } }),
          }));
        } catch (error) {
          console.error('Error tracking window size:', error);
        }
      }, 500) as unknown as number; // 500ms debounce
    };

    const tauriWindow = getCurrentWindow();
    const unlisten = tauriWindow.onResized(handleResize);

    return () => {
      if (resizeTimeoutRef.current !== null) {
        clearTimeout(resizeTimeoutRef.current);
      }
      void unlisten.then((fn) => fn());
    };
  }, [windowPrefs.autosize, editMode]);

  // Toggle autosize
  const handleToggleAutosize = useCallback(() => {
    setWindowPrefs((prev: WindowPreferences) => ({
      ...prev,
      autosize: !prev.autosize,
    }));
  }, []);

  return {
    windowPrefs,
    handleToggleAutosize,
  };
}
