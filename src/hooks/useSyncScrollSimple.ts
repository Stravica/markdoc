/**
 * Simplified synchronized scrolling hook for markdown editor and preview.
 * Uses percentage-based scrolling with optional header anchoring for drift correction.
 */

import { useEffect, useRef, useCallback, useState } from 'react';
import type { EditorView } from '@codemirror/view';

interface UseSyncScrollOptions {
  enabled?: boolean;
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
  captureViewerPosition: () => number;
  applyInitialEditorPosition: (view: EditorView, scrollPercent: number) => void;
}

type ScrollSource = 'editor' | 'viewer' | null;

// Boundary threshold in pixels - when within this distance from top/bottom, snap to exact boundary
const BOUNDARY_THRESHOLD = 50;

/**
 * Check if scroll position is near top or bottom boundary
 */
const isNearBoundary = (
  scrollTop: number,
  maxScroll: number,
  threshold: number,
): 'top' | 'bottom' | null => {
  if (maxScroll <= 0) return null;
  if (scrollTop <= threshold) return 'top';
  if (scrollTop >= maxScroll - threshold) return 'bottom';
  return null;
};

export function useSyncScrollSimple(
  getEditorView: () => EditorView | null, // Changed to getter function
  _content: string, // Kept for API compatibility but not used in simplified version
  options: UseSyncScrollOptions = {},
): UseSyncScrollReturn {
  const { enabled: initialEnabled = true } = options;

  const [enabled, setEnabled] = useState(initialEnabled);
  const contentRefState = useRef<HTMLDivElement | null>(null);
  const scrollContainerRefState = useRef<HTMLDivElement | null>(null);

  // Simple ref setters without re-render
  const setContentRef = useCallback((ref: HTMLDivElement | null) => {
    contentRefState.current = ref;
  }, []);

  const setScrollContainerRef = useCallback((ref: HTMLDivElement | null) => {
    scrollContainerRefState.current = ref;
  }, []);

  // Track scroll source to prevent feedback loops
  const scrollSourceRef = useRef<ScrollSource>(null);
  const isScrollingRef = useRef(false);

  // Keep enabled flag in sync with caller preference (e.g., auto-scroll toggle)
  useEffect(() => {
    setEnabled(initialEnabled);
  }, [initialEnabled]);

  /**
   * Simple function to calculate scroll percentage
   */
  const getScrollPercentage = useCallback((element: HTMLElement): number => {
    const scrollTop = element.scrollTop;
    const scrollHeight = element.scrollHeight;
    const clientHeight = element.clientHeight;

    if (scrollHeight <= clientHeight) return 0;
    return scrollTop / (scrollHeight - clientHeight);
  }, []);

  /**
   * Apply scroll percentage to target element
   */
  const applyScrollPercentage = useCallback((element: HTMLElement, percentage: number) => {
    const scrollHeight = element.scrollHeight;
    const clientHeight = element.clientHeight;

    if (scrollHeight <= clientHeight) return;

    const targetScrollTop = percentage * (scrollHeight - clientHeight);
    element.scrollTop = Math.round(targetScrollTop);
  }, []);

  /**
   * Clear scroll lock after a brief period
   */
  const clearScrollLock = useCallback(() => {
    // Short timeout to prevent feedback loops while staying responsive at boundaries
    setTimeout(() => {
      scrollSourceRef.current = null;
      isScrollingRef.current = false;
    }, 50);
  }, []);

  /**
   * Sync viewer scroll based on editor position (with boundary-aware snapping)
   * Boundary checks happen on every event to ensure tight alignment at document edges,
   * while percentage-based sync is throttled to prevent feedback loops.
   */
  const syncViewerFromEditor = useCallback(
    (view: EditorView) => {
      const currentScrollContainerRef = scrollContainerRefState.current;

      if (!view || !enabled || !currentScrollContainerRef || scrollSourceRef.current === 'viewer') {
        return;
      }

      const editorScrollTop = view.scrollDOM.scrollTop;
      const editorMaxScroll = view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight;
      const viewerMaxScroll =
        currentScrollContainerRef.scrollHeight - currentScrollContainerRef.clientHeight;

      // Check if near boundary FIRST - boundary snaps should ALWAYS happen regardless of scroll lock
      // This ensures tight alignment at document edges even during rapid scrolling
      const boundary = isNearBoundary(editorScrollTop, editorMaxScroll, BOUNDARY_THRESHOLD);

      if (boundary === 'top') {
        scrollSourceRef.current = 'editor';
        currentScrollContainerRef.scrollTop = 0;
        clearScrollLock();
        return;
      }

      if (boundary === 'bottom') {
        scrollSourceRef.current = 'editor';
        currentScrollContainerRef.scrollTop = viewerMaxScroll;
        clearScrollLock();
        return;
      }

      // For percentage-based sync (middle of document), use the lock to prevent feedback loops
      if (isScrollingRef.current) return;
      isScrollingRef.current = true;

      try {
        scrollSourceRef.current = 'editor';
        const editorPercent = getScrollPercentage(view.scrollDOM);
        applyScrollPercentage(currentScrollContainerRef, editorPercent);
        clearScrollLock();
      } catch (error) {
        console.error('Error syncing viewer scroll:', error);
        isScrollingRef.current = false;
      }
    },
    [enabled, getScrollPercentage, applyScrollPercentage, clearScrollLock],
  );

  /**
   * Sync editor scroll based on viewer position (with boundary-aware snapping)
   * Boundary checks happen on every event to ensure tight alignment at document edges,
   * while percentage-based sync is throttled to prevent feedback loops.
   */
  const syncEditorFromViewer = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const editorView = getEditorView(); // Get current editor view
      if (!enabled || !editorView || scrollSourceRef.current === 'editor') {
        return;
      }

      const container = event.currentTarget;
      if (!container) return;

      // Check if editor DOM is ready
      const editorScrollHeight = editorView.scrollDOM.scrollHeight;
      const editorClientHeight = editorView.scrollDOM.clientHeight;
      if (editorScrollHeight <= editorClientHeight) {
        // Editor not ready yet or no scrollable content
        return;
      }

      const viewerScrollTop = container.scrollTop;
      const viewerMaxScroll = container.scrollHeight - container.clientHeight;
      const editorMaxScroll = editorScrollHeight - editorClientHeight;

      // Check if near boundary FIRST - boundary snaps should ALWAYS happen regardless of scroll lock
      // This ensures tight alignment at document edges even during rapid scrolling
      const boundary = isNearBoundary(viewerScrollTop, viewerMaxScroll, BOUNDARY_THRESHOLD);

      if (boundary === 'top') {
        scrollSourceRef.current = 'viewer';
        editorView.scrollDOM.scrollTop = 0;
        clearScrollLock();
        return;
      }

      if (boundary === 'bottom') {
        scrollSourceRef.current = 'viewer';
        editorView.scrollDOM.scrollTop = editorMaxScroll;
        clearScrollLock();
        return;
      }

      // For percentage-based sync (middle of document), use the lock to prevent feedback loops
      if (isScrollingRef.current) return;
      isScrollingRef.current = true;

      try {
        scrollSourceRef.current = 'viewer';
        const viewerPercent = getScrollPercentage(container);
        applyScrollPercentage(editorView.scrollDOM, viewerPercent);
        clearScrollLock();
      } catch (error) {
        console.error('Error syncing editor scroll:', error);
        isScrollingRef.current = false;
      }
    },
    [enabled, getEditorView, getScrollPercentage, applyScrollPercentage, clearScrollLock],
  );

  /**
   * Editor scroll handler
   */
  const editorScrollHandler = useCallback(
    (view: EditorView) => {
      syncViewerFromEditor(view);
    },
    [syncViewerFromEditor],
  );

  /**
   * Viewer scroll handler
   */
  const viewerScrollHandler = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      syncEditorFromViewer(event);
    },
    [syncEditorFromViewer],
  );

  /**
   * Capture current viewer scroll position as percentage
   */
  const captureViewerPosition = useCallback((): number => {
    const currentScrollContainerRef = scrollContainerRefState.current;
    if (!currentScrollContainerRef) return 0;
    return getScrollPercentage(currentScrollContainerRef);
  }, [getScrollPercentage]);

  /**
   * Apply initial scroll position when editor is mounted
   */
  const applyInitialEditorPosition = useCallback(
    (view: EditorView, scrollPercent: number) => {
      if (!view) return;

      // Wait for editor to be ready with a simple retry mechanism
      let attempts = 0;
      const maxAttempts = 10;

      const tryApplyPosition = () => {
        attempts++;

        const editorScrollHeight = view.scrollDOM.scrollHeight;
        const editorClientHeight = view.scrollDOM.clientHeight;

        if (editorScrollHeight <= editorClientHeight && attempts < maxAttempts) {
          // Editor not ready yet, retry
          setTimeout(tryApplyPosition, 50);
          return;
        }

        if (editorScrollHeight > editorClientHeight) {
          // Apply the scroll percentage
          applyScrollPercentage(view.scrollDOM, scrollPercent);
        }
      };

      // Start after a frame to ensure DOM is ready
      requestAnimationFrame(tryApplyPosition);
    },
    [applyScrollPercentage],
  );

  /**
   * Cleanup on unmount
   */
  useEffect(() => {
    return () => {
      // Nothing to clean up in simplified version
    };
  }, []);

  return {
    enabled,
    setEnabled,
    editorScrollHandler,
    viewerScrollHandler,
    contentRef: contentRefState.current,
    setContentRef,
    scrollContainerRef: scrollContainerRefState.current,
    setScrollContainerRef,
    captureViewerPosition,
    applyInitialEditorPosition,
  };
}
