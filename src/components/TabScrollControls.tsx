import React, { useEffect, useState, useCallback } from 'react';

interface TabScrollControlsProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  activeTabId?: string;
}

const TabScrollControls: React.FC<TabScrollControlsProps> = ({ containerRef, activeTabId }) => {
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const scrollAmount = 200; // Pixels to scroll per click

  const checkScrollability = useCallback(() => {
    if (!containerRef.current) return;

    const container = containerRef.current;
    const { scrollLeft, scrollWidth, clientWidth } = container;

    setCanScrollLeft(scrollLeft > 0);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 1);
  }, [containerRef]);

  useEffect(() => {
    checkScrollability();

    const container = containerRef.current;
    if (!container) return;

    // Add scroll event listener
    container.addEventListener('scroll', checkScrollability);

    // Add resize observer
    const resizeObserver = new ResizeObserver(checkScrollability);
    resizeObserver.observe(container);

    // Watch for DOM mutations (tabs added/removed)
    const mutationObserver = new MutationObserver(checkScrollability);
    mutationObserver.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });

    return () => {
      container.removeEventListener('scroll', checkScrollability);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [containerRef, checkScrollability]);

  // Auto-scroll to active tab when it changes
  useEffect(() => {
    if (!activeTabId || !containerRef.current) return;

    const activeTab = containerRef.current.querySelector(`[data-tab-id="${activeTabId}"]`);
    if (activeTab) {
      activeTab.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    }
  }, [activeTabId, containerRef]);

  const scrollLeft = () => {
    if (!containerRef.current) return;
    containerRef.current.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
  };

  const scrollRight = () => {
    if (!containerRef.current) return;
    containerRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
  };

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle if tabs are focused
      if (!document.activeElement?.closest('.tab-list')) return;

      if (e.key === 'ArrowLeft' && e.altKey) {
        e.preventDefault();
        scrollLeft();
      } else if (e.key === 'ArrowRight' && e.altKey) {
        e.preventDefault();
        scrollRight();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!canScrollLeft && !canScrollRight) {
    return null; // Don't show controls if scrolling isn't needed
  }

  return (
    <>
      <button
        className={`tab-scroll-button tab-scroll-left ${canScrollLeft ? '' : 'disabled'}`}
        onClick={scrollLeft}
        disabled={!canScrollLeft}
        aria-label="Scroll tabs left"
        title="Scroll tabs left (Alt+Left)"
        data-testid="tab-scroll-left"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M15 18l-6-6 6-6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <button
        className={`tab-scroll-button tab-scroll-right ${canScrollRight ? '' : 'disabled'}`}
        onClick={scrollRight}
        disabled={!canScrollRight}
        aria-label="Scroll tabs right"
        title="Scroll tabs right (Alt+Right)"
        data-testid="tab-scroll-right"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M9 18l6-6-6-6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </>
  );
};

export default TabScrollControls;
