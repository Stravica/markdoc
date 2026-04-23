import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Tooltip } from './Tooltip';

interface OpenTab {
  id: string;
  title: string;
  path: string;
  isDirty: boolean;
  isActive: boolean;
}

interface OpenTabsDropdownProps {
  tabs: OpenTab[];
  onTabClick: (tabId: string) => void;
}

const OpenTabsDropdown: React.FC<OpenTabsDropdownProps> = ({ tabs, onTabClick }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [dropdownPosition, setDropdownPosition] = useState({ top: 0, right: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setDropdownPosition({
        top: rect.bottom + 4,
        right: window.innerWidth - rect.right,
      });
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleTabClick = (tabId: string) => {
    onTabClick(tabId);
    setIsOpen(false);
  };

  const getFileName = (path: string): string => {
    const parts = path.split(/[/\\]/);
    return parts[parts.length - 1] || 'Untitled';
  };

  const getDirectoryPath = (path: string): string => {
    const parts = path.split(/[/\\]/);
    parts.pop();
    return parts.join('/') || '/';
  };

  return (
    <div className="open-tabs-dropdown">
      <Tooltip content={`Open Tabs (${tabs.length})`} position="below">
        <button
          ref={buttonRef}
          className="open-tabs-button"
          onClick={() => setIsOpen(!isOpen)}
          aria-label={`Open tabs menu, ${tabs.length} tabs open`}
          aria-expanded={isOpen}
          data-testid="open-tabs-button"
        >
          <svg
            width="10"
            height="6"
            viewBox="0 0 10 6"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M1 1L5 5L9 1"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </Tooltip>

      {isOpen &&
        createPortal(
          <div
            ref={dropdownRef}
            className="open-tabs-popup"
            style={{
              position: 'fixed',
              top: `${dropdownPosition.top}px`,
              right: `${dropdownPosition.right}px`,
            }}
            data-testid="open-tabs-dropdown"
          >
            <div className="dropdown-title">Open Tabs</div>
            {tabs.length === 0 ? (
              <div className="open-tabs-empty">No open tabs</div>
            ) : (
              <div className="open-tabs-list">
                {tabs.map((tab) => (
                  <button
                    key={tab.id}
                    className={`open-tab-item ${tab.isActive ? 'open-tab-item-active' : ''}`}
                    onClick={() => handleTabClick(tab.id)}
                    title={tab.path}
                    data-testid="open-tabs-item"
                  >
                    <svg
                      className="open-tab-icon"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <path
                        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M14 2v6h6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="open-tab-info">
                      <div className="open-tab-name">
                        {tab.isDirty && <span className="open-tab-dirty">• </span>}
                        {getFileName(tab.path)}
                      </div>
                      <div className="open-tab-path">{getDirectoryPath(tab.path)}</div>
                    </div>
                    {tab.isActive && (
                      <svg
                        className="open-tab-active-indicator"
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          d="M20 6L9 17l-5-5"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
};

export default OpenTabsDropdown;
