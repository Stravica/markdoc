/**
 * Hook for synchronized scrolling between markdown editor and preview.
 * Handles bidirectional scrolling with soft line-break support.
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import {
  buildScrollMap,
  calculateScrollTop,
  calculateLineFromScrollTop,
  isMapOutdated,
  type SyncScrollMap,
} from '../utils/lineMapping';

interface UseSyncScrollOptions {
  enabled?: boolean;
  debounceMs?: number;
}

interface UseSyncScrollReturn {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  editorScrollHandler: (view: EditorView) => void;
  viewerScrollHandler: (event: React.UIEvent<HTMLDivElement>) => void;
  contentRef: HTMLDivElement | null;
  setContentRef: (ref: HTMLDivElement | null) => void;
  scrollContainerRef: HTMLDivElement | null;
  setScrollContainerRef: (ref: HTMLDivElement | null) => void;
  captureViewerPosition: () => { line: number; percent: number } | null;
  applyInitialEditorPosition: (
    view: EditorView,
    position: { line: number; percent: number },
  ) => void;
}

type ScrollSource = 'editor' | 'viewer' | null;

export function useSyncScroll(
  editorView: EditorView | null,
  content: string,
  zoomLevel: number = 1.0,
  options: UseSyncScrollOptions = {},
): UseSyncScrollReturn {
  const { enabled: initialEnabled = true, debounceMs = 50 } = options;

  const [enabled, setEnabled] = useState(initialEnabled);
  const [contentRef, setContentRef] = useState<HTMLDivElement | null>(null);
  const [scrollContainerRef, setScrollContainerRef] = useState<HTMLDivElement | null>(null);

  // Track scroll state to prevent feedback loops
  const scrollSourceRef = useRef<ScrollSource>(null);
  const scrollTimeoutRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  // Cache scroll map for performance
  const scrollMapRef = useRef<SyncScrollMap | null>(null);
  const contentHashRef = useRef<string>('');
  const zoomLevelRef = useRef<number>(zoomLevel);

  /**
   * Get or rebuild scroll map if outdated.
   */
  const getScrollMap = useCallback((): SyncScrollMap | null => {
    if (!contentRef || !scrollContainerRef) return null;

    const contentHash = content.substring(0, 100) + content.length; // Simple hash

    // Rebuild map if content changed or map is outdated
    if (
      contentHashRef.current !== contentHash ||
      isMapOutdated(scrollMapRef.current, content.split('\n').length)
    ) {
      // Check if containers have measurable dimensions
      if (contentRef.offsetHeight > 0 && scrollContainerRef.scrollHeight > 0) {
        scrollMapRef.current = buildScrollMap(contentRef, scrollContainerRef);
        contentHashRef.current = contentHash;
      } else {
        // Containers not ready yet, return null
        return null;
      }
    }

    return scrollMapRef.current;
  }, [contentRef, scrollContainerRef, content]);

  /**
   * Clear scroll lock after debounce period.
   */
  const clearScrollLock = useCallback(() => {
    if (scrollTimeoutRef.current !== null) {
      clearTimeout(scrollTimeoutRef.current);
    }

    scrollTimeoutRef.current = window.setTimeout(() => {
      scrollSourceRef.current = null;
      scrollTimeoutRef.current = null;
    }, debounceMs);
  }, [debounceMs]);

  /**
   * Sync viewer scroll based on editor position.
   */
  const syncViewerFromEditor = useCallback(
    (view: EditorView) => {
      if (!view || !enabled || !scrollContainerRef || scrollSourceRef.current === 'viewer') {
        return;
      }

      const scrollMap = getScrollMap();
      if (!scrollMap || scrollMap.entries.length === 0) {
        return;
      }

      // Cancel any pending RAF
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }

      rafRef.current = requestAnimationFrame(() => {
        try {
          const scrollDOM = view.scrollDOM;
          const scrollTop = scrollDOM.scrollTop;
          const scrollHeight = scrollDOM.scrollHeight;
          const clientHeight = scrollDOM.clientHeight;

          // Calculate scroll percentage as fallback
          const scrollPercent =
            scrollHeight > clientHeight ? scrollTop / (scrollHeight - clientHeight) : 0;

          // Find document position at viewport center for more stable tracking
          const viewportCenter = scrollTop + clientHeight / 2;
          const centerBlock = view.lineBlockAtHeight(viewportCenter + view.documentTop);

          if (centerBlock) {
            const centerLine = view.state.doc.lineAt(centerBlock.from).number;

            // Calculate percentage within the line block
            const blockProgress =
              centerBlock.height > 0
                ? (viewportCenter - (centerBlock.top - view.documentTop)) / centerBlock.height
                : 0;

            // Calculate target scroll position in viewer
            const targetScrollTop = calculateScrollTop(
              scrollMap,
              centerLine,
              Math.max(0, Math.min(1, blockProgress)),
            );

            // Validate target position
            const maxScroll = scrollContainerRef.scrollHeight - scrollContainerRef.clientHeight;
            if (maxScroll <= 0 || targetScrollTop < 0 || targetScrollTop > maxScroll + 1000) {
              // Position seems invalid, skip silently
              return;
            }

            // Adjust to align center of viewport
            const adjustedScrollTop = targetScrollTop - scrollContainerRef.clientHeight / 2;

            // Clamp to valid range
            const clampedScrollTop = Math.max(0, Math.min(maxScroll, adjustedScrollTop));

            // Set scroll source to prevent feedback
            scrollSourceRef.current = 'editor';

            scrollContainerRef.scrollTo({
              top: clampedScrollTop,
              behavior: 'auto', // Use 'auto' for immediate response, 'smooth' for animation
            });

            clearScrollLock();
          } else {
            // Fallback to percentage-based scrolling
            const viewerScrollHeight = scrollContainerRef.scrollHeight;
            const viewerClientHeight = scrollContainerRef.clientHeight;
            const targetScrollTop = scrollPercent * (viewerScrollHeight - viewerClientHeight);

            scrollSourceRef.current = 'editor';
            scrollContainerRef.scrollTo({
              top: Math.max(0, targetScrollTop),
              behavior: 'auto',
            });

            clearScrollLock();
          }
        } catch (error) {
          console.error('Error syncing viewer scroll:', error);
        }

        rafRef.current = null;
      });
    },
    [enabled, scrollContainerRef, getScrollMap, clearScrollLock],
  );

  /**
   * Sync editor scroll based on viewer position.
   */
  const syncEditorFromViewer = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      if (!enabled || !editorView || scrollSourceRef.current === 'editor') {
        return;
      }

      const container = event.currentTarget;
      if (!container) return;

      // Check if editor DOM is ready (has measurable content)
      const editorScrollHeight = editorView.scrollDOM.scrollHeight;
      const editorClientHeight = editorView.scrollDOM.clientHeight;
      if (editorScrollHeight <= editorClientHeight) {
        // Editor not ready yet or no scrollable content
        return;
      }

      const scrollMap = getScrollMap();
      if (!scrollMap || scrollMap.entries.length === 0) {
        return;
      }

      // Cancel any pending RAF
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }

      rafRef.current = requestAnimationFrame(() => {
        try {
          const scrollTop = container.scrollTop;
          const scrollHeight = container.scrollHeight;
          const clientHeight = container.clientHeight;

          // Calculate scroll percentage as fallback
          const scrollPercent =
            scrollHeight > clientHeight ? scrollTop / (scrollHeight - clientHeight) : 0;

          // Calculate viewport center for stable tracking
          const viewportCenter = scrollTop + clientHeight / 2;

          // Find line and percentage from scroll position
          const { line, percent } = calculateLineFromScrollTop(scrollMap, viewportCenter);

          if (line > 0 && line <= editorView.state.doc.lines) {
            // Get the line position in the editor
            const docLine = editorView.state.doc.line(line);
            const lineBlock = editorView.lineBlockAt(docLine.from);

            // Calculate position within the line
            const offsetWithinBlock = percent * lineBlock.height;
            const targetScrollTop = lineBlock.top - editorView.documentTop + offsetWithinBlock;

            // Re-check editor measurements to ensure they're still valid
            const maxScroll = editorView.scrollDOM.scrollHeight - editorView.scrollDOM.clientHeight;
            if (maxScroll <= 0 || targetScrollTop < 0 || targetScrollTop > maxScroll + 1000) {
              // Position seems invalid, skip
              return;
            }

            // Adjust to center viewport
            const adjustedScrollTop = targetScrollTop - editorView.scrollDOM.clientHeight / 2;

            // Clamp to valid range
            const clampedScrollTop = Math.max(0, Math.min(maxScroll, adjustedScrollTop));

            // Set scroll source to prevent feedback
            scrollSourceRef.current = 'viewer';

            editorView.scrollDOM.scrollTo({
              top: clampedScrollTop,
              behavior: 'auto',
            });

            clearScrollLock();
          } else {
            // Fallback to percentage-based scrolling
            const editorScrollHeight = editorView.scrollDOM.scrollHeight;
            const editorClientHeight = editorView.scrollDOM.clientHeight;
            const targetScrollTop = scrollPercent * (editorScrollHeight - editorClientHeight);

            scrollSourceRef.current = 'viewer';
            editorView.scrollDOM.scrollTo({
              top: Math.max(0, targetScrollTop),
              behavior: 'auto',
            });

            clearScrollLock();
          }
        } catch (error) {
          console.error('Error syncing editor scroll:', error);
        }

        rafRef.current = null;
      });
    },
    [enabled, editorView, getScrollMap, clearScrollLock],
  );

  /**
   * Editor scroll handler (called from CodeMirror update listener).
   */
  const editorScrollHandler = useCallback(
    (view: EditorView) => {
      syncViewerFromEditor(view);
    },
    [syncViewerFromEditor],
  );

  /**
   * Viewer scroll handler (called from viewer scroll event).
   */
  const viewerScrollHandler = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      syncEditorFromViewer(event);
    },
    [syncEditorFromViewer],
  );

  /**
   * Capture current viewer scroll position for preserving when switching to editor mode.
   */
  const captureViewerPosition = useCallback((): { line: number; percent: number } | null => {
    if (!scrollContainerRef) return null;

    const scrollMap = getScrollMap();
    if (!scrollMap || scrollMap.entries.length === 0) {
      // If no scroll map, return percentage-based position
      const scrollTop = scrollContainerRef.scrollTop;
      const scrollHeight = scrollContainerRef.scrollHeight;
      const clientHeight = scrollContainerRef.clientHeight;
      const scrollPercent =
        scrollHeight > clientHeight ? scrollTop / (scrollHeight - clientHeight) : 0;
      return { line: -1, percent: scrollPercent }; // -1 indicates percentage-based
    }

    // Calculate viewport center for stable tracking
    const scrollTop = scrollContainerRef.scrollTop;
    const clientHeight = scrollContainerRef.clientHeight;
    const viewportCenter = scrollTop + clientHeight / 2;

    // Find line and percentage from scroll position
    return calculateLineFromScrollTop(scrollMap, viewportCenter);
  }, [scrollContainerRef, getScrollMap]);

  /**
   * Apply initial scroll position when editor is first mounted.
   */
  const applyInitialEditorPosition = useCallback(
    (view: EditorView, position: { line: number; percent: number }) => {
      if (!view || !position) return;

      // Use a small timeout to ensure CodeMirror has finished its layout
      let attempts = 0;
      const maxAttempts = 10;

      const tryApplyPosition = () => {
        attempts++;

        // Check if editor DOM is ready
        const editorScrollHeight = view.scrollDOM.scrollHeight;
        const editorClientHeight = view.scrollDOM.clientHeight;

        if (editorScrollHeight <= editorClientHeight && attempts < maxAttempts) {
          // Editor not ready yet, retry
          setTimeout(tryApplyPosition, 50);
          return;
        }

        if (editorScrollHeight <= editorClientHeight) {
          // No scrollable content even after waiting
          return;
        }

        try {
          if (position.line === -1) {
            // Percentage-based scrolling (fallback)
            const maxScroll = editorScrollHeight - editorClientHeight;
            const targetScrollTop = position.percent * maxScroll;
            view.scrollDOM.scrollTo({
              top: Math.max(0, targetScrollTop),
              behavior: 'auto',
            });
          } else if (position.line > 0 && position.line <= view.state.doc.lines) {
            // Line-based scrolling
            const docLine = view.state.doc.line(position.line);
            const lineBlock = view.lineBlockAt(docLine.from);

            // Calculate position within the line
            const offsetWithinBlock = position.percent * lineBlock.height;
            const targetScrollTop = lineBlock.top - view.documentTop + offsetWithinBlock;

            // Adjust to center viewport
            const adjustedScrollTop = targetScrollTop - editorClientHeight / 2;

            // Clamp to valid range
            const maxScroll = editorScrollHeight - editorClientHeight;
            const clampedScrollTop = Math.max(0, Math.min(maxScroll, adjustedScrollTop));

            view.scrollDOM.scrollTo({
              top: clampedScrollTop,
              behavior: 'auto',
            });
          }
        } catch (error) {
          console.error('Error applying initial editor position:', error);
        }
      };

      // Start the position application process
      requestAnimationFrame(() => {
        tryApplyPosition();
      });
    },
    [],
  );

  /**
   * Cleanup on unmount.
   */
  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current !== null) {
        clearTimeout(scrollTimeoutRef.current);
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  /**
   * Rebuild scroll map when content or zoom changes significantly.
   */
  useEffect(() => {
    if (contentRef && content) {
      // Invalidate scroll map to force rebuild on next scroll
      const contentHash = content.substring(0, 100) + content.length;
      const zoomChanged = Math.abs(zoomLevelRef.current - zoomLevel) > 0.01;

      if (contentHashRef.current !== contentHash || zoomChanged) {
        scrollMapRef.current = null;
        zoomLevelRef.current = zoomLevel;
      }
    }
  }, [content, contentRef, zoomLevel]);

  return {
    enabled,
    setEnabled,
    editorScrollHandler,
    viewerScrollHandler,
    contentRef,
    setContentRef,
    scrollContainerRef,
    setScrollContainerRef,
    captureViewerPosition,
    applyInitialEditorPosition,
  };
}
