import { useState, useEffect, useCallback, useRef } from 'react';
import { getCurrentWindow, LogicalSize } from '../platform';
import { WindowSize, WindowPreferences } from '../types';

// Default window sizes
const DEFAULT_VIEWER_SIZE: WindowSize = { width: 850, height: 1100 };
const DEFAULT_EDITOR_SIZE: WindowSize = { width: 1400, height: 900 };

// Minimum height threshold to prevent collapse from dev tools
const MIN_WINDOW_HEIGHT = 500;

/**
 * Custom hook to handle automatic window resizing when switching between edit/view modes
 * and manage auto-scroll preferences
 * @param editMode - Whether the window is in edit mode
 * @param storageKey - localStorage key for persisting preferences
 * @param initialAutosize - Initial autosize preference (default: true)
 * @param inheritAutosize - If true, don't load autosize from localStorage (default: false)
 * @returns Object with windowPrefs state, handleToggleAutosize, and handleToggleAutoScroll functions
 */
export function useWindowResize(
  editMode: boolean,
  storageKey: string,
  initialAutosize: boolean = true,
  inheritAutosize: boolean = false,
) {
  const [windowPrefs, setWindowPrefs] = useState<WindowPreferences>({
    autosize: initialAutosize,
    autoScroll: true, // Default to enabled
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
          autosize: inheritAutosize
            ? prev.autosize
            : prefs.autosize !== undefined
              ? prefs.autosize
              : prev.autosize,
          autoScroll: prefs.autoScroll !== undefined ? prefs.autoScroll : prev.autoScroll,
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

      // Validate current height to prevent using unreliable values from dev tools
      const isHeightReliable = currentHeight >= MIN_WINDOW_HEIGHT;

      if (windowPrefs.autosize) {
        const defaultSize = editMode ? DEFAULT_EDITOR_SIZE : DEFAULT_VIEWER_SIZE;

        // When autosize is enabled, always use default dimensions
        // Don't preserve height as it may be affected by dev tools
        await applyWindowSize(defaultSize);
      } else {
        // When autosize is off, apply saved size for this mode
        const savedSize = editMode ? windowPrefs.editorSize : windowPrefs.viewerSize;
        if (savedSize) {
          // Use saved width, and saved height (with fallback to current if reliable)
          const height =
            savedSize.height ||
            (isHeightReliable
              ? currentHeight
              : editMode
                ? DEFAULT_EDITOR_SIZE.height
                : DEFAULT_VIEWER_SIZE.height);
          await applyWindowSize({ width: savedSize.width, height });
        } else {
          // First time in this mode without autosize
          const defaultSize = editMode ? DEFAULT_EDITOR_SIZE : DEFAULT_VIEWER_SIZE;
          // Use default width and prefer current height if reliable, otherwise use default height
          const height = isHeightReliable ? currentHeight : defaultSize.height;
          await applyWindowSize({ width: defaultSize.width, height });
        }
      }
    };

    void resizeWindow();
  }, [
    editMode,
    windowPrefs.autosize,
    windowPrefs.editorSize,
    windowPrefs.viewerSize,
    applyWindowSize,
  ]);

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

          // Only save if height is reliable (not affected by dev tools)
          if (size.height >= MIN_WINDOW_HEIGHT) {
            // Save the current size for the current mode
            setWindowPrefs((prev: WindowPreferences) => ({
              ...prev,
              ...(editMode
                ? { editorSize: { width: size.width, height: size.height } }
                : { viewerSize: { width: size.width, height: size.height } }),
            }));
          }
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

  // Toggle auto-scroll
  const handleToggleAutoScroll = useCallback(() => {
    setWindowPrefs((prev: WindowPreferences) => ({
      ...prev,
      autoScroll: !prev.autoScroll,
    }));
  }, []);

  return {
    windowPrefs,
    handleToggleAutosize,
    handleToggleAutoScroll,
  };
}
