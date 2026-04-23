import React, { useCallback, useState } from 'react';
import type { HeadingNode } from '../hooks/useDocumentOutline';

interface DocumentSidebarProps {
  headings: HeadingNode[];
  onNavigate: (headingId: string) => void;
  activeHeadingId?: string;
}

/**
 * DocumentSidebar displays a hierarchical navigation menu of document headings.
 * Supports clicking to navigate and highlights the currently visible section.
 */
export function DocumentSidebar({ headings, onNavigate, activeHeadingId }: DocumentSidebarProps) {
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());

  // Handle heading click
  const handleClick = useCallback(
    (headingId: string, e: React.MouseEvent) => {
      e.preventDefault();
      onNavigate(headingId);
    },
    [onNavigate],
  );

  // Toggle section collapse
  const toggleSection = useCallback((headingId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(headingId)) {
        next.delete(headingId);
      } else {
        next.add(headingId);
      }
      return next;
    });
  }, []);

  // Check if a heading has children (next heading has higher level)
  const hasChildren = (index: number): boolean => {
    if (index >= headings.length - 1) return false;
    return headings[index + 1].level > headings[index].level;
  };

  // Check if heading should be visible based on parent collapse state
  const isVisible = (index: number): boolean => {
    const currentLevel = headings[index].level;

    // Look backwards to find parent headings
    for (let i = index - 1; i >= 0; i--) {
      const heading = headings[i];
      if (heading.level < currentLevel) {
        // Found a parent - check if it's collapsed
        if (collapsedSections.has(heading.id)) {
          return false;
        }
        // Continue checking higher-level parents
        if (heading.level === 1) break;
      }
    }
    return true;
  };

  if (headings.length === 0) {
    return (
      <div className="document-sidebar" data-testid="document-sidebar">
        <div className="sidebar-header">
          <h3>Contents</h3>
        </div>
        <div className="sidebar-empty">
          <p>No headings found in document</p>
        </div>
      </div>
    );
  }

  return (
    <div className="document-sidebar" data-testid="document-sidebar">
      <div className="sidebar-header">
        <h3>Contents</h3>
      </div>
      <nav className="sidebar-nav" role="navigation" aria-label="Document outline">
        <ul className="sidebar-list">
          {headings.map((heading, index) => {
            if (!isVisible(index)) return null;

            const isActive = heading.id === activeHeadingId;
            const hasChildItems = hasChildren(index);
            const isCollapsed = collapsedSections.has(heading.id);
            const indent = (heading.level - 1) * 12;

            return (
              <li
                key={`${heading.id}-${index}`}
                className={`sidebar-item level-${heading.level} ${isActive ? 'active' : ''}`}
                style={{ paddingLeft: `${indent}px` }}
                data-testid="sidebar-item"
              >
                <a
                  href={`#${heading.id}`}
                  onClick={(e) => handleClick(heading.id, e)}
                  className="sidebar-link"
                  aria-current={isActive ? 'location' : undefined}
                >
                  {hasChildItems && (
                    <button
                      className="collapse-toggle"
                      onClick={(e) => toggleSection(heading.id, e)}
                      aria-label={isCollapsed ? 'Expand section' : 'Collapse section'}
                      aria-expanded={!isCollapsed}
                    >
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 12 12"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        className={`collapse-icon ${isCollapsed ? 'collapsed' : ''}`}
                      >
                        <path
                          d="M3 4.5L6 7.5L9 4.5"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                  )}
                  <span className="sidebar-text">{heading.text}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
