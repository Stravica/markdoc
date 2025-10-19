import { useState, useRef } from 'react';
import { DocumentId, TabInfo } from '../types';
import { Tooltip } from './Tooltip';

interface TabBarProps {
  tabs: TabInfo[];
  activeTabId: DocumentId | null;
  onTabClick: (tabId: DocumentId) => void;
  onTabClose: (tabId: DocumentId) => void;
  onTabReorder: (fromIndex: number, toIndex: number) => void;
  onTabDetach?: (tabId: DocumentId, x: number, y: number) => void;
  onNew: () => void;
  onOpen: () => void;
}

export function TabBar({
  tabs,
  activeTabId,
  onTabClick,
  onTabClose,
  onTabReorder,
  onTabDetach,
  onNew,
  onOpen,
}: TabBarProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const [wasDroppedOnTab, setWasDroppedOnTab] = useState(false);
  const tabBarRef = useRef<HTMLDivElement>(null);

  const DETACH_THRESHOLD = 100; // pixels to drag vertically before detaching

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    setDragStartPos({ x: e.clientX, y: e.clientY });
    setWasDroppedOnTab(false);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    if (draggedIndex !== null && draggedIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragLeave = () => {
    setDragOverIndex(null);
  };

  const handleDrop = (e: React.DragEvent, index: number) => {
    e.preventDefault();

    // Mark that we dropped on a tab (for reordering)
    setWasDroppedOnTab(true);

    if (draggedIndex !== null && draggedIndex !== index) {
      onTabReorder(draggedIndex, index);
    }

    setDragOverIndex(null);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    // Only check for detachment if we didn't drop on another tab
    if (!wasDroppedOnTab && dragStartPos && draggedIndex !== null && onTabDetach) {
      const deltaY = Math.abs(e.clientY - dragStartPos.y);

      if (deltaY > DETACH_THRESHOLD) {
        const tab = tabs[draggedIndex];
        if (tab) {
          console.log('Detaching tab:', tab.title, 'deltaY:', deltaY);
          onTabDetach(tab.id, e.clientX, e.clientY);
        }
      }
    }

    // Reset all state
    setDraggedIndex(null);
    setDragOverIndex(null);
    setDragStartPos(null);
    setWasDroppedOnTab(false);
  };

  const handleCloseClick = (e: React.MouseEvent, tabId: DocumentId) => {
    e.stopPropagation();
    onTabClose(tabId);
  };

  return (
    <div ref={tabBarRef} className="tab-bar-wrapper">
      <div className="tab-bar">
        <div className="tab-list">
          {tabs.map((tab, index) => {
            const isActive = tab.id === activeTabId;
            const isDragging = draggedIndex === index;
            const isDragOver = dragOverIndex === index;

            return (
              <div
                key={tab.id}
                className={`tab ${isActive ? 'tab-active' : ''} ${isDragging ? 'tab-dragging' : ''} ${isDragOver ? 'tab-drag-over' : ''}`}
                draggable
                onClick={() => onTabClick(tab.id)}
                onDragStart={(e) => handleDragStart(e, index)}
                onDragOver={(e) => handleDragOver(e, index)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, index)}
                onDragEnd={handleDragEnd}
              >
                <span className="tab-title">
                  {tab.title}
                  {tab.isDirty && (
                    <span className="tab-dirty-indicator" title="Unsaved changes">
                      •
                    </span>
                  )}
                </span>
                <button
                  className="tab-close"
                  onClick={(e) => handleCloseClick(e, tab.id)}
                  aria-label="Close tab"
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <div className="tab-bar-actions">
        <Tooltip content="New (Cmd+N)">
          <button
            className="toolbar-button"
            onClick={onNew}
            aria-label="New document"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="18" x2="12" y2="12" />
              <line x1="9" y1="15" x2="15" y2="15" />
            </svg>
          </button>
        </Tooltip>
        <Tooltip content="Open (Cmd+O)">
          <button
            className="toolbar-button"
            onClick={onOpen}
            aria-label="Open file"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
