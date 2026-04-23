/**
 * Hook for managing zoom level with keyboard shortcuts.
 * Supports Cmd/Ctrl + Plus/Minus/0 for zooming in/out/reset.
 */

import { useState, useEffect, useCallback } from 'react';

interface UseZoomOptions {
  initialZoom?: number;
  minZoom?: number;
  maxZoom?: number;
  zoomStep?: number;
  onZoomChange?: (zoom: number) => void;
}

interface UseZoomReturn {
  zoomLevel: number;
  setZoomLevel: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  zoomPercentage: string;
}

const DEFAULT_ZOOM = 1.0;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3.0;
const ZOOM_STEP = 0.1;

export function useZoom(options: UseZoomOptions = {}): UseZoomReturn {
  const {
    initialZoom = DEFAULT_ZOOM,
    minZoom = MIN_ZOOM,
    maxZoom = MAX_ZOOM,
    zoomStep = ZOOM_STEP,
    onZoomChange,
  } = options;

  const [zoomLevel, setZoomLevelInternal] = useState(initialZoom);

  /**
   * Clamp zoom level within bounds and round to 1 decimal place.
   */
  const clampZoom = useCallback(
    (zoom: number): number => {
      return Math.round(Math.max(minZoom, Math.min(maxZoom, zoom)) * 10) / 10;
    },
    [minZoom, maxZoom],
  );

  /**
   * Set zoom level with clamping.
   */
  const setZoomLevel = useCallback(
    (zoom: number) => {
      const clampedZoom = clampZoom(zoom);
      setZoomLevelInternal(clampedZoom);
      onZoomChange?.(clampedZoom);
    },
    [clampZoom, onZoomChange],
  );

  /**
   * Zoom in by step amount.
   */
  const zoomIn = useCallback(() => {
    setZoomLevel(zoomLevel + zoomStep);
  }, [zoomLevel, zoomStep, setZoomLevel]);

  /**
   * Zoom out by step amount.
   */
  const zoomOut = useCallback(() => {
    setZoomLevel(zoomLevel - zoomStep);
  }, [zoomLevel, zoomStep, setZoomLevel]);

  /**
   * Reset zoom to default (1.0).
   */
  const resetZoom = useCallback(() => {
    setZoomLevel(DEFAULT_ZOOM);
  }, [setZoomLevel]);

  /**
   * Handle keyboard shortcuts for zoom.
   */
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Check for Cmd (Mac) or Ctrl (Windows/Linux)
      const isCmdOrCtrl = event.metaKey || event.ctrlKey;

      if (!isCmdOrCtrl) return;

      // Zoom in: Cmd/Ctrl + Plus or Cmd/Ctrl + Equals (for keyboards without numpad)
      if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        zoomIn();
        return;
      }

      // Zoom out: Cmd/Ctrl + Minus
      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        zoomOut();
        return;
      }

      // Reset zoom: Cmd/Ctrl + 0
      if (event.key === '0') {
        event.preventDefault();
        resetZoom();
        return;
      }
    };

    // Add event listener at document level to capture all keyboard events
    document.addEventListener('keydown', handleKeyDown, { capture: true });

    return () => {
      document.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [zoomIn, zoomOut, resetZoom]);

  /**
   * Format zoom level as percentage.
   */
  const zoomPercentage = `${Math.round(zoomLevel * 100)}%`;

  return {
    zoomLevel,
    setZoomLevel,
    zoomIn,
    zoomOut,
    resetZoom,
    zoomPercentage,
  };
}
