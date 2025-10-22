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

export function useSyncScrollSimple(
  getEditorView: () => EditorView | null,  // Changed to getter function
  _content: string,  // Kept for API compatibility but not used in simplified version
  options: UseSyncScrollOptions = {}
): UseSyncScrollReturn {
  const { enabled: initialEnabled = true } = options;

  const [enabled, setEnabled] = useState(initialEnabled);
  const contentRefState = useRef<HTMLDivElement | null>(null);
  const scrollContainerRefState = useRef<HTMLDivElement | null>(null);

  // Simple ref setters without re-render
  const setContentRef = useCallback((ref: HTMLDivElement | null) => {
    console.log('setContentRef called with:', !!ref);
    contentRefState.current = ref;
  }, []);

  const setScrollContainerRef = useCallback((ref: HTMLDivElement | null) => {
    console.log('setScrollContainerRef called with:', !!ref);
    scrollContainerRefState.current = ref;
  }, []);

  // Track scroll source to prevent feedback loops
  const scrollSourceRef = useRef<ScrollSource>(null);
  const isScrollingRef = useRef(false);

  /**
   * Simple function to calculate scroll percentage
   */
  const getScrollPercentage = useCallback((element: HTMLElement): number => {
    const scrollTop = element.scrollTop;
    const scrollHeight = element.scrollHeight;
    const clientHeight = element.clientHeight;

    console.log('getScrollPercentage:', {
      element: element.className || element.tagName,
      scrollTop,
      scrollHeight,
      clientHeight,
      hasScroll: scrollHeight > clientHeight
    });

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
    // Simple timeout to prevent feedback
    setTimeout(() => {
      scrollSourceRef.current = null;
      isScrollingRef.current = false;
    }, 100);
  }, []);

  /**
   * Sync viewer scroll based on editor position (simplified)
   */
  const syncViewerFromEditor = useCallback((view: EditorView) => {
    const currentScrollContainerRef = scrollContainerRefState.current;

    console.log('syncViewerFromEditor called', {
      hasView: !!view,
      enabled,
      hasScrollContainerRef: !!currentScrollContainerRef,
      scrollSource: scrollSourceRef.current,
      isScrolling: isScrollingRef.current
    });

    if (!view || !enabled || !currentScrollContainerRef || scrollSourceRef.current === 'viewer') {
      console.log('syncViewerFromEditor early return');
      return;
    }

    // Prevent concurrent scrolling
    if (isScrollingRef.current) {
      console.log('syncViewerFromEditor: already scrolling');
      return;
    }
    isScrollingRef.current = true;

    try {
      // Debug: Check what scrollDOM actually is
      console.log('Editor scrollDOM:', {
        element: view.scrollDOM,
        className: view.scrollDOM.className,
        scrollTop: view.scrollDOM.scrollTop,
        scrollHeight: view.scrollDOM.scrollHeight,
        clientHeight: view.scrollDOM.clientHeight,
        offsetHeight: view.scrollDOM.offsetHeight
      });

      // Get editor scroll percentage
      const editorPercent = getScrollPercentage(view.scrollDOM);
      console.log('Editor scroll percentage:', editorPercent);

      // Apply to viewer
      scrollSourceRef.current = 'editor';
      applyScrollPercentage(currentScrollContainerRef, editorPercent);

      clearScrollLock();
    } catch (error) {
      console.error('Error syncing viewer scroll:', error);
      isScrollingRef.current = false;
    }
  }, [enabled, getScrollPercentage, applyScrollPercentage, clearScrollLock]);

  /**
   * Sync editor scroll based on viewer position (simplified)
   */
  const syncEditorFromViewer = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    const editorView = getEditorView();  // Get current editor view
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

    // Prevent concurrent scrolling
    if (isScrollingRef.current) return;
    isScrollingRef.current = true;

    try {
      // Get viewer scroll percentage
      const viewerPercent = getScrollPercentage(container);

      // Apply to editor
      scrollSourceRef.current = 'viewer';
      applyScrollPercentage(editorView.scrollDOM, viewerPercent);

      clearScrollLock();
    } catch (error) {
      console.error('Error syncing editor scroll:', error);
      isScrollingRef.current = false;
    }
  }, [enabled, getEditorView, getScrollPercentage, applyScrollPercentage, clearScrollLock]);

  /**
   * Editor scroll handler
   */
  const editorScrollHandler = useCallback((view: EditorView) => {
    syncViewerFromEditor(view);
  }, [syncViewerFromEditor]);

  /**
   * Viewer scroll handler
   */
  const viewerScrollHandler = useCallback((event: React.UIEvent<HTMLDivElement>) => {
    syncEditorFromViewer(event);
  }, [syncEditorFromViewer]);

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
  const applyInitialEditorPosition = useCallback((view: EditorView, scrollPercent: number) => {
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
  }, [applyScrollPercentage]);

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