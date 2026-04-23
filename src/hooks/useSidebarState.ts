import { useEffect, useState } from 'react';

interface SidebarState {
  isOpen: boolean;
  width: number;
}

const STORAGE_KEY = 'markdoc-sidebar-state';
const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 180;
const MAX_WIDTH = 400;

/**
 * Manages sidebar state with localStorage persistence.
 * Handles open/closed state and width with constraints.
 */
export function useSidebarState() {
  const [state, setState] = useState<SidebarState>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as SidebarState;
        // Validate and constrain the width
        const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, parsed.width || DEFAULT_WIDTH));
        return {
          isOpen: parsed.isOpen !== undefined ? parsed.isOpen : true,
          width,
        };
      }
    } catch (error) {
      console.error('Failed to parse sidebar state from localStorage:', error);
    }
    return {
      isOpen: true,
      width: DEFAULT_WIDTH,
    };
  });

  // Persist to localStorage whenever state changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error('Failed to save sidebar state to localStorage:', error);
    }
  }, [state]);

  const setIsOpen = (isOpen: boolean) => {
    setState((prev) => ({ ...prev, isOpen }));
  };

  const setWidth = (width: number) => {
    // Constrain width to min/max bounds
    const constrainedWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));
    setState((prev) => ({ ...prev, width: constrainedWidth }));
  };

  const toggleOpen = () => {
    setState((prev) => ({ ...prev, isOpen: !prev.isOpen }));
  };

  return {
    isOpen: state.isOpen,
    width: state.width,
    setIsOpen,
    setWidth,
    toggleOpen,
    MIN_WIDTH,
    MAX_WIDTH,
  };
}
