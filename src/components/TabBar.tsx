import { useState, useRef, useEffect } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { DocumentId, TabInfo } from '../types';

interface TabBarProps {
  tabs: TabInfo[];
  activeTabId: DocumentId | null;
  onTabClick: (tabId: DocumentId) => void;
  onTabClose: (tabId: DocumentId) => void;
  onTabReorder: (fromIndex: number, toIndex: number) => void;
  onTabDetach?: (tabId: DocumentId, x: number, y: number) => void;
}

export function TabBar({
  tabs,
  activeTabId,
  onTabClick,
  onTabClose,
  onTabReorder,
  onTabDetach,
}: TabBarProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const tabBarRef = useRef<HTMLDivElement>(null);

  const DETACH_THRESHOLD = 100; // pixels to drag vertically before detaching

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    setDragStartPos({ x: e.clientX, y: e.clientY });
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

    if (draggedIndex !== null && draggedIndex !== index) {
      onTabReorder(draggedIndex, index);
    }

    setDraggedIndex(null);
    setDragOverIndex(null);
    setDragStartPos(null);
  };

  const handleDragEnd = (e: React.DragEvent) => {
    // Check if dragged far enough to detach
    if (dragStartPos && draggedIndex !== null && onTabDetach) {
      const deltaY = Math.abs(e.clientY - dragStartPos.y);

      if (deltaY > DETACH_THRESHOLD) {
        const tab = tabs[draggedIndex];
        if (tab) {
          onTabDetach(tab.id, e.clientX, e.clientY);
        }
      }
    }

    setDraggedIndex(null);
    setDragOverIndex(null);
    setDragStartPos(null);
  };

  const handleCloseClick = (e: React.MouseEvent, tabId: DocumentId) => {
    e.stopPropagation();
    onTabClose(tabId);
  };

  return (
    <div ref={tabBarRef} className="tab-bar">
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
  );
}
