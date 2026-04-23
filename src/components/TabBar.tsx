import { useState, useRef } from 'react';
import { DocumentId, TabInfo } from '../types';
import { Tooltip } from './Tooltip';
import { RecentFilesDropdown } from './RecentFilesDropdown';
import OpenTabsDropdown from './OpenTabsDropdown';
import TabScrollControls from './TabScrollControls';

interface TabBarProps {
  tabs: TabInfo[];
  activeTabId: DocumentId | null;
  onTabClick: (tabId: DocumentId) => void;
  onTabClose: (tabId: DocumentId) => void;
  onTabReorder: (fromIndex: number, toIndex: number) => void;
  onTabDetach?: (tabId: DocumentId, x: number, y: number) => void;
  onNew: () => void;
  recentFiles: string[];
  onSelectRecentFile: (path: string) => void;
  onHelp: () => void;
}

export function TabBar({
  tabs,
  activeTabId,
  onTabClick,
  onTabClose,
  onTabReorder,
  onTabDetach,
  onNew,
  recentFiles,
  onSelectRecentFile,
  onHelp,
}: TabBarProps) {
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [dragStartPos, setDragStartPos] = useState<{ x: number; y: number } | null>(null);
  const [wasDroppedOnTab, setWasDroppedOnTab] = useState(false);
  const tabBarRef = useRef<HTMLDivElement>(null);
  const tabListRef = useRef<HTMLDivElement>(null);

  const DETACH_THRESHOLD = 100; // pixels to drag vertically before detaching

  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    setDragStartPos({ x: e.clientX, y: e.clientY });
    setWasDroppedOnTab(false);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-markdoc-tab', index.toString());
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
    <div ref={tabBarRef} className="tab-bar-wrapper" data-testid="tab-bar">
      <div className="tab-bar">
        <div className="tab-list-container">
          <TabScrollControls containerRef={tabListRef} activeTabId={activeTabId ?? undefined} />
          <div ref={tabListRef} className="tab-list" data-testid="tab-list">
            {tabs.map((tab, index) => {
              const isActive = tab.id === activeTabId;
              const isDragging = draggedIndex === index;
              const isDragOver = dragOverIndex === index;

              return (
                <div
                  key={tab.id}
                  data-tab-id={tab.id}
                  data-testid="tab-item"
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
                    data-testid="tab-close-button"
                  >
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
        <div className="tab-bar-new-button">
          <OpenTabsDropdown
            tabs={tabs.map((tab) => ({
              id: tab.id,
              title: tab.title,
              path: tab.path || tab.title,
              isDirty: tab.isDirty,
              isActive: tab.id === activeTabId,
            }))}
            onTabClick={onTabClick}
          />
          <div className="toolbar-separator" />
          <RecentFilesDropdown recentFiles={recentFiles} onSelectFile={onSelectRecentFile} />
          <Tooltip content="New (Cmd+N)" position="below">
            <button
              className="toolbar-button"
              onClick={onNew}
              aria-label="New document"
              data-testid="new-document-button"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </Tooltip>
          <Tooltip content="Help" position="below">
            <button
              className="toolbar-button"
              onClick={onHelp}
              aria-label="Help"
              data-testid="help-button"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
